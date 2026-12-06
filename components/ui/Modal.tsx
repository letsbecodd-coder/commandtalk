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
      <div className="absolute inset-0 bg-shade backdrop-blur-sm" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="animate-pop relative flex max-h-[92dvh] w-full flex-col rounded-t-[2rem] bg-panel shadow-puffy md:max-h-[85vh] md:max-w-2xl md:rounded-[2rem]"
      >
        <header className="flex items-center justify-between px-5 pb-2 pt-4">
          <h2 className="text-lg font-extrabold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-panel-2 p-2 text-ink-dim hover:text-ink"
            aria-label="닫기"
          >
            <X className="h-5 w-5" />
          </button>
        </header>
        <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-5 py-3">{children}</div>
        {footer && (
          <footer className="px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {footer}
          </footer>
        )}
      </div>
    </div>
  );
}
