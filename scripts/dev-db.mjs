// Local PostgreSQL for development, no system install needed.
// Production: point DATABASE_URL at a real PostgreSQL 15+ server and skip this script.
import EmbeddedPostgres from "embedded-postgres";
import { existsSync } from "node:fs";
import path from "node:path";

const dataDir = path.resolve(".pgdata");
const port = Number(process.env.PGPORT || 54399);

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: "fundirs",
  password: "fundirs",
  port,
  persistent: true,
  onLog: () => {},
});

const fresh = !existsSync(path.join(dataDir, "PG_VERSION"));
if (fresh) await pg.initialise();
await pg.start();
if (fresh) await pg.createDatabase("fundirs");

console.log(`PostgreSQL ready: postgresql://fundirs:fundirs@127.0.0.1:${port}/fundirs`);

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
setInterval(() => {}, 1 << 30);
