import type { AssetState, ChatMessage, Settings } from "./types";
import type { UnitTweak } from "./unit-tweaks";
import type { UsageLedger } from "./usage";

/**
 * localStorage ↔ 동기화 줄(row) 변환과 합치기 규칙 (브라우저·테스트 공용, React 없음).
 *
 * 줄 이름                → localStorage
 * prefs                  → settings 중 키를 뺀 부분 (팀별 모델, 저장소, 호출 상한). API 키는 절대 안 올려요
 * histories:<팀 id>      → histories[팀 id]
 * assets / performance / custom-units / operations / unit-tweaks / feedback → 같은 이름 키
 * usage:<기기 id>        → 이 기기 비용 장부. 다른 기기 장부는 usage-remote에 따로 보관
 */

export const K = {
  settings: "commandtalk:settings",
  histories: "commandtalk:histories",
  assets: "commandtalk:assets",
  performance: "commandtalk:performance",
  customUnits: "commandtalk:custom-units",
  operations: "commandtalk:operations",
  unitTweaks: "commandtalk:unit-tweaks",
  feedback: "commandtalk:feedback",
  brief: "commandtalk:brief",
  memories: "commandtalk:memories",
  works: "commandtalk:works",
  ideas: "commandtalk:ideas",
  usage: "commandtalk:usage",
  usageRemote: "commandtalk:usage-remote",
  device: "commandtalk:device",
  meta: "commandtalk:sync-meta",
} as const;

const SIMPLE_ROWS: Record<string, string> = {
  assets: K.assets,
  performance: K.performance,
  "custom-units": K.customUnits,
  operations: K.operations,
  "unit-tweaks": K.unitTweaks,
  feedback: K.feedback,
  brief: K.brief,
  memories: K.memories,
  works: K.works,
  ideas: K.ideas,
};

export type Prefs = Pick<Settings, "unitModels" | "githubRepo" | "opCallLimit">;

export interface SyncMeta {
  rows: Record<string, { rev: number; hash: string }>;
  lastSyncAt?: number;
}

function read(storage: Storage, key: string): unknown {
  try {
    const raw = storage.getItem(key);
    return raw === null ? undefined : (JSON.parse(raw) as unknown);
  } catch {
    return undefined;
  }
}

function write(storage: Storage, key: string, value: unknown) {
  storage.setItem(key, JSON.stringify(value));
}

