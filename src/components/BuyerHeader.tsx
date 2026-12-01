"use client";

import { useRouter } from "next/navigation";
import { SignOut } from "@phosphor-icons/react";
import { useCart } from "@/store/cart";
import { fmtPoints } from "@/lib/types";

/**
 * Team identity and the number that matters most to a buyer: points left.
 * Shown on every buyer screen so nobody fills a cart they cannot afford.
 */
export function BuyerHeaderRight({ remaining }: { remaining: number | null }) {
  const router = useRouter();
  const { groupName, clearGroup } = useCart();
  const short = remaining !== null && remaining <= 0;

  return (
    <>
      <div className="flex flex-col items-end leading-tight">
        <span className="max-w-[9rem] truncate text-xs text-ink-400 sm:max-w-none">
          {groupName}
        </span>
        <span
          className={`tabular font-mono text-sm font-bold ${
            short ? "text-bougain-600" : "text-jade-600"
          }`}
        >
          {remaining === null ? "-" : fmtPoints(remaining)} pts left
        </span>
      </div>
      <button
        onClick={() => {
          clearGroup();
          router.push("/");
        }}
        aria-label="Switch team"
        title="Switch team"
        className="flex h-11 w-11 items-center justify-center rounded-full text-ink-400 transition-colors duration-300 ease-settle hover:bg-sand-200 hover:text-ink-800"
      >
        <SignOut size={18} />
      </button>
    </>
  );
}
