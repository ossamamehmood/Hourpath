"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useTransition } from "react";
import {
  BarChart3,
  Bell,
  Briefcase,
  CalendarDays,
  GalleryHorizontalEnd,
  Check,
  ChevronsUpDown,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu as MenuIcon,
  Plus,
  ScrollText,
  Settings,
  Timer,
  User,
  Users,
  X,
} from "lucide-react";
import { Logo, LogoSymbol } from "@/components/brand/logo";
import { Avatar, Badge } from "@/components/ui/misc";
import { Menu, MenuItem } from "@/components/ui/menu";
import { ThemeToggle } from "@/components/theme";
import { cn } from "@/lib/cn";
import { can, ROLE_LABEL, type Role } from "@/lib/roles";
import { relative } from "@/lib/format";
import { logoutAction } from "@/app/(auth)/actions";
import { markNotificationsReadAction } from "@/app/app/actions";
import { MiniTimer } from "./mini-timer";
import { TitleClock } from "./title-clock";
import type { RunningDTO } from "./types";

type Props = {
  children: React.ReactNode;
  slug: string;
  workspaceName: string;
  role: Role;
  user: { id: string; name: string; email: string; emailVerified: boolean; avatarVersion: number | null };
  workspaces: { slug: string; name: string; role: Role }[];
  running: RunningDTO | null;
  serverNow: number;
  notifications: { id: string; title: string; href: string | null; readAt: string | null; createdAt: string }[];
  capturesEnabled: boolean;
};

