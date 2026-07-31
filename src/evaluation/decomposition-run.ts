import { evaluateDecomposition } from "./decomposition.js";

const report = await evaluateDecomposition();
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
