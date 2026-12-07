"use client";

import type { BuildInfoResponse, BuildStartResponse, BuildStatusResponse } from "./build-protocol";
import { GITHUB_TOKEN_HEADER } from "./pr-protocol";

async function call<T>(input: string, init?: RequestInit): Promise<T> {
  const res = await fetch(input, { ...init, signal: AbortSignal.timeout(30_000), cache: "no-store" });
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !data) throw new Error(data?.error ?? `서버 오류 (${res.status})`);
  return data;
}

export const buildInfo = () => call<BuildInfoResponse>("/api/tools/build");

export const buildStatus = (repo: string, issue: number) =>
  call<BuildStatusResponse>(`/api/tools/build?repo=${encodeURIComponent(repo)}&issue=${issue}`);

export const fixBuild = (repo: string, issue: number) =>
  call<{ fixes: number }>("/api/tools/build", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "fix", repo, issue }),
  });

export const mergeBuild = (repo: string, pr: number) =>
  call<{ merged: boolean }>("/api/tools/build", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ repo, pr }),
  });

export const startBuild = (repo: string, title: string, body: string) =>
  call<BuildStartResponse>("/api/tools/build", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ repo, title, body }),
  });

/** 저장소 README 앞부분 (읽기 전용 GitHub 키가 있으면 비공개 저장소도) */
export async function fetchReadme(repo: string, githubToken?: string): Promise<string> {
  const res = await fetch("/api/tools/github-readme", {
    method: "POST",
    headers: { "content-type": "application/json", ...(githubToken ? { [GITHUB_TOKEN_HEADER]: githubToken } : {}) },
    body: JSON.stringify({ repo }),
    signal: AbortSignal.timeout(20_000),
  });
  const data = (await res.json().catch(() => null)) as { text?: string; error?: string } | null;
  if (!res.ok || typeof data?.text !== "string") throw new Error(data?.error ?? `서버 오류 (${res.status})`);
  return data.text;
}
