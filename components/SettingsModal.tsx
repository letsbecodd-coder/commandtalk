"use client";

import { useState } from "react";
import { Check, Eye, EyeOff, KeyRound, Lock, Palette, ShieldAlert, Cpu, UserMinus } from "lucide-react";
import { OP_LIMITS } from "@/lib/operations";
import Modal from "./ui/Modal";
import InstallCard from "./pwa/InstallCard";
import BackupCard from "./BackupCard";
import SyncCard from "./SyncCard";
import type { SyncStatus } from "@/lib/use-sync";
import { THEMES, type ThemeId } from "@/lib/theme";

import {
  DEFAULT_MODEL_BY_TIER,
  MODELS,
  PROVIDER_LABEL,
  TIER_LABEL,
  getModel,
  chosenModelId,
} from "@/lib/models";
import type { ApiKeys, Provider, Settings, Unit } from "@/lib/types";

const KEY_FIELDS: { key: keyof ApiKeys; label: string; hint: string }[] = [
  { key: "anthropic", label: "ANTHROPIC_API_KEY", hint: "Claude 모델" },
  { key: "openai", label: "OPENAI_API_KEY", hint: "GPT 모델" },
  { key: "gemini", label: "GEMINI_API_KEY", hint: "Gemini 모델" },
  { key: "github", label: "GITHUB_TOKEN", hint: "작업물 가져오기·코드 읽기" },
  { key: "search", label: "검색 API 키", hint: "기획·검증의 웹검색 (Tavily)" },
  { key: "naverId", label: "네이버 Client ID", hint: "📡 불편 신호 · NAVER API HUB 인증 정보" },
  { key: "naverSecret", label: "네이버 Client Secret", hint: "📡 불편 신호 · NAVER API HUB 인증 정보" },
];

const PROVIDERS: Provider[] = ["anthropic", "openai", "gemini"];

