import { Link, useLoaderData } from "react-router";
import { BarChart, Card, CardHeader, KpiDelta, PlatformChip } from "~/components/ui";
import { Badge, BriefingAdCard, BriefingAdRow, BriefingPostCard, BriefingStat, FORMAT_LABEL, platformName } from "~/components/briefing";
import { BrandLogo } from "~/lib/brand-assets";
import { ACTIVE_PLATFORMS } from "@celine/shared";
import { getBriefing } from "~/lib/briefing.server";
import { getDb } from "~/lib/db.server";
import { getFollowerGrowth, getPlatformMatrix, getSummary } from "~/lib/queries.server";

export function meta() {
  return [{ title: "Beauty Radar · 요약" }];
}

export async function loader() {
  const [briefing, summary, followerGrowth, matrix] = await Promise.all([
    getBriefing(getDb()),
    getSummary(),
    getFollowerGrowth(),
    getPlatformMatrix(),
  ]);
  return { briefing, brands: summary.brands, followerGrowth, matrix };
}

const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];
function dayLabel(date: string) {
  const d = new Date(`${date}T00:00:00Z`);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${WEEKDAY[d.getUTCDay()]})`;
}
const md = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;

export default function Summary() {
  const { briefing: b, brands, followerGrowth, matrix } = useLoaderData<typeof loader>();
  const snsBase = (["instagram", "tiktok", "twitter"] as const)
    .map((p) => b.base[p])
    .filter((d): d is string => Boolean(d))
    .sort()
    .pop();
  const baseLine = [b.base.meta_ads && `Meta ${md(b.base.meta_ads)} 수집`, snsBase && `SNS ${md(snsBase)} 수집`]
    .filter(Boolean)
    .join(" · ");
  const maxPosts = Math.max(1, ...brands.map((b) => b.postsCount));
  const totalFollowers = followerGrowth.byPlatform.reduce((sum, p) => sum + p.followers, 0);
  const topFollowerPlatform = followerGrowth.byPlatform[0] ?? null;
  const hasFollowerTrend = followerGrowth.series.length >= 2;
  const followersByPlatform = new Map(followerGrowth.byPlatform.map((p) => [p.platform, p.followers]));
  const followerPlatforms = ACTIVE_PLATFORMS.map((platform) => ({
    platform,
    followers: followersByPlatform.get(platform) ?? null,
  }));
  // 브랜드/플랫폼 비교: 서버가 계산한 활동 점수(팔로워+게시물+광고+반응 가중합)를
  // 열(플랫폼) 내 상대 강도로 보여준다. 열 최고점 브랜드가 해당 채널 1위.
  const matrixShown = matrix.slice(0, 8);
  const maxTotalScore = Math.max(1, ...matrixShown.map((r) => r.totalScore));
  const platformMaxScore = new Map(
    ACTIVE_PLATFORMS.map((platform) => [
      platform,
      Math.max(0, ...matrixShown.map((r) => r.platforms.find((c) => c.platform === platform)?.score ?? 0)),
    ]),
  );

  return (
    <div className="space-y-card-gap p-4 sm:p-container-padding">
      {/* 머리: 날짜 · 기준 수집 */}
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="font-body-sm text-body-sm text-on-surface-variant">오늘의 브리핑</p>
          <h1 className="mt-1 text-[28px] font-bold leading-tight tracking-tight">{dayLabel(b.today)}</h1>
        </div>
        <p className="font-body-sm text-body-sm text-on-surface-variant">기준: {baseLine || "수집 기록 없음"}</p>
      </header>

      {b.stale.length > 0 && (
        <div className="flex items-start gap-2 rounded-lg bg-warning/10 px-4 py-3 font-body-sm text-body-sm text-warning">
          <span className="material-symbols-outlined notranslate text-[18px]">sync_problem</span>
          <p>
            {b.stale
              .map((s) =>
                s.lastDone
                  ? `${platformName(s.platform)} 수집이 ${md(s.lastDone)} 이후 갱신되지 않았습니다`
                  : `${platformName(s.platform)} 수집 기록이 없습니다`,
              )
              .join(" · ")}
          </p>
        </div>
      )}

      {/* 숫자 4개 */}
      <div className="grid grid-cols-2 gap-card-gap lg:grid-cols-4">
        <BriefingStat label="신규 광고" value={b.counts.newAds} tone="primary" />
        <BriefingStat label="신규 게시물" value={b.counts.newPosts} />
        <BriefingStat label="꺼진 광고" value={b.counts.stoppedAds} />
        <BriefingStat label="장기 집행 중 (14일+)" value={b.counts.longRunning} />
      </div>

      {/* 신규 광고 */}
      <section>
        <SectionTitle title="신규 광고" hint="이번 수집에서 처음 발견된 광고 · 변형 수와 집행 일수 순" />
        {b.newAds.length ? (
          <div className="grid grid-cols-2 gap-3 sm:gap-card-gap xl:grid-cols-3">
            {b.newAds.map((ad) => (
              <BriefingAdCard key={ad.id} ad={ad} />
            ))}
          </div>
        ) : (
          <Empty>기준 수집에서 새로 발견된 광고가 없습니다.</Empty>
        )}
      </section>

      {/* 신규 게시물 */}
      <section>
        <SectionTitle title="신규 게시물" hint="Instagram · TikTok · X · 직전 수집 이후 · 반응 순" />
        {b.newPosts.length ? (
          <div className="grid grid-cols-2 gap-3 sm:gap-card-gap xl:grid-cols-3">
            {b.newPosts.map((post) => (
              <BriefingPostCard key={post.id} post={post} />
            ))}
          </div>
        ) : (
          <Empty>직전 수집 이후 올라온 게시물이 없습니다.</Empty>
        )}
      </section>

      {/* 트렌드 · 장기 집행 · 꺼진 광고 */}
      <div className="grid grid-cols-1 gap-card-gap lg:grid-cols-3">
        <Card className="p-4 sm:p-5">
          <h2 className="font-headline-sm text-headline-sm">이번 주 트렌드</h2>
          <p className="mt-1 font-label-muted text-label-muted text-on-surface-variant">최근 7일 집행 광고 기준</p>
          <div className="mt-4 space-y-3">
            {b.trends.formatShare.length ? (
              b.trends.formatShare.map((f) => (
                <div key={f.format}>
                  <div className="flex justify-between font-body-sm text-body-sm">
                    <span>{FORMAT_LABEL[f.format]}</span>
                    <span className="tabular-nums text-on-surface-variant">{f.pct}%</span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-surface-container">
                    <div className="h-1.5 rounded-full bg-primary" style={{ width: `${f.pct}%` }} />
                  </div>
                </div>
              ))
            ) : (
              <p className="font-body-sm text-body-sm text-on-surface-variant">집행 광고가 없습니다.</p>
            )}
          </div>
          <p className="mt-5 font-body-sm text-body-sm">
            할인·한정 문구 <b className="tabular-nums">{b.trends.discount.matched}</b>
            <span className="text-on-surface-variant"> / {b.trends.discount.total}개 광고</span>
          </p>
          {b.trends.hashtags.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {b.trends.hashtags.map((h) => (
                <Badge key={h.tag}>
                  {h.tag} <span className="text-outline">{h.count}</span>
                </Badge>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-4 sm:p-5">
          <h2 className="font-headline-sm text-headline-sm">오래 살아남은 광고</h2>
          <p className="mt-1 font-label-muted text-label-muted text-on-surface-variant">집행 중 · 14일 이상</p>
          <div className="mt-3 space-y-1">
            {b.longRunning.length ? (
              b.longRunning.map((ad) => (
                <BriefingAdRow key={ad.id} ad={ad} right={<Badge tone="success">{ad.daysActive}일째</Badge>} />
              ))
            ) : (
              <p className="p-2 font-body-sm text-body-sm text-on-surface-variant">해당 광고가 없습니다.</p>
            )}
          </div>
        </Card>

        <Card className="p-4 sm:p-5">
          <h2 className="font-headline-sm text-headline-sm">꺼진 광고</h2>
          <p className="mt-1 font-label-muted text-label-muted text-on-surface-variant">이번 수집에서 사라진 광고</p>
          <div className="mt-3 space-y-1">
            {b.stoppedAds.length ? (
              b.stoppedAds.map((ad) => <BriefingAdRow key={ad.id} ad={ad} right={<Badge>{ad.daysActive}일 집행</Badge>} />)
            ) : (
              <p className="p-2 font-body-sm text-body-sm text-on-surface-variant">해당 광고가 없습니다.</p>
            )}
          </div>
        </Card>
      </div>

      {/* 보조: 브랜드 현황 (4단계에서 브랜드 화면으로 이동 예정) */}
      <h2 className="pt-4 font-headline-sm text-headline-sm text-on-surface-variant">브랜드 현황</h2>
      <div className="grid grid-cols-1 gap-card-gap xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="브랜드 채널 경쟁력"
            action={
              <span className="inline-flex items-center gap-1.5 font-label-muted text-label-muted text-on-surface-variant">
                <span className="material-symbols-outlined notranslate text-[14px] text-primary">star</span>
                채널 1위 브랜드
              </span>
            }
          />
          <p className="px-4 pt-3 font-label-muted text-label-muted text-on-surface-variant sm:px-container-padding">
            막대 = 채널 내 상대 활동 강도(팔로워·게시물·활성 광고·반응 종합). 활동 지수는 1위 브랜드를 100으로 둔 상대값입니다.
          </p>
          <div className="overflow-x-auto pb-2 pt-1">
            <table className="w-full min-w-[720px] border-collapse text-left">
              <thead>
                <tr className="bg-surface-container-lowest">
                  <th className="px-container-padding py-3 font-label-caps text-label-caps text-on-surface-variant">
                    브랜드
                  </th>
                  <th className="px-container-padding py-3 font-label-caps text-label-caps text-on-surface-variant">
                    활동 지수
                  </th>
                  {ACTIVE_PLATFORMS.map((platform) => (
                    <th key={platform} className="px-3 py-3 text-center">
                      <PlatformChip platform={platform} withIcon />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {matrixShown.map((row, rank) => {
                  const activity = Math.round((row.totalScore / maxTotalScore) * 100);
                  return (
                    <tr key={row.slug} className="transition-colors duration-200 hover:bg-surface-container-low/50">
                      <td className="px-container-padding py-4">
                        <Link to={`/trends?brand=${row.slug}&platform=all`} className="group flex items-center gap-3">
                          <span
                            className={`w-5 shrink-0 text-center font-metric-md text-[15px] tabular-nums ${
                              rank === 0 ? "text-primary" : "text-on-surface-variant"
                            }`}
                          >
                            {rank + 1}
                          </span>
                          <BrandLogo slug={row.slug} name={row.brand} className="h-8 w-8 shrink-0" />
                          <span className="font-body-sm text-body-sm font-semibold transition-colors group-hover:text-primary">
                            {row.brand}
                          </span>
                        </Link>
                      </td>
                      <td className="px-container-padding py-4">
                        <div className="flex items-center gap-2.5">
                          <span className="w-8 text-right font-body-md text-body-md font-semibold tabular-nums">{activity}</span>
                          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-surface-container-lowest">
                            <div
                              className={`h-full rounded-full ${rank === 0 ? "bg-primary" : "bg-primary/45"}`}
                              style={{ width: `${activity}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      {row.platforms.map((cell) => {
                        const colMax = platformMaxScore.get(cell.platform) ?? 0;
                        const strength = colMax > 0 ? cell.score / colMax : 0;
                        const isLeader = colMax > 0 && cell.score === colMax;
                        const isAdChannel = cell.platform === "meta_ads";
                        // 대표 지표: 광고 채널은 활성 광고 수, 콘텐츠 채널은 팔로워 —
                        // 팔로워 미수집 채널(IG 등)은 반응 합계를 대신 보여준다.
                        const primary = isAdChannel
                          ? cell.activeAds > 0
                            ? `광고 ${cell.activeAds}개`
                            : "—"
                          : cell.followers != null
                            ? shortNumber(cell.followers)
                            : cell.engagement > 0
                              ? `반응 ${shortNumber(cell.engagement)}`
                              : "—";
                        const sub = isAdChannel
                          ? cell.engagement > 0
                            ? `반응 ${shortNumber(cell.engagement)}`
                            : "집행 중 소재"
                          : `게시물 ${cell.posts}${
                              cell.followers != null && cell.engagement > 0 ? ` · 반응 ${shortNumber(cell.engagement)}` : ""
                            }`;
                        return (
                          <td key={cell.platform} className="px-3 py-4">
                            <div className="mx-auto w-full max-w-[140px]">
                              <div className="flex items-baseline justify-between gap-1.5">
                                <span className={`font-body-md text-body-md font-semibold tabular-nums ${strength === 0 ? "text-on-surface-variant" : ""}`}>
                                  {primary}
                                </span>
                                {isLeader && (
                                  <span className="material-symbols-outlined notranslate text-[14px] text-primary" title="채널 1위">
                                    star
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 truncate font-label-muted text-[10px] tabular-nums text-on-surface-variant">{sub}</p>
                              <div className="mt-2 h-1 overflow-hidden rounded-full bg-surface-container-lowest">
                                <div
                                  className={`h-full rounded-full ${isLeader ? "bg-primary" : "bg-primary/40"}`}
                                  style={{ width: `${Math.round(strength * 100)}%` }}
                                />
                              </div>
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="p-4 sm:p-container-padding">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <span className="font-label-caps text-label-caps text-on-surface-variant">크로스 플랫폼</span>
              <h3 className="mt-1 font-headline-sm text-headline-sm">팔로워 성장</h3>
            </div>
            {followerGrowth.deltaPct != null && (
              <KpiDelta dir={followerGrowth.deltaPct >= 0 ? "up" : "down"} text={`${followerGrowth.deltaPct > 0 ? "+" : ""}${followerGrowth.deltaPct}%`} />
            )}
          </div>
          <>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded bg-surface-container-low p-3">
                <p className="font-label-muted text-[11px] text-on-surface-variant">총 팔로워</p>
                <p className="mt-1 font-metric-md text-metric-md tabular-nums">{totalFollowers ? totalFollowers.toLocaleString() : "—"}</p>
              </div>
              <div className="rounded bg-surface-container-low p-3">
                <p className="font-label-muted text-[11px] text-on-surface-variant">최대 채널</p>
                <p className="mt-1 truncate font-body-md text-body-md font-semibold">
                  {topFollowerPlatform ? topFollowerPlatform.followers.toLocaleString() : "—"}
                </p>
              </div>
            </div>
            {hasFollowerTrend ? (
              <div className="mt-4">
                <BarChart data={followerGrowth.series.map((s) => ({ value: s.total }))} height={112} />
                <div className="mt-2 flex justify-between font-label-muted text-[11px] text-on-surface-variant">
                  <span>{followerGrowth.series[0]?.date}</span>
                  <span>{followerGrowth.series.at(-1)?.date}</span>
                </div>
              </div>
            ) : (
              <div className="mt-4 rounded border border-outline-variant/70 bg-surface-container-lowest p-3">
                <div className="flex items-start gap-2">
                  <span className="material-symbols-outlined notranslate text-[18px] text-primary">info</span>
                  <p className="font-body-sm text-body-sm text-on-surface-variant">
                    현재는 최신 스냅샷 기준입니다. 2일 이상 수집되면 성장률과 추세 차트가 표시됩니다.
                  </p>
                </div>
              </div>
            )}
            <div className="mt-4 space-y-3">
              {followerPlatforms.map((p) => (
                <div key={p.platform}>
                  <div className="mb-1.5 flex items-center justify-between">
                    <PlatformChip platform={p.platform} withIcon />
                    <span className={`font-body-sm text-body-sm tabular-nums ${p.followers == null ? "text-on-surface-variant" : ""}`}>
                      {p.followers != null ? p.followers.toLocaleString() : "—"}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded bg-surface-variant">
                    <div
                      className={`h-full rounded ${p.followers == null ? "bg-outline-variant" : "bg-primary"}`}
                      style={{ width: `${totalFollowers > 0 && p.followers != null ? (p.followers / totalFollowers) * 100 : 0}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </>
        </Card>
      </div>

      <Card>
        <CardHeader title="모니터링 브랜드 현황" />
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface">
                {["브랜드", "수집 게시물", "활성 광고", "상태"].map((h, i) => (
                  <th key={h} className={`px-container-padding py-3 font-label-caps text-label-caps text-on-surface-variant border-b border-outline-variant ${i >= 1 && i <= 2 ? "text-right" : i === 3 ? "text-center" : ""}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {brands.map((b) => (
                <tr key={b.id} className="hover:bg-surface-dim/30 transition-colors">
                  <td className="px-container-padding py-4">
                    <Link to={`/brands/${b.slug}`} className="flex items-center gap-3 group">
                      <div className="w-2 h-8 rounded-full bg-primary" style={{ opacity: 0.3 + 0.7 * (b.postsCount / maxPosts) }} />
                      <BrandLogo slug={b.slug} name={b.name} className="h-8 w-8 shrink-0" />
                      <span className="font-body-md text-body-md font-semibold group-hover:text-primary transition-colors">{b.name}</span>
                    </Link>
                  </td>
                  <td className="px-container-padding py-4 text-right tabular-nums font-body-md">{b.postsCount}</td>
                  <td className="px-container-padding py-4 text-right tabular-nums font-body-md">{b.adsCount}</td>
                  <td className="px-container-padding py-4 text-center">
                    <span className={`px-2 py-1 rounded font-label-caps text-[10px] ${b.postsCount > 0 ? "bg-primary-container text-on-primary-container" : "bg-surface-variant text-on-surface-variant"}`}>
                      {b.postsCount > 0 ? "추적 중" : "대기"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function SectionTitle({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-[20px] font-bold tracking-tight">{title}</h2>
      <p className="font-label-muted text-label-muted text-on-surface-variant">{hint}</p>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-xl bg-surface p-6 font-body-sm text-body-sm text-on-surface-variant ring-1 ring-outline-variant">
      {children}
    </p>
  );
}


function shortNumber(value: number) {
  if (value >= 1_000_000) return `${Math.round(value / 100_000) / 10}M`;
  if (value >= 1_000) return `${Math.round(value / 100) / 10}K`;
  return value.toLocaleString();
}
