/** 서버 동기화 (브라우저 ↔ /api/sync ↔ Supabase) 공용 정의 */

export const SYNC_LIMITS = {
  /** 한 줄(row) 최대 크기. Vercel 요청 본문 한도(4.5MB)보다 작게 */
  rowBytes: 3_000_000,
  fetchKeys: 40,
} as const;

/** 동기화하는 줄 이름. 이 목록 밖의 키는 서버가 거절해요 */
export const SYNC_KEY_RE =
  /^(prefs|assets|performance|custom-units|operations|unit-tweaks|feedback|brief|memories|works|ideas|histories:[a-z0-9_-]{1,64}|usage:[a-z0-9-]{8,64})$/;

export interface SyncRowInfo {
  key: string;
  rev: number;
}

export interface SyncRow extends SyncRowInfo {
  data: unknown;
}

export type SyncPutResult = { ok: true; rev: number } | { ok: false; rev: number; data: unknown };

export type SyncStatusResponse =
  | { state: "ready"; rows: SyncRowInfo[] }
  | { state: "lock-off" | "not-configured" };

/** Supabase SQL Editor에 붙여 넣을 설치 SQL (비밀값 없음, 여러 번 실행해도 안전) */
export const SYNC_INSTALL_SQL = `-- CommandTalk 서버 동기화 설치 (여러 번 실행해도 안전해요)
create table if not exists public.ct_sync (
  key text primary key check (key ~ '^[a-z0-9:_-]{1,120}$'),
  rev bigint not null default 1,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- 외부(anon·authenticated)에는 완전히 닫아요. 앱 서버(secret key)만 접근해요.
alter table public.ct_sync enable row level security;
revoke all on table public.ct_sync from anon, authenticated;

-- 같은 줄을 두 기기가 동시에 고치면 나중 것을 거절해요 (rev 비교)
create or replace function public.ct_sync_put(p_key text, p_data jsonb, p_base_rev bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cur public.ct_sync;
begin
  select * into cur from public.ct_sync where key = p_key for update;
  if not found then
    insert into public.ct_sync (key, data) values (p_key, p_data)
    on conflict (key) do nothing
    returning * into cur;
    if not found then
      select * into cur from public.ct_sync where key = p_key;
      return jsonb_build_object('ok', false, 'rev', cur.rev, 'data', cur.data);
    end if;
    return jsonb_build_object('ok', true, 'rev', cur.rev);
  end if;
  if cur.rev <> coalesce(p_base_rev, 0) then
    return jsonb_build_object('ok', false, 'rev', cur.rev, 'data', cur.data);
  end if;
  update public.ct_sync set data = p_data, rev = cur.rev + 1, updated_at = now()
  where key = p_key returning * into cur;
  return jsonb_build_object('ok', true, 'rev', cur.rev);
end $$;

revoke all on function public.ct_sync_put(text, jsonb, bigint) from public, anon, authenticated;
grant execute on function public.ct_sync_put(text, jsonb, bigint) to service_role;
grant select, insert, update, delete on table public.ct_sync to service_role;
notify pgrst, 'reload schema';
`;
