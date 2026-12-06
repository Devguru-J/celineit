// 요약 "아침 브리핑" 전용 컴포넌트 — 데이터는 ~/lib/briefing.server 의 getBriefing.
import { Link } from "react-router";
import type { BriefAd, BriefPost } from "~/lib/briefing.server";
import { PLATFORM_META } from "~/lib/platform";
import { MediaImage, PlatformChip } from "./ui";

const compact = new Intl.NumberFormat("ko-KR", { notation: "compact", maximumFractionDigits: 1 });
export const fmtCompact = (n: number | null | undefined) => (n == null ? "—" : compact.format(n));

const FORMAT_ICON = { image: "image", video: "play_circle", carousel: "view_carousel" } as const;
export const FORMAT_LABEL = { image: "이미지", video: "영상", carousel: "캐러셀" } as const;

type Tone = "primary" | "success" | "neutral";
const TONE: Record<Tone, string> = {
  primary: "bg-primary-container text-on-primary-container",
  success: "bg-success/10 text-success",
  neutral: "bg-surface-container text-on-surface-variant",
};

export function Badge({ tone = "neutral", icon, children }: { tone?: Tone; icon?: string; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${TONE[tone]}`}>
      {icon && <span className="material-symbols-outlined notranslate text-[13px]">{icon}</span>}
      {children}
    </span>
  );
}

export function BriefingStat({ label, value, tone = "default" }: { label: string; value: number; tone?: "primary" | "default" }) {
  return (
    <div className="rounded-xl bg-surface p-4 ring-1 ring-outline-variant sm:p-5">
      <p className="font-body-sm text-body-sm text-on-surface-variant">{label}</p>
      <p className={`mt-1 text-[32px] font-semibold leading-none tabular-nums ${tone === "primary" ? "text-primary" : "text-on-surface"}`}>
        {value.toLocaleString()}
      </p>
    </div>
  );
}

// 소재가 없을 때: 카피 자체를 카드의 주인공으로.
function CopyFallback({ text, format }: { text: string | null; format: BriefAd["format"] }) {
  return (
    <div className="flex min-h-44 flex-col justify-between gap-6 bg-surface-container-low p-5">
      <p className="line-clamp-5 text-[15px] font-semibold leading-snug text-on-surface sm:text-[17px]">{text ?? "카피 없음"}</p>
      <span className="flex items-center gap-1 font-label-muted text-label-muted text-outline">
        <span className="material-symbols-outlined notranslate text-[16px]">{FORMAT_ICON[format ?? "image"]}</span>
        {FORMAT_LABEL[format ?? "image"]} · 소재 없음
      </span>
    </div>
  );
}

function CardShell({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <Link
      to={to}
      className="group flex flex-col overflow-hidden rounded-xl bg-surface ring-1 ring-outline-variant transition-shadow duration-200 hover:ring-primary/40 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/60"
    >
      {children}
    </Link>
  );
}

export function BriefingAdCard({ ad }: { ad: BriefAd }) {
  return (
    <CardShell to={`/item/ad/${ad.id}`}>
      {ad.imageUrl ? (
        <MediaImage src={ad.imageUrl} seed={ad.id} format={ad.format} className="aspect-4/5 w-full" />
      ) : (
        <CopyFallback text={ad.copy} format={ad.format} />
      )}
      <div className="flex flex-1 flex-col gap-2 p-3 sm:p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate font-body-md text-body-md font-semibold">{ad.brand}</span>
          <PlatformChip platform={ad.platform} withIcon />
        </div>
        {ad.imageUrl && <p className="line-clamp-2 font-body-sm text-body-sm text-on-surface-variant">{ad.copy}</p>}
        <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
          {ad.isActive ? <Badge tone="primary">신규</Badge> : <Badge>꺼짐</Badge>}
          <Badge tone="success">{ad.daysActive}일째 집행</Badge>
          {ad.variantCount && <Badge>변형 {ad.variantCount}</Badge>}
        </div>
      </div>
    </CardShell>
  );
}

export function BriefingPostCard({ post }: { post: BriefPost }) {
  return (
    <CardShell to={`/item/post/${post.id}`}>
      {post.imageUrl ? (
        <MediaImage src={post.imageUrl} seed={post.id} format={post.format} className="aspect-4/5 w-full" />
      ) : (
        <CopyFallback text={post.caption} format={post.format} />
      )}
      <div className="flex flex-1 flex-col gap-2 p-3 sm:p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate font-body-md text-body-md font-semibold">{post.brand}</span>
          <PlatformChip platform={post.platform} withIcon />
        </div>
        {post.imageUrl && <p className="line-clamp-2 font-body-sm text-body-sm text-on-surface-variant">{post.caption}</p>}
        <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
          <Badge icon="favorite">{fmtCompact(post.likes)}</Badge>
          <Badge icon="chat_bubble">{fmtCompact(post.comments)}</Badge>
          <Badge icon="visibility">{fmtCompact(post.views)}</Badge>
        </div>
      </div>
    </CardShell>
  );
}

// 하단 목록(장기 집행·꺼진 광고)의 한 줄.
export function BriefingAdRow({ ad, right }: { ad: BriefAd; right: React.ReactNode }) {
  return (
    <Link to={`/item/ad/${ad.id}`} className="flex items-center gap-3 rounded-lg p-2 transition-colors hover:bg-surface-container-low">
      <MediaImage src={ad.imageUrl} seed={ad.id} format={ad.format} className="h-11 w-11 shrink-0 rounded-md" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-body-sm text-body-sm font-semibold">{ad.brand}</p>
        <p className="truncate font-label-muted text-label-muted text-on-surface-variant">{ad.copy}</p>
      </div>
      <div className="shrink-0">{right}</div>
    </Link>
  );
}

export function platformName(p: BriefAd["platform"]) {
  return PLATFORM_META[p].short;
}