export function AppShell(props: Props) {
  const { slug, role, children } = props;
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }
  const base = `/app/${slug}`;

  const nav = [
    { href: base, label: "Dashboard", icon: LayoutDashboard, show: true, exact: true },
    { href: `${base}/time`, label: "Time", icon: Timer, show: can(role, "time.track") },
    { href: `${base}/timesheets`, label: "Timesheets", icon: CalendarDays, show: true },
    { href: `${base}/projects`, label: "Projects", icon: FolderKanban, show: true },
    { href: `${base}/clients`, label: "Clients", icon: Briefcase, show: role !== "freelancer" },
    { href: `${base}/reports`, label: "Reports", icon: BarChart3, show: true },
    { href: `${base}/team`, label: "Team", icon: Users, show: role !== "client_viewer" },
    { href: `${base}/timeline`, label: "Timeline", icon: GalleryHorizontalEnd, show: can(role, "time.track") || can(role, "time.view_all") || role === "client_viewer" },
    { href: `${base}/activity`, label: "Activity log", icon: ScrollText, show: can(role, "audit.view") },
    { href: `${base}/settings`, label: "Settings", icon: Settings, show: can(role, "workspace.manage") },
  ].filter((n) => n.show);

  const isActive = (href: string, exact?: boolean) => (exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));

  const sidebar = (
    <nav aria-label="Main" className="flex h-full flex-col gap-1 px-3 pb-4">
      <WorkspaceSwitcher current={slug} name={props.workspaceName} role={role} workspaces={props.workspaces} />
      <div className="mt-3 grid gap-0.5">
        {nav.map(({ href, label, icon: Icon, exact }) => {
          const active = isActive(href, exact);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group relative flex h-9 items-center gap-3 rounded-[10px] px-3 text-[13.5px] font-medium transition-colors",
                active ? "bg-raised text-fg shadow-1" : "text-muted hover:bg-[color-mix(in_oklab,var(--bg-raised)_60%,transparent)] hover:text-fg",
              )}
            >
              {active && <span className="absolute -left-3 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-r-full bg-signal" aria-hidden />}
              <Icon className={cn("h-[17px] w-[17px]", active ? "text-fg" : "text-subtle group-hover:text-fg")} strokeWidth={1.75} />
              {label}
            </Link>
          );
        })}
      </div>
      <div className="mt-auto grid gap-3 pt-6">
        <ThemeToggle className="w-fit" />
        <p className="px-1 text-[11px] leading-relaxed text-subtle">HourPath early access · <Link href="/privacy" className="hover:text-fg">Privacy</Link></p>
      </div>
    </nav>
  );

  return (
    <div className="min-h-dvh bg-bg lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-[color-mix(in_oklab,var(--bg)_94%,var(--fg))] pt-4 lg:flex">
        <Link href={base} className="mb-3 ml-6 w-fit" aria-label="Dashboard">
          <Logo className="text-[14px]" />
        </Link>
        {sidebar}
      </aside>

      {/* Mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <button className="absolute inset-0 bg-[rgb(11_12_10/0.4)]" onClick={() => setOpen(false)} aria-label="Close navigation" />
          <aside className="absolute inset-y-0 left-0 flex w-[280px] flex-col bg-bg pt-4 shadow-3 animate-[hp-drawer_220ms_var(--ease-out)]">
            <div className="mb-3 flex items-center justify-between pl-6 pr-3">
              <Logo className="text-[14px]" />
              <button onClick={() => setOpen(false)} className="grid h-9 w-9 place-items-center rounded-md hover:bg-sunken" aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            </div>
            {sidebar}
          </aside>
          <style>{`@keyframes hp-drawer{from{transform:translateX(-100%)}to{transform:none}}`}</style>
        </div>
      )}

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-[color-mix(in_oklab,var(--bg)_86%,transparent)] px-3 backdrop-blur-md sm:px-5">
          <button onClick={() => setOpen(true)} className="grid h-9 w-9 place-items-center rounded-md hover:bg-sunken lg:hidden" aria-label="Open navigation">
            <MenuIcon className="h-5 w-5" />
          </button>
          <Link href={base} className="lg:hidden" aria-label="Dashboard">
            <LogoSymbol className="h-6 w-6" />
          </Link>
          <div className="ml-auto flex items-center gap-1.5">
            <MiniTimer running={props.running} serverNow={props.serverNow} currentSlug={slug} />
            <TitleClock running={props.running} serverNow={props.serverNow} />
            <Notifications slug={slug} items={props.notifications} />
            <UserMenu user={props.user} role={role} />
          </div>
        </header>
        {!props.user.emailVerified && (
          <div className="border-b border-line bg-warning-soft px-5 py-2 text-[13px]">
            Confirm your email to finish setting up your account.{" "}
            <Link href="/verify-email" className="font-medium underline underline-offset-2">
              Resend the link
            </Link>
          </div>
        )}
        <main id="main" className="mx-auto w-full max-w-[1240px] flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-9">
          {children}
        </main>
      </div>
    </div>
  );
}

function WorkspaceSwitcher({ current, name, role, workspaces }: { current: string; name: string; role: Role; workspaces: Props["workspaces"] }) {
  return (
    <Menu
      align="start"
      label="Workspaces"
      className="w-[224px]"
      trigger={(p) => (
        <button {...p} className="flex w-full items-center gap-2.5 rounded-xl border border-line bg-raised px-2.5 py-2 text-left shadow-1 transition hover:border-line-strong">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-ink-950 font-display text-sm font-semibold text-[#f2f2ec]">
            {name.slice(0, 1).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13.5px] font-semibold">{name}</span>
            <span className="block truncate text-[11.5px] text-subtle">{ROLE_LABEL[role]}</span>
          </span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 text-subtle" />
        </button>
      )}
    >
      {(close) => (
        <>
          <p className="px-2.5 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wider text-subtle">Workspaces</p>
          {workspaces.map((w) => (
            <Link
              key={w.slug}
              href={`/app/${w.slug}`}
              role="menuitem"
              onClick={close}
              className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm hover:bg-sunken"
            >
              <span className="grid h-6 w-6 place-items-center rounded-md bg-sunken text-xs font-semibold">{w.name.slice(0, 1).toUpperCase()}</span>
              <span className="min-w-0 flex-1 truncate">{w.name}</span>
              {w.slug === current && <Check className="h-4 w-4 text-accent-text" />}
            </Link>
          ))}
          <div className="my-1 border-t border-line" />
          <Link href="/app/onboarding?new=1" role="menuitem" onClick={close} className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-muted hover:bg-sunken hover:text-fg">
            <Plus className="h-4 w-4" /> New workspace
          </Link>
        </>
      )}
    </Menu>
  );
}

function Notifications({ slug, items }: { slug: string; items: Props["notifications"] }) {
  const unread = items.filter((n) => !n.readAt).length;
  const [, start] = useTransition();
  return (
    <Menu
      label="Notifications"
      className="w-[340px]"
      trigger={(p) => (
        <button
          {...p}
          onClick={() => {
            p.onClick();
            if (unread) start(() => void markNotificationsReadAction(slug));
          }}
          className="relative grid h-9 w-9 place-items-center rounded-[10px] text-muted hover:bg-sunken hover:text-fg"
          aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
        >
          <Bell className="h-[18px] w-[18px]" strokeWidth={1.75} />
          {unread > 0 && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[var(--coral-500)] ring-2 ring-[var(--bg)]" />}
        </button>
      )}
    >
      {() => (
        <div className="max-h-96 overflow-y-auto">
          <p className="px-3 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wider text-subtle">Notifications</p>
          {items.length === 0 ? (
            <p className="px-3 pb-4 pt-2 text-sm text-muted">Nothing new. Approvals, invites and assignments show up here.</p>
          ) : (
            items.map((n) => {
              const body = (
                <>
                  {!n.readAt && <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-signal" />}
                  <span className={cn("min-w-0 flex-1", n.readAt && "pl-3.5")}>
                    <span className="block text-[13px] leading-snug">{n.title}</span>
                    <span className="mt-0.5 block text-[11.5px] text-subtle">{relative(n.createdAt)}</span>
                  </span>
                </>
              );
              return n.href ? (
                <Link key={n.id} href={n.href} role="menuitem" className="flex gap-2 rounded-lg px-2.5 py-2 hover:bg-sunken">
                  {body}
                </Link>
              ) : (
                <div key={n.id} className="flex gap-2 rounded-lg px-2.5 py-2">
                  {body}
                </div>
              );
            })
          )}
        </div>
      )}
    </Menu>
  );
}

function UserMenu({ user, role }: { user: Props["user"]; role: Role }) {
  return (
    <Menu
      label="Account"
      trigger={(p) => (
        <button {...p} className="ml-1 rounded-full ring-offset-2 ring-offset-[var(--bg)] transition hover:ring-2 hover:ring-line-strong" aria-label="Account menu">
          <Avatar name={user.name} size={32} userId={user.id} version={user.avatarVersion} />
        </button>
      )}
    >
      {() => (
        <>
          <div className="px-2.5 pb-2 pt-1.5">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            <p className="truncate text-xs text-subtle">{user.email}</p>
            <Badge tone="outline" className="mt-2">{ROLE_LABEL[role]}</Badge>
          </div>
          <div className="my-1 border-t border-line" />
          <Link href="/app/account" role="menuitem" className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm hover:bg-sunken">
            <User className="h-4 w-4 text-subtle" /> Account settings
          </Link>
          <form action={logoutAction}>
            <MenuItem type="submit">
              <LogOut className="h-4 w-4 text-subtle" /> Sign out
            </MenuItem>
          </form>
        </>
      )}
    </Menu>
  );
}
