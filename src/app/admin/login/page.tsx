"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button, Card, ErrorText, Field, Input } from "@/components/Shell";

/**
 * There is one admin account, so the form asks for a password only. The email
 * behind it still goes to Supabase Auth, which is what gives the session the
 * role that is_admin() and the route guard both read.
 */
const ADMIN_EMAIL = process.env.NEXT_PUBLIC_ADMIN_EMAIL;

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(
    params.get("error") === "not-admin" ? "That account is not an admin." : null,
  );
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ADMIN_EMAIL) {
      setError(
        "No admin account is configured. Set NEXT_PUBLIC_ADMIN_EMAIL in .env and restart the server.",
      );
      return;
    }
    setBusy(true);
    setError(null);

    const { error } = await createClient().auth.signInWithPassword({
      email: ADMIN_EMAIL,
      password,
    });

    if (error) {
      // The only thing the person can get wrong here is the password, so say that
      // rather than passing through a message about credentials or an address.
      setError(
        error.message.toLowerCase().includes("invalid")
          ? "Wrong password."
          : error.message,
      );
      setBusy(false);
      return;
    }

    router.push("/admin");
    router.refresh();
  };

  return (
    <Card className="w-full max-w-sm">
      <form onSubmit={submit} className="space-y-5">
        <div>
          <h1 className="font-display text-2xl font-bold text-ink-900">Admin</h1>
          <p className="mt-1 text-sm text-ink-500">Enter the admin password to continue.</p>
        </div>

        {/* Hidden, so a password manager still knows which login this is. */}
        <input type="hidden" name="username" autoComplete="username" value={ADMIN_EMAIL ?? ""} />

        <Field label="Password">
          <Input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoFocus
            autoComplete="current-password"
          />
        </Field>

        <ErrorText>{error}</ErrorText>

        <Button className="w-full" type="submit" disabled={busy || !password}>
          {busy ? "Signing in" : "Sign in"}
        </Button>
      </form>
    </Card>
  );
}

export default function AdminLoginPage() {
  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-12">
      <Suspense>
        <LoginForm />
      </Suspense>
    </div>
  );
}
