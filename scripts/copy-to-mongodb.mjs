import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { createHash } from "node:crypto";

export function canonical(value) {
  if (typeof value === "bigint") return { $bigint: value.toString() };
  if (value instanceof Date) return { $date: value.toISOString() };
  if (value instanceof Uint8Array) return { $bytes: Buffer.from(value).toString("base64") };
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  return value;
}
const digest = row => createHash("sha256").update(JSON.stringify(canonical(row))).digest("hex");
export function targetDatabase(url) {
  if (!/^mongodb(?:\+srv)?:\/\//.test(url ?? "")) throw new Error("Set MONGODB_DATABASE_URL to the dedicated target database.");
  const database = new URL(url).pathname.slice(1);
  if (!database || ["admin", "local", "config"].includes(database)) throw new Error("Use a named application database, not a MongoDB system database.");
  return database;
}
export async function copyDatabase({ source, target, models, write = false }) {
  // Check all target collections before writing anything. Identical rows allow a
  // stopped copy to resume; unrelated or modified rows always stop the copy.
  for (const model of models) {
    const delegate = model.name[0].toLowerCase() + model.name.slice(1);
    const key = model.fields.find(f => f.isId)?.name;
    if (!key) throw new Error(`No stable identifier for ${model.name}.`);
    const src = source[delegate], dst = target[delegate];
    let cursor;
    for (;;) {
      const rows = await dst.findMany({ take: model.name === "QADocument" ? 2 : 100, orderBy: { [key]: "asc" }, ...(cursor ? { cursor: { [key]: cursor }, skip: 1 } : {}) });
      if (!rows.length) break;
      for (const row of rows) {
        const original = await src.findUnique({ where: { [key]: row[key] } });
        if (!original || digest(original) !== digest(row)) throw new Error(`Target conflict in ${model.name}. Use a dedicated target or restore the verified copy. No overwrite was attempted.`);
      }
      cursor = rows.at(-1)[key];
    }
  }
  const report = [];
  for (const model of models) {
    const delegate = model.name[0].toLowerCase() + model.name.slice(1);
    const key = model.fields.find(f => f.isId).name;
    const src = source[delegate], dst = target[delegate];
    let cursor, checked = 0;
    for (;;) {
      const rows = await src.findMany({ take: model.name === "QADocument" ? 2 : 100, orderBy: { [key]: "asc" }, ...(cursor ? { cursor: { [key]: cursor }, skip: 1 } : {}) });
      if (!rows.length) break;
      for (const row of rows) {
        const existing = await dst.findUnique({ where: { [key]: row[key] } });
        if (existing && digest(existing) !== digest(row)) throw new Error(`Target changed during copy in ${model.name}. Freeze all writers before retrying.`);
        if (!existing && write) await dst.create({ data: row });
        if (write) {
          const saved = await dst.findUnique({ where: { [key]: row[key] } });
          if (digest(saved) !== digest(row)) throw new Error(`Verification failed in ${model.name}.`);
        }
        checked++;
      }
      cursor = rows.at(-1)[key];
    }
    const sourceCount = await src.count(), targetCount = await dst.count();
    if (sourceCount !== checked || (write && targetCount !== checked)) throw new Error(`Counts changed in ${model.name}. Keep writes frozen and investigate.`);
    report.push({ collection: model.name, source: sourceCount, target: targetCount, verified: write ? checked : 0 });
  }
  return report;
}
async function main() {
  const write = process.argv.includes("--write");
  const dbName = targetDatabase(process.env.MONGODB_DATABASE_URL);
  if (!process.env.SOURCE_DATABASE_URL) throw new Error("Set SOURCE_DATABASE_URL privately in the terminal.");
  if (write && (!process.argv.includes("--source-frozen") || !process.argv.includes(`--confirm-target=${dbName}`))) throw new Error("Writing requires --source-frozen and --confirm-target=<target database name>. Stop source and target web/worker/scheduler processes first.");
  const sourceModule = await import(pathToFileURL(resolve("node_modules/.prisma/agentqa-copy-source/index.js")));
  const targetModule = await import(pathToFileURL(resolve("node_modules/.prisma/agentqa-copy-target/index.js")));
  const source = new sourceModule.PrismaClient(), target = new targetModule.PrismaClient();
  try {
    const result = await copyDatabase({ source, target, models: sourceModule.Prisma.dmmf.datamodel.models, write });
    console.table(result);
    console.log(write ? "Copy verified. Keep both sides frozen until the application cutover." : "Read-only preflight complete. No records copied.");
  } finally { await source.$disconnect(); await target.$disconnect(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main().catch(() => {
  // Database exceptions can contain URLs, session tokens or full record data.
  console.error("MongoDB copy stopped. Check connectivity, frozen writers, schema/index setup and dedicated target configuration. No source data was modified. Do not paste connection strings into logs or chat.");
  process.exitCode = 1;
});
