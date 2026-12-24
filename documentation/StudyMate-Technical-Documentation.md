# StudyMate — Technical Architecture & Developer Documentation

> **Source of truth:** the `StudyMate/` directory from `StudyMate.zip`, inspected on 24 December 2026. This document describes the checked-in implementation, not an assumed future design. Where the code does not expose a contract or where behavior is untested, that limitation is stated explicitly.

---

## 1. Project Overview & System Architecture

### 1.1 Problem statement and purpose

StudyMate is a two-student collaborative study application. It gives two learners a shared space to coordinate study status, run timed study sessions, work through a structured DSA roadmap, exchange messages, and see each other's progress and activity.

The implementation's main capabilities are:

- Email/password registration and login with JWT authentication.
- Creation of a study room and joining it through an invite code; a room is intended for at most two members.
- A study-session lifecycle with start, pause, resume, end, history, statistics, and streak views.
- A Striver A2Z roadmap backed by 474 task records across 17 topics in the supplied JSON dataset.
- Per-user task completion, partner progress retrieval, and real-time progress notifications.
- Persisted room chat and activity feed.
- Real-time online presence and study-status/session notifications through Socket.IO.
- A dashboard endpoint aggregating user, room, partner, and roadmap progress information.

### 1.2 Technology stack

Versions below are the versions/ranges declared in `StudyMate/package.json`, not a claim that these exact patch versions were installed in every deployment. `package-lock.json` resolves the dependency tree.

| Technology | Declared version | Role |
|---|---:|---|
| Node.js | `>=20.19.0` | Server runtime; CommonJS application |
| Express | `^5.3.0` | HTTP application, REST routing, static frontend |
| MongoDB | Server version not pinned | Persistent document database |
| Mongoose | `^9.13.6` | MongoDB ODM, schemas, indexes, queries |
| Socket.IO | `^4.8.4` | Authenticated real-time room events and chat |
| jsonwebtoken | `^9.0.3` | JWT signing and verification |
| bcrypt | `^6.0.0` | Password hashing and comparison |
| Helmet | `^8.3.1` | HTTP security headers and Content Security Policy |
| express-rate-limit | `^8.7.6` | Login and registration rate limiting |
| dotenv | `^18.0.10` | Loads environment variables |
| Vanilla JavaScript | Browser-native | Frontend modules; no frontend framework/build step |
| Supertest | `^7.3.2` (dev) | HTTP integration testing |
| nodemon | `^3.1.11` (dev) | Local development reload |

### 1.3 High-level architecture

The application uses one Node.js process and one HTTP server. Express is attached to that server, and Socket.IO is attached to the same server. This lets the browser use one application origin for static assets, REST calls, and the Socket.IO connection in the default deployment.

```text
                         Browser
            ┌────────────────────────────────┐
            │ frontend/index.html + CSS      │
            │ Vanilla JS feature modules     │
            └───────────────┬────────────────┘
                            │ same origin
                 ┌──────────┴──────────┐
                 │ Node HTTP Server    │
                 │ backend/server.js   │
                 └──────────┬──────────┘
                            │
          ┌─────────────────┴─────────────────┐
          │                                   │
 ┌────────▼─────────┐                ┌────────▼────────┐
 │ Express app      │                │ Socket.IO       │
 │ backend/app.js   │                │ backend/socket.js│
 ├──────────────────┤                ├─────────────────┤
 │ /api/* routes    │                │ JWT handshake   │
 │ JSON middleware  │                │ room membership │
 │ Helmet / limiter │                │ presence/chat   │
 │ static frontend  │                │ event broadcast │
 └────────┬─────────┘                └────────┬────────┘
          │                                   │
          └─────────────────┬─────────────────┘
                            │ Mongoose
                    ┌───────▼────────┐
                    │ MongoDB        │
                    │ users, rooms,  │
                    │ sessions, DSA, │
                    │ messages, logs │
                    └────────────────┘
```

**Boot sequence:** `backend/server.js` loads the app and Socket.IO, connects to MongoDB, runs `recoverInterruptedSessions()`, and only then calls `httpServer.listen(PORT)`. A failed DB connection or recovery causes startup to exit with status 1.

**Important deployment characteristic:** this design is single-process for presence and Socket.IO coordination. MongoDB persists application data, but the current presence map, reconnect timers, and default Socket.IO adapter are process-local. Multi-instance deployment requires additional coordination; see Section 11.

---

## 2. Repository & Folder Structure

The archive's application root is `StudyMate/`. Render should use `temp` as its Root Directory if the repository retains this layout.

```text
StudyMate/
├── .env.example                         # Environment variable template
├── .gitignore                           # Git ignore rules
├── package.json                         # Scripts, dependencies, Node engine
├── package-lock.json                    # Locked dependency graph
├── backend/
│   ├── app.js                            # Express middleware, route mounts, static serving
│   ├── server.js                         # HTTP server, DB startup, Socket.IO, recovery, shutdown
│   ├── socket.js                         # Socket.IO auth, room join, presence, chat, reconnect timer
│   ├── config.js                         # dotenv loading and environment validation
│   ├── database.js                       # Mongoose connection
│   ├── middleware/
│   │   ├── auth.js                       # HTTP Bearer JWT authentication
│   │   └── errorHandler.js               # Final Express error response handler
│   ├── models/
│   │   ├── User.js                       # User identity, password hash, current status/topic
│   │   ├── StudyRoom.js                  # Room owner, members, invite code
│   │   ├── StudySession.js               # Timed session and paused-duration accounting
│   │   ├── RoadmapTask.js                # Canonical Striver A2Z task records
│   │   ├── TaskProgress.js               # Per-user completion state for a roadmap task
│   │   ├── Message.js                    # Persisted room chat messages
│   │   └── Activity.js                   # Persisted room activity events
│   ├── routes/
│   │   ├── health.js                     # GET /api/health
│   │   ├── auth.js                       # Register, login, current-user endpoint
│   │   ├── rooms.js                      # Create, join, retrieve current room
│   │   ├── sessions.js                   # Session lifecycle, history, stats, streaks
│   │   ├── roadmap.js                    # Roadmap, topics, task progress
│   │   ├── chat.js                       # Chat history retrieval
│   │   ├── dashboard.js                  # Dashboard aggregate
│   │   ├── status.js                     # Current status/topic and partner status
│   │   └── activity.js                   # Room activity history
│   ├── sockets/                          # Present but empty in supplied archive
│   ├── seed/
│   │   ├── roadmapTasks.js               # Validates and upserts roadmap dataset
│   │   └── data/
│   │       └── striver-a2z-roadmap.json  # Source dataset (474 records)
│   └── tests/
│       └── integration.test.js            # Node test-runner + Supertest integration tests
└── frontend/
    ├── index.html                         # Single-page application markup
    ├── style.css                          # Application styling
    ├── api.js                             # Shared fetch/API helper
    ├── app.js                             # App bootstrap and server status check
    ├── auth.js                            # Login/register/logout and auth UI
    ├── session.js                         # Session controls and timer UI
    ├── socket-client.js                   # Socket.IO client connection and event bridge
    ├── room.js                            # Room creation/join and room UI
    ├── chat.js                            # Chat rendering and send interaction
    ├── partner.js                         # Partner information/status UI
    ├── roadmap.js                         # Roadmap and task-progress UI
    └── streak.js                           # Calendar/streak UI
```

