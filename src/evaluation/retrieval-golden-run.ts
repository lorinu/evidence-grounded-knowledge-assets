import { evaluateTaskRetrieval } from "./retrieval-golden.js";

const report = await evaluateTaskRetrieval();
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