/** 순서와 상관없이 같은 값이면 같은 문자열 (키 정렬 JSON) */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
    .join(",")}}`;
}

/** 짧은 지문 (FNV-1a 두 번) */
export function hashValue(value: unknown): string {
  const s = stableStringify(value);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x5bd1e995);
  }
  return `${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}${s.length.toString(36)}`;
}

export function deviceId(storage: Storage): string {
  const cur = storage.getItem(K.device);
  if (cur && /^[a-z0-9-]{8,64}$/.test(cur)) return cur;
  const id = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");
  storage.setItem(K.device, id);
  return id;
}

export function readMeta(storage: Storage): SyncMeta {
  const m = read(storage, K.meta) as SyncMeta | undefined;
  return m && typeof m.rows === "object" && m.rows ? m : { rows: {} };
}

export function writeMeta(storage: Storage, meta: SyncMeta) {
  write(storage, K.meta, meta);
}

/** 이 기기에서 올릴 수 있는 줄 전부 */
export function collectRows(storage: Storage, device: string, meta: SyncMeta): Record<string, unknown> {
  const rows: Record<string, unknown> = {};
  const settings = read(storage, K.settings) as Partial<Settings> | undefined;
  if (settings) {
    rows.prefs = {
      unitModels: settings.unitModels ?? {},
      githubRepo: settings.githubRepo ?? "",
      opCallLimit: settings.opCallLimit ?? 20,
    } satisfies Prefs;
  }
  const histories = (read(storage, K.histories) ?? {}) as Record<string, ChatMessage[]>;
  for (const [unitId, list] of Object.entries(histories)) {
    if (/^[a-z0-9_-]{1,64}$/.test(unitId) && Array.isArray(list)) rows[`histories:${unitId}`] = list;
  }
  // 이 기기에서 지운 대화도 지워졌다고 알려요 (빈 목록)
  for (const key of Object.keys(meta.rows)) {
    if (key.startsWith("histories:") && !(key in rows)) rows[key] = [];
  }
  for (const [row, key] of Object.entries(SIMPLE_ROWS)) {
    const v = read(storage, key);
    if (v !== undefined) rows[row] = v;
  }
  const usage = read(storage, K.usage);
  if (usage !== undefined) rows[`usage:${device}`] = usage;
  return rows;
}

/** 서버에서 받은 줄을 localStorage에 써요. 바뀐 localStorage 키를 돌려줘요 */
export function applyRow(storage: Storage, device: string, row: string, data: unknown): string | null {
  if (row === "prefs") {
    const cur = (read(storage, K.settings) ?? {}) as Partial<Settings>;
    const p = (data ?? {}) as Partial<Prefs>;
    write(storage, K.settings, {
      ...cur,
      unitModels: p.unitModels && typeof p.unitModels === "object" ? p.unitModels : (cur.unitModels ?? {}),
      githubRepo: typeof p.githubRepo === "string" ? p.githubRepo : (cur.githubRepo ?? ""),
      opCallLimit: typeof p.opCallLimit === "number" ? p.opCallLimit : (cur.opCallLimit ?? 20),
    });
    return K.settings;
  }
  if (row.startsWith("histories:")) {
    const unitId = row.slice("histories:".length);
    const all = { ...((read(storage, K.histories) ?? {}) as Record<string, unknown>) };
    if (Array.isArray(data) && data.length > 0) all[unitId] = data;
    else delete all[unitId];
    write(storage, K.histories, all);
    return K.histories;
  }
  if (row.startsWith("usage:")) {
    const id = row.slice("usage:".length);
    if (id === device) {
      write(storage, K.usage, data);
      return K.usage;
    }
    const others = { ...((read(storage, K.usageRemote) ?? {}) as Record<string, unknown>) };
    others[id] = data;
    write(storage, K.usageRemote, others);
    return K.usageRemote;
  }
  const key = SIMPLE_ROWS[row];
  if (!key) return null;
  write(storage, key, data);
  return key;
}

/** id가 있는 목록 합치기: 둘 다 있으면 updatedAt이 큰 쪽, 없으면 이 기기 쪽 */
function unionById<T extends { id: string; createdAt?: number; updatedAt?: number }>(local: T[], remote: T[]): T[] {
  const map = new Map<string, T>();
  for (const r of remote) if (r && typeof r.id === "string") map.set(r.id, r);
  for (const l of local) {
    if (!l || typeof l.id !== "string") continue;
    const r = map.get(l.id);
    if (!r || (l.updatedAt ?? 0) >= (r.updatedAt ?? 0)) map.set(l.id, l);
  }
  return [...map.values()];
}

/**
 * 두 기기가 같은 줄을 따로 고쳤을 때 합치기.
 * firstSync: 이 기기가 그 줄을 처음 동기화함 (기본값이 진짜 데이터를 덮지 않게)
 */
export function mergeRow(row: string, local: unknown, remote: unknown, firstSync: boolean): unknown {
  if (row.startsWith("histories:")) {
    const merged = unionById((local as ChatMessage[]) ?? [], (remote as ChatMessage[]) ?? []);
    return merged.sort((a, b) => a.createdAt - b.createdAt);
  }
  if (row === "operations" || row === "performance" || row === "custom-units" || row === "feedback" || row === "works" || row === "ideas") {
    if (!Array.isArray(local) || !Array.isArray(remote)) return Array.isArray(remote) ? remote : local;
    const merged = unionById(local as { id: string; createdAt?: number }[], remote as { id: string }[]);
    if (row === "operations" || row === "feedback" || row === "works" || row === "ideas") {
      merged.sort((a, b) => ((b as { createdAt?: number }).createdAt ?? 0) - ((a as { createdAt?: number }).createdAt ?? 0));
    }
    return row === "operations" ? merged.slice(0, 20) : row === "ideas" ? merged.slice(0, 200) : merged;
  }
  if (row === "assets") {
    const l = local as AssetState | undefined;
    const r = remote as AssetState | undefined;
    return (l?.updatedAt ?? 0) > (r?.updatedAt ?? 0) ? l : r;
  }
  if (row === "brief") {
    const l = local as { updatedAt?: number } | undefined;
    const r = remote as { updatedAt?: number } | undefined;
    return (l?.updatedAt ?? 0) > (r?.updatedAt ?? 0) ? l : r;
  }
  if (row === "unit-tweaks" || row === "memories") {
    // 팀별로 더 최근에 고친 쪽
    const l = (local ?? {}) as Record<string, UnitTweak>;
    const r = (remote ?? {}) as Record<string, UnitTweak>;
    const out: Record<string, UnitTweak> = { ...r };
    for (const [id, t] of Object.entries(l)) {
      if (!out[id] || (t?.updatedAt ?? 0) >= (out[id]?.updatedAt ?? 0)) out[id] = t;
    }
    return out;
  }
  if (row.startsWith("usage:")) {
    // 이 기기 장부는 이 기기만 써요. 날짜·팀별로 큰 값을 남겨요 (같은 기기의 예전 상태와 합칠 때)
    const l = (local ?? { days: {} }) as UsageLedger;
    const r = (remote ?? { days: {} }) as UsageLedger;
    const days: UsageLedger["days"] = {};
    for (const d of new Set([...Object.keys(l.days ?? {}), ...Object.keys(r.days ?? {})])) {
      const a = l.days?.[d] ?? {};
      const b = r.days?.[d] ?? {};
      days[d] = {};
      for (const bucket of new Set([...Object.keys(a), ...Object.keys(b)])) {
        days[d][bucket] = Math.max(a[bucket] ?? 0, b[bucket] ?? 0);
      }
    }
    return { ...r, ...l, days };
  }
  // prefs 등: 처음이면 서버 쪽, 아니면 지금 이 기기 쪽
  return firstSync ? remote : local;
}
