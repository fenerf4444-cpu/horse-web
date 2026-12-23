/** `npx tsx tools/qa/checks.ts` prints the headless race checks and exits non-zero on failure. */
import { runAutomatedTestSuite } from '../../src/engine/AutomatedTestSystem';

const r = runAutomatedTestSuite();
for (const c of r.physicsChecks) console.log(`${c.passed ? 'ok  ' : 'FAIL'} ${c.name} | ${c.detail}`);
for (const s of r.strategyComparison) console.log(JSON.stringify(s));
process.exit(r.physicsChecks.every((c) => c.passed) ? 0 : 1);
