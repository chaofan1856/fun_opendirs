// Uses isolated, disposable databases on the configured PostgreSQL server.
// Run only against a local/test server with CREATE DATABASE permission.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

const root = fileURLToPath(new URL("../", import.meta.url));
const url = new URL(process.env.DATABASE_URL);
assert(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname), "Use a local test database server");
const admin = new PrismaClient({ datasourceUrl: url.href });
const temp = mkdtempSync(path.join(tmpdir(), "fundirs-migrations-"));
const created = [];
const baseline = readdirSync(path.join(root, "prisma/migrations")).filter((d) => /^\d/.test(d)).sort()[0];
const schema = readFileSync(path.join(root, "prisma/schema.prisma"), "utf8");

function cli(args, databaseUrl, cwd, expected = 0) {
  const result = spawnSync(process.execPath, [path.join(root, "node_modules/prisma/build/index.js"), ...args], {
    cwd, env: { ...process.env, DATABASE_URL: databaseUrl, CHECKPOINT_DISABLE: "1" }, encoding: "utf8",
  });
  assert.equal(result.status, expected, `${args.join(" ")}\n${result.stdout}\n${result.stderr}`);
}

try {
  for (const mode of ["empty", "existing"]) {
    const name = `fundirs_test_${process.pid}_${Date.now()}_${mode}`;
    await admin.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
    created.push(name);
    const testUrl = new URL(url);
    testUrl.pathname = `/${name}`;
    const cwd = path.join(temp, mode);
    mkdirSync(cwd);
    cpSync(path.join(root, "prisma"), path.join(cwd, "prisma"), { recursive: true });
    const schemaPath = path.join(cwd, "prisma/schema.prisma");
    const check = ["migrate", "diff", "--from-schema-datasource", schemaPath, "--to-schema-datamodel", schemaPath, "--exit-code"];
    const db = new PrismaClient({ datasourceUrl: testUrl.href });
    try {
      if (mode === "existing") {
        // Reproduce the pre-Migrate schema without a migration history table.
        // Use the immutable baseline, not today's schema (which will evolve).
        cli(["db", "execute", "--file", path.join(root, `prisma/migrations/${baseline}/migration.sql`),
          "--schema", schemaPath], testUrl.href, cwd);
        await db.setting.create({ data: { key: "migration-test", value: { preserved: true } } });
        cli(["migrate", "resolve", "--applied", baseline], testUrl.href, cwd);
      }
      cli(["migrate", "deploy"], testUrl.href, cwd);
      cli(["migrate", "deploy"], testUrl.href, cwd);
      cli(check, testUrl.href, cwd);

      // A schema change without SQL must be detectable by the deploy guard.
      writeFileSync(schemaPath, schema.replace("model Setting {", "model Setting {\n  deployProbe String?"));
      cli(check, testUrl.href, cwd, 2);
      const migration = path.join(cwd, "prisma/migrations/20990101000000_add_probe");
      mkdirSync(migration);
      cli(["migrate", "diff", "--from-schema-datamodel", path.join(root, "prisma/schema.prisma"),
        "--to-schema-datamodel", schemaPath, "--script", "--output", path.join(migration, "migration.sql")], testUrl.href, cwd);
      cli(["migrate", "deploy"], testUrl.href, cwd);
      cli(["migrate", "deploy"], testUrl.href, cwd);
      cli(check, testUrl.href, cwd);
      if (mode === "existing") {
        assert.deepEqual((await db.setting.findUniqueOrThrow({ where: { key: "migration-test" } })).value, { preserved: true });
      }
      const failed = path.join(cwd, "prisma/migrations/20990102000000_failed_probe");
      mkdirSync(failed);
      writeFileSync(path.join(failed, "migration.sql"), "SELECT 1 / 0;\n");
      cli(["migrate", "deploy"], testUrl.href, cwd, 1);
      cli(["migrate", "deploy"], testUrl.href, cwd, 1);
      console.log(`${mode}: baseline, repeat deploy, missing SQL, add field and failed migration checks passed`);
    } finally {
      await db.$disconnect();
    }
  }
} finally {
  for (const name of created) await admin.$executeRawUnsafe(`DROP DATABASE "${name}" WITH (FORCE)`);
  await admin.$disconnect();
  assert.equal(path.dirname(path.resolve(temp)), path.resolve(tmpdir()));
  assert(path.basename(temp).startsWith("fundirs-migrations-"));
  rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
