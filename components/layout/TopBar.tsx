"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronRight, Menu, FlaskConical, Search, Zap, Sparkles, X } from "lucide-react";
import { useCommandPalette } from "@/components/command-palette/CommandPalette";
import { LanguageSwitcher } from "@/components/i18n/LanguageSwitcher";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { cn } from "@/components/ui/utils";
import { DASHBOARD_NAV_ITEMS } from "./nav-items";
import { useNetworkMode } from "@/lib/network-mode-context";
import { fetchHorizonStatus, type HorizonNetworkStatus } from "@/lib/stellar/horizon";
import changelog from "@/lib/changelog.json";
import { getLocalItem, setLocalItem } from "@/lib/local-store";

type StellarNetwork = "mainnet" | "testnet" | "futurenet";

const POLL_INTERVAL_MS = 30_000; // 30 seconds
const STELLAR_STATUS_PAGE = "https://status.stellar.org";
const CHANGELOG_READ_KEY = "whats-new:last-read";

interface ChangelogEntry {
  id: string;
  date: string;
  title: string;
  description: string;
  link?: string;
}

const CHANGELOG_ENTRIES = changelog as ChangelogEntry[];

function getConfiguredNetwork(): StellarNetwork {
  const value = process.env.NEXT_PUBLIC_STELLAR_NETWORK;
  return value === "mainnet" || value === "futurenet" ? value : "testnet";
}

// ─── Horizon Status Hook (#123) ───────────────────────────────────────────────

