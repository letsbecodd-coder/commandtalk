"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { GitPullRequest, Menu, Search, Trash2 } from "lucide-react";
import MessageBubble from "./MessageBubble";
import ChatInput from "./ChatInput";
import AssetDashboard from "./AssetDashboard";
import PerformanceBoard from "./PerformanceBoard";
import PrApprovalCard from "./PrApprovalCard";
import ProjectBar from "./ProjectBar";
import UnitCreationCard from "./UnitCreationCard";
import { buildRosterContext, parseUnitProposal } from "@/lib/custom-units";
import { estimateCostUsd, getModel, PROVIDER_LABEL, resolveModelId } from "@/lib/models";
import { hasCitations, searchWeb, streamChat } from "@/lib/chat-client";
import { LIMITS, type ChatStreamEvent } from "@/lib/chat-protocol";
import { buildSearchContext, type SearchSource } from "@/lib/search-protocol";
import { DEFAULT_ASSETS, STORAGE_KEYS, readJSON } from "@/lib/storage";
import { formatWon } from "@/lib/format";
import { buildPerformanceContext } from "@/lib/performance";
import { parsePrProposal, toHistoryText } from "@/lib/pr-protocol";
import { buildProjectContext, projectOf, type RepoProject } from "@/lib/repo-protocol";
import { listRepo, readRepo } from "@/lib/repo-client";
import type { AssetState, ChatMessage, PerformanceItem, Settings, Unit } from "@/lib/types";

function systemMessage(content: string): ChatMessage {
  return { id: crypto.randomUUID(), role: "system", content, createdAt: Date.now() };
}

/** 방별 추가 맥락: 재무관은 잔고, 분석관은 성과 보드, 공병대는 대상 저장소, 참모장은 현재 편제 */
function buildContext(unit: Unit, settings: Settings, units: Unit[]): string | undefined {
  if (unit.id === "chief") return buildRosterContext(units);
  if (unit.panel === "performance") {
    return buildPerformanceContext(readJSON<PerformanceItem[]>(STORAGE_KEYS.performance, []));
  }
  if (unit.tools.includes("github")) {
    return settings.githubRepo
      ? `[PR 대상 저장소] ${settings.githubRepo}`
      : "[PR 대상 저장소] 아직 설정되지 않음. PR 형식으로 제안은 하되, 지휘관에게 설정에서 저장소를 입력하라고 안내하세요.";
  }
  if (unit.panel !== "assets") return undefined;
  const assets = readJSON<AssetState>(STORAGE_KEYS.assets, DEFAULT_ASSETS);
  const total = assets.accounts.reduce((s, a) => s + a.balance, 0);
  const pct = assets.target > 0 ? ((total / assets.target) * 100).toFixed(1) : "0";
  const lines = assets.accounts.map((a) => `- ${a.name}: ${formatWon(a.balance)}`);
  return [
    "[지휘관이 입력한 현재 잔고]",
    `목표: ${formatWon(assets.target)}`,
    ...lines,
    `합계: ${formatWon(total)} (달성률 ${pct}%)`,
  ].join("\n");
}

interface Props {
  unit: Unit;
  /** 전체 편제 (기본 + 창설 부대) */
  units: Unit[];
  messages: ChatMessage[];
  settings: Settings;
  /** 모바일: 부대 목록 드로어 열기 */
  onOpenDrawer: () => void;
  onSend: (message: ChatMessage) => void;
  onUpdate: (messageId: string, patch: (m: ChatMessage) => ChatMessage) => void;
  onClear: () => void;
  onCreateUnit: (unit: Unit) => void;
  onOpenUnit: (unitId: string) => void;
}

