# FLOODGUARD

**Smart Routes. Safer Lives.** FloodGuard is a role-based flood coordination demonstration for HackIgnite. It connects community reports, response review, simulated SOS requests, volunteer tasks, shelter resources, a map, and graph-based route recommendations through a local React client and Express API.

> **Demonstration only:** the included locations, roads, reports, people, shelter values, and routes are synthetic. SOS requests do not contact emergency services. Route results are not safety guarantees. Call local emergency services for real emergencies.

## Technology and architecture

- React 19, TypeScript, Vite, React Router, Tailwind CSS, Lucide, and Recharts.
- Leaflet and OpenStreetMap tiles for a map overlaid with synthetic local data.
- Express 5 API with bcrypt password hashes, 12-hour JWTs, role authorization, request validation, and small in-memory rate limits on login and registration.
- Weighted Dijkstra routing over a deterministic 20-node, 31-road demo graph.
- File-backed JSON demo store with serialized atomic writes. Uploaded images are validated and stored separately under `server/data/uploads/`.
- PWA precache, user-scoped IndexedDB snapshots, and a queued report sync with client IDs to prevent duplicates after uncertain retries.
- API data is polled every 20 seconds; this is polling, not push messaging.

```text
src/                 React pages, components, auth, offline queue, routing
server/src/          Express API, auth middleware, local data store and startup
tests/               Routing unit tests and API integration tests
public/              PWA icon
```

## Setup and run

Requirements: Node.js 20+ and pnpm 10+.

```sh
pnpm install
pnpm dev
```

Open the Vite URL printed in the terminal (usually `http://127.0.0.1:5173`). Vite proxies `/api` to the local Express API on port `4317`. If that port is busy, set `PORT` in `.env`. If the Vite port is busy, Vite selects the next available port.

For the built local app:

```sh
pnpm build
pnpm start
```

When `dist/` exists, the API serves the built client on port `4317`. `pnpm typecheck` runs the TypeScript project checks; `pnpm test` runs unit and API integration tests.

## Environment

Copy `.env.example` to `.env` when you need to change local configuration. The default store is `server/data/store.json`.

- `PORT` selects the local API port (default `4317`).
- `HOST` selects the API bind address (default loopback `127.0.0.1`).
- `FLOODGUARD_STORE_PATH` optionally changes the JSON data-file path.
- Set `JWT_SECRET` to a random value of at least 32 characters before any shared or production use. If it is unset or still the template placeholder in local development, the API generates a temporary random secret; active tokens expire when that API process restarts. Production startup refuses a missing or placeholder secret.

The `.env` file, demo store, and uploaded evidence are ignored by Git. No Firebase credentials are required or connected.

## Demo accounts

These are seeded demonstration accounts, not real user credentials. Each seeded account uses **`FloodGuard2026!`**. The login page also has quick-access buttons.

| Role | Email |
|---|---|
| Citizen | `citizen@floodguard.demo` |
| Volunteer | `volunteer@floodguard.demo` |
| Shelter administrator | `shelter@floodguard.demo` |
| Super administrator | `admin@floodguard.demo` |

Public registration is limited to citizens and volunteers. Super administrator access is required to review reports, assign volunteers, edit roads, manage roles, and publish district alerts. Shelter administrators can change only their assigned shelter. Volunteers can change only their own tasks.

## Main workflows

1. A citizen submits a report against a demo road link. Reports are pending until a super administrator reviews them.
2. A super administrator verifies or rejects a report and may save a review note. A verified high-severity report blocks its road in routing; reopening a road resolves matching verified high-severity reports.
3. Citizens create simulated SOS requests. A super administrator assigns an available volunteer; the volunteer advances the task through accepted, in progress, and completed/rejected states.
4. Shelter administrators update occupancy and food, water, and medical stock estimates. The API validates capacity and supply ranges.
5. The admin dashboard and analytics show stored demo data and recent activity. Screens refresh from the API every 20 seconds.
6. **Settings → Reset demo data** restores the seeded scenario.

## API reference

All paths are under `/api`. Protected routes require `Authorization: Bearer <token>`.

| Method and path | Access | Purpose |
|---|---|---|
| `GET /health` | Public | API health/mode |
| `POST /auth/login` | Public, rate-limited | Sign in |
| `POST /auth/register` | Public, rate-limited | Register citizen or volunteer |
| `POST /auth/forgot-password` | Public | Explains that email recovery is not configured (501) |
| `GET /auth/me` | Signed in | Current account |
| `GET /bootstrap` | Signed in | Role-scoped shared data; audit history and user directory are admin-only |
| `GET /routes/:from/:to` | Signed in | Route and alternatives on the synthetic road graph |
| `POST /reports` | Citizen | Submit report; optional validated JPEG/PNG/WebP evidence up to 1 MB; accepts an idempotency client ID |
| `PATCH /reports/:id/status` | Super admin | Verify/reject a pending report and add a note |
| `GET /reports/:id/image` | Reporter or super admin | Read private uploaded evidence |
| `POST /sos` | Citizen | Create a simulated SOS |
| `PATCH /sos/:id/status`, `POST /sos/:id/assign` | Super admin | Update/assign SOS |
| `PATCH /tasks/:id` | Assigned volunteer or super admin | Move a task through allowed status transitions |
| `PATCH /shelters/:id` | Assigned shelter admin or super admin | Update capacity and resources |
| `POST /shelters` | Super admin | Add a demo shelter |
| `PATCH /roads/:id` | Super admin | Block/reopen a road |
| `PATCH /users/:id/role` | Super admin | Change a user role |
| `POST /alerts`, `DELETE /alerts/:id` | Super admin | Publish/archive district alerts |
| `POST /demo/reset` | Super admin | Restore seeded demo data |

Errors use JSON responses with an `error` message. Authentication and protected API responses are not cached.

## Data, privacy, and limitations

The JSON store is suitable for a single-process local hackathon demo, not concurrent production use. Writes use an atomic temp-file rename and restrictive file permissions, but the store has no database transactions, multi-instance coordination, backups, or migration framework. For deployment, migrate to SQLite/PostgreSQL, add managed file storage, durable shared rate limiting, HTTPS, monitoring, and a real email provider before inviting external users.

The API binds to loopback by default. Authentication uses bearer tokens stored by the browser app (local storage when “remember me” is selected, otherwise session storage); this is not production identity management. Password recovery returns a clear not-configured response. There is no real Firebase integration or email verification.

Optional photos are restricted to JPEG, PNG, and WebP, checked against file signatures and a 1 MB limit, and stored under generated filenames. They are private to the submitting citizen and super administrators. Uploaded image bytes are not included in the JSON store.

When the browser is offline or the local API cannot be reached, submitted reports remain in that user’s local IndexedDB queue. A queued report is not delivered until sync succeeds. It is not a draft autosave system; unsent text in an unfinished form may be lost if the page is closed. Cached snapshots are scoped by user. There is no remote cloud sync.

OpenStreetMap supplies map tiles only. Flood observations, coordinates, network geometry, and distance values are synthetic; there is no live flood sensor feed, GPS positioning, real road graph, or verified navigation provider. Estimated travel time is intentionally omitted. SOS requests are not transmitted to official emergency authorities.
