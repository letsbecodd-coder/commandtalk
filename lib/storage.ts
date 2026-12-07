"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AssetState, Settings } from "./types";

/** 모든 데이터는 이 브라우저의 localStorage에만 저장돼요. 서버로 보내지 않아요. */
export const STORAGE_KEYS = {
  settings: "commandtalk:settings",
  histories: "commandtalk:histories",
  assets: "commandtalk:assets",
  performance: "commandtalk:performance",
  customUnits: "commandtalk:custom-units",
  theme: "commandtalk:theme",
  operations: "commandtalk:operations",
  unitTweaks: "commandtalk:unit-tweaks",
  feedback: "commandtalk:feedback",
  brief: "commandtalk:brief",
  memories: "commandtalk:memories",
  works: "commandtalk:works",
  ideas: "commandtalk:ideas",
} as const;

export const DEFAULT_SETTINGS: Settings = {
  keys: { openai: "", gemini: "", anthropic: "", github: "", search: "" },
  unitModels: {},
  githubRepo: "",
  board: { url: "", key: "", secret: "" },
  opCallLimit: 20,
};

export const DEFAULT_ASSETS: AssetState = {
  target: 70_000_000,
  accounts: [
    { id: "parking", name: "파킹통장", balance: 0 },
    { id: "youth-savings", name: "청년미래적금", balance: 0 },
    { id: "isa", name: "중개형 ISA", balance: 0 },
  ],
  updatedAt: null,
};

export function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    // 저장된 값에 새 필드가 없을 수 있으니 기본값과 합쳐요 (객체일 때만)
    if (fallback && typeof fallback === "object" && !Array.isArray(fallback)) {
      return { ...fallback, ...parsed };
    }
    return parsed;
  } catch {
    return fallback;
  }
}

/**
 * localStorage와 동기화되는 상태.
 * 브라우저 전용 컴포넌트(use(browser()) 아래)에서만 쓰세요.
 */
/** 서버 동기화가 localStorage를 바꿨을 때 보내는 신호 (detail: 바뀐 키 목록) */
export const EXTERNAL_CHANGE_EVENT = "commandtalk:external-change";

export function notifyExternalChange(keys: string[]) {
  if (keys.length) window.dispatchEvent(new CustomEvent(EXTERNAL_CHANGE_EVENT, { detail: keys }));
}

/** 동기화·다른 탭이 이 키를 바꾸면 다시 읽어요 */
export function useExternalChange(key: string, onChange: () => void) {
  useEffect(() => {
    const onExternal = (e: Event) => {
      const keys = (e as CustomEvent<string[]>).detail;
      if (Array.isArray(keys) && keys.includes(key)) onChange();
    };
    const onStorage = (e: StorageEvent) => e.key === key && onChange();
    window.addEventListener(EXTERNAL_CHANGE_EVENT, onExternal);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(EXTERNAL_CHANGE_EVENT, onExternal);
      window.removeEventListener("storage", onStorage);
    };
  }, [key, onChange]);
}

export function usePersistentState<T>(key: string, fallback: T) {
  const [value, setValue] = useState<T>(() => readJSON(key, fallback));
  const fallbackRef = useRef(fallback);
  const reload = useCallback(() => setValue(readJSON(key, fallbackRef.current)), [key]);
  useExternalChange(key, reload);

  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // 저장 공간 부족이나 시크릿 모드 등: 메모리 상태만 유지
    }
  }, [key, value]);

  return [value, setValue] as const;
}
