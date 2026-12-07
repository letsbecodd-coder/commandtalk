// tests/*.test.ts를 하나씩 따로 실행해요 (각 테스트가 가짜 localStorage를 따로 쓰도록 프로세스를 나눠요)
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const jitiCli = path.join(path.dirname(require.resolve("jiti/package.json")), "lib", "jiti-cli.mjs");
const dir = path.resolve(import.meta.dirname, "..", "tests");
const files = readdirSync(dir).filter((f) => f.endsWith(".test.ts")).sort();

let failed = 0;
for (const f of files) {
  const r = spawnSync(process.execPath, [jitiCli, path.join(dir, f)], { encoding: "utf8" });
  const ok = r.status === 0;
  if (!ok) failed++;
  console.log(`${ok ? "✅" : "❌"} ${f}`);
  if (!ok) console.log((r.stdout ?? "") + (r.stderr ?? ""));
}
console.log(`\n${files.length - failed}/${files.length} 통과`);
process.exit(failed ? 1 : 0);
