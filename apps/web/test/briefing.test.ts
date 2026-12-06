import { adPresenceDaily, ads, brandAccounts, brands, collectionRuns, postMetricsDaily, posts } from "@celine/db";
import { createTestDb } from "@celine/db/testing";
import type { Platform } from "@celine/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { getBriefing } from "~/lib/briefing.server";

type Db = Awaited<ReturnType<typeof createTestDb>>["db"];
let db: Db;
const NOW = new Date("2026-12-06T03:00:00Z"); // JST 12:00

beforeEach(async () => {
  ({ db } = await createTestDb());
});

// ── 삽입 헬퍼 ───────────────────────────────────────
let seq = 0;
async function account(platform: Platform, slug = "anua") {
  const [b] = await db
    .insert(brands)
    .values({ name: slug.toUpperCase(), slug: `${slug}-${platform}-${++seq}` })
    .returning();
  const [a] = await db.insert(brandAccounts).values({ brandId: b.id, platform, handle: `@${slug}` }).returning();
  return a.id;
}
async function run(
  accountId: string,
  platform: Platform,
  finishedAt: string,
  status: "done" | "error" = "done",
  startedAt?: string,
) {
  await db.insert(collectionRuns).values({
    brandAccountId: accountId,
    platform,
    status,
    startedAt: startedAt ? new Date(startedAt) : new Date(new Date(finishedAt).getTime() - 180_000),
    finishedAt: new Date(finishedAt),
  });
}
async function ad(
  accountId: string,
  o: {
    firstSeen?: string;
    presence: { date: string; active?: boolean }[];
    isActive?: boolean;
    daysActive?: number;
    collation?: number;
    copy?: string;
    format?: "image" | "video" | "carousel";
  },
) {
  const [row] = await db
    .insert(ads)
    .values({
      brandAccountId: accountId,
      platformAdId: `ad-${++seq}`,
      adCopy: o.copy ?? "광고 카피",
      format: o.format ?? "image",
      firstSeen: o.firstSeen ?? o.presence[0].date,
      lastSeen: o.presence[o.presence.length - 1].date,
      isActive: o.isActive ?? true,
      daysActive: o.daysActive ?? 1,
      raw: o.collation === undefined ? null : { collationCount: o.collation },
    })
    .returning();
  for (const p of o.presence) {
    await db.insert(adPresenceDaily).values({ adId: row.id, date: p.date, wasActive: p.active ?? true });
  }
  return row.id;
}
async function post(accountId: string, postedAt: string, m: { likes: number; comments: number; views: number }, caption = "") {
  const [row] = await db
    .insert(posts)
    .values({ brandAccountId: accountId, platformPostId: `p-${++seq}`, caption, format: "image", postedAt: new Date(postedAt) })
    .returning();
  await db.insert(postMetricsDaily).values({ postId: row.id, date: postedAt.slice(0, 10), ...m });
  return row.id;
}

