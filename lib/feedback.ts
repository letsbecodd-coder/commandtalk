/** 불편 메모: AI를 부르지 않는 단순 기록 (Claude Code 세션에서 몰아서 고쳐요) */
export interface FeedbackMemo {
  id: string;
  text: string;
  /** 어느 화면에서 썼는지 (예: "리서치팀 톡방", "프로젝트 보드") */
  where: string;
  createdAt: number;
  done?: boolean;
}

export const FEEDBACK_LIMITS = { chars: 500, keep: 200 } as const;

/** Claude Code에 붙여 넣을 텍스트 */
export function feedbackToText(memos: FeedbackMemo[]): string {
  const open = memos.filter((m) => !m.done);
  return [
    `# CommandTalk 불편 메모 (${open.length}건)`,
    ...open.map((m) => `- [${new Date(m.createdAt).toLocaleDateString("ko-KR")} · ${m.where}] ${m.text}`),
  ].join("\n");
}
