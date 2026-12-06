import { STORAGE_KEYS } from "./storage";
import { USAGE_KEY } from "./usage";
import type { Settings } from "./types";

/**
 * 백업 파일 (JSON). API 키와 보드 비밀키는 파일에 넣지 않아요:
 * 파일이 유출돼도 키는 안전하고, 가져올 때는 이 기기의 키를 그대로 써요.
 */
export const BACKUP_APP = "commandtalk";
export const BACKUP_VERSION = 1;
export const BACKUP_MAX_BYTES = 20 * 1024 * 1024;

const BACKUP_KEYS: string[] = [...Object.values(STORAGE_KEYS), USAGE_KEY];

export interface BackupFile {
  app: typeof BACKUP_APP;
  version: number;
  exportedAt: string;
  data: Record<string, unknown>;
}

function stripSecrets(settings: Partial<Settings>): Partial<Settings> {
  return {
    ...settings,
    keys: { openai: "", gemini: "", anthropic: "", github: "", search: "" },
    board: settings.board ? { ...settings.board, secret: "" } : settings.board,
  };
}

export function buildBackup(storage: Storage, now = new Date()): BackupFile {
  const data: Record<string, unknown> = {};
  for (const key of BACKUP_KEYS) {
    const raw = storage.getItem(key);
    if (raw === null) continue;
    try {
      const value = JSON.parse(raw) as unknown;
      data[key] = key === STORAGE_KEYS.settings ? stripSecrets(value as Partial<Settings>) : value;
    } catch {
      // 깨진 값은 건너뛰어요
    }
  }
  return { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: now.toISOString(), data };
}

/** 파일 내용을 확인하고, 이 기기에 쓸 값 목록을 돌려줘요 (키는 이 기기 것을 유지) */
export function planRestore(text: string, storage: Storage): { entries: [string, string][]; exportedAt: string } {
  if (text.length > BACKUP_MAX_BYTES) throw new Error("파일이 너무 커요 (20MB까지).");
  let parsed: Partial<BackupFile>;
  try {
    parsed = JSON.parse(text) as Partial<BackupFile>;
  } catch {
    throw new Error("JSON 파일이 아니에요.");
  }
  if (parsed?.app !== BACKUP_APP || typeof parsed.data !== "object" || parsed.data === null) {
    throw new Error("CommandTalk 백업 파일이 아니에요.");
  }
  if (Number(parsed.version) > BACKUP_VERSION) throw new Error("더 새 버전 앱에서 만든 백업이에요. 앱을 먼저 업데이트해 주세요.");

  const entries: [string, string][] = [];
  for (const [key, value] of Object.entries(parsed.data)) {
    if (!BACKUP_KEYS.includes(key)) continue; // 모르는 키는 무시
    let next = value;
    if (key === STORAGE_KEYS.settings) {
      const current = (() => {
        try {
          return JSON.parse(storage.getItem(key) ?? "{}") as Partial<Settings>;
        } catch {
          return {} as Partial<Settings>;
        }
      })();
      const incoming = (value ?? {}) as Partial<Settings>;
      next = {
        ...incoming,
        keys: current.keys ?? incoming.keys,
        board: incoming.board ? { ...incoming.board, secret: current.board?.secret ?? "" } : current.board,
      };
    }
    entries.push([key, JSON.stringify(next)]);
  }
  if (!entries.length) throw new Error("가져올 내용이 없어요.");
  return { entries, exportedAt: String(parsed.exportedAt ?? "") };
}
