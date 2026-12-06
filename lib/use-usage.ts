"use client";

import { useSyncExternalStore } from "react";
import { EMPTY_LEDGER, readLedger, USAGE_EVENT, USAGE_KEY, type UsageLedger } from "./usage";

let cachedRaw: string | null | undefined;
let cached: UsageLedger = EMPTY_LEDGER;

function snapshot(): UsageLedger {
  const raw = window.localStorage.getItem(USAGE_KEY);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cached = readLedger();
  }
  return cached;
}

function subscribe(onChange: () => void) {
  const onStorage = (e: StorageEvent) => e.key === USAGE_KEY && onChange();
  window.addEventListener(USAGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(USAGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** 비용 장부를 실시간으로 (다른 탭에서 쓴 비용도 반영) */
export function useUsage(): UsageLedger {
  return useSyncExternalStore(subscribe, snapshot, () => EMPTY_LEDGER);
}
