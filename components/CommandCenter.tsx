"use client";

import { use, useCallback, useRef, useState } from "react";
import { browser } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";
import { Radar } from "lucide-react";
import UnitList from "./UnitList";
import ChatRoom from "./ChatRoom";
import SettingsModal from "./SettingsModal";
import { getUnit } from "@/lib/units";
import {
  DEFAULT_SETTINGS,
  STORAGE_KEYS,
  usePersistentState,
} from "@/lib/storage";
import type { ChatMessage, Settings } from "@/lib/types";

export default function CommandCenter() {
  // 설정·대화 기록을 localStorage에서 읽으므로 브라우저에서만 렌더링해요.
  use(browser("API 키와 대화 기록은 브라우저 localStorage에 저장됩니다."));

  const router = useRouter();
  const searchParams = useSearchParams();
  const activeUnit = getUnit(searchParams.get("unit"));

  const [settings, setSettings] = usePersistentState<Settings>(
    STORAGE_KEYS.settings,
    DEFAULT_SETTINGS,
  );
  const [histories, setHistories] = usePersistentState<
    Record<string, ChatMessage[]>
  >(STORAGE_KEYS.histories, {});
  const [settingsOpen, setSettingsOpen] = useState(false);

  // 이 세션에서 목록 → 방으로 push 했는지: 뒤로가기 버튼이 router.back()을 써도 되는지 판단
  const pushedFromList = useRef(false);

  const openUnit = useCallback(
    (id: string) => {
      if (activeUnit) {
        // PC에서 방끼리 이동할 때는 기록을 쌓지 않아요
        router.replace(`/?unit=${id}`, { scroll: false });
      } else {
        pushedFromList.current = true;
        router.push(`/?unit=${id}`, { scroll: false });
      }
    },
    [activeUnit, router],
  );

  const closeUnit = useCallback(() => {
    if (pushedFromList.current) {
      pushedFromList.current = false;
      router.back();
    } else {
      router.replace("/", { scroll: false });
    }
  }, [router]);

  const appendMessage = useCallback(
    (unitId: string, message: ChatMessage) => {
      setHistories((prev) => ({
        ...prev,
        [unitId]: [...(prev[unitId] ?? []), message],
      }));
    },
    [setHistories],
  );

  const updateMessage = useCallback(
    (unitId: string, messageId: string, patch: (m: ChatMessage) => ChatMessage) => {
      setHistories((prev) => ({
        ...prev,
        [unitId]: (prev[unitId] ?? []).map((m) => (m.id === messageId ? patch(m) : m)),
      }));
    },
    [setHistories],
  );

  const clearHistory = useCallback(
    (unitId: string) => {
      setHistories((prev) => {
        const next = { ...prev };
        delete next[unitId];
        return next;
      });
    },
    [setHistories],
  );

  return (
    <div className="tactical-grid flex h-dvh w-full overflow-hidden bg-void">
      {/* 목록: 모바일에서는 방이 열리면 숨김, PC에서는 항상 표시 */}
      <aside
        className={`${
          activeUnit ? "hidden md:flex" : "flex"
        } w-full shrink-0 flex-col border-line md:w-80 md:border-r lg:w-96`}
      >
        <UnitList
          activeId={activeUnit?.id ?? null}
          histories={histories}
          settings={settings}
          onSelect={openUnit}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      </aside>

      {/* 채팅: 모바일에서는 방이 열렸을 때만 표시 */}
      <main
        className={`${activeUnit ? "flex" : "hidden md:flex"} min-w-0 flex-1 flex-col`}
      >
        {activeUnit ? (
          <ChatRoom
            key={activeUnit.id}
            unit={activeUnit}
            messages={histories[activeUnit.id] ?? []}
            settings={settings}
            onBack={closeUnit}
            onSend={(m) => appendMessage(activeUnit.id, m)}
            onUpdate={(id, patch) => updateMessage(activeUnit.id, id, patch)}
            onClear={() => clearHistory(activeUnit.id)}
          />
        ) : (
          <EmptyState />
        )}
      </main>

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onSave={(next) => {
            setSettings(next);
            setSettingsOpen(false);
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
      <Radar className="h-10 w-10 text-signal-dim" strokeWidth={1.5} />
      <p className="font-mono text-xs tracking-[0.3em] text-ink-faint">
        STANDBY
      </p>
      <p className="text-sm text-ink-dim">
        좌측에서 지휘할 부대를 선택하세요.
      </p>
    </div>
  );
}
