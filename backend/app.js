import path from "node:path";
import express from "express";

import { securityHeaders } from "./config/security.js";
import { authLimiter, inviteJoinLimiter } from "./config/rateLimiters.js";
import apiRouter from "./routes/index.js";
import errorHandler from "./middleware/errorHandler.js";
import { apiNotFound, routeNotFound } from "./middleware/notFound.js";
import { getDirname } from "./utils/paths.js";

const __dirname = getDirname(import.meta.url);

const app = express();

app.use(securityHeaders);
app.use(express.json({ limit: "20kb" }));

// Rate limits must run before the routers.
app.use("/api/auth/login", authLimiter);
app.use("/api/auth/register", authLimiter);

// Limit invite-code guessing before authentication and room handlers.
app.use("/api/rooms/join", inviteJoinLimiter);

app.use("/api", apiRouter);
app.use("/api", apiNotFound);

// Vanilla JavaScript frontend.
app.use(express.static(
    path.join(__dirname, "../frontend")
));

app.use(routeNotFound);
app.use(errorHandler);

export default app;
