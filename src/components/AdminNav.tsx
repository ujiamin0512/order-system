"use client";

import { useRouter } from "next/navigation";
import { SignOut } from "@phosphor-icons/react";
import { createClient } from "@/lib/supabase/client";

/** Navigation itself lives in the Shell; this is only the way out. */
export function AdminSignOut() {
  const router = useRouter();
  return (
    <button
      onClick={async () => {
        await createClient().auth.signOut();
        router.push("/admin/login");
        router.refresh();
      }}
      aria-label="Sign out"
      title="Sign out"
      className="flex h-11 w-11 items-center justify-center rounded-full text-ink-400 transition-colors duration-300 ease-settle hover:bg-sand-200 hover:text-ink-800"
    >
      <SignOut size={18} />
    </button>
  );
}
