import { mkdir, writeFile } from "node:fs/promises";
import raw from "../app/fixtures/equipment-option2.proposed.json";
import { auditEquipmentDataset } from "../app/services/products/equipment-audit";
const report = auditEquipmentDataset(raw.products, raw.questions);
const dir = "outputs/equipment-dataset-2026-11-06";
await mkdir(dir, { recursive: true });
await writeFile(
  `${dir}/fixture-integrity.json`,
  JSON.stringify(report, null, 2),
);
console.log(
  `${report.productCount} products, ${report.questionCount} questions, ${report.issues.length} integrity/review findings. Accuracy remains withheld.`,
);
