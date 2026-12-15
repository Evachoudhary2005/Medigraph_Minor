"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthUser, getUser, logout } from "@/lib/auth";
import Icon, { IconName } from "@/components/ui/Icon";
import { cx, Spinner } from "@/components/ui";

type NavKey = "patients" | "ai-review" | "admin-users" | "admin-audit";

export default function ClinicalShell({
  active,
  children,
}: {
  active: NavKey;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pendingAi, setPendingAi] = useState<number>(0);

  useEffect(() => {
    const current = getUser();
    if (!current) {
      router.replace("/login");
      return;
    }
    if (current.role === "patient") {
      router.replace(
        current.patient_id ? `/patient/${current.patient_id}` : "/patient"
      );
      return;
    }
    setUser(current);
    setChecking(false);
  }, [router]);

  useEffect(() => {
    if (!user) return;
    fetch("/api/v1/ai/queue")
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => {
        if (Array.isArray(list)) {
          setPendingAi(list.filter((d: any) => d.status === "ai_generated").length);
        }
      })
      .catch(() => {});
  }, [user]);

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-ink-muted">
        <Spinner className="w-5 h-5 text-accent" />
      </div>
    );
  }

  const isAdmin = user?.role === "admin";

  const primaryNav: Array<{
    key: NavKey;
    href: string;
    label: string;
    icon: IconName;
    badge?: number;
  }> = [
    { key: "patients", href: "/clinician", label: "Patients", icon: "users" },
    {
      key: "ai-review",
      href: "/clinician/ai-review",
      label: "AI Review",
      icon: "brain",
      badge: pendingAi,
    },
  ];

  const adminNav: Array<{
    key: NavKey;
    href: string;
    label: string;
    icon: IconName;
  }> = [
    { key: "admin-users", href: "/admin/users", label: "Users", icon: "user" },
    { key: "admin-audit", href: "/admin/audit", label: "Audit Log", icon: "history" },
  ];

  function NavItem({
    href,
    label,
    icon,
    isActive,
    badge,
  }: {
    href: string;
    label: string;
    icon: IconName;
    isActive: boolean;
    badge?: number;
  }) {
    return (
      <Link
        href={href}
        onClick={() => setMobileOpen(false)}
        className={cx(
          "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors",
          isActive
            ? "bg-accent-soft text-accent"
            : "text-ink-muted hover:bg-surface-muted hover:text-ink"
        )}
      >
        <Icon name={icon} className="w-4 h-4 shrink-0" />
        <span className="flex-1 truncate">{label}</span>
        {badge !== undefined && badge > 0 && (
          <span
            className={cx(
              "rounded-md px-1.5 py-0.5 text-[10px] font-semibold num",
              isActive
                ? "bg-accent text-white"
                : "bg-surface-muted text-ink-muted"
            )}
          >
            {badge}
          </span>
        )}
      </Link>
    );
  }

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-4 py-4">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-sm font-bold text-white">
          M
        </span>
        <div className="leading-tight">
          <div className="text-sm font-semibold tracking-tight text-ink">
            MediGraph
          </div>
          <div className="text-[10px] font-medium uppercase tracking-wider text-ink-subtle">
            Clinical
          </div>
        </div>
      </div>

      <nav className="mt-2 flex-1 space-y-1 overflow-y-auto px-3">
        <p className="px-2.5 pb-1.5 pt-2 text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
          Workspace
        </p>
        {primaryNav.map((item) => (
          <NavItem
            key={item.key}
            href={item.href}
            label={item.label}
            icon={item.icon}
            isActive={active === item.key}
            badge={item.badge}
          />
        ))}
        <Link
          href="/intake"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
        >
          <Icon name="file-plus" className="w-4 h-4 shrink-0" />
          <span className="flex-1 truncate">New Intake</span>
        </Link>

        {isAdmin && (
          <>
            <p className="px-2.5 pb-1.5 pt-5 text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
              Administration
            </p>
            {adminNav.map((item) => (
              <NavItem
                key={item.key}
                href={item.href}
                label={item.label}
                icon={item.icon}
                isActive={active === item.key}
              />
            ))}
          </>
        )}
      </nav>

      <div className="border-t border-line p-3">
        <div className="flex items-center gap-2.5 rounded-lg px-1 py-1">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-muted text-xs font-semibold text-ink-muted">
            {(user?.full_name || user?.email || "U").slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-semibold text-ink">
              {user?.full_name || user?.email?.split("@")[0]}
            </div>
            <div className="text-[10px] font-medium uppercase tracking-wide text-ink-subtle">
              {isAdmin ? "Clinic Admin" : "Clinician"}
            </div>
          </div>
          <button
            type="button"
            onClick={logout}
            title="Sign out"
            aria-label="Sign out"
            className="rounded-md p-1.5 text-ink-subtle transition-colors hover:bg-surface-muted hover:text-danger"
          >
            <Icon name="log-out" className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 border-r border-line bg-surface lg:block print:hidden">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 lg:hidden"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileOpen(false);
          }}
        >
          <aside className="h-full w-64 border-r border-line bg-surface">
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="lg:pl-60 print:pl-0">
        {/* Mobile top bar */}
        <div className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-surface px-4 py-3 lg:hidden print:hidden">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-accent text-xs font-bold text-white">
              M
            </span>
            <span className="text-sm font-semibold text-ink">MediGraph Clinical</span>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="rounded-md p-1.5 text-ink-muted hover:bg-surface-muted"
            aria-label="Open navigation"
          >
            <Icon name="menu" className="w-5 h-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