There is no source file under `backend/sockets/` in this archive; Socket.IO behavior is implemented in `backend/socket.js`. Do not assume the empty directory contains additional handlers.

---

## 3. Data Models & Database Schema (MongoDB / Mongoose)

All models use Mongoose timestamps unless otherwise noted. Timestamps add `createdAt` and `updatedAt`.

### 3.1 `User`

Collection/model: `User`

| Field | Type | Constraints/default |
|---|---|---|
| `displayName` | String | Required, trimmed, 2–50 characters |
| `email` | String | Required, unique, lowercase, trimmed |
| `passwordHash` | String | Required |
| `currentStatus` | String | Enum: `Studying`, `Taking a Break`, `Offline`; default `Offline` |
| `currentTopic` | String | Trimmed, max 100, default empty string |
| `createdAt`, `updatedAt` | Date | Mongoose timestamps |

**Indexes:** unique index on `email` via the schema's `unique: true` declaration. No explicit secondary index is declared in this model.

**Relationships:** referenced by room membership/creator, session owner, progress owner, message sender, and activity user.

### 3.2 `StudyRoom`

| Field | Type | Constraints/default |
|---|---|---|
| `createdBy` | ObjectId → `User` | Required |
| `members` | Array of ObjectId → `User` | Each member required |
| `inviteCode` | String | Required, unique, uppercase, trimmed |
| `createdAt`, `updatedAt` | Date | Timestamps |

**Indexes:**
- Unique `inviteCode` (field-level `unique: true`).
- Unique multikey index `{ members: 1 }`.

**Invariants intended by route logic:**
- A room is intended to contain no more than two members.
- A user is intended to belong to at most one room.
- `createdBy` is initially inserted as the first member.
- Invite codes are eight uppercase hexadecimal characters generated from four random bytes.

**Concurrency caveat:** joining uses a conditional `findOneAndUpdate` with `$expr` to check that the member count remains below two and `$addToSet` to avoid duplicate membership. This is the key protection against two clients taking the last slot concurrently. The unique multikey index on `members` enforces one room per user across documents. Room creation first performs a lookup and relies on the unique multikey index to catch a concurrent conflicting create. The code retries invite-code collisions up to three times.

### 3.3 `StudySession`

| Field | Type | Constraints/default |
|---|---|---|
| `user` | ObjectId → `User` | Required |
| `startedAt` | Date | Required, default `Date.now` |
| `pausedAt` | Date | Nullable, default `null` |
| `totalPausedSeconds` | Number | Default `0`, minimum `0` |
| `endedAt` | Date | Nullable, default `null` |
| `durationSeconds` | Number | Nullable, minimum `0` |
| `createdAt`, `updatedAt` | Date | Timestamps |

**Indexes:**
- Unique partial index `{ user: 1 }` where `endedAt: null`; this enforces at most one not-ended session per user, whether currently running or paused.
- `{ user: 1, startedAt: -1 }` for history retrieval.

**Duration rule:** active elapsed time is based on `endedAt - startedAt` minus paused time. `totalPausedSeconds` accumulates completed pauses; if the session is currently paused, the current pause interval must also be excluded when computing a live duration. On end, the route finalizes duration and stores it in `durationSeconds`. A session with `endedAt: null` is active in the broad database sense; `pausedAt: null` distinguishes a running session from a paused one.

### 3.4 `RoadmapTask`

| Field | Type | Constraints/default |
|---|---|---|
| `roadmap` | String | Enum only `striver-a2z`; required; trimmed/lowercase; default `striver-a2z` |
| `sourceId` | Number | Minimum 1; optional (`default: undefined`) |
| `topic` | String | Required, trimmed |
| `subtopic` | String | Trimmed, default `null` |
| `sectionDescriptor` | String | Trimmed, default empty |
| `title` | String | Required, trimmed |
| `description` | String | Trimmed, default empty |
| `difficulty` | String | Required enum `Easy`, `Medium`, `Hard` |
| `order` | Number | Required, minimum 1 |
| `resources.leetcode` | String | Trimmed, default empty |
| `resources.youtube` | String | Trimmed, default empty |
| `resources.practice` | String | Trimmed, default empty |
| `resources.editorial` | String | Trimmed, default empty |
| `resourceUrl` | String | Legacy compatibility field; trimmed, default empty |
| `createdAt`, `updatedAt` | Date | Timestamps |

**Indexes:**
- Unique `{ topic: 1, order: 1 }`.
- Unique partial `{ roadmap: 1, sourceId: 1 }` where `sourceId` has BSON type `number`.
- Non-unique retrieval index `{ roadmap: 1, topic: 1, order: 1 }`.

**Note:** the first unique index is not scoped by `roadmap`; therefore, two roadmap datasets cannot reuse the same `(topic, order)` pair in the same collection without a collision. The current application only uses `striver-a2z`.

### 3.5 `TaskProgress`

| Field | Type | Constraints/default |
|---|---|---|
| `user` | ObjectId → `User` | Required |
| `task` | ObjectId → `RoadmapTask` | Required |
| `completed` | Boolean | Default `false` |
| `completedAt` | Date | Nullable, default `null` |
| `createdAt`, `updatedAt` | Date | Timestamps |

**Index:** unique compound `{ user: 1, task: 1 }`, ensuring one progress record per user/task pair.

Progress is personal. Partner progress is queried using the partner's own user ID; it is not a shared completion flag.

### 3.6 `Message`

| Field | Type | Constraints/default |
|---|---|---|
| `room` | ObjectId → `StudyRoom` | Required |
| `sender` | ObjectId → `User` | Required |
| `content` | String | Required, trimmed, 1–2000 characters |
| `createdAt`, `updatedAt` | Date | Timestamps |

**Index:** `{ room: 1, createdAt: -1 }` for room-scoped reverse-chronological history retrieval.

### 3.7 `Activity`

| Field | Type | Constraints/default |
|---|---|---|
| `room` | ObjectId → `StudyRoom` | Required |
| `user` | ObjectId → `User` | Required |
| `type` | String | Required enum: `STATUS_CHANGED`, `TOPIC_CHANGED`, `TASK_COMPLETED` |
| `message` | String | Required, trimmed, max 200 |
| `task` | ObjectId → `RoadmapTask` | Nullable, default `null` |
| `createdAt`, `updatedAt` | Date | Timestamps |

**Index:** `{ room: 1, createdAt: -1 }`.

