
const connectDB = require("./database");
const express = require("express");
const http = require("http");
const initializeSocket = require("./socket");
const path = require("path");

const { PORT } = require("./config");

const healthRoutes = require("./routes/health");
const authRoutes = require("./routes/auth");
const roomRoutes = require("./routes/rooms");
const roadmapRoutes = require("./routes/roadmap");
const dashboardRoutes = require("./routes/dashboard");
const statusRoutes = require("./routes/status");
const activityRoutes = require("./routes/activity");
const chatRoutes = require("./routes/chat");
const sessionRoutes = require("./routes/sessions");
const StudySession = require("./models/StudySession");

const app = express();
const httpServer = http.createServer(app);

// Middleware
app.use(express.json());

// API routes
app.use("/api", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/rooms", roomRoutes);
app.use("/api/roadmap", roadmapRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/status", statusRoutes);
app.use("/api/activity", activityRoutes);
app.use("/api/chat", chatRoutes);
app.use("/api/sessions", sessionRoutes);

// Initialize Socket.IO
const io = initializeSocket(httpServer);

// Make Socket.IO accessible inside Express routes.
app.set("io", io);

// Handle unknown API endpoints.
app.use("/api", (req, res) => {
    res.status(404).json({
        success: false,
        message: "API endpoint not found"
    });
});

// Serve frontend.
app.use(express.static(
    path.join(__dirname, "../frontend")
));

async function recoverInterruptedSessions() {
    try {
        const pausedAt = new Date();

        const result = await StudySession.updateMany(
            {
                endedAt: null,
                pausedAt: null
            },
            {
                $set: {
                    pausedAt
                }
            }
        );

        console.log(
            `Session recovery completed: ${result.modifiedCount} interrupted session(s) paused.`
        );

    } catch (error) {
        console.error("Session recovery failed:", error);
        throw error;
    }
}

// Start server.
async function startServer() {
    try {
        await connectDB();

        await recoverInterruptedSessions();

        httpServer.listen(PORT, () => {
            console.log(`StudyMate server running on port ${PORT}`);
        });

    } catch (error) {
        console.error("Failed to start StudyMate:", error.message);
        process.exit(1);
    }
}

startServer();
