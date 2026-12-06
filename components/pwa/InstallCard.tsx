"use client";

import { useSyncExternalStore } from "react";
import { Smartphone } from "lucide-react";
import { clearInstallPrompt, getInstallPrompt, isIOS, isStandalone, subscribeInstallPrompt } from "@/lib/pwa";

/** 설정 모달의 "앱으로 설치" 안내 */
export default function InstallCard() {
  const prompt = useSyncExternalStore(subscribeInstallPrompt, getInstallPrompt, () => null);

  let body;
  if (isStandalone()) {
    body = <p className="text-xs text-signal">✓ 앱으로 실행 중이에요.</p>;
  } else if (prompt) {
    body = (
      <button
        type="button"
        onClick={async () => {
          await prompt.prompt();
          await prompt.userChoice.catch(() => null);
          clearInstallPrompt();
        }}
        className="rounded-full bg-signal px-4 py-2 text-xs font-bold text-on-signal shadow-soft"
      >
        홈 화면에 설치하기
      </button>
    );
  } else if (isIOS()) {
    body = (
      <p className="text-xs leading-relaxed text-ink-dim">
        사파리 아래쪽 <b>공유 버튼(□↑)</b> → <b>홈 화면에 추가</b>를 누르면 앱처럼 쓸 수 있어요.
      </p>
    );
  } else {
    body = (
      <p className="text-xs leading-relaxed text-ink-dim">
        크롬·엣지 주소창 오른쪽의 <b>설치 아이콘</b>이나 메뉴의 <b>앱 설치 / 홈 화면에 추가</b>를 눌러 주세요. (https
        주소에서만 설치돼요)
      </p>
    );
  }

  return (
    <section className="mt-6">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <Smartphone className="h-4 w-4 text-signal" /> 앱으로 설치
      </h3>
      <div className="mt-2 rounded-2xl bg-void/50 px-3 py-3">{body}</div>
    </section>
  );
}