### 3.8 Relationship summary

```text
User 1 ─── * StudySession
User * ─── * StudyRoom.members     (application/index invariant: max one room/user)
User 1 ─── * TaskProgress * ─── 1 RoadmapTask
StudyRoom 1 ─── * Message * ─── 1 User(sender)
StudyRoom 1 ─── * Activity * ─── 1 User
Activity 0..1 ─── 1 RoadmapTask
StudyRoom.createdBy ─── 1 User
```

Mongoose `ref` declarations describe relationships for population; they are not MongoDB foreign-key constraints. Route-level authorization and indexes provide the actual safeguards.

---

## 4. Authentication & Security Architecture

### 4.1 Registration

`POST /api/auth/register`:

1. Requires string `displayName`, `email`, and `password`.
2. Trims the name and email; lowercases email.
3. Validates display name length 2–50.
4. Validates email with a basic regular expression.
5. Requires password length of at least 8 characters.
6. Checks for an existing email.
7. Hashes the password with `bcrypt.hash(password, 12)`.
8. Creates the user and signs a JWT containing `{ userId }`.
9. Returns `201` with `{ success, message, token, user: { id, displayName, email } }`.

A duplicate email returns `409`. The duplicate-key catch also handles a race between the existence check and insert.

### 4.2 Login

`POST /api/auth/login`:

1. Requires string `email` and `password`.
2. Normalizes email.
3. Looks up the user.
4. Compares the password using `bcrypt.compare`.
5. Returns `401` with the same generic message for unknown email and incorrect password.
6. Signs and returns a JWT and public user object on success.

### 4.3 JWT signing and HTTP verification

- Signing uses `jsonwebtoken` and `JWT_SECRET`.
- Expiry is configured by `JWT_EXPIRES_IN`, defaulting to `7d`.
- HTTP protected routes use `backend/middleware/auth.js`.
- The middleware reads `Authorization: Bearer <token>`, verifies it, and places the decoded `userId` on `req.userId`.
- Missing/invalid/expired tokens are rejected with `401`.

### 4.4 Browser token storage

The frontend stores the returned token in `sessionStorage` under the key `token`. Requests from `frontend/api.js` attach it as a Bearer token. `sessionStorage` is scoped to the browser tab/session and is cleared by the logout flow.

**Security limitation:** a script executing through an XSS flaw can still read `sessionStorage`. It is not equivalent to an HttpOnly cookie. Continue to prevent unsafe DOM injection and consider an HttpOnly, Secure, SameSite cookie architecture if the threat model warrants it.

### 4.5 Socket.IO authentication

The Socket.IO middleware reads `socket.handshake.auth.token`, verifies it with the same JWT secret, and stores the subject in `socket.userId`. A connection without a token or with an invalid/expired token is rejected.

After connection, `joinStudyRoom()` looks up a room containing that user and joins `study-room:<roomId>`. The server does not trust a client-supplied room ID for membership.

### 4.6 Helmet CSP and HTTP hardening

`backend/app.js` configures Helmet with a Content Security Policy including:

- `default-src 'self'`
- `base-uri 'self'`
- `connect-src 'self' ws: wss:`
- `font-src 'self' data:`
- `form-action 'self'`
- `frame-ancestors 'none'`
- `img-src 'self' data:`
- `object-src 'none'`
- `script-src 'self'`
- `script-src-attr 'none'`
- `style-src 'self' 'unsafe-inline'`
- `upgrade-insecure-requests` in production.

JSON request bodies are limited to `20kb`.

### 4.7 Rate limiting and security gaps

Login and registration each pass through an `express-rate-limit` limiter configured for 10 requests per 15 minutes, with standard headers and no legacy headers. This is an application-level limiter; production proxy configuration sets `trust proxy` to 1.

**Known gaps / recommendations:**
- Password validation has a minimum but no maximum length. Add a defensible maximum to bound request/hash work.
- Invite-code joining has no dedicated rate limiter in the current route.
- JWT revocation/logout is not implemented server-side; client logout removes the browser token only.
- The checked-in `.env.example` currently contains a concrete-looking JWT secret despite its comment instructing developers to generate one. Replace it with a placeholder and never deploy using the example value. Rotate it if it has ever been used outside a disposable environment.
- `CLIENT_URL` is used to configure Socket.IO CORS when set. The shown Express app does not install a separate Express CORS middleware. Same-origin hosting is the straightforward supported configuration.

---

## 5. REST API Reference

All API routes are mounted by `backend/app.js`. Unless stated otherwise, JSON responses use `success: true` on success and `{ success: false, message }` on errors. The global JSON body limit is 20 KB.

### 5.1 Health

| Method | Path | Auth | Input | Success | Errors / notes |
|---|---|---|---|---|---|
| GET | `/api/health` | No | None | `200 { success, message, checks: { database: "connected" }, timestamp }` | `503` when Mongoose is disconnected or MongoDB ping fails; includes database status and timestamp |

The endpoint checks both Mongoose connection state and an actual MongoDB admin ping.

### 5.2 Authentication

| Method | Path | Auth | Request | Success | Errors / edge cases |
|---|---|---|---|---|---|
| POST | `/api/auth/register` | No | `{ displayName, email, password }` | `201 { success, message, token, user: { id, displayName, email } }` | `400` invalid/missing fields, invalid email/name/password; `409` duplicate email; `500` registration failure |
| POST | `/api/auth/login` | No | `{ email, password }` | `200 { success, message, token, user }` | `400` missing/non-string values; `401` generic invalid credentials; `500` failure |
| GET | `/api/auth/me` | Bearer JWT | None | `200 { success, user }`, excluding `passwordHash` | `401` missing/invalid token; `404` user no longer exists; `500` retrieval failure |

### 5.3 Study rooms

All `/api/rooms` routes require Bearer JWT.

| Method | Path | Request | Success | Errors / edge cases |
|---|---|---|---|---|
| POST | `/api/rooms` | No body required | `201 { success, message, room }` | `409` if already in a room; `500` if invite generation fails after three collisions or another DB failure |
| POST | `/api/rooms/join` | `{ inviteCode }` | `200 { success, message, room }` | `400` missing code; `404` invalid code; `409` already member, full room, or room became unavailable in atomic update |
| GET | `/api/rooms/me` | None | `200` with current room or `null` according to route implementation | `500` retrieval failure |

Join normalizes the invite code by trimming and uppercasing it. It first reads the room, then performs a conditional atomic update checking both non-membership and `members.length < 2`; `$addToSet` prevents duplicate addition. A successful join broadcasts `study-room:members-updated` to the room.

### 5.4 Study sessions

All `/api/sessions` routes require Bearer JWT.

