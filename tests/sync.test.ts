import { syncOnce, type SyncApi } from "../lib/sync-engine";
import { combineLedgers } from "../lib/usage";
import { SYNC_KEY_RE } from "../lib/sync-protocol";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("ok  ", m); };
class Mem { m = new Map<string,string>(); getItem(k: string){return this.m.has(k)?this.m.get(k)!:null} setItem(k: string,v: string){this.m.set(k,v)} removeItem(k: string){this.m.delete(k)} }
// 가짜 서버 (ct_sync_put과 같은 규칙)
const server = new Map<string, { rev: number; data: unknown }>();
let putCount = 0; let sentBodies = "";
let hook: (() => void) | null = null;
const api: SyncApi = {
  list: async () => [...server].map(([key, v]) => ({ key, rev: v.rev })),
  fetch: async (keys) => { hook?.(); return keys.filter((k) => server.has(k)).map((k) => ({ key: k, ...server.get(k)! })); },
  put: async (key, data, baseRev) => {
    if (!SYNC_KEY_RE.test(key)) throw new Error("bad key " + key);
    putCount++; sentBodies += JSON.stringify(data);
    const cur = server.get(key);
    if (!cur) { server.set(key, { rev: 1, data: JSON.parse(JSON.stringify(data)) }); return { ok: true, rev: 1 }; }
    if (cur.rev !== baseRev) return { ok: false, rev: cur.rev, data: cur.data };
    server.set(key, { rev: cur.rev + 1, data: JSON.parse(JSON.stringify(data)) }); return { ok: true, rev: cur.rev + 1 };
  },
};
const J = (s: Storage, k: string) => JSON.parse(s.getItem("commandtalk:" + k) ?? "null");
const set = (s: Storage, k: string, v: unknown) => s.setItem("commandtalk:" + k, JSON.stringify(v));
const msg = (id: string, t: number, content = id) => ({ id, role: "user", content, createdAt: t });

const pc = new Mem() as unknown as Storage, phone = new Mem() as unknown as Storage;
set(pc, "settings", { keys: { anthropic: "sk-ant-PCSECRET", openai: "", gemini: "", github: "ghp_PC", search: "" }, unitModels: { recon: "m1" }, githubRepo: "me/repo", opCallLimit: 30, board: { url: "", key: "", secret: "BS" } });
set(pc, "histories", { recon: [msg("a", 1), msg("b", 2)] });
set(pc, "assets", { target: 7e7, accounts: [{ id: "p", name: "파킹", balance: 5_000_000 }], updatedAt: 100 });
set(pc, "usage", { days: { "2026-12-07": { recon: 0.5 } }, monthlyBudgetUsd: 10, budgetSetAt: 5 });

let r = await syncOnce(pc, api);
ok(r.pushed >= 4 && server.has("prefs") && server.has("histories:recon"), "PC 첫 업로드");
ok(!sentBodies.includes("PCSECRET") && !sentBodies.includes("ghp_PC") && !sentBodies.includes('"BS"'), "API 키·보드 비밀키는 서버로 안 감");

// 폰: 새 기기, 기본값만 있음
set(phone, "settings", { keys: { anthropic: "sk-ant-PHONE", openai: "", gemini: "", github: "", search: "" }, unitModels: {}, githubRepo: "", opCallLimit: 20, board: { url: "", key: "", secret: "" } });
set(phone, "assets", { target: 7e7, accounts: [], updatedAt: null });
set(phone, "histories", {});
r = await syncOnce(phone, api);
ok(J(phone, "assets").accounts[0].balance === 5_000_000, "폰 기본 자산이 PC 진짜 자산을 덮지 않음");
ok(J(phone, "histories").recon.length === 2, "폰이 PC 대화 받음");
ok(J(phone, "settings").keys.anthropic === "sk-ant-PHONE" && J(phone, "settings").githubRepo === "me/repo", "폰 키 유지 + 설정 받음");
ok(Boolean(server.get("assets")!.data) && (server.get("assets")!.data as any).accounts.length === 1, "서버 자산 그대로");

// 양쪽이 같은 팀에 따로 메시지 → 합쳐짐
set(phone, "histories", { recon: [...J(phone, "histories").recon, msg("p1", 10)] });
set(pc, "histories", { recon: [...J(pc, "histories").recon, msg("c1", 11)] });
await syncOnce(phone, api); await syncOnce(pc, api); await syncOnce(phone, api);
const ids = (s: Storage) => J(s, "histories").recon.map((m: any) => m.id).join(",");
ok(ids(pc) === "a,b,p1,c1" && ids(phone) === "a,b,p1,c1", "동시 메시지 합치기: " + ids(pc));

// 대화 지우기 전파
set(pc, "histories", {});
await syncOnce(pc, api); await syncOnce(phone, api);
ok(!J(phone, "histories").recon, "PC에서 지운 대화가 폰에서도 지워짐");

// 동기화 중(받는 사이)에 새 메시지가 생겨도 안 사라짐
set(phone, "histories", { recon: [msg("x", 20)] }); await syncOnce(phone, api);
set(pc, "histories", { recon: [msg("x", 20), msg("y", 21)] }); await syncOnce(pc, api);
hook = () => { set(phone, "histories", { recon: [msg("x", 20), msg("late", 22)] }); hook = null; };
await syncOnce(phone, api);
ok(ids(phone).includes("late") && ids(phone).includes("y"), "동기화 도중 새 메시지 보존: " + ids(phone));
await syncOnce(pc, api);
ok(ids(pc).includes("late"), "그리고 PC로 전달");

// 변화 없으면 아무것도 안 올림
const before = putCount; await syncOnce(pc, api); await syncOnce(phone, api);
ok(putCount === before, "변화 없으면 업로드 0");

// 비용: 기기별 장부 → 합산, 예산은 최근 설정
set(phone, "usage", { days: { "2026-12-07": { recon: 0.25 } }, monthlyBudgetUsd: 20, budgetSetAt: 9 });
await syncOnce(phone, api); await syncOnce(pc, api);
const combined = combineLedgers(J(pc, "usage"), J(pc, "usage-remote"));
ok(Math.abs(combined.days["2026-12-07"].recon - 0.75) < 1e-9 && combined.monthlyBudgetUsd === 20, "비용 합산 0.75, 예산은 최근 설정 $20");
ok(Math.abs(J(pc, "usage").days["2026-12-07"].recon - 0.5) < 1e-9, "PC 자기 장부는 그대로 (중복 없음)");

// 지침: 팀별 최신
set(pc, "unit-tweaks", { recon: { current: "짧게", history: [], updatedAt: 50 } });
set(phone, "unit-tweaks", { macro: { current: "표로", history: [], updatedAt: 60 } });
await syncOnce(pc, api); await syncOnce(phone, api); await syncOnce(pc, api);
ok(J(pc, "unit-tweaks").recon && J(pc, "unit-tweaks").macro && J(phone, "unit-tweaks").recon, "지침 팀별 합치기");
console.log("ALL PASS");
