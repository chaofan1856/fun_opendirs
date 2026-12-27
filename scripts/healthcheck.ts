import { prisma } from "../src/lib/db";
import { healthCheck } from "../src/lib/ingest/pipeline";

healthCheck(Number(process.argv[2]) || 100)
  .then((r) => console.log(r))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
