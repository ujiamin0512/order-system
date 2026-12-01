"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import { ArrowsOut, CaretLeft, CaretRight, Check, Copy, QrCode } from "@phosphor-icons/react";
import { createClient } from "@/lib/supabase/client";
import type { EventSettings, GroupSpend } from "@/lib/types";
import { fmtPoints } from "@/lib/types";

/** Rows that still read from the back of a room. */
const PER_PAGE = 10;
/** Long enough to read ten rows of large type without feeling stuck. */
const PAGE_MS = 12_000;

type Slide = "points" | "join";

/**
 * Projector view. Two slides you move between by hand; only the points slide
 * rotates, and it always completes every page before starting again.
 * Public, so the URL can be opened on any machine.
 */
export default function BoardPage() {
  const [rows, setRows] = useState<GroupSpend[]>([]);
  const [settings, setSettings] = useState<EventSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [slide, setSlide] = useState<Slide>("points");
  const [page, setPage] = useState(0);

  const load = useCallback(async () => {
    const supabase = createClient();
    const [r, s] = await Promise.all([
      supabase.from("order_group_spend").select("*"),
      supabase.from("order_settings").select("*").maybeSingle(),
    ]);
    if (r.error) setError(r.error.message);
    else {
      setError(null);
      setRows((r.data ?? []) as GroupSpend[]);
    }
    if (!s.error) setSettings((s.data as EventSettings | null) ?? null);
  }, []);

  useEffect(() => {
    load();
    const supabase = createClient();
    const ch = supabase
      .channel("board")
      .on("postgres_changes", { event: "*", schema: "public", table: "order_orders" }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "order_groups" }, () => load())
      .subscribe();
    const poll = setInterval(load, 30_000); // safety net if realtime drops
    return () => {
      supabase.removeChannel(ch);
      clearInterval(poll);
    };
  }, [load]);

  const teams = useMemo(
    () =>
      rows
        .filter((r) => !/^admin/i.test(r.group_name))
        .slice()
        .sort((a, b) => {
          if (a.team_number != null && b.team_number != null) return a.team_number - b.team_number;
          if (a.team_number != null) return -1;
          if (b.team_number != null) return 1;
          return a.group_name.localeCompare(b.group_name, undefined, { numeric: true });
        }),
    [rows],
  );

  const pages = useMemo(() => {
    if (teams.length === 0) return [[]];
    const out: GroupSpend[][] = [];
    for (let i = 0; i < teams.length; i += PER_PAGE) out.push(teams.slice(i, i + PER_PAGE));
    return out;
  }, [teams]);

  // Keep the cursor valid when teams are added or removed mid-cycle.
  useEffect(() => {
    setPage((p) => (p < pages.length ? p : 0));
  }, [pages.length]);

  // Only the points slide rotates, and only when there is more than one page.
  useEffect(() => {
    if (slide !== "points" || pages.length <= 1) return;
    const t = setInterval(() => setPage((p) => (p + 1) % pages.length), PAGE_MS);
    return () => clearInterval(t);
  }, [slide, pages.length]);

  const go = useCallback((to: Slide) => setSlide(to), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setSlide("join");
      else if (e.key === "ArrowLeft") setSlide("points");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const fullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.();
  };

  const eventName = settings?.event_name ?? "Craft Market";

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-sand-50">
      {slide === "points" ? (
        <PointsSlide
          page={pages[Math.min(page, pages.length - 1)] ?? []}
          total={teams.length}
          eventName={eventName}
          error={error}
        />
      ) : (
        <JoinSlide eventName={eventName} />
      )}

      {/* Controls sit in the layout's own bottom edge, never over the content. */}
      <footer className="flex shrink-0 items-center justify-between gap-4 border-t border-line-200 bg-sand-0 px-6 py-2.5">
        <button
          onClick={() => go("points")}
          disabled={slide === "points"}
          className="flex min-h-[40px] items-center gap-1.5 rounded-full px-3 text-sm text-ink-500 transition-colors duration-300 ease-settle hover:bg-sand-200 hover:text-ink-900 disabled:pointer-events-none disabled:opacity-25"
        >
          <CaretLeft size={16} weight="bold" />
          Points
        </button>

        <div className="flex items-center gap-4">
          {slide === "points" && pages.length > 1 && (
            <div
              className="flex items-center gap-1.5"
              aria-label={`Page ${page + 1} of ${pages.length}`}
            >
              {pages.map((_, i) => (
                <span
                  key={i}
                  className={`h-1.5 rounded-full transition-all duration-500 ease-settle ${
                    i === page ? "w-5 bg-vermillion-500" : "w-1.5 bg-line-300"
                  }`}
                />
              ))}
            </div>
          )}
          <button
            onClick={fullscreen}
            aria-label="Toggle fullscreen"
            className="flex h-10 w-10 items-center justify-center rounded-full text-ink-400 transition-colors duration-300 ease-settle hover:bg-sand-200 hover:text-ink-800"
          >
            <ArrowsOut size={16} />
          </button>
        </div>

        <button
          onClick={() => go("join")}
          disabled={slide === "join"}
          className="flex min-h-[40px] items-center gap-1.5 rounded-full px-3 text-sm text-ink-500 transition-colors duration-300 ease-settle hover:bg-sand-200 hover:text-ink-900 disabled:pointer-events-none disabled:opacity-25"
        >
          Scan to order
          <CaretRight size={16} weight="bold" />
        </button>
      </footer>
    </div>
  );
}