| Method | Path | Request/query | Success shape | Errors / edge cases |
|---|---|---|---|---|
| POST | `/api/sessions/start` | No body | `201 { success, message, session }` | `409` if a not-ended session already exists; unique partial index is the final concurrency guard |
| PATCH | `/api/sessions/pause` | No body | `200 { success, message, session }` | `404` no active session; `409` already paused or session state changed concurrently |
| PATCH | `/api/sessions/resume` | No body | `200 { success, message, session }` | `404` no active session; `409` session is already running or state changed concurrently |
| PATCH | `/api/sessions/end` | No body | `200 { success, message, session }` | `404` no active session; `409` if a conditional state update loses a race |
| GET | `/api/sessions/me/active` | None | `200` with active session (or null) | `500` retrieval failure |
| GET | `/api/sessions/me/history` | `page`, `limit` query | `200` with paginated session history and pagination metadata | `400` invalid page/limit; values are validated in route |
| GET | `/api/sessions/me/stats` | None | `200` with aggregate study statistics | `500` calculation/retrieval failure |
| GET | `/api/sessions/me/streak` | `timezone` (default `UTC`), `month` (`YYYY-MM`) | `200 { success, streak: { currentStreak, bestStreak, totalDays }, calendar: { month, today, qualifyingDates }, rules }` | `400` invalid timezone/month; `500` calculation failure |

**Session duration:** elapsed wall-clock time minus all paused intervals. `totalPausedSeconds` stores completed pause intervals; `pausedAt` marks the current pause. The streak endpoint explicitly reports a qualifying session threshold of 2,700 seconds (45 minutes), uses `startedAt` for date attribution, and does not count active sessions.

**Concurrency:** pause/resume/end use conditional updates to ensure the session is in the expected state before changing it. The unique partial index on `{ user: 1 }` for `endedAt: null` prevents two not-ended sessions for one user.

### 5.5 Roadmap

All `/api/roadmap` routes require Bearer JWT.

| Method | Path | Request | Success | Errors / notes |
|---|---|---|---|---|
| GET | `/api/roadmap` | None | `200 { success, count, tasks }` | `500` retrieval failure |
| GET | `/api/roadmap/topics` | None | `200 { success, topics }` | `500` retrieval failure |
| GET | `/api/roadmap/topics/:topic` | URL topic parameter | `200 { success, topic, count, tasks }` | `500` retrieval failure; topic is regex-escaped and matched case-insensitively |
| PATCH | `/api/roadmap/progress/:taskId` | `{ completed: boolean }` | `200 { success, message, progress }` | `400` invalid ObjectId or non-boolean; `404` task absent from current roadmap; `500` update failure |
| GET | `/api/roadmap/progress/me` | None | `200` with current user's roadmap progress | `500` retrieval failure |
| GET | `/api/roadmap/progress/partner` | None | `200` with partner's progress | `404` no room or no partner; `500` retrieval failure |

Progress is upserted on `{ user, task }`. The route emits `roadmap:progress-updated` to the room. When a task transitions from incomplete to complete and the user belongs to a room, it creates a `TASK_COMPLETED` activity and emits `activity:new`.

**Known consistency gap:** progress upsert and activity creation are separate operations. A process failure between them can leave progress saved without an activity. Concurrent completion requests can also race around the pre-read used to decide whether to create activity. Use a transaction where supported and/or a uniquely keyed idempotent activity event.

### 5.6 Chat

| Method | Path | Auth | Query/body | Success | Errors / notes |
|---|---|---|---|---|---|
| GET | `/api/chat/messages` | Bearer JWT | Optional `limit` (default 50, clamped 1–100) | `200 { success, count, messages }`; populated sender display name; oldest-to-newest response order | `404` user has no room; `500` retrieval failure |

Sending a message is a Socket.IO event (`chat:send`), not a REST endpoint. See Section 6.

### 5.7 Dashboard

| Method | Path | Auth | Input | Success | Errors |
|---|---|---|---|---|---|
| GET | `/api/dashboard` | Bearer JWT | None | `200 { success, user, studyRoom, partner, myProgress, partnerProgress, recentCompletedTasks }` | `404` user missing; `500` aggregate retrieval failure |

The dashboard includes user identity, room summary, partner identity when present, total/completed/remaining tasks and percentage for the current user, partner progress when a partner exists, and up to five recent completed tasks.

### 5.8 Status

| Method | Path | Auth | Request | Success | Errors / side effects |
|---|---|---|---|---|---|
| PATCH | `/api/status` | Bearer JWT | `{ currentStatus?, currentTopic? }` | `200 { success, message, status: { currentStatus, currentTopic } }` | `400` if neither supplied, invalid status, or topic not string / >100 chars; `404` user missing; `500` update failure |
| GET | `/api/status/partner` | Bearer JWT | None | `200 { success, partner: { id, displayName, currentStatus, currentTopic } }` | `404` no room or no partner; `500` retrieval failure |

Allowed statuses are exactly `Studying`, `Taking a Break`, and `Offline`. When a status/topic actually changes and the user is in a room, the route persists activity records and emits `status:updated` and `activity:new`.

### 5.9 Activity

| Method | Path | Auth | Query | Success | Errors |
|---|---|---|---|---|---|
| GET | `/api/activity` | Bearer JWT | Optional `limit` (default 20, clamped 1–50) | `200 { success, count, activities }`; populated user and optional task | `404` user has no room; `500` retrieval failure |

### 5.10 Unknown routes and error handling

- Unknown `/api/*` endpoints return `404 { success: false, message: "API endpoint not found" }`.
- Unknown non-API routes are passed to the centralized `backend/middleware/errorHandler.js`.
- Do not assume a uniform validation-error schema beyond the concrete route responses described above; several routes catch errors locally and return their own generic `500` messages.

---

## 6. Real-Time Architecture (Socket.IO)

### 6.1 Connection and room membership

The browser Socket.IO client sends the JWT in the handshake auth object. The server verifies it, derives the user ID from the token, looks up the user's room, and joins the socket to `study-room:<roomId>`. The server stores `roomId` and `userId` in `socket.data`.

The server also sends current running-session state for room members when the socket joins. A client can explicitly request `study-room:join`; the server acknowledges whether room setup completed. The server also calls the join routine automatically on connection.

### 6.2 Event catalog

