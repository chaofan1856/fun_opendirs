import { getPushConfig } from "@/lib/indexing";

export const dynamic = "force-dynamic";

/** IndexNow key file; referenced as keyLocation when pushing URLs (see src/lib/indexing.ts). */
export async function GET() {
  const { indexNowKey } = await getPushConfig();
  if (!indexNowKey) return new Response("Not found", { status: 404 });
  return new Response(indexNowKey, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=300" } });
}
