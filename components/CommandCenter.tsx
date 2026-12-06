"use client";

import { use, useCallback, useEffect, useMemo, useState } from "react";
import { browser } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";
import { Radar } from "lucide-react";
import UnitList from "./UnitList";
import ChatRoom from "./ChatRoom";
import SettingsModal from "./SettingsModal";
import { UNITS } from "@/lib/units";
import { DEFAULT_SETTINGS, STORAGE_KEYS, usePersistentState } from "@/lib/storage";
import type { ChatMessage, Settings, Unit } from "@/lib/types";

export default function CommandCenter() {
  // 설정·대화 기록을 localStorage에서 읽으므로 브라우저에서만 렌더링해요.
  use(browser("API 키와 대화 기록은 브라우저 localStorage에 저장됩니다."));

  const router = useRouter();
  const searchParams = useSearchParams();

  const [settings, setSettings] = usePersistentState<Settings>(STORAGE_KEYS.settings, DEFAULT_SETTINGS);
  const [histories, setHistories] = usePersistentState<Record<string, ChatMessage[]>>(
    STORAGE_KEYS.histories,
    {},
  );
  // 참모장이 창설한 부대 (이 브라우저에 저장)
  const [customUnits, setCustomUnits] = usePersistentState<Unit[]>(STORAGE_KEYS.customUnits, []);
  const units = useMemo(() => [...UNITS, ...customUnits], [customUnits]);
  const activeUnit = units.find((u) => u.id === searchParams.get("unit"));

  const [settingsOpen, setSettingsOpen] = useState(false);
  // 모바일 채팅 화면에서 ☰로 여는 부대 목록 드로어
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawerOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  const openUnit = useCallback(
    (id: string) => {
      setDrawerOpen(false);
      if (activeUnit) {
        // 방끼리 이동할 때는 기록을 쌓지 않아요 (뒤로가기 → 목록)
        router.replace(`/?unit=${id}`, { scroll: false });
      } else {
        router.push(`/?unit=${id}`, { scroll: false });
      }
    },
    [activeUnit, router],
  );

  const appendMessage = useCallback(
    (unitId: string, message: ChatMessage) => {
      setHistories((prev) => ({ ...prev, [unitId]: [...(prev[unitId] ?? []), message] }));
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

  const createUnit = useCallback(
    (unit: Unit) => setCustomUnits((prev) => [...prev, unit]),
    [setCustomUnits],
  );

  const dissolveUnit = useCallback(
    (unitId: string) => {
      setCustomUnits((prev) => prev.filter((u) => u.id !== unitId));
      clearHistory(unitId);
      if (activeUnit?.id === unitId) router.replace("/", { scroll: false });
    },
    [setCustomUnits, clearHistory, activeUnit, router],
  );

  const list = (
    <UnitList
      units={units}
      activeId={activeUnit?.id ?? null}
      histories={histories}
      settings={settings}
      onSelect={openUnit}
      onOpenSettings={() => {
        setDrawerOpen(false);
        setSettingsOpen(true);
      }}
    />
  );

  return (
    <div className="tactical-grid flex h-[100dvh] w-full overflow-hidden bg-void">
      {/* 목록: 모바일 첫 화면은 전체 화면 목록, 방이 열리면 드로어로. PC는 항상 왼쪽에 */}
      {activeUnit ? (
        <>
          <div
            onClick={() => setDrawerOpen(false)}
            className={`fixed inset-0 z-30 bg-black/60 backdrop-blur-[1px] transition-opacity duration-300 md:hidden ${
              drawerOpen ? "opacity-100" : "pointer-events-none opacity-0"
            }`}
            aria-hidden="true"
          />
          <aside
            className={`fixed inset-y-0 left-0 z-40 flex w-[85vw] max-w-sm flex-col border-r border-line shadow-2xl transition-transform duration-300 ease-out md:static md:z-auto md:w-80 md:max-w-none md:translate-x-0 md:shadow-none md:transition-none lg:w-96 ${
              drawerOpen ? "translate-x-0" : "-translate-x-full"
            }`}
            aria-label="부대 목록"
          >
            {list}
          </aside>
        </>
      ) : (
        <aside className="flex w-full shrink-0 flex-col border-line md:w-80 md:border-r lg:w-96">{list}</aside>
      )}

      {/* 채팅: 모바일에서는 방이 열렸을 때만 표시 */}
      <main className={`${activeUnit ? "flex" : "hidden md:flex"} min-w-0 flex-1 flex-col`}>
        {activeUnit ? (
          <ChatRoom
            key={activeUnit.id}
            unit={activeUnit}
            units={units}
            messages={histories[activeUnit.id] ?? []}
            settings={settings}
            onOpenDrawer={() => setDrawerOpen(true)}
            onSend={(m) => appendMessage(activeUnit.id, m)}
            onUpdate={(id, patch) => updateMessage(activeUnit.id, id, patch)}
            onClear={() => clearHistory(activeUnit.id)}
            onCreateUnit={createUnit}
            onOpenUnit={openUnit}
          />
        ) : (
          <EmptyState />
        )}
      </main>

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          units={units}
          onDissolve={dissolveUnit}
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
      <p className="font-mono text-xs tracking-[0.3em] text-ink-faint">STANDBY</p>
      <p className="text-sm text-ink-dim">좌측에서 지휘할 부대를 선택하세요.</p>
    </div>
  );
}
