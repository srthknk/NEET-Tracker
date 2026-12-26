import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { redirect } from "next/navigation";
import { APP_VERSION } from "@/lib/app-version";
import { getSession } from "@/lib/session";

export const metadata: Metadata = {
  title: "Version history | NEET Tracker",
  description: "A timeline of NEET Tracker updates and features.",
};

const commitGroups = [
  {
    date: "Dec 25, 2026",
    commits: [
      {
        hash: "0b0d296",
        message: "feat: replace PW Physics Wallah logo with PNG format",
      },
      {
        hash: "5d02059",
        message: "feat: add practice paper brand recognition",
      },
      {
        hash: "e242c4d",
        message: "feat: add chapter-wise test type and related functionality",
      },
    ],
  },
  {
    date: "Dec 24, 2026",
    commits: [
      {
        hash: "74cb754",
        message:
          "feat: enhance scheduling logic and notifications for practice papers, including new activity feed and improved date handling",
      },
      {
        hash: "999b414",
        message: "feat: add scheduling functionality for practice papers",
      },
      {
        hash: "ebebba2",
        message: "feat: add progress tracking for practice paper uploads with visual feedback",
      },
      {
        hash: "6204faa",
        message:
          "feat: implement chunked image upload for practice papers with validation and session management",
      },
      {
        hash: "78c6daf",
        message: "feat: enhance practice paper synchronization and notifications",
      },
      {
        hash: "1d96ef6",
        message:
          "feat: implement remote synchronization for scheduled practice papers and their images",
      },
    ],
  },
  {
    date: "Dec 23, 2026",
    commits: [
      {
        hash: "dd39f9f",
        message: "feat: add scheduling and expiration handling for practice papers",
      },
      {
        hash: "b603bfb",
        message:
          "feat: enhance question marker parsing with additional formats and test coverage",
      },
    ],
  },
  {
    date: "Dec 22, 2026",
    commits: [
      {
        hash: "28c5c54",
        message:
          "feat: enhance cbt result trend details with improved accessibility and layout",
      },
      {
        hash: "4be67c4",
        message: "feat: add getNextIncompleteLectures function and corresponding tests",
      },
    ],
  },
  {
    date: "Dec 21, 2026",
    commits: [
      {
        hash: "c9ade1c",
        message: "feat: implement practice performance metrics and score trend visualization",
      },
      {
        hash: "599666b",
        message: "feat: add detailed score trend display with comparison metrics for recent tests",
      },
      {
        hash: "a75be37",
        message: "feat: enhance score trend display with recent test normalization and improved messaging",
      },
      {
        hash: "ec4a09e",
        message: "style: adjust spacing and font sizes in cbt-attempt-card styles",
      },
      {
        hash: "6055462",
        message: "feat: add chapter names functionality for practice tests and update related components",
      },
      {
        hash: "d959490",
        message: "feat: update footer to include version number in PracticeCbtPage",
      },
      {
        hash: "419238d",
        message: "feat: add toolbar for question image zoom controls and update question status display",
      },
      {
        hash: "8d2a9c2",
        message: "feat: add detailed instructions and declaration for CBT practice test",
      },
      {
        hash: "5091a89",
        message: "feat: add exit confirmation dialog and paused attempt display in CBT practice",
      },
      {
        hash: "4a3dd98",
        message: "feat: add daily lecture limit functionality with UI toggle and state management",
      },
    ],
  },
  {
    date: "Dec 20, 2026",
    commits: [
      {
        hash: "905ce6c",
        message: "feat: enhance CBT practice functionality and PDF format support",
      },
      {
        hash: "da7c2be",
        message: "feat: enhance CBT functionality with new result PDF generation and subject range mapping",
      },
    ],
  },
  {
    date: "Dec 16, 2026",
    commits: [
      {
        hash: "6d4b8ae",
        message:
          "feat: enhance PDF parsing with improved question marker detection and add tests for parsing functionality",
      },
      {
        hash: "21ccbb0",
        message:
          "feat: implement Practice CBT page and session handling; enhance tracker dashboard with new navigation and layout",
      },
    ],
  },
  {
    date: "Dec 15, 2026",
    commits: [
      {
        hash: "af280d1",
        message: "fix: add missing line break in updateTracker function",
      },
      {
        hash: "4b136e8",
        message: "feat: enhance result display and metrics in CbtPractice component",
      },
      {
        hash: "2ee5a75",
        message: "feat: add PDF handling for practice questions and answers",
      },
      {
        hash: "46487fb",
        message:
          "feat: add daily schedule and test tracker components; implement schedule and test record management in tracker dashboard",
      },
      { hash: "854c21f", message: "Remove push notification feature" },
      { hash: "286b8f6", message: "Remove Vercel cron configuration" },
      { hash: "42ecc2e", message: "Build NEET Tracker PWA" },
    ],
  },
];

export default async function VersionsPage() {
  const session = await getSession();

  if (!session.isLoggedIn) {
    redirect("/login");
  }

  return (
    <div className="app-shell">
      <header className="topbar versions-topbar">
        <Link aria-label="NEET Tracker home" className="brand-lockup versions-brand" href="/">
          <span className="brand-mark">
            <Image
              alt=""
              height={42}
              priority
              src="/icons/icon-192.png"
              width={42}
            />
          </span>
          <span>
            <span className="brand-name">NEET Tracker</span>
            <span className="brand-caption">Product history</span>
          </span>
        </Link>
        <span className="app-version">v{APP_VERSION}</span>
      </header>

      <main className="versions-content">
        <Link className="text-button versions-back" href="/">
          <ArrowLeft aria-hidden="true" size={16} />
          Back to tracker
        </Link>

        <section className="versions-intro">
          <p className="eyebrow">From the project history</p>
          <h1>Built step by step.</h1>
          <p>
            Browse all 34 commits from the first tracker build through the
            latest changes recorded in source control.
          </p>
          <small>
            The current v{APP_VERSION} working-tree updates are listed
            separately because they are not yet commits.
          </small>
        </section>

        <section aria-label={`Current working updates for version ${APP_VERSION}`} className="versions-current">
          <div className="versions-current-heading">
            <span className="versions-current-dot" />
            <div>
              <p>Current working updates</p>
              <h2>Version {APP_VERSION}</h2>
            </div>
            <span className="versions-working-label">Not committed</span>
          </div>
          <ul>
            <li>Redesigned the Practice CBT loading and retry states for responsive layouts.</li>
            <li>Removed the old Class 12 Physics branding and centralized the app version.</li>
            <li>Added this source-control history page and linked it from the navbar version badge.</li>
          </ul>
        </section>

        <div className="versions-commit-heading">
          <h2>Source-control history</h2>
          <span>34 commits · latest to oldest</span>
        </div>

        <ol aria-label="All source-control commits" className="versions-timeline">
          {commitGroups.map((group) => (
            <li className="versions-entry" key={group.date}>
              <span aria-hidden="true" className="versions-marker" />
              <section className="versions-card">
                <div className="versions-card-meta">
                  <time>{group.date}</time>
                  <span>{group.commits.length} {group.commits.length === 1 ? "commit" : "commits"}</span>
                </div>
                <ul className="versions-commit-list">
                  {group.commits.map((commit) => (
                    <li className="versions-commit" key={commit.hash}>
                      <code>{commit.hash}</code>
                      <span>{commit.message}</span>
                    </li>
                  ))}
                </ul>
              </section>
            </li>
          ))}
        </ol>

        <footer className="page-footer">
          NEET Tracker · Version {APP_VERSION}
        </footer>
      </main>
    </div>
  );
}
