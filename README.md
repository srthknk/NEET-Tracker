# NEET Tracker

A private, single-user Class 12 Physics lecture tracker based on the 2027
schedule in the supplied PDF. It includes chapter and lecture progress,
chapter wrap-up tasks, seven buffer days, a progress dashboard, and an
installable responsive PWA.

## Local setup

1. Install Node.js 22.13 or later.
2. If you already have a local environment file with your credentials, keep it
   and add any missing variables from `.env.example`; otherwise copy
   `.env.example` to `.env.local`.
3. Set `MONGODB_URI` to your MongoDB Atlas connection string and set
   `MONGODB_DB` to the database name.
4. Choose a private `APP_PASSWORD`.
5. Set `SESSION_PASSWORD` to a random secret of at least 32 characters. For
   example, generate one with:

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

6. Set `APP_DISPLAY_NAME` to the name shown in the dashboard.
7. Run:

   ```powershell
   npm install
   npm run dev
   ```

Open `http://localhost:3000`. The initial chapter and lecture schedule is
created automatically in the Atlas database the first time the signed-in
tracker loads.

## Daily schedule

Add a subject, lecture or topic, date, and time in the Daily schedule section.
Unfinished tasks appear under Today or Remaining; checking a task off moves it
to Archive, where it stays saved with its completion time. Archived tasks can
be reopened if you need to put them back into your active schedule.

## Test records

Use the Tests tab to save paper-based coaching test attempts, including the
date, full-syllabus or part-test type, time taken (up to three hours), and
marks out of 720. Part tests can include comma-separated chapter lists for
Physics, Chemistry, and Biology. The dashboard keeps a saved history and
calculates best and average scores.

## Practice CBT

Import a question PDF and an answer-key PDF, exclude pages you do not need,
then review the detected questions and answer matches before saving a paper.
The system parser extracts answers from the answer-key PDF, and the backend
checks that every detected question has exactly one readable answer. Review
the extracted answers before saving; the check confirms coverage and
uniqueness, not whether the uploaded key is officially correct. Older papers
without a completed system check must be re-imported.

The exam shows the original question-page images and does not display answer
solutions. Attempts record each response and time per question, then report
the score, negative marks, skipped questions, and subject breakdown.

Practice papers and compressed question images are saved in MongoDB and are
available across signed-in devices. Question images are compressed before
upload and stored separately from paper metadata. Large image bundles upload in
small chunks to avoid platform request-size limits. Submitted attempt results
also sync to MongoDB with the tracker.

Practice papers can have an optional India-time attempt date, set when
creating the paper or once later from the library. A scheduled paper can only
be started on that date. Starting it that day preserves the paper; if it is
not started, it is deleted after the date passes when Practice CBT is opened
on any device. The deletion time and reason are kept in the Practice CBT
notifications history across devices; notifications can be marked as read,
but the history is retained.

## Discipline

The tracker allows up to two newly completed lectures per India-time calendar
day and requires lectures in a chapter to be checked in order. Chapters stay
locked until every lecture, notes revision, and PYQ task in the previous
chapters is complete. A chapter can be unlocked through an explicit
acknowledgement in the dashboard.

## PWA and deployment

The site includes a web app manifest, app icons, a service worker, and an
offline notice. It can be installed from a supported mobile browser when
served over HTTPS. The offline page is available without a connection, but
editing and syncing progress requires a connection.

For private cross-device use, deploy to a host that supports Next.js and set
the same environment variables in its secret/environment settings. Keep the
Atlas URI and passwords out of source control and configure Atlas network
access to allow only the deployment host where possible. Do not expose this
single-user deployment publicly without keeping the password gate enabled.
