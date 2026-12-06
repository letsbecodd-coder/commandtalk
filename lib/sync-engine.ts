import { SYNC_KEY_RE, SYNC_LIMITS, type SyncPutResult, type SyncRow, type SyncRowInfo } from "./sync-protocol";
import { applyRow, collectRows, deviceId, hashValue, mergeRow, readMeta, writeMeta } from "./sync-rows";

/** 서버와 주고받는 부분 (실제는 /api/sync, 테스트는 가짜 서버) */
export interface SyncApi {
  list(): Promise<SyncRowInfo[]>;
  fetch(keys: string[]): Promise<SyncRow[]>;
  put(key: string, data: unknown, baseRev: number): Promise<SyncPutResult>;
}

export interface SyncResult {
  pulled: number;
  pushed: number;
  /** 바뀐 localStorage 키 (화면 새로 읽기용) */
  changedKeys: string[];
  /** 너무 커서 못 올린 줄 */
  skipped: string[];
}

/**
 * 한 번 동기화: ① 서버 목록 확인 → ② 새 버전 받기(이 기기도 고쳤으면 합치기) → ③ 바뀐 줄 올리기.
 * 같은 줄을 두 기기가 동시에 올리면 서버가 나중 것을 거절하고, 이 기기가 합쳐서 한 번 더 올려요.
 */
export async function syncOnce(storage: Storage, api: SyncApi): Promise<SyncResult> {
  const device = deviceId(storage);
  const meta = readMeta(storage);
  const changed = new Set<string>();
  const result: SyncResult = { pulled: 0, pushed: 0, changedKeys: [], skipped: [] };

  // await 사이에 대표님이 새로 쓴 내용이 있을 수 있어서, 쓰기 직전에 항상 지금 값을 다시 읽어요
  const current = (row: string) => collectRows(storage, device, meta)[row];
  const apply = (row: string, data: unknown) => {
    const key = applyRow(storage, device, row, data);
    if (key) changed.add(key);
  };

  // ① 목록
  const remote = (await api.list()).filter((r) => SYNC_KEY_RE.test(r.key));
  const newer = remote.filter((r) => r.rev > (meta.rows[r.key]?.rev ?? 0)).map((r) => r.key);

  // ② 받기
  for (let i = 0; i < newer.length; i += SYNC_LIMITS.fetchKeys) {
    for (const row of await api.fetch(newer.slice(i, i + SYNC_LIMITS.fetchKeys))) {
      const base = meta.rows[row.key];
      const mine = current(row.key);
      const dirty = mine !== undefined && hashValue(mine) !== base?.hash;
      const next = dirty ? mergeRow(row.key, mine, row.data, !base) : row.data;
      apply(row.key, next);
      // 서버 버전을 기준으로 기록 → 합친 결과가 다르면 ③에서 올라가요
      meta.rows[row.key] = { rev: row.rev, hash: hashValue(row.data) };
      result.pulled++;
    }
  }
  // ③ 올리기
  for (const [row, data] of Object.entries(collectRows(storage, device, meta))) {
    if (!SYNC_KEY_RE.test(row)) continue;
    const hash = hashValue(data);
    if (meta.rows[row]?.hash === hash) continue;
    if (JSON.stringify(data).length > SYNC_LIMITS.rowBytes) {
      result.skipped.push(row);
      continue;
    }
    let payload = data;
    let baseRev = meta.rows[row]?.rev ?? 0;
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await api.put(row, payload, baseRev);
      if (res.ok) {
        meta.rows[row] = { rev: res.rev, hash: hashValue(payload) };
        result.pushed++;
        break;
      }
      // 다른 기기가 먼저 고침 → 합쳐서 다시
      payload = mergeRow(row, current(row) ?? payload, res.data, !meta.rows[row]);
      apply(row, payload);
      meta.rows[row] = { rev: res.rev, hash: hashValue(res.data) };
      baseRev = res.rev;
    }
  }

  meta.lastSyncAt = Date.now();
  writeMeta(storage, meta);
  result.changedKeys = [...changed];
  return result;
}
