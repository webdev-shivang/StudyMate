
const express = require("express");
const path = require("path");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");

const { NODE_ENV } = require("./config");

const healthRoutes = require("./routes/health");
const authRoutes = require("./routes/auth");
const roomRoutes = require("./routes/rooms");
const roadmapRoutes = require("./routes/roadmap");
const dashboardRoutes = require("./routes/dashboard");
const statusRoutes = require("./routes/status");
const activityRoutes = require("./routes/activity");
const chatRoutes = require("./routes/chat");
const sessionRoutes = require("./routes/sessions");

const errorHandler = require("./middleware/errorHandler");

const app = express();

// Security headers.
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            baseUri: ["'self'"],
            connectSrc: ["'self'", "ws:", "wss:"],
            fontSrc: ["'self'", "data:"],
            formAction: ["'self'"],
            frameAncestors: ["'none'"],
            imgSrc: ["'self'", "data:"],
            objectSrc: ["'none'"],
            scriptSrc: ["'self'"],
            scriptSrcAttr: ["'none'"],
            styleSrc: ["'self'", "'unsafe-inline'"],
            upgradeInsecureRequests:
                NODE_ENV === "production" ? [] : null
        }
    }
}));

app.use(express.json({ limit: "20kb" }));

// Authentication rate limiting.
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        success: false,
        message:
            "Too many authentication attempts. Please try again later."
    }
});

app.use("/api/auth/login", authLimiter);
app.use("/api/auth/register", authLimiter);

// Limit invite-code guessing attempts before authentication and room handlers.
const inviteJoinLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: "draft-8",
    legacyHeaders: false
});

app.use("/api/rooms/join", inviteJoinLimiter);

// Existing API routes.
app.use("/api", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/rooms", roomRoutes);
app.use("/api/roadmap", roadmapRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/status", statusRoutes);
app.use("/api/activity", activityRoutes);
app.use("/api/chat", chatRoutes);
app.use("/api/sessions", sessionRoutes);

// Unknown API endpoints.
app.use("/api", (req, res) => {
    res.status(404).json({
        success: false,
        message: "API endpoint not found"
    });
});

// Existing vanilla JavaScript frontend.
app.use(express.static(
    path.join(__dirname, "../frontend")
));

// Unknown non-API routes.
app.use((req, res, next) => {
    const error = new Error("Route not found");
    error.status = 404;
    next(error);
});

// Centralized error handler.
app.use(errorHandler);

module.exports = app;