/** Shared masthead: the one band of poster colour on each slide. */
function Masthead({ eventName, right }: { eventName: string; right: React.ReactNode }) {
  return (
    <header className="sunset flex shrink-0 items-center justify-between gap-6 border-b border-vermillion-400/30 px-6 py-3 sm:px-10">
      <h1 className="min-w-0 truncate font-display text-[clamp(1.4rem,3.2vw,2.5rem)] font-extrabold leading-tight text-ink-900">
        {eventName}
      </h1>
      <p className="flex shrink-0 items-center gap-2 text-[clamp(0.65rem,1.05vw,0.95rem)] font-semibold uppercase tracking-[0.22em] text-vermillion-700">
        {right}
      </p>
    </header>
  );
}

/* ------------------------------------------------------------------ */
/* Slide 1: points                                                     */
/* ------------------------------------------------------------------ */

function PointsSlide({
  page,
  total,
  eventName,
  error,
}: {
  page: GroupSpend[];
  total: number;
  eventName: string;
  error: string | null;
}) {
  const n = Math.max(page.length, 1);
  /* Type scales with how many rows are on screen, so six teams render larger
     than ten and nothing ever needs to scroll. The subtracted space is the
     masthead, the column titles and the control strip. */
  const scale = { ["--row" as string]: `calc((100dvh - 14rem) / ${n})` };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Masthead eventName={eventName} right="Points remaining" />

      <div className="flex min-h-0 flex-1 flex-col px-6 pt-3 sm:px-10">
        {error && <p className="pb-2 text-base text-bougain-600">{error}</p>}

        {page.length === 0 ? (
          <div className="flex flex-1 items-center justify-center">
            <p className="text-[clamp(1.1rem,2.4vw,1.8rem)] text-ink-400">No teams yet.</p>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col" style={scale}>
            <div className="grid shrink-0 grid-cols-[2.5fr_1fr_1fr_1.2fr] gap-4 border-b border-line-300 pb-2 text-[clamp(0.6rem,0.95vw,0.85rem)] uppercase tracking-[0.18em] text-ink-400">
              <span>Team</span>
              <span className="text-right">Given</span>
              <span className="text-right">Spent</span>
              <span className="text-right">Remaining</span>
            </div>

            <ul className="flex min-h-0 flex-1 flex-col">
              {page.map((r) => {
                const remaining = Number(r.points_remaining);
                return (
                  <li
                    key={r.group_id}
                    className="grid min-h-0 flex-1 grid-cols-[2.5fr_1fr_1fr_1.2fr] items-center gap-4 border-b border-line-200"
                  >
                    <span className="flex min-w-0 items-baseline gap-3">
                      {r.team_number != null && (
                        <span
                          className="tabular shrink-0 font-mono font-bold text-vermillion-500"
                          style={{ fontSize: `calc(var(--row) * 0.38)` }}
                        >
                          {r.team_number}
                        </span>
                      )}
                      <span
                        className="truncate font-display font-bold text-ink-900"
                        style={{ fontSize: `calc(var(--row) * 0.46)` }}
                      >
                        {r.group_name}
                      </span>
                    </span>
                    <Figure value={fmtPoints(Number(r.points_balance))} muted />
                    <Figure value={fmtPoints(r.points_spent)} muted />
                    <Figure value={fmtPoints(remaining)} tone={remaining < 0 ? "bad" : "good"} big />
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {total > page.length && (
          <p className="shrink-0 py-2 text-center text-[clamp(0.65rem,1vw,0.85rem)] text-ink-400">
            {total} teams in all
          </p>
        )}
      </div>
    </div>
  );
}

function Figure({
  value,
  tone = "plain",
  muted,
  big,
}: {
  value: string;
  tone?: "plain" | "good" | "bad";
  muted?: boolean;
  big?: boolean;
}) {
  const colour =
    tone === "good" ? "text-jade-600" : tone === "bad" ? "text-bougain-600" : "text-ink-800";
  return (
    <span
      className={`tabular text-right font-mono ${big ? "font-bold" : ""} ${
        muted ? "text-ink-500" : colour
      }`}
      style={{ fontSize: `calc(var(--row) * ${big ? 0.5 : 0.36})` }}
    >
      {value}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Slide 2: scan to order                                              */
/* ------------------------------------------------------------------ */

function JoinSlide({ eventName }: { eventName: string }) {
  const [base, setBase] = useState("");
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setBase(window.location.origin);
  }, []);

  useEffect(() => {
    if (!base) return;
    let cancelled = false;
    QRCode.toDataURL(base + "/", {
      margin: 1,
      width: 900,
      color: { dark: "#2b1511", light: "#ffffff" },
    }).then((d) => {
      if (!cancelled) setQr(d);
    });
    return () => {
      cancelled = true;
    };
  }, [base]);

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const copy = () => {
    navigator.clipboard?.writeText(base);
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Masthead
        eventName={eventName}
        right={
          <>
            <QrCode size={16} weight="bold" />
            Scan to order
          </>
        }
      />

      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-5 px-6 py-4 sm:px-10">
        <div className="flex min-h-0 flex-col items-center justify-center gap-4">
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={qr}
              alt="QR code to open the market on your phone"
              className="seam h-auto max-h-[min(58vh,58vw)] w-auto rounded-2xl bg-white p-2"
            />
          ) : (
            <div className="h-[min(58vh,58vw)] w-[min(58vh,58vw)] animate-pulse rounded-2xl bg-sand-200" />
          )}

          <p className="text-center font-display text-[clamp(1.1rem,2.4vw,1.9rem)] font-bold leading-tight text-ink-900">
            Scan, pick your team, spend your points
          </p>

          <div className="flex items-center gap-2">
            <code className="tabular font-mono text-[clamp(0.75rem,1.25vw,1rem)] text-ink-500">
              {base}
            </code>
            <button
              onClick={copy}
              className="seam flex min-h-[38px] items-center gap-1.5 rounded-full bg-sand-0 px-3 text-xs font-semibold text-ink-700 transition-colors duration-300 ease-settle hover:bg-sand-200 hover:text-ink-900"
            >
              {copied ? <Check size={14} weight="bold" /> : <Copy size={14} />}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
