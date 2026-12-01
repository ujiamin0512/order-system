"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentType, ReactNode } from "react";

export interface NavItem {
  href: string;
  /** Shown on laptop. */
  label: string;
  /** Shown on phone, where the full label will not fit. */
  short: string;
  icon: ComponentType<{ size?: number; weight?: "light" | "regular" | "bold"; className?: string }>;
  /** Marks the one action that should stand out on both devices. */
  primary?: boolean;
  /** A count rendered on the tab, e.g. items in the cart. */
  count?: number;
}

/**
 * Page frame. Same content on every device; only the navigation changes shape:
 * a top bar on laptop, a thumb-reachable tab bar on phone.
 */
export function Shell({
  title,
  nav,
  right,
  children,
  wide,
}: {
  title: string;
  nav?: NavItem[];
  right?: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  const width = wide ? "max-w-7xl" : "max-w-5xl";
  return (
    <div className="flex min-h-dvh flex-col">
      {/* The one large colour field on an inner page: a sliver of poster sky. */}
      <header className="sunset sticky top-0 z-30 border-b border-vermillion-400/30">
        <div
          className={`mx-auto flex ${width} items-center justify-between gap-4 px-4 py-3 sm:px-6`}
        >
          <div className="flex min-w-0 items-baseline gap-3">
            <Link
              href="/"
              className="font-display text-lg font-bold tracking-tight text-ink-900 transition-colors duration-300 ease-settle hover:text-vermillion-600"
            >
              Craft Market
            </Link>
            <span aria-hidden className="hidden h-4 w-px bg-ink-900/25 sm:block" />
            <span className="hidden truncate text-sm text-ink-800/90 sm:block">{title}</span>
          </div>

          {nav && (
            <nav className="hidden items-center gap-1 md:flex">
              {nav.map((item) => (
                <TopLink key={item.href} item={item} />
              ))}
            </nav>
          )}

          {right && <div className="flex items-center gap-2 text-sm">{right}</div>}
        </div>
        {/* The page title still appears on phone, where the header hides it. */}
        <p className="border-t border-ink-900/10 px-4 py-1.5 text-xs uppercase tracking-[0.18em] text-ink-800/85 sm:hidden">
          {title}
        </p>
      </header>

      <main
        className={`mx-auto w-full ${width} flex-1 px-4 py-5 sm:px-6 sm:py-8 ${
          nav ? "pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-10" : ""
        }`}
      >
        {children}
      </main>

      {nav && <TabBar nav={nav} />}
    </div>
  );
}

function TopLink({ item }: { item: NavItem }) {
  const active = useIsActive(item.href);
  const Icon = item.icon;
  if (item.primary) {
    return (
      <Link
        href={item.href}
        className="group ml-1 inline-flex items-center gap-2 rounded-full bg-vermillion-600 py-2 pl-4 pr-2 text-sm font-semibold text-white transition-all duration-500 ease-settle hover:bg-vermillion-700 active:scale-[0.98]"
      >
        {item.label}
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-black/15 transition-transform duration-500 ease-settle group-hover:scale-105">
          <Icon size={16} weight="bold" />
          {item.count ? <span className="sr-only">{item.count} items</span> : null}
        </span>
        {item.count ? (
          <span className="tabular -ml-1 text-sm font-bold">{item.count}</span>
        ) : null}
      </Link>
    );
  }
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`rounded-full px-3 py-2 text-sm transition-colors duration-300 ease-settle ${
        active
          ? "bg-sand-200 font-semibold text-ink-900"
          : "text-ink-500 hover:bg-sand-0 hover:text-ink-800"
      }`}
    >
      {item.label}
    </Link>
  );
}

/** Phone navigation. Fixed, thumb-reachable, clear of the home indicator. */
function TabBar({ nav }: { nav: NavItem[] }) {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line-200/70 bg-sand-0/95 backdrop-blur-xl pb-[env(safe-area-inset-bottom)] md:hidden">
      <ul className="mx-auto flex max-w-lg">
        {nav.map((item) => (
          <li key={item.href} className="flex-1">
            <TabLink item={item} />
          </li>
        ))}
      </ul>
    </nav>
  );
}

function TabLink({ item }: { item: NavItem }) {
  const active = useIsActive(item.href);
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`relative flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 py-2 text-[11px] font-medium transition-colors duration-300 ease-settle ${
        item.primary
          ? "text-vermillion-600"
          : active
            ? "text-ink-900"
            : "text-ink-400"
      }`}
    >
      <span
        className={`flex h-8 w-12 items-center justify-center rounded-full transition-colors duration-300 ease-settle ${
          item.primary ? "bg-vermillion-600 text-white" : active ? "bg-sand-200" : ""
        }`}
      >
        <Icon size={19} weight={active || item.primary ? "bold" : "regular"} />
      </span>
      <span className="flex items-center gap-1">
        {item.short}
        {item.count ? <span className="tabular font-bold">{item.count}</span> : null}
      </span>
    </Link>
  );
}