describe("getBriefing", () => {
  it("empty database", async () => {
    const b = await getBriefing(db, NOW);
    expect(b.today).toBe("2026-12-06");
    expect(b.counts).toEqual({ newAds: 0, newPosts: 0, stoppedAds: 0, longRunning: 0 });
    expect(b.newAds).toEqual([]);
    expect(b.newPosts).toEqual([]);
    expect(b.stale).toHaveLength(4);
    expect(b.stale.every((s) => s.lastDone === null)).toBe(true);
  });

  it("new ad is first observed on meta base day, not Meta start date", async () => {
    const acc = await account("meta_ads");
    await run(acc, "meta_ads", "2026-12-06T02:00:00Z");
    const x = await ad(acc, { firstSeen: "2026-12-01", presence: [{ date: "2026-12-06" }] });
    await ad(acc, { presence: [{ date: "2026-12-04" }, { date: "2026-12-06" }] });
    const b = await getBriefing(db, NOW);
    expect(b.base.meta_ads).toBe("2026-12-06");
    expect(b.counts.newAds).toBe(1);
    expect(b.newAds.map((a) => a.id)).toEqual([x]);
    expect(b.newAds[0].firstSeenByUs).toBe("2026-12-06");
  });

  it("meta base is previous done day", async () => {
    const acc = await account("meta_ads");
    await run(acc, "meta_ads", "2026-12-04T03:10:00Z");
    await run(acc, "meta_ads", "2026-12-06T03:10:00Z", "error");
    const x = await ad(acc, { presence: [{ date: "2026-12-04" }] });
    const b = await getBriefing(db, NOW);
    expect(b.base.meta_ads).toBe("2026-12-04");
    expect(b.newAds.map((a) => a.id)).toEqual([x]);
  });

  it("stopped ad", async () => {
    const acc = await account("meta_ads");
    await run(acc, "meta_ads", "2026-12-06T02:00:00Z");
    await ad(acc, { isActive: false, presence: [{ date: "2026-12-01" }, { date: "2026-12-06", active: false }] });
    const b = await getBriefing(db, NOW);
    expect(b.counts.stoppedAds).toBe(1);
    expect(b.stoppedAds[0].isActive).toBe(false);
  });

  it("long running threshold", async () => {
    const acc = await account("meta_ads");
    await run(acc, "meta_ads", "2026-12-06T02:00:00Z");
    await ad(acc, { daysActive: 13, presence: [{ date: "2026-11-20" }] });
    const keep = await ad(acc, { daysActive: 14, presence: [{ date: "2026-11-20" }] });
    await ad(acc, { daysActive: 30, isActive: false, presence: [{ date: "2026-11-01" }] });
    const b = await getBriefing(db, NOW);
    expect(b.counts.longRunning).toBe(1);
    expect(b.longRunning.map((a) => a.id)).toEqual([keep]);
  });

  it("new ad sort", async () => {
    const acc = await account("meta_ads");
    await run(acc, "meta_ads", "2026-12-06T02:00:00Z");
    const today = [{ date: "2026-12-06" }];
    const none = await ad(acc, { presence: today, daysActive: 50 });
    const two = await ad(acc, { presence: today, collation: 2, daysActive: 3 });
    const fourShort = await ad(acc, { presence: today, collation: 4, daysActive: 2 });
    const fourLong = await ad(acc, { presence: today, collation: 4, daysActive: 9 });
    const one = await ad(acc, { presence: today, collation: 1, daysActive: 1 });
    const b = await getBriefing(db, NOW);
    expect(b.newAds.map((a) => a.id)).toEqual([fourLong, fourShort, two, none, one]);
    expect(b.newAds.find((a) => a.id === one)?.variantCount).toBeNull();
    expect(b.newAds.find((a) => a.id === none)?.variantCount).toBeNull();
  });

  it("new posts use previous done run", async () => {
    const acc = await account("instagram");
    await run(acc, "instagram", "2026-12-05T03:00:00Z");
    await run(acc, "instagram", "2026-12-06T03:00:00Z");
    const small = await post(acc, "2026-12-05T10:00:00Z", { likes: 400, comments: 50, views: 50 });
    await post(acc, "2026-12-04T23:00:00Z", { likes: 9999, comments: 0, views: 0 });
    const big = await post(acc, "2026-12-05T20:00:00Z", { likes: 800, comments: 50, views: 50 });
    const b = await getBriefing(db, NOW);
    expect(b.counts.newPosts).toBe(2);
    expect(b.newPosts.map((p) => p.id)).toEqual([big, small]);
  });

  it("trends", async () => {
    const meta = await account("meta_ads");
    await run(meta, "meta_ads", "2026-12-06T02:00:00Z");
    const recent = [{ date: "2026-12-03" }];
    await ad(meta, { presence: recent, format: "image", copy: "鎮静トナー 20%OFF" });
    await ad(meta, { presence: recent, format: "image", copy: "数量限定セット" });
    await ad(meta, { presence: recent, format: "video", copy: "毛穴ケア" });
    await ad(meta, { presence: recent, format: "carousel", copy: "新色登場" });
    const ig = await account("instagram");
    await post(ig, "2026-12-04T00:00:00Z", { likes: 1, comments: 0, views: 0 }, "新作 #鎮静 #毛穴");
    await post(ig, "2026-12-05T00:00:00Z", { likes: 1, comments: 0, views: 0 }, "#鎮静 おすすめ");
    const b = await getBriefing(db, NOW);
    const share = Object.fromEntries(b.trends.formatShare.map((f) => [f.format, f.pct]));
    expect(share).toEqual({ image: 50, video: 25, carousel: 25 });
    expect(b.trends.discount).toEqual({ matched: 2, total: 4 });
    expect(b.trends.hashtags[0]).toEqual({ tag: "#鎮静", count: 2 });
  });

  it("stale platforms", async () => {
    const meta = await account("meta_ads");
    await run(meta, "meta_ads", "2026-12-02T03:00:00Z");
    const ig = await account("instagram");
    await run(ig, "instagram", "2026-12-05T03:00:00Z");
    const b = await getBriefing(db, NOW);
    expect(b.stale.find((s) => s.platform === "meta_ads")).toEqual({ platform: "meta_ads", lastDone: "2026-12-02" });
    expect(b.stale.find((s) => s.platform === "instagram")).toBeUndefined();
  });
  it("base day is per account (manual re-collect of one account keeps others)", async () => {
    const a = await account("meta_ads", "anua");
    const v = await account("meta_ads", "vt");
    await run(a, "meta_ads", "2026-12-05T03:10:00Z");
    await run(v, "meta_ads", "2026-12-05T03:12:00Z");
    await run(a, "meta_ads", "2026-12-06T02:30:00Z"); // 수동 재수집: Anua 만
    const aNew = await ad(a, { presence: [{ date: "2026-12-06" }] });
    const vNew = await ad(v, { presence: [{ date: "2026-12-05" }] });
    const vStopped = await ad(v, { isActive: false, presence: [{ date: "2026-12-01" }, { date: "2026-12-05", active: false }] });
    const b = await getBriefing(db, NOW);
    expect(new Set(b.newAds.map((x) => x.id))).toEqual(new Set([aNew, vNew]));
    expect(b.stoppedAds.map((x) => x.id)).toEqual([vStopped]);
    expect(b.base.meta_ads).toBe("2026-12-06");
  });

  it("base day follows run start (presence date), not finish across JST midnight", async () => {
    const acc = await account("meta_ads");
    await run(acc, "meta_ads", "2026-12-05T15:05:00Z", "done", "2026-12-05T14:58:00Z"); // JST 12/5 23:58 → 12/6 00:05
    const x = await ad(acc, { presence: [{ date: "2026-12-05" }] });
    const b = await getBriefing(db, NOW);
    expect(b.newAds.map((a) => a.id)).toEqual([x]);
  });

  it("long running count exceeds shown list", async () => {
    const acc = await account("meta_ads");
    await run(acc, "meta_ads", "2026-12-06T02:00:00Z");
    for (let i = 0; i < 8; i++) await ad(acc, { daysActive: 20 + i, presence: [{ date: "2026-11-10" }] });
    const b = await getBriefing(db, NOW);
    expect(b.counts.longRunning).toBe(8);
    expect(b.longRunning).toHaveLength(6);
    expect(b.longRunning[0].daysActive).toBe(27);
  });
});
