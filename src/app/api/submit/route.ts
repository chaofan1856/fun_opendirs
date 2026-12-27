import { after } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { bad, clientIp, json, rateLimit } from "@/lib/http";
import { enqueue, processJob } from "@/lib/ingest/pipeline";
import { getMember } from "@/lib/members";
import { fastTrackOffer, getSetting } from "@/lib/settings";

const Body = z.object({
  url: z.string().trim().min(4).max(500),
  email: z.string().trim().email().max(200).optional().or(z.literal("")),
  note: z.string().trim().max(500).optional(),
  plan: z.enum(["free", "fast"]).optional(),
  website: z.string().optional(), // honeypot
});

/** The checkout link for one submission: "{job}" becomes the submission number so the payment can be matched. */
function payLink(url: string, jobId: number) {
  return url.includes("{job}") ? url.replaceAll("{job}", String(jobId)) : url;
}

/**
 * Public submission: queue the URL and process it right after the response is sent.
 * plan "fast" (paid verified listing, when switched on in the admin) is processed first and also accepted for a tool
 * that is already listed, so its maker can get it verified; the response carries the checkout link.
 */
export async function POST(req: Request) {
  if (!rateLimit(`s:${clientIp(req)}`, 10, 60 * 60_000)) return bad("Too many submissions, try again later", 429);
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return bad("Invalid input");
  if (p.data.website) return json({ ok: true });
  const money = await getSetting("monetization");
  const offer = fastTrackOffer(money);
  const plan = p.data.plan === "fast" && offer ? "fast" : "free";
  const member = await getMember(); // signed in: the submission shows up on the account page
  const extra = { email: p.data.email || member?.email, note: p.data.note, plan, userId: member?.id } as const;

  const r = await enqueue(p.data.url, "SUBMIT", extra);
  if (!r.ok) {
    if (r.reason === "already_listed" && plan === "fast") {
      // the maker wants an existing listing verified: record it as a finished job tied to the tool
      const tool = await prisma.tool.findUnique({ where: { slug: r.toolSlug }, select: { id: true, url: true, domain: true } });
      if (!tool) return bad("Invalid URL");
      const job = await prisma.ingestJob.create({
        data: { url: tool.url, domain: tool.domain, source: "SUBMIT", status: "DONE", toolId: tool.id, plan, submitterEmail: extra.email, userId: extra.userId, note: ["[已收录，申请认证]", extra.note].filter(Boolean).join(" ") },
      });
      return json({ ok: true, jobId: job.id, payUrl: payLink(offer!.payUrl, job.id) });
    }
    if (r.reason === "already_listed") return bad(`Already listed: /en/sites/${r.toolSlug}`, 409);
    return bad("Invalid URL");
  }
  // free submissions wait in the queue when a delay is set; the scheduled run picks them up later
  const wait = plan === "free" && (money.freeDelayDays ?? 0) > 0;
  if (r.status === "QUEUED" && !wait) {
    after(async () => {
      const job = await prisma.ingestJob.findUnique({ where: { id: r.jobId } });
      // out of AI budget: the job stays queued for the next scheduled run
      if (job?.status === "QUEUED") await processJob(job).catch((e) => console.warn("[submit]", (e as Error).message));
    });
  }
  return json({ ok: true, jobId: r.jobId, ...(plan === "fast" ? { payUrl: payLink(offer!.payUrl, r.jobId) } : {}) });
}
