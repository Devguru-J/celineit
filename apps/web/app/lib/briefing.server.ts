// 요약 화면 "아침 브리핑" 데이터 — 스펙 §7(docs/superpowers/specs/2026-12-06-beauty-radar-redesign-design.md).
// - 기준일: **계정별** 최근 성공 수집(collection_runs.status='done')의 시작 시각 JST 날짜(= 수집기가 presence 에 쓰는 날짜).
//   한 계정만 수동 재수집해도 다른 계정의 신규·꺼짐이 사라지지 않게 계정 단위로 판단한다. 화면 표기용 매체 기준일은 그중 최신.
// - 신규 광고: 우리가 처음 관측한 날(ad_presence_daily 최소 date) == 그 광고 계정의 기준일. (ads.first_seen 은 Meta 광고 시작일이라 쓰지 않는다)
// - 꺼진 광고: 그 계정의 기준일에 was_active=false 행이 기록된 광고.
// DB 를 인자로 받아 pglite 로 테스트한다(test/briefing.test.ts).
import { adPresenceDaily, ads, brandAccounts, brands, collectionRuns, postMetricsDaily, posts, type Database } from "@celine/db";
import { ACTIVE_PLATFORMS, type Platform } from "@celine/shared";
import { and, desc, eq, gte, inArray, isNotNull, lte, sql } from "drizzle-orm";
import { firstMediaByOwner } from "./queries.server";

type Format = "image" | "video" | "carousel";

export type BriefAd = {
  id: string;
  brand: string;
  brandSlug: string;
  platform: Platform;
  copy: string | null;
  format: Format | null;
  imageUrl: string | null;
  daysActive: number;
  variantCount: number | null;
  firstSeenByUs: string | null; // 신규 광고만 값이 있다
  isActive: boolean;
};

export type BriefPost = {
  id: string;
  brand: string;
  platform: Platform;
  caption: string | null;
  format: Format | null;
  imageUrl: string | null;
  postedAt: string;
  likes: number | null;
  comments: number | null;
  views: number | null;
};

export type Briefing = {
  today: string;
  base: Partial<Record<Platform, string>>;
  counts: { newAds: number; newPosts: number; stoppedAds: number; longRunning: number };
  newAds: BriefAd[];
  newPosts: BriefPost[];
  stoppedAds: BriefAd[];
  longRunning: BriefAd[];
  trends: {
    formatShare: { format: Format; pct: number }[];
    discount: { matched: number; total: number };
    hashtags: { tag: string; count: number }[];
  };
  stale: { platform: Platform; lastDone: string | null }[];
};

const DAY = 86_400_000;
const JST = 9 * 3_600_000;
const LONG_RUNNING_DAYS = 14;
const STALE_DAYS: Partial<Record<Platform, number>> = { meta_ads: 3 };
const STALE_DEFAULT_DAYS = 2;
const POST_PLATFORMS: Platform[] = ["instagram", "tiktok", "twitter"];
const DISCOUNT_RE = /\d+%\s*OFF|割引|セール|限定|半額|ポイント/i;
const HASHTAG_RE = /#[^\s#]+/g;

const jstDate = (d: Date) => new Date(d.getTime() + JST).toISOString().slice(0, 10);
const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);

function variantOf(collation: unknown): number | null {
  const n = collation == null ? NaN : Number(collation);
  return Number.isFinite(n) && n > 1 ? n : null;
}

const adCols = {
  id: ads.id,
  accountId: ads.brandAccountId,
  brand: brands.name,
  brandSlug: brands.slug,
  platform: brandAccounts.platform,
  copy: ads.adCopy,
  format: ads.format,
  daysActive: ads.daysActive,
  isActive: ads.isActive,
  // raw(Apify 원본) 전체 대신 변형 수만 꺼낸다.
  collation: sql<number | null>`case when jsonb_typeof(${ads.raw}->'collationCount') = 'number' then (${ads.raw}->>'collationCount')::numeric end`,
};
type AdRow = { [K in keyof typeof adCols]: unknown } & { id: string; accountId: string; firstSeenByUs: string | null };

