"use client";

import { hasCitations, searchWeb, streamChat } from "./chat-client";
import { LIMITS } from "./chat-protocol";
import { estimateCostUsd, getModel, PROVIDER_LABEL, resolveModelId } from "./models";
import {
  finalPrompt,
  isDeployable,
  OP_LIMITS,
  parsePlan,
  parseReview,
  planPrompt,
  reviewPrompt,
  taskPrompt,
  type OpAttempt,
  type Operation,
  type OpTask,
} from "./operations";
import { buildSearchContext } from "./search-protocol";
import { buildContext } from "./unit-context";
import type { Settings, Unit } from "./types";

class BudgetError extends Error {}

interface RunDeps {
  settings: Settings;
  units: Unit[];
  signal: AbortSignal;
  /** 화면 갱신용 (스트리밍 중에는 자주 불려요) */
  onUpdate: (op: Operation) => void;
  /** 단계가 끝날 때마다: 공유 보드 저장용 */
  onCheckpoint: (op: Operation) => void;
}

const message = (err: unknown) => (err instanceof Error ? err.message : "알 수 없는 오류");

/**
 * 프로젝트 한 건을 끝까지 수행해요. 모든 호출은 브라우저에서 /api/chat·/api/tools/search로 가요
 * (API 키는 지금처럼 요청 헤더로만 전달되고 서버에 남지 않아요).
 */
