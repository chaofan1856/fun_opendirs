// npm run translate            translate up to 20 tools that miss any locale
// npm run translate -- 100     raise the limit
import { prisma } from "../src/lib/db";
import { translateAll } from "../src/lib/ingest/translate";

translateAll(Number(process.argv[2]) || 20)
  .then((r) => {
    console.log(`Still missing translations before this run: ${r.pending} tools`);
    console.table(r.results.map((x) => ({ toolId: x.toolId, translated: x.translated.join(","), note: ("skipped" in x && x.skipped) || ("error" in x && x.error) || "" })));
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
