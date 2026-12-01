"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button, Card, ErrorText, Field, Input } from "@/components/Shell";

/**
 * Email and password, checked by Supabase Auth. Any number of people can be
 * admins: the session it issues carries the user id, and is_admin() reads the
 * role off order_profiles. Nothing here needs configuring per deployment.
 */
function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(
    params.get("error") === "not-admin"
      ? "That account exists but is not an admin."
      : null,
  );
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);

    const { error } = await createClient().auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error) {
      setError(error.message);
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
          <p className="mt-1 text-sm text-ink-500">Sign in to manage the market.</p>
        </div>

        <Field label="Email">
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoFocus
            autoComplete="username"
            inputMode="email"
          />
        </Field>

        <Field label="Password">
          <Input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
          />
        </Field>

        <ErrorText>{error}</ErrorText>

        <Button className="w-full" type="submit" disabled={busy || !email || !password}>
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
