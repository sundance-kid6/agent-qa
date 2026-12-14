import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
const source = process.argv.includes("--source=sqlite") ? "sqlite" : "postgres";
const dir = resolve("node_modules/.agentqa-copy-schemas");
await mkdir(dir, { recursive: true });
for (const [name, path, envName] of [
  ["source", source === "sqlite" ? "app/db/schema.prisma" : "app/db/postgres/schema.prisma", "SOURCE_DATABASE_URL"],
  ["target", "app/db/mongodb/schema.prisma", "MONGODB_DATABASE_URL"],
]) {
  let schema = await readFile(path, "utf8");
  schema = schema.replace('env("DATABASE_URL")', `env("${envName}")`)
    .replace('provider = "prisma-client-js"', `provider = "prisma-client-js"\n  output = ${JSON.stringify(resolve(`node_modules/.prisma/agentqa-copy-${name}`))}`);
  const file = resolve(dir, `${name}.prisma`);
  await writeFile(file, schema);
  execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "generate", "--schema", file], { stdio: "inherit" });
}
console.log("Copy clients ready. Application client was not changed.");