function useHorizonStatus(): HorizonNetworkStatus | null {
  const [status, setStatus] = useState<HorizonNetworkStatus | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const poll = useCallback(async () => {
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    const result = await fetchHorizonStatus();
    setStatus(result);
  }, []);

  useEffect(() => {
    poll();
    intervalRef.current = setInterval(poll, POLL_INTERVAL_MS);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        poll();
        if (!intervalRef.current) {
          intervalRef.current = setInterval(poll, POLL_INTERVAL_MS);
        }
      } else {
        if (intervalRef.current) {
          clearInterval(intervalRef.current);
          intervalRef.current = null;
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [poll]);

  return status;
}

// ─── Horizon Status Indicator (#123) ─────────────────────────────────────────

export function HorizonStatusIndicator() {
  const networkStatus = useHorizonStatus();
  const network = getConfiguredNetwork();

  if (!networkStatus) {
    // Show neutral dot while loading
    return (
      <span className="hidden sm:inline-flex shrink-0 items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs font-medium text-zinc-500">
        <span className="h-2 w-2 rounded-full bg-zinc-300 animate-pulse" aria-hidden="true" />
        Horizon
      </span>
    );
  }

  const { status, latestLedger, baseFee } = networkStatus;
  const isDegraded = status === "degraded" || status === "down";

  const colorClass =
    status === "healthy"
      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
      : status === "degraded"
      ? "border-amber-200 bg-amber-50 text-amber-800"
      : "border-rose-200 bg-rose-50 text-rose-800";

  const dotClass =
    status === "healthy"
      ? "bg-emerald-500"
      : status === "degraded"
      ? "bg-amber-500 animate-pulse"
      : "bg-rose-500 animate-pulse";

  const tooltipParts: string[] = [`Network: ${network}`];
  if (latestLedger) tooltipParts.push(`Ledger: ${latestLedger.toLocaleString()}`);
  if (baseFee) tooltipParts.push(`Base fee: ${baseFee} stroops`);
  if (networkStatus.error) tooltipParts.push(`Error: ${networkStatus.error}`);
  const tooltip = tooltipParts.join(" · ");

  const indicator = (
    <span
      className={cn(
        "hidden sm:inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
        colorClass,
        isDegraded && "cursor-pointer hover:opacity-80",
      )}
      title={tooltip}
      aria-label={`Stellar Horizon: ${status}. ${tooltip}`}
    >
      <span className={cn("h-2 w-2 rounded-full", dotClass)} aria-hidden="true" />
      Horizon
    </span>
  );

  if (isDegraded) {
    return (
      <a
        href={STELLAR_STATUS_PAGE}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Stellar Horizon status: ${status}. Visit Stellar status page.`}
        title={tooltip}
        className={cn(
          "hidden sm:inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
          colorClass,
          "hover:opacity-80",
        )}
      >
        <span className={cn("h-2 w-2 rounded-full", dotClass)} aria-hidden="true" />
        Horizon ↗
      </a>
    );
  }

  return indicator;
}

// ─── What's New Changelog Panel (#201) ────────────────────────────────────────

export function WhatsNewButton() {
  const [open, setOpen] = useState(false);
  const [lastRead, setLastRead] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setLastRead(getLocalItem(CHANGELOG_READ_KEY));
  }, []);

  const latestId = CHANGELOG_ENTRIES[0]?.id ?? null;
  const hasUnread = latestId !== null && lastRead !== latestId;

  const close = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus();
  }, []);

  const openPanel = useCallback(() => {
    setOpen(true);
    if (latestId !== null) {
      setLocalItem(CHANGELOG_READ_KEY, latestId);
      setLastRead(latestId);
    }
  }, [latestId]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    panelRef.current?.focus();
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, close]);

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => (open ? close() : openPanel())}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={hasUnread ? "What's new (unread updates)" : "What's new"}
        title="What's new"
        className="relative inline-flex shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 p-1.5 text-zinc-600 transition-colors hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
      >
        <Sparkles className="h-4 w-4" aria-hidden="true" />
        {hasUnread && (
          <span
            className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-sky-500 ring-2 ring-white"
            aria-hidden="true"
          />
        )}
      </button>

      {open && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label="What's new"
          tabIndex={-1}
          className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-zinc-200 bg-white p-4 shadow-lg focus:outline-none"
        >
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900">What&apos;s new</h2>
            <button
              type="button"
              onClick={close}
              aria-label="Close what's new panel"
              className="rounded p-1 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <ul className="max-h-80 space-y-3 overflow-y-auto">
            {CHANGELOG_ENTRIES.map((entry) => (
              <li key={entry.id} className="border-b border-zinc-100 pb-3 last:border-b-0 last:pb-0">
                <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
                  {entry.date}
                </p>
                <p className="text-sm font-medium text-zinc-900">{entry.title}</p>
                <p className="mt-0.5 text-xs text-zinc-600">{entry.description}</p>
                {entry.link && (
                  <Link
                    href={entry.link}
                    onClick={close}
                    className="mt-1 inline-block text-xs font-medium text-sky-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                  >
                    Learn more
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function humanize(segment: string, translate: (key: string) => string): string {
  const navMatch = DASHBOARD_NAV_ITEMS.find((item) => item.href === `/${segment}`);
  if (navMatch) return translate(navMatch.label);
  return decodeURIComponent(segment)
    .replace(/[-_]/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function useBreadcrumbs() {
  const pathname = usePathname();
  const t = useTranslations("navigation");
  const segments = pathname.split("/").filter(Boolean);
  return segments.map((segment, index) => ({
    label: humanize(segment, t),
    href: `/${segments.slice(0, index + 1).join("/")}`,
  }));
}

export function NetworkBadge() {
  const t = useTranslations("shell");
  const network = getConfiguredNetwork();
  const isMainnet = network === "mainnet";
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
        isMainnet
          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
          : "border-amber-200 bg-amber-50 text-amber-800",
      )}
      title={t("connectedTo", { network })}
    >
      <span className={cn("h-2 w-2 rounded-full", isMainnet ? "bg-emerald-500" : "bg-amber-500")} aria-hidden="true" />
      {network.charAt(0).toUpperCase() + network.slice(1)}
    </span>
  );
}

export function NetworkModeToggle() {
  const { mode, toggleMode } = useNetworkMode();
  const t = useTranslations("shell");
  const isTestnet = mode === "testnet";
  return (
    <button
      type="button"
      onClick={toggleMode}
      aria-label={isTestnet ? t("switchToLive") : t("switchToTest")}
      title={isTestnet ? t("switchToLive") : t("switchToTest")}
      className={cn(
        "hidden sm:inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
        isTestnet
          ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
          : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100",
      )}
    >
      {isTestnet ? (
        <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <Zap className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      {isTestnet ? t("test") : t("live")}
    </button>
  );
}

function CommandPaletteTrigger() {
  const { open } = useCommandPalette();
  const t = useTranslations("shell");
  return (
    <button
      type="button"
      onClick={open}
      aria-keyshortcuts="Meta+K Control+K"
      aria-label={t("searchHint")}
      className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-600 transition-colors hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 lg:w-56"
    >
      <Search className="h-4 w-4" aria-hidden="true" />
      <span className="hidden lg:inline">{t("search")}…</span>
      <kbd className="ml-auto hidden rounded border border-zinc-300 bg-white px-1.5 font-sans text-[10px] font-medium text-zinc-600 lg:inline" aria-hidden="true">
        ⌘K
      </kbd>
    </button>
  );
}

export function TopBar() {
  const pathname = usePathname();
  const t = useTranslations("shell");
  const breadcrumbs = useBreadcrumbs();

  return (
    <header className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b border-zinc-200 bg-white/80 px-4 backdrop-blur">
      <button
        type="button"
        aria-label={t("openMenu")}
        className="inline-flex items-center justify-center rounded-lg p-1.5 text-zinc-600 hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 lg:hidden"
      >
        <Menu className="h-5 w-5" aria-hidden="true" />
      </button>

      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1 text-sm text-zinc-500">
        {breadcrumbs.map((crumb, index) => (
          <span key={crumb.href} className="flex min-w-0 items-center gap-1">
            {index > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-300" aria-hidden="true" />}
            <Link
              href={crumb.href}
              aria-current={index === breadcrumbs.length - 1 ? "page" : undefined}
              className={cn(
                "truncate rounded px-1 py-0.5 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500",
                index === breadcrumbs.length - 1 && "font-medium text-zinc-900",
              )}
            >
              {crumb.label}
            </Link>
          </span>
        ))}
      </nav>

      <div className="ml-auto flex items-center gap-2">
        <HorizonStatusIndicator />
        <NetworkBadge />
        <NetworkModeToggle />
        <CommandPaletteTrigger />
        <WhatsNewButton />
        <NotificationBell />
        <LanguageSwitcher />
      </div>
    </header>
  );
}