function useIsActive(href: string) {
  const pathname = usePathname();
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(href + "/");
}

/* ------------------------------------------------------------------ */
/* Controls                                                            */
/* ------------------------------------------------------------------ */

export function Button({
  variant = "primary",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger" | "ghost";
}) {
  const base =
    "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition-all duration-500 ease-settle active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45";
  const variants = {
    primary: "bg-vermillion-600 text-white hover:bg-vermillion-700",
    secondary: "seam bg-sand-0 text-ink-800 hover:bg-sand-200",
    danger: "bg-bougain-500 text-white hover:bg-bougain-600",
    ghost: "text-ink-500 hover:bg-sand-200 hover:text-ink-900",
  };
  return <button className={`${base} ${variants[variant]} ${className}`} {...props} />;
}

/** Compact variant for dense table rows, where a 44px pill would not fit. */
export function MiniButton({
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`seam inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-sand-200 px-3 text-xs font-semibold text-ink-700 transition-all duration-300 ease-settle hover:bg-line-200 hover:text-ink-900 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45 ${className}`}
    />
  );
}

const fieldBase =
  "w-full rounded-[--radius-field] border border-line-300 bg-sand-200/70 px-3 py-2.5 text-sm text-ink-800 outline-none transition-colors duration-300 ease-settle placeholder:text-ink-400/70 focus:border-saffron-400 disabled:opacity-50";

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${fieldBase} ${props.className ?? ""}`} />;
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`${fieldBase} ${props.className ?? ""}`} />;
}

export function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={`${fieldBase} font-mono text-xs leading-relaxed ${props.className ?? ""}`}
    />
  );
}

/** Label above, field, then helper or error below. Never placeholder-as-label. */
export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-2">
      <span className="text-sm font-medium text-ink-700">{label}</span>
      {children}
      {error ? (
        <span className="text-xs text-bougain-600">{error}</span>
      ) : hint ? (
        <span className="text-xs text-ink-400">{hint}</span>
      ) : null}
    </label>
  );
}

export function Card({
  children,
  className = "",
  as: Tag = "div",
}: {
  children: ReactNode;
  className?: string;
  as?: "div" | "section" | "li";
}) {
  return (
    <Tag className={`seam varnish rounded-[--radius-card] bg-sand-0 p-5 ${className}`}>
      {children}
    </Tag>
  );
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="font-display text-xl font-bold text-ink-900">{children}</h2>
      {aside}
    </div>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "warn" | "good" | "bad" | "rental";
}) {
  const tones = {
    neutral: "bg-sand-200 text-ink-700",
    warn: "bg-saffron-50 text-saffron-600",
    good: "bg-jade-50 text-jade-600",
    bad: "bg-bougain-50 text-bougain-600",
    rental: "bg-saffron-50 text-saffron-600",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

export function Stat({
  label,
  value,
  tone = "plain",
}: {
  label: string;
  value: ReactNode;
  tone?: "plain" | "good" | "bad";
}) {
  const colour =
    tone === "good" ? "text-jade-600" : tone === "bad" ? "text-bougain-600" : "text-ink-900";
  return (
    <Card className="flex flex-col gap-1">
      <span className="text-xs uppercase tracking-[0.16em] text-ink-400">{label}</span>
      <span className={`tabular font-mono text-3xl font-bold ${colour}`}>{value}</span>
    </Card>
  );
}

/** Horizontal-scroll wrapper so wide tables never stretch the page on phones. */
export function TableWrap({ children }: { children: ReactNode }) {
  return <div className="-mx-5 overflow-x-auto px-5 sm:mx-0 sm:px-0">{children}</div>;
}

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p
      role="alert"
      className="seam mb-4 rounded-[--radius-field] bg-bougain-50 px-4 py-3 text-sm text-bougain-600"
    >
      {children}
    </p>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="seam rounded-[--radius-card] border-dashed bg-sand-50 px-5 py-10 text-center text-sm text-ink-400">
      {children}
    </p>
  );
}

/** Placeholder shaped like the content it stands in for. */
export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-[--radius-field] bg-sand-200 ${className}`} />;
}

export const statusTone = (status: string) =>
  status === "completed" ? "good" : status === "processing" ? "warn" : "neutral";