export default function ChatRoom({
  unit,
  units,
  messages,
  settings,
  onOpenDrawer,
  onSend,
  onUpdate,
  onClear,
  onCreateUnit,
  onOpenUnit,
}: Props) {
  const model = getModel(resolveModelId(unit, settings));
  const hasKey = model ? Boolean(settings.keys[model.provider]) : false;
  const bottomRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [streaming, setStreaming] = useState<{
    text: string;
    startedAt: number;
    status?: string;
  } | null>(null);
  const canSearch = unit.tools.includes("search");
  const [searchOn, setSearchOn] = useState(canSearch);

  // 공병대: 저장소의 프로젝트 목록과 작업 대상
  const canGithub = unit.tools.includes("github");
  const repo = settings.githubRepo;
  const ghToken = settings.keys.github;
  const repoReady = canGithub && Boolean(repo && ghToken);
  const [projects, setProjects] = useState<RepoProject[]>([]);
  const [defaultBranch, setDefaultBranch] = useState("main");
  const [selectedProject, setSelectedProject] = useState("");
  const [projectsLoading, setProjectsLoading] = useState(repoReady);
  const [projectsError, setProjectsError] = useState<string | null>(null);

  const loadProjects = useCallback(
    (signal?: AbortSignal) =>
      listRepo(repo, ghToken, signal).then(
        (res) => {
          setProjects(res.projects);
          setDefaultBranch(res.defaultBranch);
          setProjectsError(null);
          setProjectsLoading(false);
        },
        (err: unknown) => {
          if (signal?.aborted) return;
          setProjectsError(err instanceof Error ? err.message : "목록을 불러오지 못했어요.");
          setProjectsLoading(false);
        },
      ),
    [repo, ghToken],
  );

  // 방을 열 때 한 번 저장소의 프로젝트 목록을 불러와요
  useEffect(() => {
    if (!repoReady) return;
    const controller = new AbortController();
    loadProjects(controller.signal);
    return () => controller.abort();
  }, [repoReady, loadProjects]);

  function refreshProjects(select?: string) {
    setProjectsLoading(true);
    void loadProjects().then(() => {
      if (select !== undefined) setSelectedProject(select);
    });
  }

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length, streaming?.text]);

  // 방을 떠나면 진행 중인 응답을 중단 (받은 부분까지는 저장돼요)
  useEffect(() => () => abortRef.current?.abort(), []);

  async function handleSend(text: string) {
    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: text,
      createdAt: Date.now(),
    };
    onSend(userMessage);

    if (!model) return;
    const apiKey = settings.keys[model.provider];
    if (!apiKey) {
      onSend(systemMessage(`🔑 ${PROVIDER_LABEL[model.provider]} API 키가 없어요. ⚙️ 설정에서 입력하세요.`));
      return;
    }

    const history = [...messages, userMessage]
      .filter((m) => m.role !== "system")
      .slice(-LIMITS.historyMessages)
      .map((m) => ({
        role: m.role as "user" | "assistant",
        // 공병대의 지난 코드 본문은 빼요 (현재 코드는 저장소에서 따로 읽어요)
        content: canGithub && m.role === "assistant" ? toHistoryText(m.content) : m.content,
      }));

    const controller = new AbortController();
    abortRef.current = controller;
    const startedAt = Date.now();

    // 1) 검색 부대: 먼저 웹을 검색해서 근거 자료를 모아요
    let sources: SearchSource[] | undefined;
    let searchContext: string | undefined;
    if (canSearch && searchOn) {
      const searchKey = settings.keys.search;
      if (!searchKey) {
        onSend(systemMessage("🔍 검색 API 키가 없어 검색 없이 답변해요. ⚙️ 설정에서 입력하세요."));
      } else {
        setStreaming({ text: "", startedAt, status: `🔍 검색 중: ${text.slice(0, 40)}` });
        try {
          const result = await searchWeb({ query: text }, searchKey, controller.signal);
          if (result.sources.length) {
            sources = result.sources;
            searchContext = buildSearchContext(result);
          } else {
            onSend(systemMessage("🔍 검색 결과가 없어 검색 없이 답변해요."));
          }
        } catch (err) {
          if (controller.signal.aborted) {
            if (abortRef.current === controller) abortRef.current = null;
            setStreaming(null);
            onSend(systemMessage("⏹ 응답을 중단했어요."));
            return;
          }
          onSend(systemMessage(`⚠️ 검색 실패: ${err instanceof Error ? err.message : "알 수 없는 오류"} — 검색 없이 답변해요.`));
        }
      }
    }

    // 1-b) 공병대: 작업 대상 프로젝트의 현재 코드를 저장소에서 읽어요
    let projectContext: string | undefined;
    let prTarget: { branch: string; number: number } | undefined;
    const project = projects.find((p) => p.path === selectedProject);
    if (canGithub && project && repoReady) {
      setStreaming({ text: "", startedAt, status: `📂 저장소에서 ${project.path} 코드 읽는 중…` });
      try {
        const ref = project.openPr?.branch ?? defaultBranch;
        const read = await readRepo(repo, project.path, ref, ghToken, controller.signal);
        projectContext = buildProjectContext(project, read);
        if (project.openPr) prTarget = { branch: project.openPr.branch, number: project.openPr.number };
      } catch (err) {
        if (controller.signal.aborted) {
          if (abortRef.current === controller) abortRef.current = null;
          setStreaming(null);
          onSend(systemMessage("⏹ 응답을 중단했어요."));
          return;
        }
        onSend(systemMessage(`⚠️ 저장소 코드 읽기 실패: ${err instanceof Error ? err.message : "알 수 없는 오류"}`));
      }
    }

    // 2) 모델 응답 스트리밍
    setStreaming({ text: "", startedAt });
    const context =
      [buildContext(unit, settings, units), searchContext, projectContext].filter(Boolean).join("\n\n") || undefined;

    let reply = "";
    let usage: Extract<ChatStreamEvent, { type: "usage" }> | null = null;
    const notices: string[] = [];
    let error: string | null = null;

    try {
      const events = streamChat(
        {
          unitId: unit.id,
          modelId: model.id,
          messages: history,
          context,
          // 창설 부대는 서버에 설정이 없으니 지침을 함께 보내요
          ...(unit.custom ? { customUnit: { systemPrompt: unit.systemPrompt, tier: unit.defaultTier } } : {}),
        },
        apiKey,
        controller.signal,
      );
      for await (const event of events) {
        if (event.type === "text") {
          reply += event.text;
          setStreaming({ text: reply, startedAt });
        } else if (event.type === "usage") usage = event;
        else if (event.type === "notice") notices.push(event.text);
        else if (event.type === "error") error = event.message;
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        error = err instanceof Error ? err.message : "알 수 없는 오류가 발생했어요.";
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setStreaming(null);
    }

    const stopped = controller.signal.aborted;
    const sourceMeta = {
      sources,
      sourcesMissing: unit.requiresSources && !stopped ? !hasCitations(reply) : undefined,
      // 공병대가 PR 형식으로 답하면 승인 대기 카드를 띄워요
      pr: canGithub && !stopped && parsePrProposal(reply) ? ({ status: "pending" } as const) : undefined,
      prTarget: canGithub && !stopped && parsePrProposal(reply) ? prTarget : undefined,
      // 참모장이 부대 설계안을 내면 창설 승인 카드를 띄워요
      unitProposal:
        unit.id === "chief" && !stopped && parseUnitProposal(reply) ? ({ status: "pending" } as const) : undefined,
    };
    if (reply) {
      onSend({
        id: crypto.randomUUID(),
        role: "assistant",
        content: reply,
        createdAt: startedAt,
        meta: usage
          ? {
              modelId: usage.model,
              inputTokens: usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens,
              outputTokens: usage.outputTokens,
              costUsd: estimateCostUsd(usage.model, usage),
              stopped,
              ...sourceMeta,
            }
          : { modelId: model.id, inputTokens: 0, outputTokens: 0, costUsd: null, stopped, ...sourceMeta },
      });
    }
    for (const notice of notices) onSend(systemMessage(`ℹ️ ${notice}`));
    if (stopped) onSend(systemMessage("⏹ 응답을 중단했어요."));
    if (error) onSend(systemMessage(`⚠️ ${error}`));
  }

  function handleClear() {
    if (window.confirm(`${unit.callsign} 대화 기록을 모두 삭제할까요?`)) {
      onClear();
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex shrink-0 items-center gap-2.5 rounded-b-3xl bg-panel/85 px-3 pb-3 pt-[max(1rem,env(safe-area-inset-top))] shadow-[0_8px_24px_-16px_var(--color-shade)] backdrop-blur-xl md:px-4">
        <button
          type="button"
          onClick={onOpenDrawer}
          className="-ml-1 rounded-full p-2 text-ink-dim hover:bg-panel-2 hover:text-ink md:hidden"
          aria-label="부대 목록 열기"
        >
          <Menu className="h-5 w-5" />
        </button>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[0.9rem] bg-panel-2 text-xl shadow-soft">{unit.emoji}</span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-extrabold">
            <span className="mr-1 text-signal">#{unit.number}</span>
            {unit.name}
          </h2>
          <p className="flex flex-wrap items-center gap-x-2 text-[10px] font-semibold text-ink-faint">
            <span>
              {model ? `${PROVIDER_LABEL[model.provider]} · ${model.label}` : "모델 미지정"}
            </span>
            {!hasKey && <span className="text-amber">● 키 없음</span>}
            {unit.tools.includes("search") && (
              <span className="inline-flex items-center gap-0.5">
                <Search className="h-3 w-3" /> 검색
              </span>
            )}
            {unit.tools.includes("github") && (
              <span className="inline-flex items-center gap-0.5">
                <GitPullRequest className="h-3 w-3" /> GitHub
              </span>
            )}
            {unit.requiresSources && <span>출처 필수</span>}
          </p>
        </div>
        <button
          type="button"
          onClick={handleClear}
          disabled={messages.length === 0}
          className="rounded-full p-2.5 text-ink-faint hover:bg-alert/10 hover:text-alert disabled:pointer-events-none disabled:opacity-30"
          aria-label="대화 기록 삭제"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </header>

      {canGithub && (
        <ProjectBar
          repo={repoReady ? repo : ""}
          projects={projects}
          selected={selectedProject}
          loading={projectsLoading}
          error={projectsError}
          onSelect={setSelectedProject}
          onRefresh={() => refreshProjects()}
        />
      )}

      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto">
        {unit.panel === "assets" && <AssetDashboard />}
        {unit.panel === "performance" && <PerformanceBoard />}

        <div className="mx-auto flex max-w-3xl flex-col gap-3 px-3 py-4 md:px-6">
          {unit.financeDisclaimer && (
            <p className="self-center rounded-full bg-amber/15 px-3.5 py-1.5 text-[11px] font-semibold text-amber">
              투자·자산 관련 답변은 참고용이에요. 최종 결정은 지휘관이 합니다.
            </p>
          )}
          {messages.length === 0 && !streaming ? (
            <p className="animate-pop mx-auto my-8 max-w-xs rounded-3xl bg-panel/70 px-5 py-6 text-center text-sm text-ink-dim shadow-soft">
              <span className="mb-2 block text-4xl">{unit.emoji}</span>
              {unit.role}
              <br />
              <span className="mt-2 block text-xs text-ink-faint">첫 명령을 보내 보세요 👋</span>
            </p>
          ) : (
            messages.map((m) => (
              <div key={m.id} className="flex flex-col gap-2">
                <MessageBubble message={m} unit={unit} />
                {m.meta?.pr && (
                  <PrApprovalCard
                    message={m}
                    repo={settings.githubRepo}
                    token={settings.keys.github}
                    onUpdate={(pr) =>
                      onUpdate(m.id, (prev) => ({
                        ...prev,
                        meta: prev.meta ? { ...prev.meta, pr } : prev.meta,
                      }))
                    }
                    onCreated={(firstPath) => refreshProjects(projectOf(firstPath) ?? "")}
                  />
                )}
                {m.meta?.unitProposal && (
                  <UnitCreationCard
                    message={m}
                    units={units}
                    onCreate={(newUnit) => {
                      onCreateUnit(newUnit);
                      onUpdate(m.id, (prev) => ({
                        ...prev,
                        meta: prev.meta
                          ? { ...prev.meta, unitProposal: { status: "created", unitId: newUnit.id } }
                          : prev.meta,
                      }));
                    }}
                    onDismiss={() =>
                      onUpdate(m.id, (prev) => ({
                        ...prev,
                        meta: prev.meta ? { ...prev.meta, unitProposal: { status: "dismissed" } } : prev.meta,
                      }))
                    }
                    onOpen={onOpenUnit}
                  />
                )}
              </div>
            ))
          )}
          {streaming && (
            <MessageBubble
              unit={unit}
              streaming
              message={{
                id: "streaming",
                role: "assistant",
                content: streaming.text,
                createdAt: streaming.startedAt,
              }}
              statusText={streaming.status}
            />
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      <ChatInput
        placeholder={`${unit.callsign}에 명령 하달…`}
        onSend={handleSend}
        busy={streaming !== null}
        onStop={() => abortRef.current?.abort()}
        searchToggle={canSearch ? { on: searchOn, onToggle: () => setSearchOn((v) => !v) } : undefined}
        quickActions={unit.quickActions}
      />
    </div>
  );
}
