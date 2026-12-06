"use client";

import { useSyncExternalStore } from "react";
import { EMPTY_LEDGER, readCombinedLedger, USAGE_EVENT, USAGE_KEY, USAGE_REMOTE_KEY, type UsageLedger } from "./usage";

let cachedRaw: string | null | undefined;
let cached: UsageLedger = EMPTY_LEDGER;

function snapshot(): UsageLedger {
  const raw = `${window.localStorage.getItem(USAGE_KEY)}|${window.localStorage.getItem(USAGE_REMOTE_KEY)}`;
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cached = readCombinedLedger();
  }
  return cached;
}

function subscribe(onChange: () => void) {
  const onStorage = (e: StorageEvent) => (e.key === USAGE_KEY || e.key === USAGE_REMOTE_KEY) && onChange();
  window.addEventListener(USAGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(USAGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** 비용 장부를 실시간으로 (다른 탭·동기화된 다른 기기 비용도 합쳐서) */
export function useUsage(): UsageLedger {
  return useSyncExternalStore(subscribe, snapshot, () => EMPTY_LEDGER);
}
