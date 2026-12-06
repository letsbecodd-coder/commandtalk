import { lockEnabled, requireSession } from "@/lib/auth";
import { SupabaseError, supabaseConfig, supabaseFetch } from "@/lib/server/supabase";
import {
  SYNC_KEY_RE,
  SYNC_LIMITS,
  type SyncPutResult,
  type SyncRow,
  type SyncRowInfo,
  type SyncStatusResponse,
} from "@/lib/sync-protocol";

export const maxDuration = 30;

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

/**
 * 서버 동기화는 잠금(APP_PASSWORD)이 켜져 있고 Supabase 환경 변수가 있을 때만 동작해요.
 * (잠금 없이 켜면 주소를 아는 누구나 대표님 데이터를 읽을 수 있어서)
 */
async function guard(request: Request) {
  const locked = await requireSession(request);
  if (locked) return { error: locked } as const;
  if (!lockEnabled()) return { error: json({ state: "lock-off" } satisfies SyncStatusResponse) } as const;
  const cfg = supabaseConfig();
  if (!cfg) return { error: json({ state: "not-configured" } satisfies SyncStatusResponse) } as const;
  return { cfg } as const;
}

function fail(err: unknown) {
  if (err instanceof SupabaseError) return json({ error: err.message }, err.status);
  return json({ error: "동기화 중 오류가 발생했어요." }, 500);
}

/** 줄 목록 (이름과 버전만) */
export async function GET(request: Request) {
  const g = await guard(request);
  if ("error" in g) return g.error;
  try {
    const rows = await supabaseFetch<SyncRowInfo[]>(g.cfg, "/rest/v1/ct_sync?select=key,rev&order=key");
    return json({ state: "ready", rows } satisfies SyncStatusResponse);
  } catch (err) {
    return fail(err);
  }
}

/** { keys: [...] } → 그 줄들의 내용 */
export async function POST(request: Request) {
  const g = await guard(request);
  if ("error" in g) return g.error;
  const body = (await request.json().catch(() => null)) as { keys?: unknown } | null;
  const keys = Array.isArray(body?.keys) ? body.keys : null;
  if (
    !keys ||
    keys.length === 0 ||
    keys.length > SYNC_LIMITS.fetchKeys ||
    !keys.every((k): k is string => typeof k === "string" && SYNC_KEY_RE.test(k))
  ) {
    return json({ error: "잘못된 요청이에요." }, 400);
  }
  try {
    // 키는 정규식으로 검사했으니 쉼표·괄호가 없어요. 그래도 따옴표로 감싸요.
    const list = keys.map((k) => `"${k}"`).join(",");
    const rows = await supabaseFetch<SyncRow[]>(
      g.cfg,
      `/rest/v1/ct_sync?select=key,rev,data&key=in.(${encodeURIComponent(list)})`,
    );
    return json({ rows });
  } catch (err) {
    return fail(err);
  }
}

/** { key, data, baseRev } → 저장 (다른 기기가 먼저 고쳤으면 ok:false와 서버 내용) */
export async function PUT(request: Request) {
  const g = await guard(request);
  if ("error" in g) return g.error;
  const text = await request.text();
  if (text.length > SYNC_LIMITS.rowBytes + 1000) return json({ error: "데이터가 너무 커요." }, 413);
  const body = (() => {
    try {
      return JSON.parse(text) as { key?: unknown; data?: unknown; baseRev?: unknown } | null;
    } catch {
      return null; // 아래에서 거절
    }
  })();
  const key = body?.key;
  const baseRev = body?.baseRev;
  if (
    typeof key !== "string" ||
    !SYNC_KEY_RE.test(key) ||
    body?.data === undefined ||
    typeof baseRev !== "number" ||
    !Number.isInteger(baseRev) ||
    baseRev < 0
  ) {
    return json({ error: "잘못된 요청이에요." }, 400);
  }
  try {
    const result = await supabaseFetch<SyncPutResult>(g.cfg, "/rest/v1/rpc/ct_sync_put", {
      method: "POST",
      body: { p_key: key, p_data: body.data, p_base_rev: baseRev },
    });
    return json(result);
  } catch (err) {
    return fail(err);
  }
}
