"use client";

import { use, useCallback, useEffect, useMemo, useState } from "react";
import { browser } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";
import UnitList from "./UnitList";
import ChatRoom from "./ChatRoom";
import SettingsModal from "./SettingsModal";
import OperationBoard from "./OperationBoard";
import BuilderConsole from "./BuilderConsole";
import FeedbackModal from "./FeedbackModal";
import CostModal from "./CostModal";
import BriefModal from "./BriefModal";
import { BRIEF_KEY, type Brief } from "@/lib/memory";
import type { FeedbackMemo } from "@/lib/feedback";
import { useOperations } from "@/lib/use-operations";
import { useWakeLock } from "@/lib/use-wake-lock";
import { useSync } from "@/lib/use-sync";
import { UNITS } from "@/lib/units";
import { DEFAULT_SETTINGS, STORAGE_KEYS, usePersistentState } from "@/lib/storage";
import { applyTheme, DEFAULT_THEME, isThemeId, type ThemeId } from "@/lib/theme";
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
  // 기획실장이 신설한 팀 (이 브라우저에 저장)
  const [customUnits, setCustomUnits] = usePersistentState<Unit[]>(STORAGE_KEYS.customUnits, []);
  const [storedTheme, setTheme] = usePersistentState<ThemeId>(STORAGE_KEYS.theme, DEFAULT_THEME);
  const theme = isThemeId(storedTheme) ? storedTheme : DEFAULT_THEME;
  useEffect(() => applyTheme(theme), [theme]);

  const units = useMemo(() => [...UNITS, ...customUnits], [customUnits]);
  // 옛날 팀 모드가 꺼져 있으면 기획·개발·검증 3개만
  const showLegacy = Boolean(settings.showLegacy);
  const visibleUnits = useMemo(() => (showLegacy ? units : units.filter((u) => !u.legacy && !u.custom)), [units, showLegacy]);
  const boardView = showLegacy && searchParams.get("view") === "ops";
  const worksView = searchParams.get("view") === "works";
  const activeUnit = boardView || worksView ? undefined : visibleUnits.find((u) => u.id === searchParams.get("unit"));
  // 🔍 검증 받기: 검증 톡방이 열리면 한 번 자동으로 보낼 내용
  const [pendingVerify, setPendingVerify] = useState<string | null>(null);
  const roomOpen = Boolean(activeUnit) || boardView || worksView;
  const ops = useOperations(settings, units);
  // 프로젝트 진행 중에는 화면이 꺼지지 않게 (꺼지면 브라우저가 멈춰요)
  useWakeLock(Boolean(ops.runningId));

  const [settingsOpen, setSettingsOpen] = useState(false);
  // 불편 메모함 (AI 호출 없음)
  const [feedback, setFeedback] = usePersistentState<FeedbackMemo[]>(STORAGE_KEYS.feedback, []);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [costOpen, setCostOpen] = useState(false);
  const [briefOpen, setBriefOpen] = useState(false);
  // 읽기 전용 (쓰기는 BriefModal) — 저장되면 신호를 받아 다시 읽어요
  const [brief] = usePersistentState<Brief>(BRIEF_KEY, { text: "", updatedAt: 0 });
  // 서버 동기화 (잠금 + Supabase 설정이 있을 때만 켜져요)
  const sync = useSync();
  // 모바일 채팅 화면에서 ☰로 여는 팀 목록 드로어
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
      const href = id === "ops" || id === "works" ? `/?view=${id}` : `/?unit=${id}`;
      if (roomOpen) {
        // 방끼리 이동할 때는 기록을 쌓지 않아요 (뒤로가기 → 목록)
        router.replace(href, { scroll: false });
      } else {
        router.push(href, { scroll: false });
      }
    },
    [roomOpen, router],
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
      units={visibleUnits}
      activeId={boardView ? "ops" : worksView ? "works" : (activeUnit?.id ?? null)}
      runningOps={ops.runningId ? 1 : 0}
      histories={histories}
      settings={settings}
      onSelect={openUnit}
      onOpenSettings={() => {
        setDrawerOpen(false);
        setSettingsOpen(true);
      }}
      onOpenFeedback={() => {
        setDrawerOpen(false);
        setFeedbackOpen(true);
      }}
      openFeedback={feedback.filter((m) => !m.done).length}
      onOpenCost={() => {
        setDrawerOpen(false);
        setCostOpen(true);
      }}
      onOpenBrief={() => {
        setDrawerOpen(false);
        setBriefOpen(true);
      }}
      briefFilled={Boolean(brief.text?.trim())}
    />
  );

  return (
    <div className="soft-bg flex h-[100dvh] w-full overflow-hidden bg-void">
      {/* 목록: 모바일 첫 화면은 전체 화면 목록, 방이 열리면 드로어로. PC는 항상 왼쪽에 */}
      {roomOpen ? (
        <>
          <div
            onClick={() => setDrawerOpen(false)}
            className={`fixed inset-0 z-30 bg-shade backdrop-blur-[2px] transition-opacity duration-300 md:hidden ${
              drawerOpen ? "opacity-100" : "pointer-events-none opacity-0"
            }`}
            aria-hidden="true"
          />
          <aside
            className={`fixed inset-y-0 left-0 z-40 flex w-[85vw] max-w-sm flex-col overflow-hidden rounded-r-3xl border-r border-line shadow-puffy transition-transform duration-300 ease-[cubic-bezier(0.34,1.3,0.64,1)] md:rounded-none md:static md:z-auto md:w-80 md:max-w-none md:translate-x-0 md:shadow-none md:transition-none lg:w-96 ${
              drawerOpen ? "translate-x-0" : "-translate-x-full"
            }`}
            aria-label="팀 목록"
          >
            {list}
          </aside>
        </>
      ) : (
        <aside className="flex w-full shrink-0 flex-col border-line md:w-80 md:border-r lg:w-96">{list}</aside>
      )}

      {/* 채팅: 모바일에서는 방이 열렸을 때만 표시 */}
      <main className={`${roomOpen ? "flex" : "hidden md:flex"} min-w-0 flex-1 flex-col`}>
        {worksView ? (
          <BuilderConsole settings={settings} onOpenDrawer={() => setDrawerOpen(true)} />
        ) : boardView ? (
          <OperationBoard
            units={units}
            settings={settings}
            operations={ops.operations}
            runningId={ops.runningId}
            boardStatus={ops.boardStatus}
            boardConfigured={ops.boardConfigured}
            onStart={ops.start}
            onStop={ops.stop}
            onRemove={ops.remove}
            onRefresh={ops.refresh}
            onOpenDrawer={() => setDrawerOpen(true)}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        ) : activeUnit ? (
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
            onVerify={
              activeUnit.id === "chief" || activeUnit.id === "engineer"
                ? (text) => {
                    setPendingVerify(text);
                    openUnit("redteam");
                  }
                : undefined
            }
            autoSend={activeUnit.id === "redteam" ? pendingVerify : null}
            onAutoSent={() => setPendingVerify(null)}
          />
        ) : (
          <EmptyState />
        )}
      </main>

      {briefOpen && <BriefModal onClose={() => setBriefOpen(false)} />}

      {costOpen && <CostModal units={units} onClose={() => setCostOpen(false)} />}

      {feedbackOpen && (
        <FeedbackModal
          memos={feedback}
          where={worksView ? "빌더 콘솔" : boardView ? "프로젝트 보드" : activeUnit ? `${activeUnit.name} 톡방` : "팀 목록"}
          onChange={setFeedback}
          onClose={() => setFeedbackOpen(false)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          units={units}
          onDissolve={dissolveUnit}
          theme={theme}
          onThemeChange={setTheme}
          syncStatus={sync.status}
          onSyncNow={sync.syncNow}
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
      <span className="flex h-20 w-20 animate-bounce items-center justify-center rounded-[2rem] bg-panel text-4xl shadow-puffy [animation-duration:2.4s]">
        💬
      </span>
      <p className="mt-2 text-base font-bold">무엇부터 할까요?</p>
      <p className="text-sm text-ink-dim">💡 기획에게 아이디어를 묻고, 🛠️ 개발에게 맡기고, 🔍 검증에게 점검받아요.</p>
    </div>
  );
}
