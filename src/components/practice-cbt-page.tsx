"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { CbtPractice } from "@/components/cbt-practice";
import { APP_VERSION } from "@/lib/app-version";
import { getDateKey } from "@/lib/discipline";
import type { CbtAttempt, TrackerAction, TrackerState } from "@/lib/types";

type CbtAction = Extract<TrackerAction, { type: "save-cbt-attempt" }>;

function getErrorMessage(response: Response, body: unknown) {
  if (
    typeof body === "object" &&
    body !== null &&
    "error" in body &&
    typeof body.error === "string"
  ) {
    return body.error;
  }
  return `Request failed (${response.status}). Please try again.`;
}

export function PracticeCbtPage({
  displayName,
}: {
  displayName: string;
}) {
  const router = useRouter();
  const [attempts, setAttempts] = useState<CbtAttempt[] | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  const loadTracker = useCallback(async () => {
    setError("");
    try {
      const response = await fetch("/api/tracker", { cache: "no-store" });
      if (response.status === 401) {
        router.replace("/login");
        return;
      }

      const body: unknown = await response.json();
      if (!response.ok) {
        setError(getErrorMessage(response, body));
        return;
      }

      setAttempts((body as TrackerState).cbtAttempts);
    } catch {
      setError("Could not load CBT attempts. Check your connection and retry.");
    }
  }, [router]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadTracker();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadTracker]);

  const saveAttempt = useCallback(
    async (action: CbtAction) => {
      setIsSaving(true);
      setError("");
      try {
        const response = await fetch("/api/tracker", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(action),
        });
        const body: unknown = await response.json();

        if (response.status === 401) {
          router.replace("/login");
          return false;
        }
        if (!response.ok) {
          setError(getErrorMessage(response, body));
          return false;
        }

        setAttempts((body as TrackerState).cbtAttempts);
        return true;
      } catch {
        setError("Could not save your attempt. Check your connection and retry.");
        return false;
      } finally {
        setIsSaving(false);
      }
    },
    [router],
  );

  const greetingName =
    displayName.replace(/^NEET Tracker\s+/i, "").trim() || "Sarthak";

  return (
    <div className="app-shell">
      <header className="topbar">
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
            <p className="brand-name">NEET Tracker {greetingName}</p>
            <p className="brand-caption">NEET 2027 · Study Tracker</p>
          </div>
        </div>
      </header>

      <main className="main-content">
        <Link className="text-button practice-cbt-back" href="/">
          <ArrowLeft size={16} />
          Back to tracker
        </Link>

        {error && attempts !== null && (
          <div className="alert" role="alert">{error}</div>
        )}

        {attempts === null ? (
          <div className="practice-cbt-loading">
            {error ? (
              <section className="practice-cbt-loading-card" role="alert">
                <span aria-hidden="true" className="practice-cbt-loading-error-mark">!</span>
                <p className="eyebrow">Practice CBT</p>
                <h1>Couldn’t load your tests</h1>
                <p className="practice-cbt-loading-copy">{error}</p>
                <button
                  className="primary-button"
                  onClick={() => void loadTracker()}
                  type="button"
                >
                  Try again
                </button>
              </section>
            ) : (
              <section
                aria-busy="true"
                aria-label="Loading practice tests"
                className="practice-cbt-loading-card"
                role="status"
              >
                <span aria-hidden="true" className="practice-cbt-loading-spinner" />
                <p className="eyebrow">Practice CBT</p>
                <h1>Getting your tests ready</h1>
                <p className="practice-cbt-loading-copy">
                  Loading your papers, schedules, and results…
                </p>
                <div aria-hidden="true" className="practice-cbt-loading-track">
                  <span />
                </div>
              </section>
            )}
          </div>
        ) : (
          <CbtPractice
            attempts={attempts}
            candidateName={greetingName}
            isSaving={isSaving}
            onSaveAttempt={saveAttempt}
            today={getDateKey(new Date())}
          />
        )}

        <footer className="page-footer">
          NEET Tracker · Version {APP_VERSION} {isSaving ? "Saving…" : "All changes saved"}
        </footer>
      </main>
    </div>
  );
}