| Event | Direction | Trigger / purpose | Payload or acknowledgement | Frontend handling |
|---|---|---|---|---|
| `study-room:join` | Client → server | Client requests room initialization (also auto-initialized on connect) | Optional acknowledgement `{ success, message }` | `socket-client.js` emits after connection setup |
| `study-room:ready` | Server → client | Server has joined socket to room | `{ roomId }` | Used by socket client/UI readiness flow |
| `study-room:error` | Server → client | User has no room or room initialization cannot proceed | `{ message }` | Socket client surfaces room/socket error |
| `presence:updated` | Server → client(s) | First socket for a user connects, or last socket disconnects | `{ userId, status: "online" | "offline" }` | `socket-client.js`; partner/room UI reacts via browser events |
| `presence:list` | Server → joining client | Initial online snapshot after joining | Array of online user IDs | `socket-client.js` |
| `status:updated` | Server → room | User changes status or topic through REST | `{ user: { id, displayName }, currentStatus, currentTopic }` | `socket-client.js` dispatches application event |
| `session:status-updated` | Server → room/client | Session start/pause/resume/end, reconnect initialization, or disconnect grace timeout | `{ userId, isStudying }` | `socket-client.js` and session/partner UI |
| `chat:send` | Client → server | User submits a message | `{ content }`; ack `{ success, message, data? }` | `chat.js` emits |
| `chat:new` | Server → room | Message saved and populated | Persisted message with populated sender | `chat.js` renders |
| `activity:new` | Server → room | Status/topic or task-completion activity persisted | Activity document; task/user population varies by producer | `socket-client.js`, activity/partner UI |
| `roadmap:progress-updated` | Server → room | User toggles task completion | `{ userId, taskId, completed }` | `roadmap.js` updates partner-facing state |
| `study-room:members-updated` | Server → room | A member joins through REST | Updated membership information from room route | `room.js` / socket event bridge |

**Important direction detail:** the code shown does not implement client-emitted events for status changes, session lifecycle, or roadmap progress; those mutations use REST endpoints, which then broadcast server-to-client events.

### 6.3 Presence map

`backend/socket.js` maintains:

```js
// Map<roomId, Map<userId, activeSocketCount>>
const roomPresence = new Map();
```

A user is considered online in a room while their active socket count is greater than zero. This supports multiple tabs/devices: disconnecting one tab decrements the count; the user becomes offline only when the final socket disconnects.

**Limitation:** this map is local to one Node process. It is lost on restart and is not shared between multiple application instances.

### 6.4 60-second reconnect grace period

When the final socket for a user disconnects, the server:
1. Emits an offline presence event.
2. Schedules a 60-second timer for that room/user.
3. If the user reconnects and rejoins during the grace period, the pending timer is cancelled.
4. If the timer expires, the server conditionally changes a running session (`endedAt: null`, `pausedAt: null`) to paused at the disconnect timestamp and broadcasts `session:status-updated` with `isStudying: false`.

This reduces accidental session pauses caused by brief connectivity loss.

**Limitation:** timers are process-local and do not survive a process restart. With multiple instances, a reconnect may land on a different instance that cannot cancel the original instance's timer. A distributed presence/lease mechanism is needed before horizontal scaling.

### 6.5 Chat persistence and acknowledgement

The `chat:send` handler:
1. Trims and validates `payload.content` (1–2,000 characters).
2. Confirms the socket has completed room join and belongs to the server-assigned room.
3. Inserts a `Message` document into MongoDB.
4. Reads the saved message populated with sender display name.
5. Broadcasts `chat:new` to all sockets in the room.
6. Calls the sender acknowledgement with `{ success: true, message, data }`.

If validation, room readiness, persistence, or population fails, the acknowledgement returns `{ success: false, message }`. The broadcast occurs only after persistence succeeds.

### 6.6 Socket.IO scaling

The current server uses the default in-process Socket.IO adapter. A multi-instance deployment needs a shared adapter (commonly Redis) and compatible load-balancer behavior. Sticky sessions may be required depending on the Socket.IO transport configuration; validate the selected adapter and Render topology before enabling multiple instances.

---

## 7. Core Feature Workflows (Step-by-Step)

### 7.1 Study session lifecycle

**Start**
1. Authenticated client calls `POST /api/sessions/start`.
2. Route checks for an existing not-ended session.
3. A new `StudySession` is created with `startedAt`, `pausedAt: null`, `endedAt: null`, and zero paused seconds.
4. Session status is broadcast to the room as studying.
5. The partial unique index on `user` where `endedAt: null` prevents concurrent duplicate active sessions.

**Pause**
1. Client calls `PATCH /api/sessions/pause`.
2. Route finds the user's not-ended, currently running session.
3. A conditional update sets `pausedAt`.
4. Session status is broadcast as not studying.
5. Repeated pause or a concurrent state transition is rejected.

**Resume**
1. Client calls `PATCH /api/sessions/resume`.
2. Route requires a not-ended session that is currently paused.
3. It calculates the pause interval from `pausedAt` to now and adds it to `totalPausedSeconds`.
4. It clears `pausedAt`.
5. Session status is broadcast as studying.

**End**
1. Client calls `PATCH /api/sessions/end`.
2. Route requires an existing not-ended session.
3. If currently paused, the open pause interval is accounted for.
4. It records `endedAt` and final `durationSeconds`.
5. Session status is broadcast as not studying.

**Duration formula**

For a completed session:

```text
wallClockSeconds = (endedAt - startedAt) / 1000
studyDurationSeconds = max(0, wallClockSeconds - totalPausedSeconds)
```

When ending a currently paused session, the current open pause interval must be included in paused time before final duration is stored. For a live running session, elapsed duration is calculated from now and accumulated paused time. A paused live session must additionally exclude the interval since `pausedAt`.

**Startup recovery — known deployment risk**

`server.js` calls `recoverInterruptedSessions()` before listening. It runs `updateMany` over every session matching:

```js
{ endedAt: null, pausedAt: null }
```

and sets `pausedAt` to the current time.

This is a blunt recovery strategy. It cannot distinguish sessions interrupted by the previous process from sessions actively being served by another process during a rolling deployment. Starting a replacement instance can therefore pause users' currently running sessions. It is also unsuitable for multi-instance startup.

**Required fix:** track server instance ownership/lease or session heartbeat. Recovery should only affect sessions whose owning instance lease has expired, not all running sessions globally. Define crash semantics carefully so that a session is paused at its last confirmed heartbeat/disconnect time rather than an arbitrary new process startup time.

### 7.2 Study room creation and invite joining

**Creation**
1. Authenticated user calls `POST /api/rooms`.
2. Route checks whether the user already appears in a room.
3. Generates an eight-character uppercase hex invite code.
4. Creates a room with `createdBy` and `members: [userId]`.
5. Retries invite-code duplicate collisions up to three attempts.
6. The unique multikey index on `members` catches a concurrent attempt to place the same user in a different room.

**Joining**
1. Authenticated user posts `{ inviteCode }` to `/api/rooms/join`.
2. Route trims and uppercases the code.
3. Looks up the room; rejects missing/invalid code.
4. Rejects an existing member and a room already containing two members.
5. Executes a conditional atomic update that rechecks room capacity and membership, then `$addToSet`s the user.
6. Broadcasts `study-room:members-updated` to the room.

The initial read is not the concurrency boundary; the conditional atomic update is. A losing concurrent join receives `409`.

**Limitations:** no invitation expiry/revocation flow is implemented, and no invite-code-specific rate limiter is currently mounted.

### 7.3 Striver A2Z roadmap and seeding

The supplied `backend/seed/data/striver-a2z-roadmap.json` contains 474 problem records grouped into 17 topics. The seed script expects exactly 474 records.

