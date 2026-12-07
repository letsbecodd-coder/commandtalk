"use client";

import { useState } from "react";
import Modal from "./ui/Modal";
import { BRIEF_KEY, MEMORY_LIMITS, type Brief } from "@/lib/memory";
import { notifyExternalChange, usePersistentState } from "@/lib/storage";

const TEMPLATE = `- 나는: (예: 직장인, 퇴근 후 2시간씩 사이드 프로젝트)
- 올해 목표: (예: 7천만 원 모으기, 수익 나는 앱 1개 출시)
- 잘하는 것 / 못하는 것: (예: 기획은 좋아하는데 코딩은 초보)
- 쓸 수 있는 시간·돈: (예: 주 10시간, 월 AI 예산 3만 원)
- 좋아하는 방식: (예: 결론 먼저, 표로 정리, 짧게)
- 하기 싫은 것: (예: 얼굴 나오는 콘텐츠, 투자 권유)`;

/** 📋 대표 브리프: 모든 팀이 공통으로 읽는 대표님 소개 (AI 호출 없음) */
export default function BriefModal({ onClose }: { onClose: () => void }) {
  const [brief, setBrief] = usePersistentState<Brief>(BRIEF_KEY, { text: "", updatedAt: 0 });
  const [text, setText] = useState(brief.text ?? "");
  const dirty = text.trim() !== (brief.text ?? "").trim();

  return (
    <Modal
      title="📋 대표 브리프"
      onClose={onClose}
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-panel-2 px-5 py-2.5 text-sm font-semibold text-ink-dim hover:text-ink"
          >
            닫기
          </button>
          <button
            type="button"
            disabled={!dirty}
            onClick={() => {
              const next = { text: text.trim().slice(0, MEMORY_LIMITS.briefChars), updatedAt: Date.now() };
              setBrief(next);
              // 다른 화면(팀 목록 등)도 바로 알 수 있게 먼저 저장하고 알려요
              window.localStorage.setItem(BRIEF_KEY, JSON.stringify(next));
              notifyExternalChange([BRIEF_KEY]);
              onClose();
            }}
            className="rounded-full bg-signal px-6 py-2.5 text-sm font-bold text-on-signal shadow-soft hover:brightness-105 disabled:opacity-40"
          >
            저장
          </button>
        </div>
      }
    >
      <p className="text-xs text-ink-dim">
        대표님 소개·목표·선호를 한 번 적어 두면 <b>모든 팀과 프로젝트가 자동으로 참고</b>해요. 팀마다 다시 설명할 필요가
        없어요. 폰·PC에 같이 저장돼요.
      </p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, MEMORY_LIMITS.briefChars))}
        rows={10}
        placeholder={TEMPLATE}
        className="mt-3 w-full resize-y rounded-2xl bg-panel-2 p-3 text-sm outline-none focus:ring-2 focus:ring-signal/40"
      />
      <div className="flex items-center justify-between text-[10px] text-ink-faint">
        {!text.trim() ? (
          <button type="button" onClick={() => setText(TEMPLATE)} className="font-semibold text-signal">
            예시 틀 넣기
          </button>
        ) : (
          <span>비밀번호·계좌번호 같은 민감한 정보는 적지 마세요 (AI 제공자에게 전달돼요)</span>
        )}
        <span>
          {text.length}/{MEMORY_LIMITS.briefChars}
        </span>
      </div>
    </Modal>
  );
}