export async function getBriefing(db: Database, now: Date = new Date()): Promise<Briefing> {
  const today = jstDate(now);

  // ── 매체별 성공 수집 → 기준일·직전 수집 시각 ──
  const runs = await db
    .select({
      accountId: collectionRuns.brandAccountId,
      platform: collectionRuns.platform,
      startedAt: collectionRuns.startedAt,
      finishedAt: collectionRuns.finishedAt,
    })
    .from(collectionRuns)
    .where(
      and(
        eq(collectionRuns.status, "done"),
        isNotNull(collectionRuns.finishedAt),
        lte(collectionRuns.finishedAt, now),
        gte(collectionRuns.finishedAt, new Date(now.getTime() - 30 * DAY)),
      ),
    )
    .orderBy(desc(collectionRuns.finishedAt));
  const accountBase = new Map<string, string>(); // 계정 → 최근 성공 수집 시작일(JST)
  const base: Partial<Record<Platform, string>> = {}; // 매체 → 계정 기준일 중 최신(표기·지연 판단용)
  const latestAt: Partial<Record<Platform, Date>> = {}; // 게시물 기준: 매체별 최근·직전 성공 수집 종료 시각
  const prevAt: Partial<Record<Platform, Date>> = {};
  for (const r of runs) {
    const p = r.platform as Platform;
    const day = jstDate(r.startedAt);
    if (!accountBase.has(r.accountId)) accountBase.set(r.accountId, day);
    if (!base[p] || day > base[p]!) base[p] = day;
    const at = r.finishedAt as Date;
    if (!latestAt[p]) latestAt[p] = at;
    else if (!prevAt[p] && jstDate(at) < jstDate(latestAt[p]!)) prevAt[p] = at;
  }

  // ── 광고: 처음 관측일 기준 ──
  const firstPresence = db
    .select({ adId: adPresenceDaily.adId, first: sql<string>`min(${adPresenceDaily.date})::text`.as("first") })
    .from(adPresenceDaily)
    .groupBy(adPresenceDaily.adId)
    .as("fp");
  const withPresence = () =>
    db
      .select({ ...adCols, firstSeenByUs: firstPresence.first })
      .from(ads)
      .innerJoin(firstPresence, eq(firstPresence.adId, ads.id))
      .innerJoin(brandAccounts, eq(brandAccounts.id, ads.brandAccountId))
      .innerJoin(brands, eq(brands.id, brandAccounts.brandId));
  const plain = () =>
    db
      .select({ ...adCols, firstSeenByUs: sql<string | null>`null` })
      .from(ads)
      .innerJoin(brandAccounts, eq(brandAccounts.id, ads.brandAccountId))
      .innerJoin(brands, eq(brands.id, brandAccounts.brandId));

  const metaAccounts = new Set(runs.filter((r) => r.platform === "meta_ads").map((r) => r.accountId));
  const metaBases = [...accountBase].filter(([id]) => metaAccounts.has(id)).map(([, d]) => d);
  const minBase = metaBases.length ? metaBases.reduce((a, b) => (a < b ? a : b)) : null;
  const newAdRows: AdRow[] = minBase
    ? (
        (await withPresence().where(and(eq(brandAccounts.platform, "meta_ads"), gte(firstPresence.first, minBase)))) as AdRow[]
      ).filter((r) => r.firstSeenByUs === accountBase.get(r.accountId))
    : [];
  const stoppedIds = minBase
    ? (
        await db
          .select({ adId: adPresenceDaily.adId, date: adPresenceDaily.date, accountId: ads.brandAccountId })
          .from(adPresenceDaily)
          .innerJoin(ads, eq(ads.id, adPresenceDaily.adId))
          .where(and(gte(adPresenceDaily.date, minBase), eq(adPresenceDaily.wasActive, false)))
      )
        .filter((r) => r.date === accountBase.get(r.accountId))
        .map((r) => r.adId)
    : [];
  const stoppedRows: AdRow[] = stoppedIds.length ? ((await plain().where(inArray(ads.id, stoppedIds))) as AdRow[]) : [];
  const longWhere = and(eq(ads.isActive, true), gte(ads.daysActive, LONG_RUNNING_DAYS));
  const [{ n: longCount }] = await db.select({ n: sql<number>`count(*)::int` }).from(ads).where(longWhere);
  const longRows: AdRow[] = (await plain().where(longWhere).orderBy(desc(ads.daysActive)).limit(6)) as AdRow[];

  newAdRows.sort((a, b) => {
    const va = variantOf(a.collation) ?? -1;
    const vb = variantOf(b.collation) ?? -1;
    if (va !== vb) return vb - va;
    return (b.daysActive as number) - (a.daysActive as number);
  });

  const shownAds = [...newAdRows.slice(0, 12), ...stoppedRows.slice(0, 6), ...longRows.slice(0, 6)];
  const adImages = await firstMediaByOwner("ad", [...new Set(shownAds.map((a) => a.id))], db);
  const toAd = (r: AdRow): BriefAd => ({
    id: r.id,
    brand: r.brand as string,
    brandSlug: r.brandSlug as string,
    platform: r.platform as Platform,
    copy: (r.copy as string | null) ?? null,
    format: (r.format as Format | null) ?? null,
    imageUrl: adImages.get(r.id) ?? null,
    daysActive: r.daysActive as number,
    variantCount: variantOf(r.collation),
    firstSeenByUs: r.firstSeenByUs,
    isActive: r.isActive as boolean,
  });

  // ── 게시물: 매체별 직전 성공 수집 이후 ──
  const threshold = (p: Platform) =>
    prevAt[p] ?? (latestAt[p] ? new Date(latestAt[p]!.getTime() - 2 * DAY) : new Date(now.getTime() - 2 * DAY));
  const minThreshold = new Date(Math.min(...POST_PLATFORMS.map((p) => threshold(p).getTime())));
  const postRows = (
    await db
      .select({
        id: posts.id,
        brand: brands.name,
        platform: brandAccounts.platform,
        caption: posts.caption,
        format: posts.format,
        postedAt: posts.postedAt,
      })
      .from(posts)
      .innerJoin(brandAccounts, eq(brandAccounts.id, posts.brandAccountId))
      .innerJoin(brands, eq(brands.id, brandAccounts.brandId))
      .where(and(inArray(brandAccounts.platform, POST_PLATFORMS), gte(posts.postedAt, minThreshold), lte(posts.postedAt, now)))
  ).filter((r) => r.postedAt && r.postedAt > threshold(r.platform as Platform));

  const metrics = new Map<string, { likes: number | null; comments: number | null; views: number | null }>();
  if (postRows.length) {
    const rows = await db
      .select({ postId: postMetricsDaily.postId, likes: postMetricsDaily.likes, comments: postMetricsDaily.comments, views: postMetricsDaily.views })
      .from(postMetricsDaily)
      .where(inArray(postMetricsDaily.postId, postRows.map((p) => p.id)))
      .orderBy(desc(postMetricsDaily.date));
    for (const m of rows) if (!metrics.has(m.postId)) metrics.set(m.postId, m);
  }
  const engagement = (id: string) => {
    const m = metrics.get(id);
    return (m?.likes ?? 0) + (m?.comments ?? 0) + (m?.views ?? 0);
  };
  postRows.sort((a, b) => engagement(b.id) - engagement(a.id));
  const shownPosts = postRows.slice(0, 12);
  const postImages = await firstMediaByOwner("post", shownPosts.map((p) => p.id), db);

  // ── 트렌드: 최근 7일 활성 광고 · 최근 7일 게시물 ──
  const weekStart = addDays(today, -6);
  const activeIds = [
    ...new Set(
      (
        await db
          .select({ adId: adPresenceDaily.adId })
          .from(adPresenceDaily)
          .where(and(gte(adPresenceDaily.date, weekStart), eq(adPresenceDaily.wasActive, true)))
      ).map((r) => r.adId),
    ),
  ];
  const weekAds = activeIds.length
    ? await db.select({ format: ads.format, copy: ads.adCopy }).from(ads).where(inArray(ads.id, activeIds))
    : [];
  const formatCounts = new Map<Format, number>();
  for (const a of weekAds) if (a.format) formatCounts.set(a.format as Format, (formatCounts.get(a.format as Format) ?? 0) + 1);
  const formatTotal = [...formatCounts.values()].reduce((s, n) => s + n, 0);
  const formatShare = [...formatCounts.entries()]
    .map(([format, n]) => ({ format, pct: Math.round((n / formatTotal) * 100) }))
    .sort((a, b) => b.pct - a.pct);

  const weekCaptions = await db
    .select({ caption: posts.caption })
    .from(posts)
    .where(and(gte(posts.postedAt, new Date(now.getTime() - 7 * DAY)), lte(posts.postedAt, now)));
  const tagCounts = new Map<string, number>();
  for (const { caption } of weekCaptions) for (const t of caption?.match(HASHTAG_RE) ?? []) tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
  const hashtags = [...tagCounts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
    .slice(0, 8);

  // ── 수집 지연 매체 ──
  const stale = ACTIVE_PLATFORMS.filter((p) => {
    const last = base[p];
    return !last || daysBetween(last, today) > (STALE_DAYS[p] ?? STALE_DEFAULT_DAYS);
  }).map((p) => ({ platform: p, lastDone: base[p] ?? null }));

  return {
    today,
    base,
    counts: {
      newAds: newAdRows.length,
      newPosts: postRows.length,
      stoppedAds: stoppedRows.length,
      longRunning: longCount,
    },
    newAds: newAdRows.slice(0, 12).map(toAd),
    newPosts: shownPosts.map((p) => ({
      id: p.id,
      brand: p.brand,
      platform: p.platform as Platform,
      caption: p.caption ?? null,
      format: (p.format as Format | null) ?? null,
      imageUrl: postImages.get(p.id) ?? null,
      postedAt: (p.postedAt as Date).toISOString(),
      likes: metrics.get(p.id)?.likes ?? null,
      comments: metrics.get(p.id)?.comments ?? null,
      views: metrics.get(p.id)?.views ?? null,
    })),
    stoppedAds: stoppedRows.slice(0, 6).map(toAd),
    longRunning: longRows.map(toAd),
    trends: { formatShare, discount: { matched: weekAds.filter((a) => a.copy && DISCOUNT_RE.test(a.copy)).length, total: weekAds.length }, hashtags },
    stale,
  };
}