Seed command from `StudyMate/`:

```bash
npm run seed:roadmap
```

Dry-run:

```bash
npm run seed:roadmap -- --dry-run
```

The seed script:
- Loads `MONGODB_URI` through `backend/config.js`.
- Checks that the dataset exists and parses as a JSON array.
- Requires exactly 474 records.
- Validates unique positive integer `sourceId` values.
- Requires non-empty title/topic.
- Restricts difficulty to `Easy`, `Medium`, or `Hard`.
- Validates resource URLs as HTTP(S).
- Builds `updateOne` bulk operations filtered by `{ roadmap: "striver-a2z", sourceId }`.
- Uses `upsert: true`, batches writes (batch size 500), and creates model indexes.
- Verifies the resulting count is 474.

The mapping uses `topicName || topic`, preserves `subtopic` and `sectionDescriptor`, and stores LeetCode as legacy `resourceUrl`.

**Progress synchronization**
- Completion is stored per user in `TaskProgress`.
- `GET /progress/me` retrieves the current user's records/progress.
- `GET /progress/partner` retrieves the other room member's progress.
- A successful change emits `roadmap:progress-updated` to the room.
- A transition from incomplete to complete creates a `TASK_COMPLETED` activity and broadcasts it.

The completion flag is not shared between users; partner synchronization is a real-time view of two independent progress records.

### 7.4 Chat and activity persistence

**Chat**
- Messages are MongoDB documents scoped to a room.
- Socket send validates room readiness and content, persists first, then broadcasts.
- `GET /api/chat/messages` returns up to 100 recent messages (default 50), populated with sender display name and reversed to oldest-to-newest for rendering.
- The current endpoint uses a limit, not a cursor; repeated pagination into older messages is not implemented.

**Activity**
- Status and topic changes create activity documents when the user belongs to a room.
- Task completion creates an activity only for a transition detected as incomplete → complete.
- Activity history is retrieved from `/api/activity`, newest first, with populated user and optional task.
- Activity records are persisted before their corresponding real-time event is emitted.

**Consistency limitation:** task progress and task-completion activity are separate writes and are not wrapped in a transaction. See Section 5.5 and Section 11.

---

## 8. Frontend Architecture

### 8.1 Module responsibilities

| Module | Responsibility |
|---|---|
| `api.js` | Shared `fetch` wrapper, Bearer token attachment, JSON response handling |
| `app.js` | Initial application boot and server connectivity indicator |
| `auth.js` | Register/login forms, token lifecycle, current-user initialization, logout, auth generation |
| `socket-client.js` | Socket.IO connect/disconnect, event subscriptions, custom-event bridge |
| `room.js` | Create/join room and render room/invite information |
| `session.js` | Session controls, timer display, session state |
| `chat.js` | Load message history, send and render messages |
| `partner.js` | Partner identity/status and related UI |
| `roadmap.js` | Load topics/tasks, update completion and reflect partner changes |
| `streak.js` | Load streak/calendar data and navigate months |
| `index.html` | UI structure and script/style inclusion |
| `style.css` | Layout, component styles and responsive presentation |

### 8.2 API communication

Feature modules call the shared `window.api` helper rather than constructing independent fetch behavior. The helper reads `sessionStorage` token and attaches `Authorization: Bearer ...` for authenticated requests. API calls use the same origin by default.

### 8.3 Socket event bridge

`socket-client.js` owns the Socket.IO client. It connects with the token in the handshake auth object, subscribes to server events, and dispatches browser `CustomEvent`s so feature modules can react without importing the Socket.IO instance directly.

This keeps feature modules loosely coupled to the transport. The server's Socket.IO event names and the frontend event bridge should be updated together when changing a payload.

### 8.4 Auth generation checks

The auth module increments a global authentication generation when the authentication context changes. Asynchronous feature requests capture:
- the generation at request start,
- the token at request start,
- and in some modules a request ID.

Before applying a response, modules compare these values to current state. This prevents a stale request from a previous user/session from overwriting the current user's UI after logout/login or a newer request.

### 8.5 DOM safety

The implementation uses DOM element creation and `textContent` for dynamic text in key rendering paths rather than interpolating untrusted user content into `innerHTML`. Preserve this convention for display names, chat content, task titles, and activity messages. If rich text is ever introduced, use a vetted sanitizer and a narrow allowlist; do not pass user-controlled strings directly to HTML parsing APIs.

---

## 9. Local Setup, Environment Variables & Deployment Guide

### 9.1 Prerequisites

- Node.js `>=20.19.0` (declared in `package.json`).
- npm compatible with the installed Node.js release.
- MongoDB Atlas or a local MongoDB server.
- Git (recommended).
- A browser with modern JavaScript and WebSocket support.

### 9.2 Environment variables

Create `StudyMate/.env` from `.env.example`, then set real values.

| Variable | Required? | Meaning |
|---|---|---|
| `NODE_ENV` | No | Environment; use `development`, `test`, or `production` as appropriate |
| `PORT` | No | HTTP listen port; defaults to `3000` |
| `MONGODB_URI` | Yes | MongoDB connection string; validated at config load |
| `TEST_MONGODB_URI` | Test-only | Dedicated test database URI read by integration test file; not consumed by `backend/config.js` |
| `JWT_SECRET` | Yes | JWT signing secret; config requires at least 32 characters |
| `JWT_EXPIRES_IN` | No | JWT expiry string; defaults to `7d` |
| `CLIENT_URL` | No | Optional frontend origin; used by Socket.IO CORS when frontend is hosted on a different origin |

Generate a strong secret:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Example `.env` shape (use your own secret; do not copy the placeholder):

```env
NODE_ENV=development
PORT=3000
MONGODB_URI=mongodb://127.0.0.1:27017/studymate
TEST_MONGODB_URI=mongodb://127.0.0.1:27017/studymate_test
JWT_SECRET=replace_with_a_new_random_secret_of_at_least_32_characters
JWT_EXPIRES_IN=7d
# CLIENT_URL=https://your-frontend.example
```

**Important source-code discrepancy:** `.env.example` currently includes a concrete-looking JWT value. Replace it with a clearly non-secret placeholder in the repository. Never use a checked-in example secret in staging or production. If it was ever used for a real deployment, rotate the key and invalidate old tokens by deploying the new secret.

`TEST_MONGODB_URI` is not part of `config.js`; the test file reads it directly and defaults to `studymate_test`. The test file refuses to run unless the database name contains `test` delimited by start/end, underscore, or hyphen. Keep it separate from development and production databases.

### 9.3 Install and run locally

From the application root:

```bash
cd temp
npm install
```

Run the roadmap seed (after setting `MONGODB_URI`):

```bash
npm run seed:roadmap
```

Validate the dataset without writing to MongoDB:

```bash
npm run seed:roadmap -- --dry-run
```

Start in development mode:

