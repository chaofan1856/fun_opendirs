import type { Prisma } from "@prisma/client";
import { revalidatePath, revalidateTag } from "next/cache";
import { after } from "next/server";
import { prisma } from "@/lib/db";
import { bad, checkSecret, clientIp, json, rateLimit } from "@/lib/http";
import { getPushConfig, pushUrls, toolUrls } from "@/lib/indexing";
import { discover, enqueue, healthCheck, runQueue } from "@/lib/ingest/pipeline";
import { translateAll, translateTool } from "@/lib/ingest/translate";
import { LOCALES } from "@/lib/site";
import { toolPaths } from "@/lib/url";
import * as content from "@/lib/admin-content";
import * as nl from "@/lib/admin-newsletter";
import { createToolManual, existingTagIds, parseFunFields, parseLogoUrl, prefillTool, toolUrl } from "@/lib/admin-tools";
import { LOCALIZED_FIELDS as LOCALIZED, TOOL_EDIT_KEYS } from "@/lib/fun";
import { visitReport } from "@/lib/ga";
import { CATEGORY_SLOTS, PLACEMENT_KEYS, SPONSOR_KEY } from "@/lib/ads";
import { getDict } from "@/lib/i18n";
import { CATALOG_TAG } from "@/lib/queries";
import { deleteMember, listMembers, saveMemberGate, setMemberBlocked } from "@/lib/members";
import { recomputeRating } from "@/lib/reviews";
import { shieldSnapshot, unban } from "@/lib/shield";

/** Name of an ad slot as the admin shows it. */
const slotName = (p: { key: string; name: string; label: unknown }) => (p.label as { zh?: string } | null)?.zh || getDict("zh").placementNames[p.key] || p.name;

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const toolRow = {
  id: true, slug: true, name: true, url: true, status: true, source: true, qualityScore: true, featured: true, verified: true,
  minutes: true, moods: true, sound: true, warning: true, textLang: true, signup: true, logoUrl: true, imageUrl: true,
  tagline: true, description: true, views: true, clicks: true, createdAt: true, categoryId: true,
  category: { select: { slug: true, name: true } },
} satisfies Prisma.ToolSelect;

