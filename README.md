# FixNear KH

**Find Nearby. Fix Faster.** — a map-first marketplace connecting customers in Cambodia with nearby, verified technicians.

This repository is a pnpm + Turborepo monorepo with three independent Next.js (App Router) applications sharing one design system and one business-logic package.

> **Status: UI milestone (Roadmap “First Task”).** All screens run on clearly-labelled **preview data** from `packages/mock-data` (every such screen shows a “Preview data” badge). Supabase, auth, realtime chat, calls and payments are not connected yet — see the roadmap below.

## Apps

| App | Path | Dev URL | Purpose |
|---|---|---|---|
| Customer | `apps/customer` | http://localhost:3000 | Map discovery, technician profiles, service requests, my jobs |
| Technician (“FixNear Pro”) | `apps/technician` | http://localhost:3001 | Open/close for work, requests, job workflow, earnings |
| Admin | `apps/admin` | http://localhost:3002 | Marketplace dashboard, verification center, role-filtered navigation |

## Packages

| Package | What it holds |
|---|---|
| `@fixnear/ui` | Design tokens (`theme.css`), all shared components, map components (`@fixnear/ui/map`), charts (`@fixnear/ui/charts`), i18n (`@fixnear/ui/i18n`) |
| `@fixnear/core` | Framework-free domain types and business rules: job state machine, commission split (integer cents), verification rules, availability / stale-location rules, admin RBAC, formatting |
| `@fixnear/mock-data` | **Design preview data only.** Fictional technicians, jobs and stats. Production code must not import it. |

```
fixnear-kh/
├─ apps/
│  ├─ customer/     app/ (map home, technicians/[id], jobs, messages, profile)
│  │                components/ (map-home/*, profile/*, contact-actions, customer-shell)
│  │                lib/ (data.ts ← data seam, discovery.ts, request-schema.ts)
│  ├─ technician/   app/ (dashboard, jobs, earnings, messages, profile)
│  │                components/ (availability-control, work-status-provider, jobs/*)
│  └─ admin/        app/ (dashboard, verification, [...slug] module placeholders)
│                   components/ (admin-shell, recent-jobs-table, verification/*)
│                   lib/ (data.ts with requirePermission, nav.tsx)
└─ packages/
   ├─ ui/           src/components, src/map, src/charts, src/i18n, src/styles/theme.css
   ├─ core/         src/job-status.ts, commission.ts, verification.ts, availability.ts, admin-roles.ts …
   └─ mock-data/
```

## Run locally

Requirements: Node 20+ and pnpm (`npm i -g pnpm` or `corepack enable`).

```bash
pnpm install
pnpm dev                 # all three apps
pnpm dev:customer        # or one at a time
pnpm dev:technician
pnpm dev:admin
pnpm typecheck
pnpm build
```

If port 3000 is busy, run an app on another port: `pnpm --filter @fixnear/customer exec next dev -p 3100`.

No environment variables are needed for the UI milestone. Copy `.env.example` to `apps/<app>/.env.local` when connecting services.

### Maps

The map uses **MapLibre GL** (the open-source fork of Mapbox GL JS) with the free, key-less **OpenFreeMap** “positron” style, so it works without an API key. To switch to Mapbox or another provider, set `NEXT_PUBLIC_MAP_STYLE_URL` to a style JSON URL. MapLibre's web worker is copied into each app's `public/maplibre/` by the `predev`/`prebuild` scripts (`packages/ui/scripts/copy-map-worker.mjs`).

## What's implemented in this milestone

**Design system** — brand tokens (green `#176B46`, deep green `#0F3D2E`, mint `#B9F3D0`), Inter + Kantumruy Pro (Khmer), 10–16px radii, thin borders, subtle shadows. Components: Button, IconButton, Input, Select, Textarea, FileUpload, Modal (bottom sheet on phones), Drawer, ConfirmDialog (with required reason), Toast, Skeleton, EmptyState, ErrorState, Sidebar, Topbar, BottomNavigation, TechnicianCard, JobCard, StatusBadge, StatCard, DataTable (TanStack; stacks into cards on phones), FilterBar/Chip/Tabs, MapContainer, TechnicianMarker, TechnicianBottomSheet, charts.

**Customer** — map-first home: desktop sidebar (search, category grid, filters, results) + large map with radius overlay; mobile full-screen map, floating search, category rail, filter sheet, draggable 3-snap bottom sheet, bottom navigation. Marker/list selection with a preview card (Chat · Call · Request). Geolocation with pilot-area fallback. Technician profile with sticky booking card / mobile action bar, call-consent sheet, and a Zod-validated service-request form. My Jobs with status tabs. English/Khmer toggle (cookie-persisted, server-rendered).

**Technician** — dashboard with the OPEN / CLOSE FOR WORK control (Online/Busy/Away/Offline, verification gate, location permission, stale-location warning), stats, requests, in-progress jobs, weekly chart, notifications. Jobs board (Incoming/Accepted/Active/Completed/Cancelled) whose actions come from the `core` state machine: accept, decline with reason, quote, status steps, navigate, completion with final price + photos + commission preview, confirm cash received. Earnings with outstanding vs settled commission.

