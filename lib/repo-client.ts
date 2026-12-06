"use client";

import { GITHUB_TOKEN_HEADER } from "./pr-protocol";
import type { RepoListResponse, RepoReadResponse, RepoRequest } from "./repo-protocol";

async function call<T>(body: RepoRequest, token: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch("/api/tools/github-repo", {
    method: "POST",
    headers: { "content-type": "application/json", [GITHUB_TOKEN_HEADER]: token },
    body: JSON.stringify(body),
    signal,
  });
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !data) throw new Error(data?.error ?? `서버 오류 (${res.status})`);
  return data;
}

export function listRepo(repo: string, token: string, signal?: AbortSignal) {
  return call<RepoListResponse>({ repo, action: "list" }, token, signal);
}

export function readRepo(repo: string, path: string, ref: string, token: string, signal?: AbortSignal) {
  return call<RepoReadResponse>({ repo, action: "read", path, ref }, token, signal);
}
