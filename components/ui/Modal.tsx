"use client";

import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";

/** 모바일: 전체 화면 시트 / PC: 가운데 모달 */
export default function Modal({
  title,
  onClose,
  children,
  footer,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative flex h-dvh w-full flex-col bg-panel md:h-auto md:max-h-[85vh] md:max-w-2xl md:rounded-xl md:border md:border-line-strong md:shadow-2xl"
      >
        <header className="flex items-center justify-between border-b border-line px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] md:pt-3">
          <h2 className="font-semibold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-2 text-ink-dim hover:bg-panel-2 hover:text-ink"
            aria-label="닫기"
          >
            <X className="h-5 w-5" />
          </button>
        </header>
        <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 py-4">{children}</div>
        {footer && (
          <footer className="border-t border-line px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {footer}
          </footer>
        )}
      </div>
    </div>
  );
}