**Admin** — role-filtered grouped sidebar (drawer on mobile), dashboard with all 12 KPIs, transaction trend, jobs by category, searchable/sortable recent-jobs table, verification queue. Split-screen verification center: queue with filters, applicant details, requirement checklist, watermarked document viewer with signed-link countdown, per-document accept/reject, and Approve / Reject / Request documents / Suspend / Reactivate gated by status.

**Messages & calls (both apps, `packages/comms`)** — sign in with email (Supabase Auth), then real-time chat with text, photos/videos, location, **voice messages** (record, pause, resume, preview, re-record, send; private Storage), unread counts, read ticks and online status. **Voice and video calls** over WebRTC from the chat header, the technician profile or call history: incoming-call card with ringtone, mute, camera on/off, switch camera, full screen, call timer; busy/declined/missed/cancelled/failed handling; call history with missed-call badges. Opens from `?with=<technicianId>` (customer). See “Messages & calls” below.

**Admin modules** — every sidebar link has a screen. Live from Supabase (read-only): Dashboard, Analytics (7/30/90-day range, trends, categories, districts, cancellations, top technicians), Customers, Technicians, Jobs, Categories, Transactions, Commissions (estimated 10% rate), Settlements (outstanding commission), Audit logs (job activity), Permissions (role matrix), Settings (platform rules and service checks). Still on sample data until Phase 2: Verification, Documents, Requirements. Admin users is live (sign-in, roles, audit log; migration 0008). Promotions, Coupons, settling commission and editing settings still need their tables.

## Database setup (Supabase)

1. Put `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in each `apps/<app>/.env.local`.
2. In the Supabase Dashboard → **SQL Editor**, run `supabase/migrations/0001_init.sql`, then `supabase/seed.sql`, then `supabase/migrations/0002_communication.sql` (accounts, chat, voice messages, calls; safe to re-run).
3. Run `supabase/migrations/0003_realtime_jobs.sql` so new requests and status changes appear live (without it, boards refresh on tab focus and every 30 s).
4. Run `supabase/migrations/0004_customer_cancel.sql` so customers can cancel their requests (pending, accepted or on the way) with a reason.
5. Run `supabase/migrations/0005_technician_auth.sql` so only the signed-in technician a job belongs to can change it.
6. Run `supabase/migrations/0006_private_job_address.sql` so the customer's address stays private until a technician accepts. **Required:** the technician app reads `job_addresses` and its pages fail with "Could not find a relationship between 'jobs' and 'job_addresses'" until this has run.
7. Run `supabase/migrations/0007_first_accept_wins.sql` so a customer can send the same kind of request to several technicians and only the first to accept gets it; the others' requests close automatically.
8. Run `supabase/migrations/0008_admin_auth.sql` for admin sign-in, roles and the admin audit log. Then make yourself super admin in the SQL Editor: `select public.grant_admin_role('you@example.com', 'super_admin');` (create the account on the admin sign-in page first).
9. Run `supabase/migrations/0009_technician_profile.sql` so technicians can edit their own profile (about, district, services, skills, service areas, hours, experience, starting price) on the technician app's Profile page.
10. Run `supabase/migrations/0010_chat_profiles.sql` so a technician can open a customer's profile from Messages (tap the name or photo at the top of the chat).
11. Run `supabase/migrations/0011_job_completion_report.sql` so technicians can finish a job with a price, a short summary and work photos. **Required:** until it has run, "Job done" fails with "Could not find the function public.submit_job_completion(...) in the schema cache".
- Run `supabase/migrations/0015_delete_message.sql` so people can delete their own chat messages for both sides (press and hold a message on a phone, right-click on a computer).
11. Restart `pnpm dev`.
12. Optional, for testing: run `supabase/demo_accounts.sql` to create confirmed demo accounts (password `FixNear#Demo2026`) with chats, call history and jobs. `demo.customer@fixnear.test` / `demo.customer2@fixnear.test` sign in on the customer app; `demo.tech@fixnear.test` (technician t1) on the technician app; `demo.tech2@fixnear.test` is technician t2. Re-running resets the demo data. Never run it on production.
13. Optional: run `supabase/demo_technician_accounts.sql` to give every technician on the map a login: `demo.t3@fixnear.test` … `demo.t10@fixnear.test` (same password, technician app). It lists every technician with their email at the end. Technicians that already have an account (t1, t2) keep it.
13b. **For testing with 0015:** run `supabase/demo_subscriptions.sql`. Since 0015 customers only see technicians with a paid subscription, and demo technicians start with none, so the customer map and search are empty until this has run. It gives every technician a 12-month demo subscription.
14. Optional: run `supabase/demo_customer_accounts.sql` to add demo customers `demo.customer3@` … `demo.customer10@fixnear.test` (same password). The customer app's sign-in then lists every demo customer to pick from.
12. Optional, for testing: run `supabase/demo_admin_accounts.sql` (after step 8) for one demo admin per role, same password: `demo.admin@` (Super Admin), `demo.verify@` (Verification), `demo.support@` (Customer Support), `demo.ops@` (Operations), `demo.finance@` (Finance), `demo.marketing@` (Marketing), all `@fixnear.test`, on the admin app. With `NEXT_PUBLIC_DEMO_LOGIN=true` in an app's `.env.local`, its sign-in page shows one-click buttons for its demo accounts.

