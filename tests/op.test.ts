import { runOperation } from "../lib/operation-runner";
import { parsePlan, parseReview, type Operation } from "../lib/operations";
import { UNITS } from "../lib/units";
import { DEFAULT_SETTINGS } from "../lib/storage";
import { buildInstallSql, generateBoardSecret, isValidBoardSecret } from "../lib/board-client";

let fail = 0;
const ok = (c: unknown, m: string) => { if (!c) { fail++; console.log("FAIL", m); } else console.log("ok  ", m); };

// parsers
const p = parsePlan("설명\n```plan\ntitle: AI 트렌드 쇼츠\n- recon | 이번 주 AI 뉴스 조사\nchief | 안됨\nshortform | 쇼츠 3개\nrecon | 중복\nfoo | x\n```", ["recon","shortform","redteam"]);
ok(p && p.title === "AI 트렌드 쇼츠" && p.assignments.length === 2, "parsePlan filters ids/dupes/chief");
ok(parsePlan("아무것도 없음", ["recon"]) === null, "parsePlan null when empty");
const r = parseReview("```review\nrecon | approve\nshortform | reject | 훅을 더 세게\nredteam | 승인\n```", ["recon","shortform","redteam"]);
ok(r.recon.verdict==="approve" && r.shortform.verdict==="reject" && r.shortform.feedback==="훅을 더 세게" && r.redteam.verdict==="approve", "parseReview");
const sec = generateBoardSecret();
ok(isValidBoardSecret(sec) && !isValidBoardSecret("abc'; drop") , "secret validation");
ok(buildInstallSql(sec).includes(sec) && (()=>{try{buildInstallSql("x'--");return false}catch{return true}})(), "install sql guards secret");

// fake server
const calls: string[] = [];
let reconRound = 0, shortRound = 0;
globalThis.fetch = (async (url: string, init: { body: string; headers: Record<string,string> }) => {
  const body = JSON.parse(init.body);
  if (url === "/api/tools/search") {
    calls.push("search");
    return new Response(JSON.stringify({ query: body.query, sources: [{ title: "기사", url: "https://ex.com/a", snippet: "s" }] }), { status: 200 });
  }
  const msg: string = body.messages[0].content;
  calls.push(body.unitId);
  let text = "";
  if (body.unitId === "router") text = "```plan\ntitle: 테스트 작전\nrecon | 뉴스 조사\nshortform | 쇼츠 대본\nredteam | 약점 검토\n```";
  else if (body.unitId === "recon") text = reconRound++ === 0 ? "출처 없는 보고" : "수정 보고 [1]";
  else if (body.unitId === "shortform") text = shortRound++ === 0 ? "대본 v1" : "대본 v2";
  else if (body.unitId === "redteam") text = "약점 3개";
  else if (body.unitId === "chief" && msg.includes("[프로젝트 검토 — 1차]")) {
    if (!body.context.includes("자동 판정: 출처 없음")) throw new Error("context missing auto flag");
    text = "```review\nrecon | approve\nshortform | reject | 훅을 더 세게\nredteam | approve\n```"; // recon은 코드 규칙으로 반려돼야 함
  } else if (body.unitId === "chief" && msg.includes("[프로젝트 검토 — 2차]")) text = "```review\nrecon | approve\nshortform | approve\n```";
  else if (body.unitId === "chief" && msg.includes("[종합 보고 작성]")) text = "결론: 성공";
  const lines = [JSON.stringify({ type: "text", text }), JSON.stringify({ type: "usage", model: body.modelId, inputTokens: 100, outputTokens: 50, cacheReadTokens: 0, cacheWriteTokens: 0 })];
  return new Response(lines.join("\n") + "\n", { status: 200 });
}) as unknown as typeof fetch;

const settings = { ...DEFAULT_SETTINGS, keys: { openai: "k", gemini: "k", anthropic: "k", github: "", search: "s" } };
const base: Operation = { id: "op-1", title: "t", objective: "AI 트렌드 쇼츠", createdAt: 1, updatedAt: 1, status: "planning", tasks: [], log: [], calls: 0, callLimit: 20, reviewRounds: 0, costUsd: 0 };
let checkpoints = 0;
const done = await runOperation(base, { settings, units: UNITS, signal: new AbortController().signal, onUpdate: () => {}, onCheckpoint: () => { checkpoints++; } });
console.log("calls:", calls.join(","));
console.log(done.log.map(l=>l.text).join("\n"));
ok(done.status === "done" && done.finalReport === "결론: 성공", "operation done with final report");
ok(done.title === "테스트 작전", "title from plan");
const recon = done.tasks.find(t=>t.unitId==="recon")!;
ok(recon.attempts[0].sourcesMissing && recon.attempts[0].verdict === "reject" && recon.attempts.length === 2 && recon.status === "approved", "unsourced recon auto-rejected then fixed");
const sf = done.tasks.find(t=>t.unitId==="shortform")!;
ok(sf.attempts[0].feedback === "훅을 더 세게" && sf.status === "approved", "shortform feedback round");
ok(done.reviewRounds === 2 && done.calls === calls.length, `reviews=2, calls counted (${done.calls})`);
ok(done.costUsd > 0 && checkpoints >= 5, "cost + checkpoints");

// budget: tight cap
calls.length = 0; reconRound = 0; shortRound = 0;
const tight = await runOperation({ ...base, id: "op-2", callLimit: 6 }, { settings, units: UNITS, signal: new AbortController().signal, onUpdate: () => {}, onCheckpoint: () => {} });
console.log("tight calls:", calls.join(","), "|", tight.status, tight.calls, tight.error ?? "");
ok(tight.calls <= 6 && tight.status === "done", "respects cap and still reports");

// abort
const ctrl = new AbortController();
const p2 = runOperation({ ...base, id: "op-3" }, { settings, units: UNITS, signal: ctrl.signal, onUpdate: (o) => { if (o.status === "running") ctrl.abort(); }, onCheckpoint: () => {} });
const stopped = await p2;
ok(stopped.status === "stopped", "abort → stopped (" + stopped.status + ")");

// missing key
const nokey = await runOperation({ ...base, id: "op-4" }, { settings: { ...settings, keys: { ...settings.keys, anthropic: "", openai: "", gemini: "" } }, units: UNITS, signal: new AbortController().signal, onUpdate: () => {}, onCheckpoint: () => {} });
ok(nokey.status === "failed" && /키가 없어요/.test(nokey.error ?? ""), "missing key → failed: " + nokey.error);
console.log(fail ? `${fail} FAILED` : "ALL PASS");
