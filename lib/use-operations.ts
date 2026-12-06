"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { deleteFromBoard, isBoardConfigured, listBoard, saveToBoard } from "./board-client";
import { runOperation } from "./operation-runner";
import { isActive, newOpId, OP_LIMITS, type Operation } from "./operations";
import { readJSON, STORAGE_KEYS, useExternalChange } from "./storage";
import type { Settings, Unit } from "./types";

export type BoardStatus =
  | { state: "off" }
  | { state: "loading" }
  | { state: "ok"; at: number }
  | { state: "error"; message: string };

const byNewest = (a: Operation, b: Operation) => b.createdAt - a.createdAt;

/** 새로고침 등으로 끊긴 프로젝트는 '중단'으로 정리해요 */
function loadLocal(): Operation[] {
  const ops = readJSON<Operation[]>(STORAGE_KEYS.operations, []);
  if (!Array.isArray(ops)) return [];
  return ops.map((op) =>
    isActive(op)
      ? {
          ...op,
          status: "stopped" as const,
          tasks: op.tasks.map((t) => (t.status === "working" || t.status === "pending" ? { ...t, status: "failed" as const } : t)),
          log: [...op.log, { at: Date.now(), text: "⏹ 페이지를 떠나 프로젝트가 중단됐어요" }],
        }
      : op,
  );
}

/** 프로젝트 보드 상태: 이 브라우저(localStorage) + 공유 보드(Supabase) */
export function useOperations(settings: Settings, units: Unit[]) {
  const [local, setLocal] = useState<Operation[]>(loadLocal);
  const [remote, setRemote] = useState<Operation[]>([]);
  const [boardStatus, setBoardStatus] = useState<BoardStatus>({ state: "off" });
  const [runningId, setRunningId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const board = settings.board;
  const configured = isBoardConfigured(board);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.operations, JSON.stringify(local));
    } catch {
      // 저장 공간 부족: 메모리에만 유지
    }
  }, [local]);

  // 동기화로 다른 기기의 프로젝트가 들어오면 다시 읽어요 (여기서 진행 중인 건 그대로)
  const reloadLocal = useCallback(() => {
    const incoming = readJSON<Operation[]>(STORAGE_KEYS.operations, []);
    if (!Array.isArray(incoming)) return;
    setLocal((prev) => {
      const map = new Map(incoming.map((o) => [o.id, o]));
      for (const op of prev) {
        const other = map.get(op.id);
        if (!other || op.updatedAt > other.updatedAt) map.set(op.id, op);
      }
      return [...map.values()].sort(byNewest).slice(0, OP_LIMITS.keepOperations);
    });
  }, []);
  useExternalChange(STORAGE_KEYS.operations, reloadLocal);

  // 페이지를 닫으면 진행 중인 프로젝트 중단
  useEffect(() => () => abortRef.current?.abort(), []);

  const fetchBoard = useCallback(
    (signal?: AbortSignal) =>
      configured
        ? listBoard(board, signal).then(
            (rows) => {
              setRemote(rows);
              setBoardStatus({ state: "ok", at: Date.now() });
            },
            (err: unknown) => {
              if (signal?.aborted) return;
              setBoardStatus({ state: "error", message: err instanceof Error ? err.message : "보드를 불러오지 못했어요." });
            },
          )
        : Promise.resolve(),
    [configured, board],
  );

  useEffect(() => {
    if (!configured) return;
    const controller = new AbortController();
    void fetchBoard(controller.signal);
    return () => controller.abort();
  }, [configured, fetchBoard]);

  const refresh = useCallback(() => {
    if (!configured) return;
    setBoardStatus({ state: "loading" });
    void fetchBoard();
  }, [configured, fetchBoard]);

  const upsertLocal = useCallback((op: Operation) => {
    setLocal((prev) => [op, ...prev.filter((o) => o.id !== op.id)].sort(byNewest).slice(0, OP_LIMITS.keepOperations));
  }, []);

  const operations = useMemo(() => {
    const map = new Map<string, Operation>();
    for (const op of [...remote, ...local]) {
      const cur = map.get(op.id);
      if (!cur || op.updatedAt >= cur.updatedAt) map.set(op.id, op);
    }
    return [...map.values()].sort(byNewest);
  }, [local, remote]);

  const start = useCallback(
    (objective: string): string | null => {
      if (abortRef.current) return null;
      const now = Date.now();
      const op: Operation = {
        id: newOpId(),
        title: objective.replace(/\s+/g, " ").slice(0, 20),
        objective: objective.slice(0, OP_LIMITS.objectiveChars),
        createdAt: now,
        updatedAt: now,
        status: "planning",
        tasks: [],
        log: [],
        calls: 0,
        callLimit: Math.min(
          OP_LIMITS.maxCallLimit,
          Math.max(OP_LIMITS.minCallLimit, Math.round(settings.opCallLimit || 20)),
        ),
        reviewRounds: 0,
        costUsd: 0,
      };
      upsertLocal(op);
      setRunningId(op.id);
      const controller = new AbortController();
      abortRef.current = controller;

      // 보드 저장은 순서대로 (늦게 도착한 옛 상태가 새 상태를 덮지 않게)
      let saveChain = Promise.resolve();
      const save = (snapshot: Operation) => {
        if (!configured) return;
        saveChain = saveChain
          .then(() => saveToBoard(board, snapshot))
          .then(
            () => setBoardStatus({ state: "ok", at: Date.now() }),
            (err: unknown) =>
              setBoardStatus({ state: "error", message: `보드 저장 실패: ${err instanceof Error ? err.message : "알 수 없는 오류"}` }),
          );
      };

      void runOperation(op, {
        settings,
        units,
        signal: controller.signal,
        onUpdate: upsertLocal,
        onCheckpoint: (snapshot) => {
          upsertLocal(snapshot);
          save(snapshot);
        },
      }).finally(() => {
        if (abortRef.current === controller) abortRef.current = null;
        setRunningId(null);
      });
      return op.id;
    },
    [settings, units, configured, board, upsertLocal],
  );

  const stop = useCallback(() => abortRef.current?.abort(), []);

  const remove = useCallback(
    (id: string) => {
      setLocal((prev) => prev.filter((o) => o.id !== id));
      setRemote((prev) => prev.filter((o) => o.id !== id));
      if (configured) {
        deleteFromBoard(board, id).catch((err: unknown) =>
          setBoardStatus({ state: "error", message: `보드에서 삭제 실패: ${err instanceof Error ? err.message : "알 수 없는 오류"}` }),
        );
      }
    },
    [configured, board],
  );

  return { operations, runningId, boardStatus, boardConfigured: configured, start, stop, remove, refresh };
}
