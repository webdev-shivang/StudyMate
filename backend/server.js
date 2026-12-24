const connectDB = require("./database");
const http = require("http");
const mongoose = require("mongoose");

const app = require("./app");
const initializeSocket = require("./socket");
const { PORT, NODE_ENV } = require("./config");


const httpServer = http.createServer(app);

// Reverse proxy configuration for production hosting.
if (NODE_ENV === "production") {
    app.set("trust proxy", 1);
}

// Initialize Socket.IO.
const io = initializeSocket(httpServer);

// Make Socket.IO accessible to Express routes.
app.set("io", io);

// Recover sessions interrupted by server shutdown.
async function recoverInterruptedSessions() {
    console.warn(
        "Session recovery is disabled: instance-aware recovery must be implemented before re-enabling it; a global update could pause sessions owned by other instances."
    );
}


// Graceful shutdown management.
let isShuttingDown = false;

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
    }, 15000);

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

// Register operating-system shutdown handlers.
process.on("SIGTERM", () => {
    shutdown("SIGTERM");
});

process.on("SIGINT", () => {
    shutdown("SIGINT");
});

// Start application.
async function startServer() {
    try {
        // Establish MongoDB connection first.
        await connectDB();

        // Recover interrupted sessions.
        await recoverInterruptedSessions();

        // Start HTTP and Socket.IO server.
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