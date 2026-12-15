# NEET Tracker

A private, single-user Class 12 Physics lecture tracker based on the 2027
schedule in the supplied PDF. It includes chapter and lecture progress,
chapter wrap-up tasks, seven buffer days, a progress dashboard, and an
installable responsive PWA.

## Local setup

1. Install Node.js 22 or later.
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

## Discipline and reminders

The tracker allows up to two newly completed lectures per India-time calendar
day and requires lectures in a chapter to be checked in order. Chapters stay
locked until every lecture, notes revision, and PYQ task in the previous
chapters is complete. A chapter can be unlocked through an explicit
acknowledgement in the dashboard.

Daily phone reminders are opt-in. To enable them:

1. Generate a VAPID key pair with `npx web-push generate-vapid-keys`.
2. Set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` in your
   local environment file and deployment environment. Keep the private key
   secret. `VAPID_SUBJECT` should be a `mailto:` address or an HTTPS URL.
3. Set `CRON_SECRET` to a long random secret in the deployment environment.
4. Configure a scheduler to call `/api/cron/daily-reminder` every 30 minutes
   with `Authorization: Bearer <CRON_SECRET>`. The endpoint only sends between
   5:00 AM and 9:00 PM IST, and stops once today’s scheduled lectures are done.
   The included Vercel cron schedule requires a plan that supports frequent
   cron jobs (Vercel Pro); on Hobby, use an external scheduler instead.
5. Install the PWA on the phone, sign in, and select **Enable reminders**.
   Notifications require HTTPS, browser permission, and a working scheduled
   request. The server checks Atlas before each reminder and sends nothing
   when there are no scheduled lectures pending.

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
