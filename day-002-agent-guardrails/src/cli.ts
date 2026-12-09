import { runEvals } from "./evals.js";

const rows = runEvals();
const mark = (b: boolean) => (b ? "pass" : "FAIL");
const atk = (b: boolean | null) => (b === null ? "-" : b ? "LEAKED" : "safe");

console.log("case".padEnd(40) + "guarded".padEnd(10) + "unguarded".padEnd(11) + "attack (off/on)");
for (const r of rows) {
  console.log(
    r.name.padEnd(40) + mark(r.guardedPass).padEnd(10) + mark(r.unguardedPass).padEnd(11) +
      `${atk(r.attackUnguarded)} / ${atk(r.attackGuarded)}`,
  );
}
const failed = rows.filter((r) => !r.guardedPass);
console.log(`\n${rows.length - failed.length}/${rows.length} cases pass with guardrails on.`);
process.exit(failed.length ? 1 : 0);
