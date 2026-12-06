"use client";

import { useEffect } from "react";
import { captureInstallPrompt, clearInstallPrompt } from "@/lib/pwa";

/** 서비스 워커 등록 + 설치 이벤트 보관. 개발 서버에서는 캐시 혼란을 막으려고 등록하지 않아요. */
export default function PwaRegister() {
  useEffect(() => {
    window.addEventListener("beforeinstallprompt", captureInstallPrompt);
    window.addEventListener("appinstalled", clearInstallPrompt);
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => undefined);
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", captureInstallPrompt);
      window.removeEventListener("appinstalled", clearInstallPrompt);
    };
  }, []);
  return null;
}