export async function runOperation(initial: Operation, deps: RunDeps): Promise<Operation> {
  const { settings, units, signal } = deps;
  const op: Operation = structuredClone(initial);
  const unitOf = (id: string) => units.find((u) => u.id === id);

  let lastEmit = 0;
  const emit = (force = false) => {
    op.updatedAt = Date.now();
    if (force || op.updatedAt - lastEmit > 150) {
      lastEmit = op.updatedAt;
      deps.onUpdate(structuredClone(op));
    }
  };
  const checkpoint = () => {
    emit(true);
    deps.onCheckpoint(structuredClone(op));
  };
  const log = (text: string) => op.log.push({ at: Date.now(), text });
  const take = () => {
    if (op.calls >= op.callLimit) throw new BudgetError();
    op.calls += 1;
  };
  const canSearch = (u: Unit) => u.tools.includes("search") && Boolean(settings.keys.search);
  const callsFor = (u: Unit) => 1 + (canSearch(u) ? 1 : 0);

  async function callModel(
    unit: Unit,
    text: string,
    context: string | undefined,
    onText?: (soFar: string) => void,
  ): Promise<string> {
    const model = getModel(resolveModelId(unit, settings));
    if (!model) throw new Error(`${unit.callsign}의 모델을 찾을 수 없어요.`);
    const apiKey = settings.keys[model.provider];
    if (!apiKey) throw new Error(`${PROVIDER_LABEL[model.provider]} API 키가 없어요 (${unit.callsign}).`);
    take();
    let out = "";
    let error: string | null = null;
    const events = streamChat(
      {
        unitId: unit.id,
        modelId: model.id,
        messages: [{ role: "user", content: text.slice(0, LIMITS.messageChars) }],
        context: context?.slice(0, LIMITS.contextChars),
        ...(unit.custom ? { customUnit: { systemPrompt: unit.systemPrompt, tier: unit.defaultTier } } : {}),
      },
      apiKey,
      signal,
    );
    for await (const ev of events) {
      if (ev.type === "text") {
        out += ev.text;
        onText?.(out);
      } else if (ev.type === "usage") {
        op.costUsd += estimateCostUsd(ev.model, ev) ?? 0;
      } else if (ev.type === "error") {
        error = ev.message;
      }
    }
    if (error && !out) throw new Error(error);
    return out;
  }

  /** 팀 하나의 임무 수행 (previous가 있으면 피드백 반영 재작성) */
  async function execute(task: OpTask, previous?: OpAttempt) {
    const unit = unitOf(task.unitId);
    const attempt: OpAttempt = { round: previous ? previous.round + 1 : 0, report: "" };
    task.attempts.push(attempt);
    task.status = "working";
    emit(true);
    try {
      if (!unit) throw new Error("해체된 팀이에요.");
      let searchContext: string | undefined;
      if (canSearch(unit)) {
        take();
        try {
          const res = await searchWeb({ query: task.task.slice(0, 380) }, settings.keys.search, signal);
          if (res.sources.length) {
            attempt.sources = res.sources;
            searchContext = buildSearchContext(res);
          }
        } catch (err) {
          if (signal.aborted) throw err;
          log(`⚠️ ${task.unitLabel} 검색 실패: ${message(err)}`);
        }
      }
      const context = [buildContext(unit, settings, units), searchContext].filter(Boolean).join("\n\n") || undefined;
      attempt.report = await callModel(unit, taskPrompt(op, task, previous), context, (soFar) => {
        attempt.report = soFar;
        emit();
      });
      if (unit.requiresSources) attempt.sourcesMissing = !hasCitations(attempt.report);
      task.status = "reported";
    } catch (err) {
      if (signal.aborted || err instanceof BudgetError) {
        task.status = "failed";
        attempt.error = err instanceof BudgetError ? "호출 상한 도달" : "중단됨";
        throw err;
      }
      attempt.error = message(err);
      task.status = "failed";
      log(`❌ ${task.unitLabel}: ${attempt.error}`);
    }
    emit(true);
  }

  /** 여러 팀을 동시에. 중단·상한 오류는 모두 끝난 뒤 다시 던져요 */
  async function executeAll(jobs: [OpTask, OpAttempt?][]) {
    const results = await Promise.allSettled(jobs.map(([t, prev]) => execute(t, prev)));
    const fatal = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
    if (fatal) throw fatal.reason;
  }

  try {
    const router = unitOf("router");
    const chief = unitOf("chief");
    if (!router || !chief) throw new Error("비서실과 기획실장이 조직도에 있어야 해요.");

    // 1) 비서실: 팀 배정
    op.status = "planning";
    log("📨 비서실이 목표를 분석하고 팀을 배정하는 중");
    emit(true);
    const deployable = units.filter(isDeployable);
    const planText = await callModel(router, planPrompt(op.objective, deployable), undefined);
    const plan = parsePlan(planText, deployable.map((u) => u.id));
    if (!plan) throw new Error("비서실이 팀을 배정하지 못했어요. 목표를 조금 더 구체적으로 적어 주세요.");
    if (plan.title) op.title = plan.title;

    // 검토 1회 + 종합 보고 1회는 남겨 두고 배정해요
    let budget = op.callLimit - op.calls - 2;
    for (const a of plan.assignments) {
      const unit = unitOf(a.unitId)!;
      if (callsFor(unit) > budget) {
        log(`✂️ 호출 상한 때문에 ${unit.callsign}은(는) 이번 프로젝트에서 빠져요`);
        continue;
      }
      budget -= callsFor(unit);
      op.tasks.push({
        unitId: unit.id,
        unitLabel: unit.callsign,
        emoji: unit.emoji,
        task: a.task,
        status: "pending",
        attempts: [],
      });
    }
    if (!op.tasks.length) throw new Error("호출 상한이 너무 낮아 투입할 팀이 없어요. 설정에서 상한을 올려 주세요.");
    log(`📋 ${op.tasks.map((t) => `${t.emoji} ${t.unitLabel}`).join(", ")} 투입`);
    op.status = "running";
    checkpoint();

    // 2) 팀 동시 수행
    await executeAll(op.tasks.map((t) => [t]));
    checkpoint();

    // 3) 기획실장 검토 ↔ 재작성 (피드백 최대 2회)
    while (op.reviewRounds < OP_LIMITS.maxFeedbackRounds) {
      const candidates = op.tasks.filter((t) => t.status === "reported");
      if (!candidates.length) break;
      if (op.callLimit - op.calls < 2) {
        log("✂️ 호출 상한이 가까워 검토를 건너뛰고 바로 종합 보고해요");
        break;
      }
      op.status = "reviewing";
      log(`👔 기획실장 ${op.reviewRounds + 1}차 검토`);
      emit(true);
      const requiresSources = new Set(op.tasks.filter((t) => unitOf(t.unitId)?.requiresSources).map((t) => t.unitId));
      const review = reviewPrompt(op, candidates, requiresSources);
      const reviewText = await callModel(chief, review.message, review.context);
      op.reviewRounds += 1;
      const verdicts = parseReview(reviewText, candidates.map((t) => t.unitId));

      const rejected: OpTask[] = [];
      for (const t of candidates) {
        const last = t.attempts[t.attempts.length - 1];
        let v = verdicts[t.unitId] ?? { verdict: "approve" as const };
        // 운영 규칙: 출처 없는 보고는 기획실장 판단과 관계없이 반려
        if (last.sourcesMissing && v.verdict !== "reject") {
          v = { verdict: "reject", feedback: "출처 표시가 없어요. 사실 주장마다 [번호] 출처를 붙이세요." };
        }
        last.verdict = v.verdict;
        last.feedback = v.feedback;
        t.status = v.verdict === "approve" ? "approved" : "rejected";
        if (t.status === "rejected") rejected.push(t);
      }
      log(`👔 ${op.reviewRounds}차 판정: 승인 ${candidates.length - rejected.length} · 반려 ${rejected.length}`);
      checkpoint();
      if (!rejected.length) break;

      // 재작성: 출처가 필요한데 검색할 수 없는 팀은 고칠 수 없으니 제외
      const fixable = rejected.filter((t) => {
        const u = unitOf(t.unitId);
        const last = t.attempts[t.attempts.length - 1];
        return u && !(last.sourcesMissing && !canSearch(u));
      });
      for (const t of rejected) {
        if (!fixable.includes(t)) log(`⚠️ ${t.unitLabel}: 검색 키가 없어 출처를 보강할 수 없어요 (반려 유지)`);
      }
      let reworkBudget = op.callLimit - op.calls - 1 - (op.reviewRounds < OP_LIMITS.maxFeedbackRounds ? 1 : 0);
      const jobs: [OpTask, OpAttempt][] = [];
      for (const t of fixable) {
        const cost = callsFor(unitOf(t.unitId)!);
        if (cost > reworkBudget) continue;
        reworkBudget -= cost;
        jobs.push([t, t.attempts[t.attempts.length - 1]]);
      }
      if (!jobs.length) break;
      op.status = "running";
      log(`🔁 ${jobs.map(([t]) => t.unitLabel).join(", ")} 피드백 반영 중 (${op.reviewRounds}차)`);
      emit(true);
      await executeAll(jobs);
      checkpoint();
    }

    // 4) 기획실장 종합 보고
    if (!op.tasks.some((t) => t.status === "approved" || t.status === "reported" || t.status === "rejected")) {
      throw new Error("모든 팀이 임무에 실패했어요. 위 기록에서 원인을 확인해 주세요.");
    }
    op.status = "reporting";
    log("👔 기획실장이 종합 보고를 작성하는 중");
    emit(true);
    const finance = op.tasks.some((t) => unitOf(t.unitId)?.financeDisclaimer);
    const final = finalPrompt(op, finance);
    op.finalReport = "";
    op.finalReport = await callModel(chief, final.message, final.context, (soFar) => {
      op.finalReport = soFar;
      emit();
    });
    op.status = "done";
    log("✅ 종합 보고 완료");
  } catch (err) {
    if (signal.aborted) {
      op.status = "stopped";
      log("⏹ 대표님이 프로젝트를 중단했어요");
    } else if (err instanceof BudgetError) {
      op.status = "failed";
      op.error = `API 호출 상한(${op.callLimit}회)에 도달했어요.`;
      log(`🛑 ${op.error}`);
    } else {
      op.status = "failed";
      op.error = message(err);
      log(`🛑 ${op.error}`);
    }
    for (const t of op.tasks) if (t.status === "working" || t.status === "pending") t.status = "failed";
  }
  checkpoint();
  return op;
}
