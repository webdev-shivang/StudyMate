# StudyMate

A study-buddy web app for two people. Partners share a study room, chat in real time, time their study sessions, keep streaks and work through the Striver A2Z DSA roadmap (474 problems) together.

## Tech stack

| Layer | Technology |
| --- | --- |
| Runtime | Node.js 20.19 or newer, ES Modules |
| Server | Express 5, Socket.IO 4 |
| Database | MongoDB with Mongoose 9 |
| Security | JWT, bcrypt, Helmet (CSP), express-rate-limit |
| Frontend | HTML, CSS and native browser ES modules (no build step) |
| Tests | `node:test` and Supertest |

## Setup

1. Install dependencies: `npm ci`
2. Copy `.env.example` to `.env` and fill it in.
3. Load the roadmap: `npm run seed:roadmap`
4. Start the app: `npm start` (or `npm run dev` to restart on changes)
5. Open `http://localhost:3000`

### Environment variables

| Name | Required | Default | Purpose |
| --- | --- | --- | --- |
| `MONGODB_URI` | Yes | | MongoDB connection string |
| `JWT_SECRET` | Yes | | At least 32 random characters |
| `JWT_EXPIRES_IN` | No | `7d` | Login lifetime |
| `PORT` | No | `3000` | HTTP port |
| `NODE_ENV` | No | `development` | `production` trusts one proxy, upgrades insecure requests and hides error details |
| `CLIENT_URL` | No | | Extra origin allowed by **Socket.IO only**, not the REST API |

Generate a secret with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.

### Scripts

| Command | What it does |
| --- | --- |
| `npm start` | Run the server |
| `npm run dev` | Run with nodemon |
| `npm run seed:roadmap` | Validate and upsert the roadmap; safe to repeat |
| `node backend/seed/roadmapTasks.js --dry-run` | Validate the dataset without writing (the environment variables are still required) |
| `npm test` | Integration tests for health, authentication and rooms |

`npm test` needs a running MongoDB. It uses a temporary database named `studymate_test_…` and drops it afterwards.

## Folder structure

```
backend/
  server.js        Startup and graceful shutdown
  app.js           Express middleware order, API, static files
  config/          Environment, database, security headers, rate limiters
  middleware/      Authentication, error handler, 404s
  models/          Mongoose schemas
  routes/          URL to controller mapping
  controllers/     Request validation and responses
  services/        Database and business logic shared by HTTP and sockets
  sockets/         Socket.IO auth, chat, rooms, presence, auto-pause
  utils/           Dates, percentages, channel names, __dirname
  seed/            Roadmap dataset, validator and loader
  tests/           Integration tests
frontend/
  index.html  style.css
  js/main.js       Entry point; initialization order matters
  js/core/         API client, socket client, shared state, DOM helpers
  js/features/     auth, room, partner, chat, streak, health, session/, roadmap/
documentation/     Original project documents (they describe the old file layout)
```

## Features

### Accounts
Register with a display name (2–50 characters), email and password (8–72 UTF-8 bytes). Passwords are hashed with bcrypt. The token is kept in `sessionStorage`, so each tab has its own login and a refresh restores it. Logging out pauses a running study session first; if that fails, you stay logged in and see an error.

### Study rooms
Create a room to get an 8-character invite code, or join with a partner's code. A room holds two people and each user can belong to one room. The code can be copied or shared.

### Partner panel
Shows whether your partner is online, their study status and topic, and whether a session is running. Updates arrive live.

### Study sessions
Start, pause, resume and end a timed session; you can have one unfinished session. Paused time is not counted. The card shows totals, the average and your five latest sessions. If all your tabs disconnect for more than 60 seconds, a running session is paused as of the moment you disconnected.

### Streaks
A session longer than 45 minutes marks the day it **started**, in your browser's timezone. The current streak stays alive if the latest such day is today or yesterday. A monthly calendar shows your study days.

### DSA roadmap
Browse topics, search by title, filter by difficulty and completion, and open LeetCode or YouTube links. Ticking a problem saves your progress, updates both progress bars and tells your partner. The first completion also records an activity.

### Chat
Messages of 1–2000 characters between room members, with history (50 by default) and at most 20 messages per minute per user.

### Status, activity and dashboard
These are also available through the API: set a status (`Studying`, `Taking a Break`, `Offline`) and topic, read recent room activity, and get a combined dashboard. The current interface has no controls for setting status and no activity feed.

### Server indicator and accessibility
The page shows whether the server and database are reachable. Live regions announce changes to screen readers.

## REST API

All routes are under `/api`. Everything except health, register and login needs `Authorization: Bearer <token>`.

| Method and path | Description |
| --- | --- |
| `GET /health` | Readiness, including a database ping |
| `POST /auth/register`, `POST /auth/login` | Returns `token` and `user` |
| `GET /auth/me` | Current user |
| `POST /rooms` | Create a room |
| `POST /rooms/join` | Join with `{ inviteCode }` |
| `GET /rooms/me` | Your room, or `null` |
| `GET /roadmap`, `GET /roadmap/topics`, `GET /roadmap/topics/:topic` | Problems and topics |
| `PATCH /roadmap/progress/:taskId` | `{ completed: boolean }` |
| `GET /roadmap/progress/me`, `GET /roadmap/progress/partner` | Progress and summary |
| `POST /sessions/start` | Start |
| `PATCH /sessions/pause`, `/sessions/resume`, `/sessions/end` | Control the session |
| `GET /sessions/me/active` | Unfinished session |
| `GET /sessions/me/history?page=1&limit=10` | Completed sessions (limit up to 50) |
| `GET /sessions/me/stats` | Totals |
| `GET /sessions/me/streak?timezone=Asia/Kolkata&month=YYYY-MM` | Streaks and calendar |
| `PATCH /status` | `{ currentStatus?, currentTopic? }` (topic up to 100 characters) |
| `GET /status/partner` | Partner's status |
| `GET /activity?limit=20` | Room activity (limit up to 50) |
| `GET /chat/messages?limit=50` | Chat history (limit up to 100) |
| `GET /dashboard` | User, room, partner and progress |

Limits: login and register share 10 requests per 15 minutes; joining a room allows 5 per 15 minutes; JSON bodies are capped at 20 KB.

## Socket.IO events

Connect with `io({ auth: { token } })`. Payloads are capped at 16 KB.

| Client sends | Data | Reply |
| --- | --- | --- |
| `study-room:join` | none | acknowledgement |
| `chat:send` | `{ content }` | acknowledgement |

| Server sends | Meaning |
| --- | --- |
| `study-room:ready`, `study-room:error` | Join result |
| `study-room:members-updated` | Someone joined the room |
| `presence:list`, `presence:updated` | Who is online |
| `session:status-updated` | Someone started or stopped studying |
| `status:updated` | Status or topic changed |
| `roadmap:progress-updated` | A problem was ticked or unticked |
| `activity:new` | New activity |
| `chat:new` | New message |

## Known limitations

- Presence, pause timers and rate limits are held in memory, so run a single server instance.
- Pending automatic pauses are lost on restart; session recovery is deliberately disabled.
- `activity:new` from a status change does not include the user's name.
- Sessions, roadmap, chat and sockets have no automated tests.
- A frontend hosted on another origin needs a reverse proxy, because the REST API has no CORS support.