export default function SettingsModal({
  settings,
  units,
  onDissolve,
  onSave,
  onClose,
  theme,
  onThemeChange,
  syncStatus,
  onSyncNow,
}: {
  settings: Settings;
  units: Unit[];
  /** 신설 팀 해체 (대화 기록도 함께 삭제) */
  onDissolve: (unitId: string) => void;
  onSave: (next: Settings) => void;
  onClose: () => void;
  /** 테마는 고르는 즉시 적용돼요 (저장 버튼과 무관) */
  theme: ThemeId;
  onThemeChange: (id: ThemeId) => void;
  syncStatus: SyncStatus;
  onSyncNow: () => void;
}) {
  const [draft, setDraft] = useState<Settings>(() => ({
    keys: { ...settings.keys },
    unitModels: Object.fromEntries(units.map((u) => [u.id, chosenModelId(u, settings)])),
    githubRepo: settings.githubRepo ?? "",
    board: { ...settings.board },
    opCallLimit: settings.opCallLimit || 20,
    showLegacy: Boolean(settings.showLegacy),
  }));
  const [visible, setVisible] = useState<Partial<Record<keyof ApiKeys, boolean>>>({});

  const setKey = (k: keyof ApiKeys, v: string) =>
    setDraft((d) => ({ ...d, keys: { ...d.keys, [k]: v.trim() } }));

  const setModel = (unitId: string, modelId: string) =>
    setDraft((d) => ({ ...d, unitModels: { ...d.unitModels, [unitId]: modelId } }));

  return (
    <Modal
      title="설정"
      onClose={onClose}
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={async () => {
              if (!window.confirm("이 기기를 잠글까요? 다시 쓰려면 앱 비밀번호가 필요해요.")) return;
              await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
              window.location.replace("/login");
            }}
            className="mr-auto flex items-center gap-1 rounded-full px-3 py-2.5 text-xs font-semibold text-ink-faint hover:text-ink"
          >
            <Lock className="h-3.5 w-3.5" /> 잠그기
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-panel-2 px-5 py-2.5 text-sm font-semibold text-ink-dim hover:text-ink"
          >
            취소
          </button>
          <button
            type="button"
            onClick={() => onSave(draft)}
            className="rounded-full bg-signal px-6 py-2.5 text-sm font-bold text-on-signal shadow-soft hover:brightness-105 disabled:opacity-40"
          >
            저장
          </button>
        </div>
      }
    >
      <Group title="🔑 기본">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <KeyRound className="h-4 w-4 text-signal" /> API 키
        </h3>
        <p className="mt-2 flex gap-2 rounded-lg border border-amber/30 bg-amber/5 p-3 text-xs leading-relaxed text-amber">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            키는 이 브라우저의 localStorage에만 저장돼요. 요청할 때만 서버를 거쳐 각 제공자로
            전달되고, 서버에 저장하거나 로그로 남기지 않아요. 다만 같은 브라우저에서 실행되는
            스크립트는 localStorage를 읽을 수 있으니 공용 기기에서는 쓰지 마세요.
          </span>
        </p>

        <div className="mt-3 space-y-3">
          {KEY_FIELDS.map(({ key, label, hint }) => (
            <label key={key} className="block">
              <span className="flex items-baseline justify-between">
                <span className="font-mono text-xs text-ink">{label}</span>
                <span className="text-[11px] text-ink-faint">{hint}</span>
              </span>
              <span className="mt-1 flex items-center gap-1">
                <input
                  type={visible[key] ? "text" : "password"}
                  value={draft.keys[key] ?? ""}
                  onChange={(e) => setKey(key, e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="미입력"
                  className="w-full min-w-0 rounded-lg border border-line bg-void px-3 py-2 font-mono text-base text-ink placeholder:text-ink-faint focus:border-signal/60 focus:outline-none md:text-sm"
                />
                <button
                  type="button"
                  onClick={() => setVisible((v) => ({ ...v, [key]: !v[key] }))}
                  className="rounded-md p-2 text-ink-faint hover:text-ink"
                  aria-label={visible[key] ? "키 숨기기" : "키 보기"}
                >
                  {visible[key] ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </span>
            </label>
          ))}
        </div>
      <label className="mt-3 block">
        <span className="flex items-baseline justify-between">
          <span className="font-mono text-xs text-ink">GitHub 저장소</span>
          <span className="text-[11px] text-ink-faint">개발 톡방이 기본으로 볼 저장소 (선택)</span>
        </span>
        <input
          value={draft.githubRepo}
          onChange={(e) => setDraft((d) => ({ ...d, githubRepo: e.target.value.trim() }))}
          placeholder="owner/repo"
          autoComplete="off"
          spellCheck={false}
          className="mt-1 w-full rounded-lg border border-line bg-void px-3 py-2 font-mono text-base text-ink placeholder:text-ink-faint focus:border-signal/60 focus:outline-none md:text-sm"
        />
      </label>
      </Group>

      <Group title="💾 데이터">
        <SyncCard status={syncStatus} onSyncNow={onSyncNow} />
        <BackupCard />
      </Group>

      <Group title="🎨 화면">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Palette className="h-4 w-4 text-signal" /> 테마
        </h3>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {THEMES.map((t) => {
            const selected = t.id === theme;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onThemeChange(t.id)}
                aria-pressed={selected}
                className={`relative overflow-hidden rounded-2xl p-2.5 text-left ${
                  selected ? "ring-2 ring-signal shadow-soft" : "ring-1 ring-line hover:ring-line-strong"
                }`}
                style={{ background: t.swatch[0] }}
              >
                <span className="flex items-end gap-1">
                  <span className="h-5 w-9 rounded-full rounded-bl-sm" style={{ background: t.swatch[1] }} />
                  <span className="ml-auto h-5 w-7 rounded-full rounded-br-sm" style={{ background: t.swatch[2] }} />
                </span>
                <span
                  className="mt-2 block text-xs font-bold"
                  style={{ color: t.dark ? "#f4f1ff" : "#3b3340" }}
                >
                  {t.emoji} {t.name}
                </span>
                <span
                  className="block truncate text-[10px]"
                  style={{ color: t.dark ? "#f4f1ffaa" : "#3b3340aa" }}
                >
                  {t.desc}
                </span>
                {selected && (
                  <Check
                    className="absolute right-2 top-2 h-4 w-4 rounded-full p-0.5"
                    style={{ background: t.swatch[2], color: t.dark ? "#1a1a1a" : "#fff" }}
                  />
                )}
              </button>
            );
          })}
        </div>
        <InstallCard />
      </Group>

      <details className="mt-6 rounded-2xl bg-panel-2/60 px-4 py-3">
        <summary className="cursor-pointer select-none text-sm font-extrabold text-ink-dim">🛠️ 고급</summary>

        <label className="mt-4 flex items-start gap-3 rounded-xl bg-panel px-3 py-2.5">
          <input
            type="checkbox"
            className="mt-1"
            checked={Boolean(draft.showLegacy)}
            onChange={(e) => setDraft((d) => ({ ...d, showLegacy: e.target.checked }))}
          />
          <span>
            <span className="block text-sm font-semibold">옛날 팀 모드</span>
            <span className="block text-xs text-ink-faint">
              예전 9개 팀(콘텐츠·경제분석·회계·리서치 등)과 신설 팀, 프로젝트 보드를 다시 보여요. 대화 기록은 그대로 남아 있어요.
            </span>
          </span>
        </label>

        <h3 className="mt-5 flex items-center justify-between text-sm font-semibold">
          <span className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-signal" /> 톡방별 모델
          </span>
          <button
            type="button"
            onClick={() =>
              setDraft((d) => ({
                ...d,
                unitModels: Object.fromEntries(units.map((u) => [u.id, DEFAULT_MODEL_BY_TIER[u.defaultTier]])),
              }))
            }
            className="text-xs font-normal text-ink-dim underline-offset-2 hover:text-ink hover:underline"
          >
            기본값으로
          </button>
        </h3>
        <p className="mt-1 text-xs text-ink-faint">개발은 고성능, 기획·검증은 표준 모델이 기본이에요.</p>
        <ul className="mt-3 divide-y divide-line rounded-lg border border-line">
          {units.filter((u) => draft.showLegacy || (!u.legacy && !u.custom)).map((unit) => {
            const modelId = draft.unitModels[unit.id];
            const model = getModel(modelId);
            const missingKey = model && !draft.keys[model.provider];
            return (
              <li key={unit.id} className="flex flex-col gap-1.5 px-3 py-2.5 sm:flex-row sm:items-center">
                <span className="min-w-0 flex-1 truncate text-sm">
                  {unit.emoji} {unit.name}
                  <span className="ml-1.5 text-[11px] text-ink-faint">
                    기본 {TIER_LABEL[unit.defaultTier]}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  {missingKey && (
                    <span className="text-[11px] text-amber">
                      {PROVIDER_LABEL[model.provider]} 키 없음
                      {PROVIDERS.some((p) => draft.keys[p]) ? " → 키 있는 회사 모델로 자동 대체" : ""}
                    </span>
                  )}
                  <select
                    value={modelId}
                    onChange={(e) => setModel(unit.id, e.target.value)}
                    className="w-full rounded-md border border-line bg-void px-2 py-1.5 text-base text-ink focus:border-signal/60 focus:outline-none sm:w-52 md:text-sm"
                  >
                    {PROVIDERS.map((p) => (
                      <optgroup key={p} label={PROVIDER_LABEL[p]}>
                        {MODELS.filter((m) => m.provider === p).map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label} · {TIER_LABEL[m.tier]}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  {unit.custom && (
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`${unit.emoji} ${unit.name}을(를) 해체할까요? 대화 기록도 함께 삭제돼요.`)) {
                          onDissolve(unit.id);
                        }
                      }}
                      className="shrink-0 rounded-md p-1.5 text-ink-faint hover:text-alert"
                      aria-label={`${unit.name} 해체`}
                      title="팀 해체"
                    >
                      <UserMinus className="h-4 w-4" />
                    </button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
        {draft.showLegacy && (
          <>
        <label className="mt-3 block">
          <span className="flex items-baseline justify-between">
            <span className="text-xs text-ink">프로젝트 1건당 API 호출 상한</span>
            <span className="text-[11px] text-ink-faint">모델 + 검색 호출 합계</span>
          </span>
          <input
            type="number"
            min={OP_LIMITS.minCallLimit}
            max={OP_LIMITS.maxCallLimit}
            value={draft.opCallLimit}
            onChange={(e) => setDraft((d) => ({ ...d, opCallLimit: Number(e.target.value) || 0 }))}
            onBlur={() =>
              setDraft((d) => ({
                ...d,
                opCallLimit: Math.min(OP_LIMITS.maxCallLimit, Math.max(OP_LIMITS.minCallLimit, Math.round(d.opCallLimit || 20))),
              }))
            }
            className="mt-1 w-28 rounded-lg border border-line bg-void px-3 py-2 text-base text-ink focus:border-signal/60 focus:outline-none md:text-sm"
          />
        </label>
          </>
        )}
      </details>
    </Modal>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6 first:mt-0">
      <h2 className="mb-3 text-xs font-extrabold tracking-wide text-ink-faint">{title}</h2>
      <div className="rounded-2xl bg-panel-2/60 px-4 py-4 [&>section:first-child]:mt-0">{children}</div>
    </section>
  );
}