/** Single admin endpoint: GET ?op=..., POST {op, ...}. Auth: ADMIN_TOKEN via cookie or Bearer header. */
export async function GET(req: Request) {
  if (!checkSecret(req, "ADMIN_TOKEN")) return bad("Unauthorized", 401);
  const sp = new URL(req.url).searchParams;
  const op = sp.get("op");
  switch (op) {
    case "stats": {
      const [published, pending, dead, queued, review, reviews, campaigns, adTotals, logs, inquiries] = await Promise.all([
        prisma.tool.count({ where: { status: "PUBLISHED" } }),
        prisma.tool.count({ where: { status: "PENDING" } }),
        prisma.tool.count({ where: { status: "DEAD" } }),
        prisma.ingestJob.count({ where: { status: "QUEUED" } }),
        prisma.ingestJob.count({ where: { status: "NEEDS_REVIEW" } }),
        prisma.review.count({ where: { status: "PENDING" } }),
        prisma.adCampaign.count({ where: { status: "ACTIVE", endAt: { gt: new Date() } } }),
        prisma.adCampaign.aggregate({ _sum: { impressions: true, clicks: true } }),
        prisma.indexingLog.findMany({ orderBy: { createdAt: "desc" }, take: 10 }),
        prisma.adInquiry.count({ where: { status: "NEW" } }),
      ]);
      return json({
        published, pending, dead, queued, review, reviews, campaigns, inquiries,
        impressions: adTotals._sum.impressions ?? 0, clicks: adTotals._sum.clicks ?? 0,
        aiEnabled: await content.aiStatus(), ...(await getPushConfig().then((c) => ({ indexNow: Boolean(c.indexNowKey), baidu: Boolean(c.baiduToken) }))),
        indexingLogs: logs,
      });
    }
    case "meta": {
      const [categories, placements, tools, tags, hubs] = await Promise.all([
        prisma.category.findMany({ orderBy: { sort: "asc" }, select: { id: true, slug: true, name: true } }),
        prisma.adPlacement.findMany({ select: { id: true, key: true, name: true, label: true } }).then((ps) => ps.map((p) => ({ id: p.id, key: p.key, name: slotName(p) }))),
        prisma.tool.findMany({ where: { status: "PUBLISHED" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
        prisma.tag.findMany({ orderBy: { slug: "asc" }, select: { id: true, slug: true, name: true } }),
        prisma.hub.findMany({ orderBy: { sort: "asc" }, select: { id: true, slug: true, name: true } }),
      ]);
      return json({ categories, placements, tools, tags, hubs });
    }
    case "tools": {
      const status = sp.get("status") || "PENDING";
      const q = sp.get("q") || "";
      const rows = await prisma.tool.findMany({
        where: { status: status as never, ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { url: { contains: q } }] } : {}) },
        orderBy: status === "PENDING" ? { createdAt: "desc" } : { views: "desc" },
        take: 200,
        select: toolRow,
      });
      return json(rows);
    }
    case "jobs":
      // unpaid verified-listing requests stay on top until an editor handles them
      return json(
        await prisma.ingestJob.findMany({
          orderBy: [{ updatedAt: "desc" }],
          take: 100,
          select: { id: true, url: true, status: true, source: true, error: true, attempts: true, toolId: true, submitterEmail: true, note: true, plan: true, paidAt: true, updatedAt: true, tool: { select: { slug: true, verified: true, status: true } } },
        }).then(async (recent) => {
          const open = await prisma.ingestJob.findMany({
            where: { plan: "fast", paidAt: null, id: { notIn: recent.map((r) => r.id) } },
            orderBy: { createdAt: "desc" },
            take: 50,
            select: { id: true, url: true, status: true, source: true, error: true, attempts: true, toolId: true, submitterEmail: true, note: true, plan: true, paidAt: true, updatedAt: true, tool: { select: { slug: true, verified: true, status: true } } },
          });
          return [...open, ...recent];
        }),
      );
    case "shield":
      return json(shieldSnapshot());
    case "affiliateCandidates":
      return json(await content.affiliateCandidates());
    case "sources":
      return json(await prisma.ingestSource.findMany({ orderBy: { id: "asc" } }));
    case "placements": {
      const now = new Date();
      const rows = await prisma.adPlacement.findMany({
        where: { key: { in: [...PLACEMENT_KEYS] } },
        include: { _count: { select: { campaigns: { where: { status: "ACTIVE", startAt: { lte: now }, endAt: { gt: now } } } } } },
      });
      const order = PLACEMENT_KEYS as readonly string[];
      return json(rows.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key)).map(({ _count, ...p }) => ({ ...p, name: slotName(p), running: _count.campaigns })));
    }
    case "campaigns":
      return json(await prisma.adCampaign.findMany({ orderBy: { createdAt: "desc" }, include: { placement: { select: { key: true } }, tool: { select: { name: true } }, category: { select: { slug: true } } } }));
    case "posts":
      return json(await content.listPostsAdmin());
    case "post":
      return json(await content.getPostAdmin(Number(sp.get("id"))));
    case "hubs":
      return json(await content.listHubsAdmin());
    case "searchTools":
      return json(await content.searchToolsAdmin(sp.get("q") || "", (sp.get("exclude") || "").split(",").map(Number).filter(Boolean)));
    case "settings":
      return json(await content.getSettingsAdmin());
    case "categories":
      return json(await content.listCategoriesAdmin());
    case "tags":
      return json(await content.listTagsAdmin());
    case "tool": {
      const t = await prisma.tool.findUnique({
        where: { id: Number(sp.get("id")) },
        include: { tags: { select: { tagId: true } } },
      });
      if (!t) return bad("Not found", 404);
      const { tags, ...rest } = t;
      return json({ ...rest, tagIds: tags.map((x) => x.tagId) });
    }
    case "members":
      return json(await listMembers(sp.get("q") || "", Number(sp.get("page")) || 1));
    case "subscribers":
      return json(await nl.listSubscribers(sp.get("q") || "", sp.get("status") || "", Number(sp.get("page")) || 1));
    case "subscribersCsv":
      return new Response(await nl.exportSubscribersCsv(sp.get("status") || ""), {
        headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="subscribers-${new Date().toISOString().slice(0, 10)}.csv"` },
      });
    case "newsletters":
      return json(await nl.listNewsletters());
    case "newsletter":
      return json(await nl.getNewsletter(Number(sp.get("id"))));
    case "newsletterPreview":
      try {
        return json(await nl.previewIssue(Number(sp.get("id")), sp.get("locale") || "zh"));
      } catch (e) {
        return bad((e as Error).message);
      }
    case "weeklyPicks":
      return json(await nl.weeklyPicks());
    case "analytics":
      return json(await content.getAnalyticsAdmin());
    case "visitReport":
      try {
        return json(await visitReport([7, 28, 90].includes(Number(sp.get("days"))) ? Number(sp.get("days")) : 28));
      } catch (e) {
        return bad((e as Error).message);
      }
    case "seo":
      return json(await content.getSeoAdmin());
    case "mailSettings":
      return json(await nl.getMailSettingsAdmin());
    case "aiModels":
      try {
        return json(await content.listAiModels());
      } catch (e) {
        return bad((e as Error).message);
      }
    case "faqDefaults":
      return json(content.faqDefaults());
    case "affiliates":
      return json(await content.listAffiliates(sp.get("q") || ""));
    case "inquiries":
      return json(await content.listInquiries());
    case "reviews":
      return json(await prisma.review.findMany({ where: { status: "PENDING" }, orderBy: { createdAt: "desc" }, take: 200, include: { tool: { select: { name: true, slug: true } } } }));
    default:
      return bad("Unknown op");
  }
}

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  if (b.op === "login") {
    // 10 tries per IP per 15 minutes: the token cannot be guessed by brute force
    if (!rateLimit(`login:${clientIp(req)}`, 10, 15 * 60_000)) return bad("Too many attempts, try again in 15 minutes", 429);
    if (!process.env.ADMIN_TOKEN || b.token !== process.env.ADMIN_TOKEN) return bad("Invalid token", 401);
    const res = json({ ok: true });
    res.headers.set("Set-Cookie", `wm_admin=${encodeURIComponent(b.token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000${process.env.NODE_ENV === "production" ? "; Secure" : ""}`);
    return res;
  }
  if (!checkSecret(req, "ADMIN_TOKEN")) return bad("Unauthorized", 401);
  const res = await handlePost(b);
  // any admin change may touch the cached catalog data (category counts, listings, hubs): refresh it in the background
  if (res.ok) revalidateTag(CATALOG_TAG, "max");
  return res;
}

async function handlePost(b: Record<string, any>): Promise<Response> {
  switch (b.op) {
    case "unban":
      unban(typeof b.ip === "string" && b.ip ? b.ip : undefined);
      return json({ ok: true });
    case "setMemberBlocked":
      return json(await setMemberBlocked(Number(b.id), Boolean(b.blocked)));
    case "deleteMember":
      return json(await deleteMember(Number(b.id)));
    case "saveMemberGate":
      await saveMemberGate(Boolean(b.gate));
      revalidatePath("/llms.txt");
      revalidatePath("/llms-full.txt");
      return json({ ok: true });
    case "logout": {
      const res = json({ ok: true });
      res.headers.set("Set-Cookie", "wm_admin=; Path=/; Max-Age=0");
      return res;
    }
    case "setToolStatus": {
      const tool = await prisma.tool.update({
        where: { id: Number(b.id) },
        data: { status: b.status, ...(b.status === "PUBLISHED" ? { publishedAt: new Date(), lastVerifiedAt: new Date() } : {}) },
      });
      await prisma.ingestJob.updateMany({ where: { toolId: tool.id, status: "NEEDS_REVIEW" }, data: { status: b.status === "PUBLISHED" ? "DONE" : "REJECTED" } });
      if (b.status === "PUBLISHED" || b.status === "DEAD" || b.status === "REJECTED") after(() => pushUrls(toolUrls(tool.slug)).then(() => {}));
      for (const p of toolPaths(tool.slug, LOCALES)) revalidatePath(p);
      return json({ ok: true });
    }
    case "updateTool": {
      const d = (b.data ?? {}) as Record<string, unknown>;
      const id = Number(b.id);
      // only whitelisted keys are accepted; anything else is refused instead of being silently dropped
      const unknown = Object.keys(d).filter((k) => !(TOOL_EDIT_KEYS as readonly string[]).includes(k));
      if (unknown.length) return bad(`不支持的字段：${unknown.join(", ")}。可保存的字段：${TOOL_EDIT_KEYS.join(", ")}`);
      if (!(await prisma.tool.findUnique({ where: { id }, select: { id: true } }))) return bad("网站不存在", 404);
      const data: Prisma.ToolUpdateInput = { lastVerifiedAt: new Date() };
      try {
        if ("name" in d) {
          const name = String(d.name ?? "").trim().slice(0, 80);
          if (!name) throw new Error("名称不能为空");
          data.name = name;
        }
        if ("url" in d) data.url = toolUrl(d.url);
        for (const k of ["featured", "verified"] as const) if (k in d) data[k] = Boolean(d[k]);
        if ("categoryId" in d && d.categoryId != null && d.categoryId !== "") {
          const cat = await prisma.category.findUnique({ where: { id: Number(d.categoryId) }, select: { id: true } });
          if (!cat) throw new Error("分类不存在");
          data.category = { connect: { id: cat.id } };
        }
        if ("logoUrl" in d) data.logoUrl = parseLogoUrl(d.logoUrl);
        if ("imageUrl" in d) data.imageUrl = parseLogoUrl(d.imageUrl, "封面图");
        Object.assign(data, parseFunFields(d));
      } catch (e) {
        return bad((e as Error).message);
      }
      // localized text: every language the editor sends replaces that language; languages it leaves out are kept
      if (LOCALIZED.some((k) => k in d)) {
        const cur = await prisma.tool.findUnique({ where: { id }, select: Object.fromEntries(LOCALIZED.map((k) => [k, true])) as Record<(typeof LOCALIZED)[number], true> });
        for (const k of LOCALIZED) {
          if (!(k in d)) continue;
          const sent = (d[k] ?? {}) as Record<string, unknown>;
          const merged: Record<string, unknown> = { ...((cur?.[k] as object) ?? {}) };
          for (const l of Object.keys(sent)) delete merged[l];
          (data as Record<string, unknown>)[k] = { ...merged, ...content.cleanLocalized(sent) };
        }
      }
      // tags: the list sent replaces the tool's tags (an empty list removes them all)
      if ("tagIds" in d) data.tags = { deleteMany: {}, create: (await existingTagIds(d.tagIds)).map((tagId) => ({ tag: { connect: { id: tagId } } })) };
      const tool = await prisma.tool.update({ where: { id }, data });
      for (const p of toolPaths(tool.slug, LOCALES)) revalidatePath(p);
      return json({ ok: true, saved: Object.keys(d) });
    }
    case "createTool":
      try {
        return json(await createToolManual(b));
      } catch (e) {
        return bad((e as Error).message);
      }
    case "prefillTool":
      try {
        return json(await prefillTool(b.url));
      } catch (e) {
        return bad((e as Error).message);
      }
    case "enqueue": {
      const urls: string[] = String(b.urls || "").split(/\s+/).filter(Boolean).slice(0, 500);
      const results = [];
      for (const u of urls) results.push({ url: u, ...(await enqueue(u, "ADMIN")) });
      return json({ results });
    }
    case "runQueue":
      return json({ processed: await runQueue(Math.min(30, Number(b.limit) || 10)) });
    case "discover":
      return json({ discovered: await discover(), processed: await runQueue(10) });
    case "healthCheck":
      return json(await healthCheck(Number(b.limit) || 50));
    case "translate":
      return json(b.id ? await translateTool(Number(b.id)) : await translateAll(Number(b.limit) || 10));
    case "retryJob":
      await prisma.ingestJob.update({ where: { id: Number(b.id) }, data: { status: "QUEUED", attempts: 0, error: null } });
      return json({ ok: true });
    case "markPaid": {
      // verified listing paid: badge on, and a tool still waiting for review goes live
      const job = await prisma.ingestJob.findUnique({ where: { id: Number(b.id) }, select: { id: true, toolId: true, plan: true } });
      if (!job || job.plan !== "fast") return bad("不是认证收录的申请");
      if (!job.toolId) return bad("这个网址还没生成网站页，等它处理完（状态变成 DONE 或 NEEDS_REVIEW）再点");
      const tool = await prisma.tool.findUnique({ where: { id: job.toolId }, select: { slug: true, status: true } });
      if (!tool) return bad("网站不存在");
      const publish = tool.status === "PENDING" || tool.status === "DRAFT";
      await prisma.$transaction([
        prisma.ingestJob.update({ where: { id: job.id }, data: { paidAt: new Date(), ...(publish ? { status: "DONE" } : {}) } }),
        prisma.tool.update({ where: { id: job.toolId }, data: { verified: true, lastVerifiedAt: new Date(), ...(publish ? { status: "PUBLISHED", publishedAt: new Date() } : {}) } }),
      ]);
      if (publish) after(() => pushUrls(toolUrls(tool.slug)).then(() => {}));
      for (const p of toolPaths(tool.slug, LOCALES)) revalidatePath(p);
      return json({ ok: true, published: publish, slug: tool.slug });
    }
    case "saveSource": {
      const data = { name: String(b.name), type: b.type, url: String(b.url), enabled: Boolean(b.enabled) };
      if (b.id) await prisma.ingestSource.update({ where: { id: Number(b.id) }, data });
      else await prisma.ingestSource.create({ data });
      return json({ ok: true });
    }
    case "saveCampaign": {
      const key = (PLACEMENT_KEYS as readonly string[]).includes(b.placementKey) ? String(b.placementKey) : SPONSOR_KEY;
      const placement = await prisma.adPlacement.findUnique({ where: { key } });
      if (!placement) return bad("广告位不存在，请先运行数据库迁移（npx prisma migrate deploy）");
      const targetUrl = String(b.targetUrl || "").trim();
      if (!/^https?:\/\//.test(targetUrl) && !/^\/[^/]/.test(targetUrl)) return bad("落地页需以 https:// 开头，或是站内路径如 /advertise");
      const advertiser = String(b.advertiser || "").trim().slice(0, 40);
      if (!advertiser) return bad("请填写广告主");
      const data = {
        placementId: placement.id,
        toolId: b.toolId ? Number(b.toolId) : null,
        // only slots on pages that belong to a category can be limited to one
        categoryId: CATEGORY_SLOTS.includes(key) && b.categoryId ? Number(b.categoryId) : null,
        // every language ticked (or none) = the whole site, stored as an empty list
        locales: ((ls: string[]) => (ls.length === LOCALES.length ? [] : ls))(
          LOCALES.filter((l) => Array.isArray(b.locales) && (b.locales as unknown[]).includes(l)),
        ),
        title: String(b.title || advertiser).slice(0, 120),
        description: String(b.description || ""),
        headline: content.cleanLocalized(b.headline) as Prisma.InputJsonValue,
        body: content.cleanLocalized(b.body) as Prisma.InputJsonValue,
        cta: content.cleanLocalized(b.cta) as Prisma.InputJsonValue,
        imageUrl: String(b.imageUrl || "").trim() || null,
        targetUrl,
        advertiser,
        advertiserEmail: b.advertiserEmail || null,
        weight: Math.min(100, Math.max(1, Number(b.weight) || 1)),
        startAt: new Date(b.startAt),
        endAt: new Date(b.endAt),
        status: b.status || "ACTIVE",
      };
      if (b.id) await prisma.adCampaign.update({ where: { id: Number(b.id) }, data });
      else await prisma.adCampaign.create({ data });
      revalidatePath("/[locale]", "layout");
      return json({ ok: true });
    }
    case "savePlacement":
      await prisma.adPlacement.update({
        where: { id: Number(b.id) },
        data: {
          label: content.cleanLocalized(b.label) as Prisma.InputJsonValue,
          note: content.cleanLocalized(b.note) as Prisma.InputJsonValue,
          priceNote: content.cleanLocalized(b.priceNote) as Prisma.InputJsonValue,
          enabled: Boolean(b.enabled),
          showEmpty: Boolean(b.showEmpty),
        },
      });
      revalidatePath("/[locale]", "layout");
      return json({ ok: true });
    case "deleteCampaign":
      await prisma.adCampaign.delete({ where: { id: Number(b.id) } });
      revalidatePath("/[locale]", "layout");
      return json({ ok: true });
    case "setCampaignStatus":
      await prisma.adCampaign.update({ where: { id: Number(b.id) }, data: { status: b.status } });
      revalidatePath("/[locale]", "layout");
      return json({ ok: true });
    case "importSubscribers":
    case "setSubscriberStatus":
    case "deleteSubscriber":
    case "saveNewsletter":
    case "deleteNewsletter":
    case "duplicateNewsletter":
    case "weeklyDraft":
    case "testNewsletter":
    case "sendNewsletter":
    case "retryNewsletter":
    case "saveMailSettings":
    case "testMail":
      try {
        switch (b.op) {
          case "importSubscribers": return json(await nl.importSubscribers(b.text, b.locale));
          case "setSubscriberStatus": return json(await nl.setSubscriberStatus(Number(b.id), b.status));
          case "deleteSubscriber": return json(await nl.deleteSubscriber(Number(b.id)));
          case "saveNewsletter": return json(await nl.saveNewsletter(b));
          case "deleteNewsletter": return json(await nl.deleteNewsletter(Number(b.id)));
          case "duplicateNewsletter": return json(await nl.duplicateNewsletter(Number(b.id)));
          case "weeklyDraft": return json(await nl.createWeeklyDraft());
          case "testNewsletter": return json(await nl.sendTest(Number(b.id), String(b.to || ""), String(b.locale || "zh")));
          case "sendNewsletter":
          case "retryNewsletter": {
            const id = Number(b.id);
            const r = b.op === "sendNewsletter" ? await nl.prepareSend(id) : { recipients: 0 };
            // the batches run after the response; the admin polls the progress
            after(() => nl.startSend(id, b.op === "retryNewsletter"));
            return json({ ok: true, ...r });
          }
          case "saveMailSettings": return json(await nl.saveMailSettings(b));
          case "testMail": return json(await nl.testMail(b.to));
        }
        return bad("Unknown op");
      } catch (e) {
        return bad((e as Error).message);
      }
    case "savePost":
    case "deletePost":
    case "aiDraftPost":
    case "saveHub":
    case "deleteHub":
    case "saveSection":
    case "deleteSection":
    case "addSectionTools":
    case "removeSectionTool":
    case "reorderSection":
    case "setAffiliate":
    case "updateInquiry":
    case "deleteInquiry":
    case "saveAnalytics":
    case "pushUrls":
    case "pushHomepages":
    case "saveSetting":
    case "translateFaq":
    case "translateFields":
    case "testAi":
    case "saveCategory":
    case "deleteCategory":
    case "saveTag":
    case "deleteTag":
      try {
        if (b.op === "saveAnalytics") return json(await content.saveAnalytics(b));
        if (b.op === "pushUrls") return json(await content.pushUrlsManual(b.text));
        if (b.op === "pushHomepages") return json(await content.pushHomepages());
        if (b.op === "testAi") return json(await content.testAiSetting(b));
        if (b.op === "translateFields") return json(await content.translateFields(b.from, b.fields, b.targets, b.context));
        if (b.op === "saveCategory") return json(await content.saveCategory(b));
        if (b.op === "deleteCategory") return json(await content.deleteCategory(Number(b.id)));
        if (b.op === "saveTag") return json(await content.saveTag(b));
        if (b.op === "deleteTag") return json(await content.deleteTag(Number(b.id)));
        if (b.op === "translateFaq") return json(await content.translateFaq(String(b.from), b.items));
        if (b.op === "savePost") return json(await content.savePost(b));
        if (b.op === "deletePost") { await content.deletePost(Number(b.id)); return json({ ok: true }); }
        if (b.op === "aiDraftPost") return json(await content.aiDraftPost(String(b.topic || ""), Number(b.hubId) || undefined));
        if (b.op === "saveHub") return json(await content.saveHub(b));
        if (b.op === "deleteHub") { await content.deleteHub(Number(b.id)); return json({ ok: true }); }
        if (b.op === "saveSection") return json(await content.saveSection(b));
        if (b.op === "deleteSection") { await content.deleteSection(Number(b.id)); return json({ ok: true }); }
        if (b.op === "addSectionTools") return json(await content.addSectionTools(Number(b.sectionId), (b.toolIds as number[]) ?? []));
        if (b.op === "removeSectionTool") return json(await content.removeSectionTool(Number(b.sectionId), Number(b.toolId)));
        if (b.op === "reorderSection") return json(await content.reorderSection(Number(b.sectionId), (b.toolIds as number[]) ?? []));
        if (b.op === "setAffiliate") return json(await content.setAffiliate(Number(b.id), b.affiliateUrl, b.affiliateNote));
        if (b.op === "updateInquiry") return json(await content.updateInquiry(Number(b.id), { status: b.status, adminNote: b.adminNote }));
        if (b.op === "deleteInquiry") return json(await content.deleteInquiry(Number(b.id)));
        return json(await content.saveSetting(String(b.key), b.value));
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        return bad(/Unique constraint/.test(msg) ? "slug 已存在，请换一个" : msg);
      }
    case "moderateReview": {
      const r = await prisma.review.update({ where: { id: Number(b.id) }, data: { status: b.status } });
      await recomputeRating(r.toolId);
      return json({ ok: true });
    }
    default:
      return bad("Unknown op");
  }
}
