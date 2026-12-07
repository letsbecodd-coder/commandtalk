import { addUsage, budgetBlock, EMPTY_LEDGER, summarize, formatUsd } from "../lib/usage";
import { buildBackup, planRestore } from "../lib/backup";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("ok", m); };
const now = new Date(2026, 11, 7, 12);
let l = addUsage(EMPTY_LEDGER, "recon", 0.5, now);
l = addUsage(l, "recon", 0.25, now);
l = addUsage(l, "chief", 1, new Date(2026, 11, 1));
l = addUsage(l, "chief", 9, new Date(2026, 10, 30)); // 지난달
const s = summarize(l, now);
ok(Math.abs(s.today - 0.75) < 1e-9 && Math.abs(s.month - 1.75) < 1e-9, "today/month");
ok(s.byBucket[0].bucket === "chief" && s.recent.length === 14 && s.recent[13].usd === 0.75, "buckets/recent");
ok(budgetBlock({ ...l, monthlyBudgetUsd: 0 }, now) === null, "no budget");
ok(budgetBlock({ ...l, monthlyBudgetUsd: 2 }, now) === null, "under budget");
ok(typeof budgetBlock({ ...l, monthlyBudgetUsd: 1.5 }, now) === "string", "over budget blocks");
ok(addUsage(l, "x", 0, now) === l && formatUsd(0.004) === "<$0.01", "zero/format");
let big = EMPTY_LEDGER; for (let i = 0; i < 450; i++) big = addUsage(big, "a", 0.01, new Date(2025, 0, 1 + i));
ok(Object.keys(big.days).length === 400, "keeps 400 days");

class Mem { m = new Map<string,string>(); getItem(k: string){return this.m.get(k) ?? null} setItem(k: string,v: string){this.m.set(k,v)} }
const src = new Mem() as unknown as Storage;
src.setItem("commandtalk:settings", JSON.stringify({ keys: { anthropic: "sk-ant-SECRET", openai: "", gemini: "", github: "ghp_X", search: "" }, board: { url: "u", key: "k", secret: "BOARDSECRET" }, githubRepo: "a/b" }));
src.setItem("commandtalk:histories", JSON.stringify({ recon: [{ id: "1" }] }));
src.setItem("other:key", "1");
const b = buildBackup(src, now);
const txt = JSON.stringify(b);
ok(!txt.includes("SECRET") && !txt.includes("ghp_") && !txt.includes("other:key") && txt.includes("a/b"), "backup strips secrets");
const dst = new Mem() as unknown as Storage;
dst.setItem("commandtalk:settings", JSON.stringify({ keys: { anthropic: "sk-ant-LOCAL" }, board: { url: "", key: "", secret: "LOCALSECRET" } }));
const tampered = { ...b, data: { ...b.data, "evil:key": 1 } };
const plan = planRestore(JSON.stringify(tampered), dst);
const st = JSON.parse(plan.entries.find(([k]) => k === "commandtalk:settings")![1]);
ok(st.keys.anthropic === "sk-ant-LOCAL" && st.board.secret === "LOCALSECRET" && st.githubRepo === "a/b", "restore keeps local keys");
ok(!plan.entries.some(([k]) => k === "evil:key"), "unknown keys ignored");
for (const bad of ["nope", "{}", JSON.stringify({ app: "commandtalk", version: 99, data: {} })]) {
  let threw = false; try { planRestore(bad, dst); } catch { threw = true; } ok(threw, "rejects " + bad.slice(0, 20));
}
console.log("ALL PASS");
