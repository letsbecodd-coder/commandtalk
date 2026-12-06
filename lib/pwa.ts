"use client";

/** 안드로이드·PC 크롬/엣지의 설치 이벤트 (iOS 사파리에는 없어요) */
export interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

export function captureInstallPrompt(e: Event) {
  e.preventDefault();
  deferred = e as InstallPromptEvent;
  notify();
}

export function clearInstallPrompt() {
  deferred = null;
  notify();
}

export function getInstallPrompt() {
  return deferred;
}

export function subscribeInstallPrompt(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function isIOS(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}
