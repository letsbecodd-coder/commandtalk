import assert from "node:assert/strict";
import { parseIdeas, hideIdeasBlock, parseVerdicts, applyApproval, memoIdea, ideaScorecard } from "../lib/ideas";
import { buildIssueBody } from "../lib/build-protocol";
import { newWork } from "../lib/works";
import { SYNC_KEY_RE } from "../lib/sync-protocol";
import { mergeRow } from "../lib/sync-rows";

const lupin = { ...newWork("lupin-game", "game"), repo: "letsbecodd-coder/lupin-game" };
const works = [lupin];
const search = [
  { title: "Real article", url: "https://example.com/a/", snippet: "" },
  { title: "Other", url: "https://news.example.org/x#frag", snippet: "" },
];
const reply = `좋은 아이디어 3개예요.\n\n\`\`\`ideas
[
 {"title":"헬스장 빈자리 알림","pain":"붐빌 때 헛걸음","summary":"앱","work":"","effort":"S","lifespan":"long","money":false,"revenue":"헬스장 광고","alternatives":"전화 문의뿐","sources":["https://example.com/a","https://fake.com/made-up"]},
 {"title":"게임에 랭킹 추가","pain":"재방문 낮음","summary":"랭킹","work":"lupin-game","effort":"M","money":false,"sources":["https://news.example.org/x"]},
 {"title":"지어낸 근거","pain":"","summary":"","work":"","effort":"X","sources":["https://fake.com/1"]},
 {"title":"코인 봇","pain":"","summary":"","work":"","effort":"L","money":true,"sources":["javascript:alert(1)"]}
]
\`\`\``;
const p = parseIdeas(reply, search, works)!;
assert.equal(p.ideas.length, 2);
assert.deepEqual(p.dropped, ["지어낸 근거", "코인 봇"]);
assert.equal(p.ideas[0].sources.length, 1);
assert.equal(p.ideas[0].sources[0].title, "Real article");
assert.equal(p.ideas[0].workId, undefined);
assert.equal(p.ideas[1].workId, lupin.id);
assert.equal(p.ideas[1].effort, "M");
// 검색 없음 → 전부 버림
assert.equal(parseIdeas(reply, undefined, works)!.ideas.length, 0);
assert.equal(parseIdeas("블록 없음", search, works), null);
assert.equal(parseIdeas("```ideas\n{broken\n```", search, works), null);
// 화면에서 숨기기 (스트리밍 중 닫히지 않은 블록 포함)
assert.equal(hideIdeasBlock(reply), "좋은 아이디어 3개예요.");
assert.equal(hideIdeasBlock("본문\n```ideas\n[{\"ti"), "본문");
// 검증
const v = parseVerdicts('총평\n```verdicts\n[{"n":1,"level":"go","text":"좋아요"},{"n":2,"level":"bad","text":"x"},{"n":9,"level":"stop","text":"x"}]\n```', p.ideas);
assert.deepEqual(Object.keys(v), [p.ideas[0].id]);
// 승인: 새 작업물
const a1 = applyApproval(p.ideas[0], works);
assert.equal(a1.works.length, 2);
assert.equal(a1.works[0].name, "헬스장 빈자리 알림");
assert.equal(a1.works[0].tasks.length, 1);
// 승인: 기존 작업물에 할 일
const a2 = applyApproval(p.ideas[1], works);
assert.equal(a2.works.length, 1);
assert.equal(a2.workId, lupin.id);
assert.equal(a2.works[0].tasks[0].text, "게임에 랭킹 추가 — 랭킹");
// 연결된 작업물이 지워졌으면 새로 만들어요
assert.equal(applyApproval(p.ideas[1], []).works.length, 1);
// 메모
const m = memoIdea("동네 헬스장\n자세히");
assert.equal(m.title, "동네 헬스장");
assert.equal(m.origin, "memo");
// 동기화
assert.ok(SYNC_KEY_RE.test("ideas"));
const older = { ...p.ideas[0], status: "held", updatedAt: 1 };
const newer = { ...p.ideas[0], status: "approved", updatedAt: 2 };
const merged = mergeRow("ideas", [older], [newer, p.ideas[1]], false) as typeof p.ideas;
assert.equal(merged.length, 2);
assert.equal(merged.find((i) => i.id === older.id)!.status, "approved");
// 수익 모델·대안 + 승인 기준표가 할 일 → 이슈까지
assert.equal(p.ideas[0].revenue, "헬스장 광고");
assert.equal(p.ideas[0].alternatives, "전화 문의뿐");
assert.equal(p.ideas[1].revenue, undefined);
const card = ideaScorecard({ ...p.ideas[0], verdict: v[p.ideas[0].id] });
assert.ok(card.includes("수익 모델: 헬스장 광고") && card.includes("전화 문의뿐") && card.includes("✅ 진행 괜찮음") && card.includes("](https://example.com/a/)"));
assert.equal(a1.works[0].tasks[0].why, ideaScorecard(p.ideas[0]));
assert.ok(a2.works[0].tasks[0].why!.includes("게임에 랭킹 추가"));
const issue = buildIssueBody(a1.works[0], a1.works[0].tasks[0]);
assert.ok(issue.includes("## 왜 만드나요") && issue.includes("헬스장 광고"));
assert.ok(!buildIssueBody(lupin, { text: "그냥 할 일" }).includes("왜 만드나요"));
console.log("ideas-test ok");