```bash
npm run dev
```

Start without nodemon:

```bash
npm start
```

Open:

```text
http://localhost:3000
```

The Express app serves the `frontend/` directory as static assets. The server connects to MongoDB before listening.

### 9.4 Run tests

Set `TEST_MONGODB_URI` to a dedicated test database, then:

```bash
npm test
```

The test file sets `NODE_ENV=test`, `MONGODB_URI=TEST_MONGODB_URI`, a test JWT secret, and a one-hour token expiry before importing the app. It drops the selected test database during setup. **Never point `TEST_MONGODB_URI` at a production or valuable database.**

### 9.5 Render deployment

If the repository has `StudyMate/` at its top level:

| Render setting | Value |
|---|---|
| Service type | Web Service |
| Root Directory | `temp` |
| Runtime | Node |
| Build Command | `npm install` |
| Start Command | `npm start` |
| Health Check Path | `/api/health` |

Set production environment variables in Render's service settings:

```env
NODE_ENV=production
MONGODB_URI=<MongoDB Atlas connection string>
JWT_SECRET=<new random secret, at least 32 characters>
JWT_EXPIRES_IN=7d
```

Render supplies `PORT`; the app reads it and falls back to 3000 locally. `CLIENT_URL` is only needed for a separately hosted frontend origin and is validated as an HTTP(S) origin. For the bundled frontend served by Express, leave it unset.

For MongoDB Atlas:
- Create a database user with only the privileges the application needs.
- Configure Network Access to permit the Render outbound addresses applicable to the service/plan, or use the provider's documented network strategy. Avoid unrestricted `0.0.0.0/0` except as a temporary diagnostic measure.
- Keep the connection string and credentials in Render environment variables, never in source control.
- Confirm `/api/health` reports database `connected` after deployment.

**Deployment risk:** startup recovery currently pauses all running sessions (Section 7.1). A rolling deploy or second instance can therefore interrupt active users. Fix recovery before production rollout with active sessions.

---

## 10. Testing Strategy & Known Gaps

### 10.1 Existing integration coverage

`backend/tests/integration.test.js` uses:
- Node's built-in `node:test`,
- Node's strict assertion module,
- Supertest,
- Mongoose,
- a dedicated MongoDB test database.

The current test suite covers:
- `GET /api/health` and connected DB status.
- User registration and persistence.
- Email normalization.
- Password hash is not stored as plaintext.
- Successful login.
- Token use against `/api/auth/me`.
- Incorrect-password rejection.
- Protected route rejection when JWT is missing.
- Protected route rejection when JWT is invalid.
- A second user registration.
- Room creation and invite-code joining (including room membership checks in the remaining test cases).

The setup drops the dedicated test database and initializes `User` and `StudyRoom` indexes. It does not run the full server listener or initialize Socket.IO; it tests the Express app with Supertest.

### 10.2 Untested or insufficiently tested areas

The supplied suite does not provide dedicated coverage for:

| Area | Gap |
|---|---|
| Session lifecycle | Start/pause/resume/end, invalid transitions, duration math |
| Session concurrency | Simultaneous starts, pause/resume races, unique partial index behavior |
| Startup recovery | Crash/restart semantics and rolling deployment behavior |
| Presence | Multiple tabs, online/offline counts, reconnect grace period |
| Socket authentication | Missing, malformed, expired token handshake |
| Socket room authorization | User cannot join another user's room |
| Chat | Persistence, acknowledgement, message validation, room isolation |
| Roadmap | Seed idempotency, topic retrieval, completion toggling |
| Partner progress | Cross-user isolation and synchronization |
| Activity | Correct creation and duplicate prevention |
| Streaks | Time zones, month boundaries, daylight-saving transitions |
| Frontend | DOM rendering, auth generation, stale request behavior, UI interactions |

### 10.3 Recommended test roadmap

1. **Session unit/integration tests:** test duration calculation with running, paused, resumed, and end-while-paused cases.
2. **Session concurrency tests:** race two start requests; race pause/resume/end transitions; assert one valid final state.
3. **Recovery tests:** simulate stale owner leases and active owner leases once ownership is implemented.
4. **Socket integration tests:** use Socket.IO client test connections with valid/invalid JWTs and two users in one room.
5. **Presence tests:** multiple sockets per user, final disconnect, reconnect before 60 seconds, and expiry after 60 seconds.
6. **Chat tests:** verify persistence-before-broadcast, ack success/failure, invalid payload rejection, and room scoping.
7. **Roadmap tests:** seed twice and verify stable count/no duplicates; test completion true/false and partner visibility.
8. **Activity consistency tests:** simulate concurrent completion and failure between progress/activity operations.
9. **Streak tests:** explicit time zones, month transitions, 45-minute boundary, and `startedAt` attribution.
10. **Frontend tests:** add DOM-level tests for auth/session/roadmap/chat flows; add end-to-end tests for two independent browser contexts.

Use an isolated database for all integration tests. Tests that exercise sockets should create and close a dedicated HTTP/Socket.IO server and clean up sockets, timers, and DB connections.

---

## 11. Scaling, Known Limitations & Upgrade Roadmap

### 11.1 Single-instance baseline

The current application is suitable for a small single-instance deployment where:
- one Node process owns the HTTP server,
- one process owns Socket.IO connections,
- process memory is authoritative for live presence and reconnect timers,
- MongoDB stores durable application records.

Do not assume that increasing the number of web instances is safe without the changes below.

### 11.2 Make session recovery instance-aware

**Current behavior:** every server startup pauses every session with `endedAt: null` and `pausedAt: null`.

**Failure mode:** during rolling deployment, a new process can pause sessions still being served by the old process. Multiple instances can also repeatedly affect each other's sessions.

**Target design:**
- Assign each server process a unique `instanceId`.
- Persist an owner/lease identifier for a live session or a separate session-runtime/lease record.
- Refresh a heartbeat/lease periodically while the owning instance is healthy and responsible for the session.
- Recover only sessions whose lease has expired beyond a safety window.
- Use conditional atomic updates that include the expected owner/lease version to avoid two recovery workers claiming the same session.
- Record the effective pause timestamp from the last valid heartbeat or lease expiry policy.
- Make recovery idempotent and observable through structured logs/metrics.

A heartbeat should not blindly extend sessions that are intentionally paused. Define the lifecycle semantics explicitly.

### 11.3 Redis for presence, timers, and Socket.IO

Replace the process-local `roomPresence` map with shared presence state, for example Redis keys or hashes keyed by room/user and socket identity. Use TTL/leases so crashed clients/processes eventually expire. Avoid a single simple counter without per-socket identity: duplicate disconnects and process crashes can corrupt counts.

Install and configure a Redis Socket.IO adapter so room broadcasts reach sockets connected to every instance. Decide and test sticky-session requirements for the chosen transport/load balancer. Move reconnect pause scheduling to a distributed job/lease mechanism rather than `setTimeout` in one process.

