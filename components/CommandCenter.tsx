"use client";

import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import IdeaBox from "./IdeaBox";
import BottomTabs from "./BottomTabs";
import { IDEAS_KEY, IDEA_LIMITS, EFFORT_LABEL, type Idea } from "@/lib/ideas";
import { verifyIdeas } from "@/lib/idea-ai";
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
  // 📱 더보기: 예전 첫 화면(팀 목록·설정 바로가기)
  const moreView = searchParams.get("view") === "more";
  const unitParam = visibleUnits.find((u) => u.id === searchParams.get("unit"));
  // 첫 화면은 💡 아이디어 (다른 화면이 아니면 모두 아이디어)
  const ideasView = !boardView && !worksView && !moreView && !unitParam;
  const activeUnit = boardView || worksView || ideasView || moreView ? undefined : unitParam;
  // 다른 화면에서 넘긴 요청: 그 톡방이 열리면 한 번 자동으로 보내요 (🔍 검증 받기, 💡 기획에게 다듬기)
  const [pendingSend, setPendingSend] = useState<{ unitId: string; text: string } | null>(null);
  // 모바일에서 목록을 전체 화면으로 보여 줄 때는 "더보기"뿐이에요
  const roomOpen = !moreView;
  // 💡 아이디어 보관함
  const [ideas, setIdeas] = usePersistentState<Idea[]>(IDEAS_KEY, []);
  const [verifying, setVerifying] = useState<string[]>([]);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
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
      const href =
        id === "ideas" || id === "home"
          ? "/"
          : id === "ops" || id === "works" || id === "more"
            ? `/?view=${id}`
            : id.startsWith("work:")
              ? `/?view=works&work=${encodeURIComponent(id.slice(5))}`
              : `/?unit=${id}`;
      if (ideasView) {
        // 첫 화면(아이디어)에서 나갈 때만 기록을 쌓아요 (뒤로가기 → 아이디어)
        router.push(href, { scroll: false });
      } else {
        router.replace(href, { scroll: false });
      }
    },
    [ideasView, router],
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

  // 🔍 검증 톡방 AI로 카드 검증 (대화 기록에는 안 남아요)
  const runVerify = useCallback(
    (targets: Idea[]) => {
      if (!targets.length) return;
      const ids = targets.map((i) => i.id);
      setVerifying((prev) => [...new Set([...prev, ...ids])]);
      setVerifyError(null);
      verifyIdeas(settingsRef.current, targets, new AbortController().signal)
        .then((verdicts) =>
          setIdeas((prev) => prev.map((i) => (verdicts[i.id] ? { ...i, verdict: verdicts[i.id], updatedAt: Date.now() } : i))),
        )
        .catch((err: unknown) => setVerifyError(err instanceof Error ? err.message : "알 수 없는 오류"))
        .finally(() => setVerifying((prev) => prev.filter((id) => !ids.includes(id))));
    },
    [setIdeas],
  );

  const addIdeas = useCallback(
    (added: Idea[]) => {
      setIdeas((prev) => [...added, ...(Array.isArray(prev) ? prev : [])].slice(0, IDEA_LIMITS.keep));
      runVerify(added);
    },
    [setIdeas, runVerify],
  );

  const ideaList = Array.isArray(ideas) ? ideas : [];

  const list = (
    <UnitList
      units={visibleUnits}
      activeId={boardView ? "ops" : worksView ? "works" : ideasView ? "ideas" : (activeUnit?.id ?? null)}
      newIdeas={ideaList.filter((i) => i.status === "new").length}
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
    <div className="soft-bg flex h-[100dvh] w-full flex-col overflow-hidden bg-void">
      <div className="flex min-h-0 w-full flex-1">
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
        {ideasView || moreView ? (
          <IdeaBox
            ideas={ideaList}
            defaultRepo={settings.githubRepo}
            settings={settings}
            onInterests={(list) => setSettings((prev) => ({ ...prev, interests: list }))}
            onAddIdeas={addIdeas}
            onChange={(fn) => setIdeas((prev) => fn(Array.isArray(prev) ? prev : []))}
            verifying={verifying}
            verifyError={verifyError}
            onVerify={(ids) => runVerify(ideaList.filter((i) => ids.includes(i.id)))}
            onDiscuss={(idea) => {
              setPendingSend({
                unitId: "chief",
                text: [
                  `💡 보관함의 이 아이디어를 같이 다듬어 주세요. ${idea.origin === "memo" ? "제 메모라 근거가 없어요. 웹 검색으로 실제로 필요한 사람이 있는지 근거를 찾아 주세요." : "더 작게 시작할 방법과 첫 버전 범위를 알려 주세요."}`,
                  "",
                  `제목: ${idea.title}`,
                  idea.pain && `불편: ${idea.pain}`,
                  idea.summary && idea.summary !== idea.title && `내용: ${idea.summary}`,
                  `연결: ${idea.workName ?? "새 작업물"} / 난이도 ${EFFORT_LABEL[idea.effort]}`,
                  idea.verdict && `🔍 검증 의견: ${idea.verdict.text}`,
                ]
                  .filter((x): x is string => typeof x === "string")
                  .join("\n"),
              });
              openUnit("chief");
            }}
            onOpenWork={(workId) => openUnit(`work:${workId}`)}
            onOpenDrawer={() => setDrawerOpen(true)}
          />
        ) : worksView ? (
          <BuilderConsole
            key={searchParams.get("work") ?? "list"}
            settings={settings}
            initialWorkId={searchParams.get("work")}
            onOpenDrawer={() => setDrawerOpen(true)}
          />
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
                    setPendingSend({ unitId: "redteam", text });
                    openUnit("redteam");
                  }
                : undefined
            }
            autoSend={pendingSend?.unitId === activeUnit.id ? pendingSend.text : null}
            onAutoSent={() => setPendingSend(null)}
            onIdeas={activeUnit.id === "chief" ? addIdeas : undefined}
          />
        ) : null}
      </main>
      </div>

      {/* 📱 아래 탭: 아이디어 · 기획 · 작업물 · 더보기 (PC는 왼쪽 목록을 써요) */}
      <BottomTabs
        active={ideasView ? "ideas" : worksView ? "works" : moreView ? "more" : activeUnit?.id === "chief" ? "chief" : null}
        newIdeas={ideaList.filter((i) => i.status === "new").length}
        onSelect={openUnit}
      />

      {briefOpen && <BriefModal onClose={() => setBriefOpen(false)} />}

      {costOpen && <CostModal units={units} onClose={() => setCostOpen(false)} />}

      {feedbackOpen && (
        <FeedbackModal
          memos={feedback}
          where={ideasView ? "아이디어 보관함" : moreView ? "더보기" : worksView ? "빌더 콘솔" : boardView ? "프로젝트 보드" : activeUnit ? `${activeUnit.name} 톡방` : "팀 목록"}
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
