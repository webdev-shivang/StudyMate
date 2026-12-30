import http from "node:http";
import mongoose from "mongoose";

import connectDB from "./config/database.js";
import app from "./app.js";
import initializeSocket from "./sockets/index.js";
import { PORT, NODE_ENV } from "./config/env.js";

const SHUTDOWN_TIMEOUT_MS = 15000;

const httpServer = http.createServer(app);

// Reverse proxy configuration for production hosting.
if (NODE_ENV === "production") {
    app.set("trust proxy", 1);
}

const io = initializeSocket(httpServer);

// Make Socket.IO accessible to Express routes.
app.set("io", io);

/** Placeholder: session recovery after a restart is intentionally disabled. */
async function recoverInterruptedSessions() {
    console.warn(
        "Session recovery is disabled: instance-aware recovery must be implemented before re-enabling it; a global update could pause sessions owned by other instances."
    );
}

let isShuttingDown = false;

/**
 * Closes Socket.IO, the HTTP server and MongoDB, then exits.
 * Forces an exit if this takes too long.
 *
 * @param {string} signal Signal that triggered the shutdown.
 */
function shutdown(signal) {
    if (isShuttingDown) return;

    isShuttingDown = true;

    console.log(
        `${signal} received. Gracefully shutting down StudyMate...`
    );

    const forceShutdownTimer = setTimeout(() => {
        console.error(
            "Graceful shutdown timed out. Forcing process exit."
        );

        process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);

    forceShutdownTimer.unref();

    // Close Socket.IO connections and the attached HTTP server.
    io.close(async (closeError) => {
        try {
            if (closeError) {
                console.error(
                    "Socket.IO shutdown error:",
                    closeError
                );
            }

            // Close MongoDB connection after the server stops.
            await mongoose.disconnect();

            clearTimeout(forceShutdownTimer);

            console.log("StudyMate shutdown complete.");

            process.exit(closeError ? 1 : 0);
        } catch (error) {
            console.error(
                "Error during database shutdown:",
                error
            );

            process.exit(1);
        }
    });
}

process.on("SIGTERM", () => {
    shutdown("SIGTERM");
});

process.on("SIGINT", () => {
    shutdown("SIGINT");
});

/** Connects to MongoDB, then starts listening. */
async function startServer() {
    try {
        await connectDB();

        await recoverInterruptedSessions();

        httpServer.listen(PORT, () => {
            console.log(
                `StudyMate server running on port ${PORT}`
            );
        });
    } catch (error) {
        console.error(
            "Failed to start StudyMate:",
            error
        );

        process.exit(1);
    }
}

startServer();