Stored in Supabase now: **technicians + reviews** (customer discovery & profile), **jobs** (customer “My jobs”, service requests, technician job board: accept, decline, status steps, quote, completion amount, cash receipt), and admin “recent jobs”. Writes go through validated database functions (`create_service_request`, `transition_job`, `update_job_details`); tables are read-only to the browser key.

Also stored: **accounts, conversations, messages, voice messages, call history** (`0002_communication.sql`), used only by Messages and calls, which require sign-in.

**Technician app sign-in**: the technician app requires sign-in and shows the technician linked to the account (`select public.link_technician_account('email', 't1');`); unlinked accounts see a “not linked” screen. Not yet in Supabase: customer auth for jobs (the customer app still shows customer `c1`, so a job's chat button can't reach its customer), work status/location, earnings, notifications, admin verification, and request attachments.

## Messages & calls

Everything lives in `packages/comms` (types, services, hooks, components) plus `Messenger`, `VoicePlayer` and the voice recorder in `packages/ui`.

- **Database** (`0002_communication.sql`): `profiles` (one per auth user, created by trigger), `conversations` (one per customer + technician), `messages` (text, image, video, location, voice: file path, type, size and duration, never the audio itself), `call_sessions`. The browser can only read rows it takes part in (RLS); every write is a `SECURITY DEFINER` function that checks `auth.uid()`.
- **Storage**: private buckets `voice-messages` (audio, 10 MB) and `chat-media` (images/videos, 25 MB). Path `<conversation>/<sender>/<message id>.<ext>`; only participants can read, only into your own folder can you upload. Voice files are downloaded with the user's session; photos use 1-hour signed URLs.
- **Realtime** (private channels): `user:<id>` receives message, read and call events sent by the database (browsers can't write there, so invitations can't be forged); `call:<id>` carries WebRTC offers/answers/ICE only while that call is active; `presence:<id>` shows online status to contacts. Audio and video go peer-to-peer over WebRTC, never through Supabase.
- **Technician accounts**: a technician signs up in the technician app, then an admin links the account in the SQL Editor: `select public.link_technician_account('their@email.com', 't1');`. Until then customers can message that technician, but calls say they haven't activated in-app calls.
- **TURN**: `/api/ice` (signed-in users only) returns STUN plus short-lived TURN credentials from `CLOUDFLARE_TURN_KEY_ID`/`CLOUDFLARE_TURN_API_TOKEN` or a coturn `TURN_SERVER_URL`/`TURN_SERVER_SECRET` (see `.env.example`). Without TURN, calls fail on some mobile networks and strict NATs.
- **Local testing on one computer**: each app has its own auth cookie, so you can be the customer on :3000 and the technician on :3001 in the same browser (or use two browsers/devices). Cameras and microphones need `localhost` or https; to test on a phone, serve over https (e.g. `next dev --experimental-https`, or a tunnel).

## Where real data plugs in

Every app reads through a single `lib/data.ts` seam. Replace each function body with a Supabase query; UI components don't change. Client-side state that currently simulates server writes is marked in comments (`JobsProvider`, `WorkStatusProvider`, `VerificationCenter`) with the server rule it must enforce.

## Roadmap

1. **Phase 1** — Supabase project, migrations (all tables in the spec, PostGIS, RLS), Auth, roles & `requirePermission`.
2. **Phase 2** — Technician multi-step registration, private document storage + signed URLs, verification persistence, profiles.
3. **Phase 3** — PostGIS nearby search, live availability + location updates.
4. **Phase 4** — Realtime chat, phone contact, WebRTC voice/video, service requests and job transitions as server actions.
5. **Phase 5** — Cash payment records, immutable commission ledger, settlements, coupons, promotions, reviews.
6. **Phase 6** — Security & mobile testing, performance, PWA, Phnom Penh pilot.

### External services that need keys later

| Service | Used for | Env |
|---|---|---|
| Supabase | DB, Auth, Storage, Realtime | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server only) |
| Map tiles (optional) | Mapbox/MapTiler styles instead of OpenFreeMap | `NEXT_PUBLIC_MAP_STYLE_URL` |
| TURN server | WebRTC calls behind NAT | `CLOUDFLARE_TURN_KEY_ID` + `CLOUDFLARE_TURN_API_TOKEN`, or `TURN_SERVER_URL` + `TURN_SERVER_SECRET` (server only) |
