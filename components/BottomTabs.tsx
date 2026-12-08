"use client";

import { Ellipsis, LayoutGrid, Lightbulb, MessageSquareText } from "lucide-react";

export type TabId = "ideas" | "chief" | "works" | "more";

const TABS: { id: TabId; label: string; Icon: typeof Lightbulb }[] = [
  { id: "ideas", label: "아이디어", Icon: Lightbulb },
  { id: "chief", label: "기획", Icon: MessageSquareText },
  { id: "works", label: "작업물", Icon: LayoutGrid },
  { id: "more", label: "더보기", Icon: Ellipsis },
];

interface Props {
  /** 지금 열린 탭 (다른 팀 톡방이면 null) */
  active: TabId | null;
  /** 아이디어 탭에 붙는 새 카드 수 */
  newIdeas: number;
  onSelect: (id: TabId) => void;
}

/** 📱 모바일 아래 탭. PC(md 이상)에서는 왼쪽 목록을 쓰니까 숨겨요. */
export default function BottomTabs({ active, newIdeas, onSelect }: Props) {
  return (
    <nav
      aria-label="아래 메뉴"
      className="grid shrink-0 grid-cols-4 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {TABS.map(({ id, label, Icon }) => {
        const on = active === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onSelect(id)}
            aria-current={on ? "page" : undefined}
            className={`relative flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] ${
              on ? "font-bold text-signal" : "text-ink-dim hover:text-ink"
            }`}
          >
            <Icon className="h-[22px] w-[22px]" strokeWidth={on ? 2.4 : 2} aria-hidden="true" />
            {label}
            {id === "ideas" && newIdeas > 0 && (
              <span className="absolute left-1/2 top-1.5 ml-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-alert px-1 text-[9px] font-bold text-white">
                {newIdeas > 9 ? "9+" : newIdeas}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
