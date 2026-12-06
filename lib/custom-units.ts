import type { ModelTier, Unit } from "./types";

/** 참모장이 낸 신규 부대 설계안 */
export interface UnitProposal {
  emoji: string;
  name: string;
  callsign: string;
  role: string;
  tier: ModelTier;
  search: boolean;
  quickActions: string[];
  systemPrompt: string;
}

const TIERS = new Set<ModelTier>(["light", "standard", "heavy"]);
const unitBlockRe = () => /```unit[ \t]*\r?\n([\s\S]*?)\r?\n```/;

/**
 * 참모장 답변에서 ```unit 블록을 찾아요.
 *
 * ```unit
 * emoji: 🍳
 * name: 요리-리뷰-평론관
 * callsign: 평론관
 * role: 요리·맛집 리뷰 작성
 * tier: standard
 * search: yes
 * actions: 오늘 저녁 메뉴 리뷰 | 맛집 후기 정리
 * ---
 * (시스템 프롬프트)
 * ```
 */
export function parseUnitProposal(text: string): UnitProposal | null {
  const m = unitBlockRe().exec(text);
  if (!m) return null;
  const [head, ...rest] = m[1].split(/\r?\n---\r?\n/);
  const field = (name: string) => new RegExp(`^${name}:[ \\t]*(.+)$`, "m").exec(head)?.[1].trim() ?? "";

  const name = field("name").slice(0, 30);
  const systemPrompt = rest.join("\n---\n").trim().slice(0, 4_000);
  if (!name || !systemPrompt) return null;

  const tier = field("tier") as ModelTier;
  return {
    emoji: [...(field("emoji") || "🪖")].slice(0, 2).join(""),
    name,
    callsign: (field("callsign") || name.split("-").pop() || name).slice(0, 12),
    role: (field("role") || "신규 부대").slice(0, 60),
    tier: TIERS.has(tier) ? tier : "standard",
    search: /^(yes|true|y|예|네)$/i.test(field("search")),
    quickActions: field("actions")
      .split("|")
      .map((a) => a.trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, 5),
    systemPrompt,
  };
}

/** 채팅 화면용: 설계안 블록은 카드로 보여주니 본문에서 빼요 */
export function hideUnitBlock(text: string): string {
  return text.replace(/```unit[ \t]*\r?\n[\s\S]*?(\r?\n```|$)/g, "🪖 신규 부대 설계안 ↓").trim();
}

export function createCustomUnit(p: UnitProposal, existing: Unit[]): Unit {
  const number = Math.max(0, ...existing.map((u) => u.number)) + 1;
  return {
    id: `custom-${crypto.randomUUID().slice(0, 8)}`,
    number,
    emoji: p.emoji,
    name: p.name,
    callsign: p.callsign,
    role: p.role,
    systemPrompt: `당신은 CommandTalk의 #${number} ${p.name}입니다. 지휘관을 돕는 AI 부대원입니다.\n${p.systemPrompt}`,
    defaultTier: p.tier,
    tools: p.search ? ["search"] : [],
    quickActions: p.quickActions,
    custom: true,
  };
}

/** 참모장에게 넘길 현재 편제 (중복 부대를 만들지 않도록) */
export function buildRosterContext(units: Unit[]): string {
  return [
    "[현재 편제]",
    ...units.map((u) => `#${u.number} ${u.emoji} ${u.name} — ${u.role}${u.custom ? " (창설 부대)" : ""}`),
  ].join("\n");
}
