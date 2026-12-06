import { NavLink } from "react-router";

type NavItem = { to: string; icon: string; label: string; end?: boolean; admin?: boolean };

export const NAV_ITEMS: NavItem[] = [
  { to: "/", icon: "dashboard", label: "요약", end: true },
  { to: "/feed", icon: "rss_feed", label: "피드" },
  { to: "/winning-ads", icon: "star", label: "위닝 광고" },
  { to: "/trends", icon: "trending_up", label: "트렌드" },
  { to: "/radar", icon: "radar", label: "트렌드 뷰어" },
  { to: "/calendar", icon: "calendar_month", label: "캘린더" },
  { to: "/brands", icon: "domain", label: "브랜드" },
  { to: "/admin/runs", icon: "settings_applications", label: "수집 관리", admin: true },
  { to: "/admin/users", icon: "group", label: "계정 관리", admin: true },
];

export function Sidebar({ userEmail, isAdmin = true }: { userEmail?: string | null; isAdmin?: boolean }) {
  const items = NAV_ITEMS.filter((i) => !i.admin || isAdmin);
  return (
    <aside className="fixed left-0 top-0 z-50 hidden h-full w-[248px] flex-col border-r border-outline-variant bg-surface px-stack-sm py-container-padding lg:flex">
      {/* Brand header */}
      <div className="mb-8 flex items-center gap-3 px-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-container text-on-primary-container">
          <span className="material-symbols-outlined notranslate text-[20px]">insights</span>
        </div>
        <h1 className="font-display text-[20px] font-semibold leading-none tracking-tight text-on-surface">
          <span className="text-primary">Beauty</span> Radar
        </h1>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1">
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              [
                "flex items-center gap-3 px-4 py-2.5 rounded transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/60 active:scale-[0.98]",
                isActive
                  ? "bg-primary-container font-semibold text-on-primary-container"
                  : "text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface",
              ].join(" ")
            }
          >
            <span className="material-symbols-outlined notranslate">{item.icon}</span>
            <span className="font-body-md text-body-md">{item.label}</span>
          </NavLink>
        ))}
      </nav>

      {/* Profile + 로그아웃 */}
      <div className="mt-auto border-t border-outline-variant px-2 pt-4">
        <a
          href="/logout"
          title="로그아웃"
          className="flex cursor-pointer items-center gap-3 rounded-lg p-2 transition-colors hover:bg-surface-container-low"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface-container text-body-sm font-semibold text-on-surface">
            {userEmail ? userEmail.slice(0, 2) : "BR"}
          </div>
          <div className="flex-1 overflow-hidden">
            <p className="font-body-md text-body-md font-semibold truncate text-on-surface" title={userEmail ?? undefined}>
              {userEmail ?? "Beauty Radar"}
            </p>
            <p className="font-label-muted text-label-muted text-on-surface-variant truncate">로그아웃</p>
          </div>
          <span className="material-symbols-outlined notranslate text-[20px] text-on-surface-variant">logout</span>
        </a>
      </div>
    </aside>
  );
}

export function MobileNav() {
  const items = NAV_ITEMS.slice(0, 5);

  return (
    <nav className="fixed inset-x-0 bottom-0 z-50 border-t border-outline-variant bg-surface/95 px-2 pb-[max(env(safe-area-inset-bottom),8px)] pt-2 backdrop-blur-sm lg:hidden">
      <div className="grid grid-cols-5 gap-1">
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              [
                "flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded px-1 text-[10px] font-semibold transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/60 active:scale-[0.98]",
                isActive
                  ? "bg-primary-container text-on-primary-container"
                  : "text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface",
              ].join(" ")
            }
          >
            <span className="material-symbols-outlined notranslate text-[22px]">{item.icon}</span>
            <span className="max-w-full truncate">{item.label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
