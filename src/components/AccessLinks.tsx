"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { ArrowSquareOut, Check, Copy } from "@phosphor-icons/react";
import { Card, Field, Input, MiniButton, SectionTitle } from "@/components/Shell";

const PAGES = [
  { key: "buyer", label: "Buyer page", path: "/", hint: "Teams pick their name and shop" },
  { key: "seller", label: "Seller desk", path: "/seller", hint: "Live order feed, no login" },
] as const;

/** QR codes and links for the public buyer and seller pages, so people can scan in. */
export function AccessLinks() {
  const [base, setBase] = useState("");
  const [qr, setQr] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    setBase(window.location.origin);
  }, []);

  useEffect(() => {
    if (!base) return;
    let cancelled = false;
    Promise.all(
      PAGES.map((p) =>
        QRCode.toDataURL(base + p.path, {
          width: 320,
          margin: 1,
          color: { dark: "#1a110d", light: "#faf1e4" },
        }).then((d) => [p.key, d] as const),
      ),
    ).then((entries) => {
      if (!cancelled) setQr(Object.fromEntries(entries));
    });
    return () => {
      cancelled = true;
    };
  }, [base]);

  const copy = (key: string, url: string) => {
    navigator.clipboard?.writeText(url);
    setCopied(key);
    setTimeout(() => setCopied((c) => (c === key ? null : c)), 1600);
  };

  return (
    <Card className="space-y-5">
      <SectionTitle>Access links</SectionTitle>

      <Field
        label="Base URL"
        hint="Phones cannot reach localhost. Use this machine's network address, shown in the terminal as Network, or your deployed URL."
      >
        <Input value={base} onChange={(e) => setBase(e.target.value.trim())} />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        {PAGES.map((p) => {
          const url = base + p.path;
          return (
            <div
              key={p.key}
              className="seam flex flex-col items-center gap-3 rounded-[--radius-field] bg-sand-200/60 p-4 text-center"
            >
              <div>
                <h3 className="font-semibold text-ink-900">{p.label}</h3>
                <p className="text-xs text-ink-400">{p.hint}</p>
              </div>
              {qr[p.key] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={qr[p.key]}
                  alt={`QR code for the ${p.label}`}
                  className="h-40 w-40 rounded-[--radius-field]"
                />
              ) : (
                <div className="h-40 w-40 animate-pulse rounded-[--radius-field] bg-sand-200" />
              )}
              <code className="tabular break-all font-mono text-[11px] text-ink-400">{url}</code>
              <div className="flex gap-2">
                <a href={url} target="_blank" rel="noreferrer">
                  <MiniButton>
                    <ArrowSquareOut size={14} />
                    Open
                  </MiniButton>
                </a>
                <MiniButton onClick={() => copy(p.key, url)}>
                  {copied === p.key ? <Check size={14} weight="bold" /> : <Copy size={14} />}
                  {copied === p.key ? "Copied" : "Copy"}
                </MiniButton>
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
