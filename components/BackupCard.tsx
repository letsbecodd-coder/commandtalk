"use client";

import { useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import { buildBackup, planRestore } from "@/lib/backup";

/** 백업 내보내기/가져오기 (JSON 파일). API 키는 파일에 들어가지 않아요. */
export default function BackupCard() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const exportFile = () => {
    const backup = buildBackup(window.localStorage);
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `commandtalk-backup-${backup.exportedAt.slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage({ ok: true, text: "백업 파일을 내려받았어요. API 키는 들어 있지 않아요." });
  };

  const importFile = async (file: File) => {
    try {
      const { entries, exportedAt } = planRestore(await file.text(), window.localStorage);
      const when = exportedAt ? new Date(exportedAt).toLocaleString("ko-KR") : "알 수 없음";
      if (
        !window.confirm(
          `${when}에 만든 백업으로 바꿀까요?\n지금 이 기기의 대화 기록·회계·프로젝트 등이 백업 내용으로 덮어써져요. (API 키는 그대로 둬요)`,
        )
      ) {
        return;
      }
      for (const [key, value] of entries) window.localStorage.setItem(key, value);
      window.location.reload();
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "가져오기에 실패했어요." });
    }
  };

  return (
    <section className="mt-6">
      <h3 className="text-sm font-semibold">💾 백업</h3>
      <p className="mt-1 text-xs text-ink-dim">
        대화 기록·회계·프로젝트·신설 팀·비용 기록을 파일로 저장해요. 폰을 바꾸거나 다른 기기로 옮길 때 써요.
      </p>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          onClick={exportFile}
          className="flex items-center gap-1.5 rounded-full bg-panel-2 px-4 py-2 text-xs font-semibold hover:text-signal"
        >
          <Download className="h-3.5 w-3.5" /> 내보내기
        </button>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="flex items-center gap-1.5 rounded-full bg-panel-2 px-4 py-2 text-xs font-semibold hover:text-signal"
        >
          <Upload className="h-3.5 w-3.5" /> 가져오기
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void importFile(f);
          }}
        />
      </div>
      {message && <p className={`mt-2 text-xs ${message.ok ? "text-signal" : "text-alert"}`}>{message.text}</p>}
    </section>
  );
}
