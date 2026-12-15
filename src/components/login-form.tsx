"use client";

import Image from "next/image";
import { useState, type FormEvent } from "react";
import { ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";

export function LoginForm({ displayName }: { displayName: string }) {
  const router = useRouter();
  const personalName =
    displayName.replace(/^NEET Tracker\s+/i, "").trim() || displayName;
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      const response = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const result = (await response.json()) as { error?: string };

      if (!response.ok) {
        setError(result.error ?? "Could not sign in.");
        return;
      }

      router.replace("/");
    } catch {
      setError("Could not reach the tracker. Check your connection and retry.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="login-shell">
      <section className="login-card">
        <div className="brand-lockup">
          <div className="brand-mark">
            <Image
              alt=""
              height={42}
              priority
              src="/icons/icon-192.png"
              width={42}
            />
          </div>
          <div>
            <p className="brand-name">NEET Tracker {personalName}</p>
            <p className="brand-caption">Class 12 Physics · NEET 2027</p>
          </div>
        </div>
        <h1 className="login-heading">Welcome, {personalName}</h1>
        <p className="login-copy">
          Sign in to pick up where you left off and keep your lecture progress
          synced across your devices.
        </p>
        <form className="login-form" onSubmit={handleSubmit}>
          <label className="login-label" htmlFor="tracker-password">
            Your tracker password
            <input
              autoComplete="current-password"
              className="login-input"
              id="tracker-password"
              onChange={(event) => setPassword(event.target.value)}
              required
              type="password"
              value={password}
            />
          </label>
          {error && <p className="alert">{error}</p>}
          <button className="primary-button" disabled={isSubmitting} type="submit">
            {isSubmitting ? "Signing in..." : "Open my tracker"}
            <ArrowRight size={17} />
          </button>
        </form>
        <p className="login-footnote">
          This is a private, single-user tracker. Your sign-in password is
          configured by you and is never stored in the database.
        </p>
      </section>
    </main>
  );
}