### 11.4 Atomic/idempotent task completion and activity

Current flow:
1. Read existing `TaskProgress`.
2. Upsert progress.
3. If prior state appeared incomplete and new state is complete, create `Activity`.
4. Broadcast progress/activity events.

This is not atomic. Two concurrent requests can both observe incomplete state and create duplicate activity, or a crash can occur between progress and activity writes.

Recommended design:
- Use a MongoDB transaction when the deployment uses a replica set/sharded cluster that supports transactions.
- Use a conditional state transition (`completed: false` → `true`) as the event trigger, rather than relying on a separate pre-read.
- Add an idempotency key or unique event key to activity records, such as `(room, user, task, eventType, completionTransitionId)`.
- Emit Socket.IO events only after the database transaction commits.
- Ensure toggling completion back to false and later true has an explicit event policy.

### 11.5 Additional security and reliability upgrades

| Current limitation | Recommended change |
|---|---|
| No dedicated invite-code limiter | Rate-limit `/api/rooms/join`; consider per-IP and per-account controls |
| Password has minimum but no maximum | Add a maximum length and reject oversized values before bcrypt |
| Chat history is limit-only | Add cursor pagination using `(createdAt, _id)` to avoid skips/duplicates |
| In-memory presence | Redis/shared presence leases |
| In-process Socket.IO adapter | Redis adapter for cross-instance broadcasts |
| Startup recovery is global | Instance ownership/heartbeat-aware recovery |
| Progress/activity writes separate | Transaction + idempotent event |
| No server-side token revocation | Consider token version, refresh-token/session collection, or short-lived access tokens |
| Basic logging | Structured logs with request IDs, user IDs (non-sensitive), event IDs, and redaction |
| No explicit metrics | Add request latency/error metrics, DB pool metrics, active sockets, presence counts, session recovery counts |

### 11.6 Incremental backend layering

The current route modules contain request parsing, validation, database access, business logic, and response serialization together. This is manageable at the current size but makes complex workflows harder to unit-test.

Refactor incrementally, not as a rewrite:

```text
backend/
  controllers/       # HTTP request/response translation
  services/          # business rules and multi-model workflows
  repositories/      # reusable persistence/query operations
  validators/        # request schema validation
  middleware/        # auth, errors, rate limits
  models/            # Mongoose schemas
  routes/            # URL-to-controller mapping
  sockets/           # event handlers delegating to services
```

Keep business rules in services so REST and Socket.IO can call the same operation. For example, `completeRoadmapTask(userId, taskId, completed)` should own the persistence/idempotency behavior; the REST controller and socket broadcaster should not independently reimplement it.

### 11.7 Frontend state evolution

The current frontend uses feature modules, shared `window.api`, a socket event bridge, and auth-generation checks. Preserve these useful boundaries.

As complexity increases:
- Define a small canonical application state for authenticated user, room, partner, session, and roadmap progress.
- Make REST responses and socket events update that state through a consistent reducer/event layer.
- Keep DOM rendering separate from network calls and state transitions.
- Add tests around stale-request cancellation and user switching.
- Consider a framework or TypeScript only when the UI complexity justifies the build/runtime cost; neither is required to fix the current reliability risks.

### 11.8 Suggested upgrade sequence

| Priority | Change | Why / exit condition |
|---|---|---|
| P0 | Replace example JWT secret; rotate if exposed | No reusable signing secret in repository |
| P0 | Fix instance-unaware session recovery | Rolling deploy cannot pause another live instance's sessions |
| P1 | Add session lifecycle/concurrency tests | Core timer behavior is regression-tested |
| P1 | Make roadmap completion/activity idempotent | No duplicate completion activities; writes recover consistently |
| P1 | Add invite join rate limit and password maximum | Reduce brute-force/resource-abuse surface |
| P1 | Add socket/presence integration tests | Reconnect and multi-tab semantics are verified |
| P2 | Add cursor pagination for chat | Stable retrieval under concurrent message insertion |
| P2 | Add structured logging/metrics | Production failures can be diagnosed |
| P2 | Introduce shared service layer | REST and sockets share business logic |
| P3 | Redis presence + Socket.IO adapter | Multi-instance broadcasts/presence work |
| P3 | Distributed leases/jobs for reconnect and recovery | Timers survive process changes |
| P3 | Frontend state architecture and tests | Feature interactions remain predictable as UI grows |

---

## Appendix A — Operational checklist

### Before local development
- [ ] Node.js version satisfies `>=20.19.0`.
- [ ] `.env` exists and contains `MONGODB_URI` and a fresh `JWT_SECRET`.
- [ ] MongoDB is reachable.
- [ ] Dependencies installed with `npm install`.
- [ ] Roadmap seed dry-run passes.

### Before staging
- [ ] Dedicated staging MongoDB database configured.
- [ ] Roadmap seeded and count verified at 474.
- [ ] Render Root Directory is `temp` if repository layout is unchanged.
- [ ] `/api/health` returns HTTP 200 and database `connected`.
- [ ] Registration/login work from two independent browsers.
- [ ] Room creation and invite joining enforce the two-member cap.
- [ ] Session start/pause/resume/end and duration are verified.
- [ ] Chat persists after reload.
- [ ] Roadmap changes appear for partner.
- [ ] Logs contain no JWTs, passwords, or database credentials.

### Before production
- [ ] Replace the checked-in `.env.example` secret with a placeholder.
- [ ] Fix session recovery before rolling deployments.
- [ ] Test backup/restore and database access controls.
- [ ] Confirm rate limits and request-size limits.
- [ ] Run the expanded integration/socket suite.
- [ ] Keep deployment at one instance until shared presence/adapter/lease behavior is implemented and tested.
- [ ] Verify graceful shutdown and recovery behavior under a controlled restart.

---

## Appendix B — Source files to read first

For a new developer, the recommended reading order is:

1. `package.json` — scripts, dependencies, Node requirement.
2. `backend/config.js` and `backend/database.js` — runtime configuration and DB connection.
3. `backend/server.js` and `backend/app.js` — process lifecycle, middleware, routes, static hosting.
4. `backend/models/*.js` — persistence schema and invariants.
5. `backend/middleware/auth.js` and `backend/routes/auth.js` — identity/authentication.
6. `backend/routes/rooms.js` and `backend/socket.js` — room membership and real-time coordination.
7. `backend/routes/sessions.js` — session state machine and duration calculations.
8. `backend/routes/roadmap.js` and `backend/seed/roadmapTasks.js` — roadmap data/progress.
9. `frontend/api.js`, `frontend/socket-client.js`, and `frontend/auth.js` — browser transport/auth lifecycle.
10. Feature modules (`session.js`, `room.js`, `roadmap.js`, `chat.js`, `partner.js`, `streak.js`) — user-facing workflows.
11. `backend/tests/integration.test.js` — current executable test expectations.
