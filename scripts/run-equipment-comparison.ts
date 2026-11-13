import dotenv from "dotenv";
dotenv.config();
import {
  mkdir,
  readFile,
  writeFile,
  rename,
  open,
  unlink,
  access,
} from "node:fs/promises";
import { resolve, join } from "node:path";
import {
  equipmentExperimentSchema,
  experimentHash,
  runEquipmentComparison,
} from "../app/services/products/equipment-experiment.server";
import { askProductModel } from "../app/services/products/model.server";
const input = resolve(
  process.argv[2] ?? "app/fixtures/equipment-option2.review-candidate.json",
);
const fixture = equipmentExperimentSchema.parse(
  JSON.parse(await readFile(input, "utf8")),
);
if (process.argv.includes("--fingerprint")) {
  console.log(experimentHash(fixture));
  process.exit(0);
}
const directory = resolve(
  process.argv[3] ??
    "outputs/equipment-dataset-2026-11-06/comparison-readiness",
);
await mkdir(directory, { recursive: true });
const lock = join(directory, ".run.lock");
const handle = await open(lock, "wx").catch(() => {
  throw new Error(
    "This output directory is locked; no duplicate model calls started.",
  );
});
const output = join(directory, "comparison.json");
const atomicSave = async (value: unknown) => {
  const tmp = join(directory, "comparison.tmp.json");
  await writeFile(tmp, JSON.stringify(value, null, 2) + "\n");
  await rename(tmp, output);
};
try {
  let exists = false;
  try {
    await access(output);
    exists = true;
  } catch {}
  if (exists)
    throw new Error(
      "Results already exist. Use a fresh output directory; existing evidence will not be overwritten.",
    );
  let cachedProbes = new Map<string, { answer: any; raw: any; elapsedMs: number }>();
  if (process.env.QA_EXPERIMENT_CACHE) {
    try {
      const prior = JSON.parse(await readFile(resolve(process.env.QA_EXPERIMENT_CACHE), "utf8"));
      if (Array.isArray(prior.results)) {
        for (const r of prior.results) {
          if (r.transport === "answered" && r.answer && r.raw) {
            cachedProbes.set(`${r.arm}:${r.question}`, {
              answer: r.answer,
              raw: r.raw,
              elapsedMs: r.elapsedMs,
            });
          }
        }
      }
    } catch {}
  }
  const result = await runEquipmentComparison(
    fixture,
    async (question, products) => {
      process.env.QA_PRODUCT_DEMO_ENABLED = "1";
      const arm = products.some((p) => Object.keys(p.metafields || {}).length > 0)
        ? "enriched"
        : "baseline";
      const cached = cachedProbes.get(`${arm}:${question}`);
      if (cached) return cached;
      return askProductModel(question, products);
    },
    async (results) => {
      await atomicSave({
        status: "in_progress",
        datasetHash: experimentHash(fixture),
        accuracy: null,
        results,
      });
      console.log(
        `${results.length}/${fixture.questions.length * 2} attempt records saved`,
      );
    },
  );
  await atomicSave(result);
  console.log(
    JSON.stringify(
      {
        status: result.status,
        modelCalls: result.modelCalls,
        baselineAccuracy: result.baselineAccuracy,
        enrichedAccuracy: result.enrichedAccuracy,
        reasons: result.reasons,
      },
      null,
      2,
    ),
  );
  if (result.status === "incomplete") process.exitCode = 1;
} finally {
  await handle.close();
  await unlink(lock);
}
