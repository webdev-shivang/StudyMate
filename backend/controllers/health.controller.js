import mongoose from "mongoose";

/** Sends a "not ready" response with the given database state. */
function sendNotReady(res, database) {
    return res.status(503).json({
        success: false,
        message: "StudyMate is not ready",
        checks: {
            database
        },
        timestamp: new Date().toISOString()
    });
}

/** GET /api/health - reports whether MongoDB is connected and responding. */
export async function getHealth(req, res) {
    const databaseConnected =
        mongoose.connection.readyState === 1;

    if (
        !databaseConnected ||
        !mongoose.connection.db
    ) {
        return sendNotReady(res, "disconnected");
    }

    try {
        // Confirm that MongoDB is responding,
        // not merely that Mongoose reports a connection.
        await mongoose.connection.db.admin().ping();

        return res.status(200).json({
            success: true,
            message: "StudyMate is ready",
            checks: {
                database: "connected"
            },
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error(
            "Health check database ping failed:",
            error.message
        );

        return sendNotReady(res, "unavailable");
    }
}
