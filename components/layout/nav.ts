import {
  Bandage,
  Bell,
  CalendarDays,
  CirclePlus,
  ClipboardList,
  FolderOpen,
  Hospital,
  LayoutDashboard,
  Settings,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon };
export type NavGroup = { label?: string; items: NavItem[] };

const OVERVIEW: NavItem = { href: "/dashboard", label: "Overview", icon: LayoutDashboard };
const APPOINTMENTS: NavItem = { href: "/dashboard/appointments", label: "Appointments", icon: CalendarDays };
const NOTIFICATIONS: NavItem = { href: "/dashboard/notifications", label: "Notifications", icon: Bell };
const ACCOUNT: NavGroup = {
  label: "Account",
  items: [
    { href: "/dashboard/settings", label: "Settings", icon: Settings },
    { href: "/dashboard/profile", label: "Profile", icon: UserRound },
  ],
};

/** The sidebar per role. Cosmetic: every route checks the role itself. */
export const NAV: Record<string, NavGroup[]> = {
  admin: [
    {
      items: [
        OVERVIEW,
        APPOINTMENTS,
        { href: "/dashboard/users", label: "Users", icon: Users },
        { href: "/dashboard/clinic", label: "My clinic", icon: Hospital },
      ],
    },
    ACCOUNT,
  ],
  doctor: [
    {
      items: [
        OVERVIEW,
        NOTIFICATIONS,
        APPOINTMENTS,
        { href: "/dashboard/appointments/new", label: "Book a slot", icon: CirclePlus },
        { href: "/dashboard/my-patients", label: "My patients", icon: Users },
      ],
    },
    ACCOUNT,
  ],
  patient: [
    {
      items: [
        OVERVIEW,
        NOTIFICATIONS,
        APPOINTMENTS,
        { href: "/dashboard/appointments/new", label: "Book a visit", icon: CirclePlus },
        { href: "/dashboard/waitlist", label: "Waitlist", icon: ClipboardList },
      ],
    },
    {
      label: "My health",
      items: [
        { href: "/dashboard/health", label: "Health profile", icon: Bandage },
        { href: "/dashboard/my-records", label: "My records", icon: FolderOpen },
      ],
    },
    ACCOUNT,
  ],
};

export const ROLE_LABELS: Record<string, string> = { admin: "Clinic admin", doctor: "Doctor", patient: "Patient" };

/** Pages that are not in the sidebar still need a title. */
const EXTRA_TITLES: Record<string, string> = { "/dashboard/visit": "Visit record" };

/** The nav item a path belongs to: the longest matching link wins. */
export function activeItem(nav: NavGroup[], pathname: string): NavItem | undefined {
  return nav
    .flatMap((group) => group.items)
    .filter((item) => pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(`${item.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0];
}

export function pageTitle(nav: NavGroup[], pathname: string): string {
  const extra = Object.entries(EXTRA_TITLES).find(([href]) => pathname.startsWith(href));
  return extra?.[1] ?? activeItem(nav, pathname)?.label ?? "CareQueue";
}
