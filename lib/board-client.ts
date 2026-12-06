"use client";

import type { Operation } from "./operations";
import type { BoardSettings } from "./types";

/**
 * 공유 프로젝트 보드 — 브라우저가 대표님의 Supabase에 직접 연결해요 (우리 서버는 거치지 않아요).
 * 테이블은 anon에게 닫혀 있고, 보드 비밀키를 확인하는 RPC 함수로만 읽고 써요.
 */

export function isBoardConfigured(b: BoardSettings | undefined): b is BoardSettings {
  return Boolean(b && b.url && b.key && b.secret);
}

export function boardUrlProblem(url: string): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol === "https:") return null;
    if (u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1")) return null;
    return "https:// 주소만 쓸 수 있어요.";
  } catch {
    return "주소 형식이 올바르지 않아요. 예: https://abcd1234.supabase.co";
  }
}

/** 보드 비밀키 생성 (http 접속에서도 동작하는 getRandomValues 사용) */
export function generateBoardSecret(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

/** 비밀키에 쓸 수 있는 문자만 (SQL 문자열에 들어가므로 엄격하게) */
export function isValidBoardSecret(secret: string): boolean {
  return /^[A-Za-z0-9_-]{16,64}$/.test(secret);
}

/**
 * Supabase SQL Editor에 붙여 넣을 설치 SQL.
 * 비밀키 원문은 DB에 저장되지 않고 SHA-256 해시만 저장돼요.
 */
export function buildInstallSql(secret: string): string {
  if (!isValidBoardSecret(secret)) throw new Error("비밀키 형식이 올바르지 않아요.");
  return `-- CommandTalk 공유 프로젝트 보드 설치 (여러 번 실행해도 안전해요)
create table if not exists public.ct_operations (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  data jsonb not null
);
create table if not exists public.ct_board_config (
  id int primary key default 1 check (id = 1),
  secret_hash text not null
);

-- 테이블은 외부(anon·authenticated)에 완전히 닫아요. 아래 함수로만 접근해요.
alter table public.ct_operations enable row level security;
alter table public.ct_board_config enable row level security;
revoke all on table public.ct_operations from anon, authenticated;
revoke all on table public.ct_board_config from anon, authenticated;

-- 보드 비밀키 (해시만 저장)
insert into public.ct_board_config (id, secret_hash)
values (1, encode(sha256(convert_to('${secret}', 'UTF8')), 'hex'))
on conflict (id) do update set secret_hash = excluded.secret_hash;

create or replace function public.ct_check(p_secret text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from ct_board_config
    where secret_hash = encode(sha256(convert_to(coalesce(p_secret, ''), 'UTF8')), 'hex')
  ) then
    raise exception 'board secret mismatch' using errcode = '28000';
  end if;
end $$;

create or replace function public.ct_list_operations(p_secret text) returns setof jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform ct_check(p_secret);
  return query select data from ct_operations order by created_at desc limit 50;
end $$;

create or replace function public.ct_save_operation(p_secret text, p_op jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform ct_check(p_secret);
  if p_op->>'id' is null or length(p_op::text) > 500000 then
    raise exception 'invalid operation' using errcode = '22023';
  end if;
  insert into ct_operations (id, data) values (p_op->>'id', p_op)
  on conflict (id) do update set data = excluded.data, updated_at = now();
end $$;

create or replace function public.ct_delete_operation(p_secret text, p_id text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform ct_check(p_secret);
  delete from ct_operations where id = p_id;
end $$;

revoke all on function public.ct_check(text) from public, anon, authenticated;
revoke all on function public.ct_list_operations(text) from public;
revoke all on function public.ct_save_operation(text, jsonb) from public;
revoke all on function public.ct_delete_operation(text, text) from public;
grant execute on function public.ct_list_operations(text) to anon, authenticated;
grant execute on function public.ct_save_operation(text, jsonb) to anon, authenticated;
grant execute on function public.ct_delete_operation(text, text) to anon, authenticated;
notify pgrst, 'reload schema';
`;
}

async function rpc<T>(board: BoardSettings, fn: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const base = board.url.replace(/\/+$/, "");
  let res: Response;
  try {
    res = await fetch(`${base}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: { apikey: board.key, "content-type": "application/json" },
      body: JSON.stringify({ p_secret: board.secret, ...args }),
      signal,
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new Error("Supabase에 연결할 수 없어요. 주소를 확인해 주세요.");
  }
  if (res.ok) {
    const text = await res.text();
    return (text ? JSON.parse(text) : null) as T;
  }
  const data = (await res.json().catch(() => null)) as { code?: string; message?: string } | null;
  if (data?.code === "28000") throw new Error("보드 비밀키가 맞지 않아요. 설치할 때 쓴 비밀키를 넣어 주세요.");
  if (data?.code === "PGRST202" || res.status === 404) {
    throw new Error("보드가 아직 설치되지 않았어요. 설정의 '설치 SQL 복사'를 Supabase SQL Editor에서 실행해 주세요.");
  }
  if (res.status === 401 || res.status === 403) throw new Error("Supabase 키가 올바르지 않아요 (publishable 또는 anon 키).");
  throw new Error(`Supabase 오류 (${res.status})`);
}

export function listBoard(board: BoardSettings, signal?: AbortSignal): Promise<Operation[]> {
  return rpc<Operation[] | null>(board, "ct_list_operations", {}, signal).then((rows) =>
    Array.isArray(rows) ? rows.filter((r) => r && typeof r.id === "string" && Array.isArray(r.tasks)) : [],
  );
}

export function saveToBoard(board: BoardSettings, op: Operation): Promise<void> {
  return rpc<null>(board, "ct_save_operation", { p_op: op }).then(() => undefined);
}

export function deleteFromBoard(board: BoardSettings, id: string): Promise<void> {
  return rpc<null>(board, "ct_delete_operation", { p_id: id }).then(() => undefined);
}
