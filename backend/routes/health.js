
const express = require("express");
const mongoose = require("mongoose");

const router = express.Router();

router.get("/health", async (req, res) => {
    const databaseConnected =
        mongoose.connection.readyState === 1;

    if (
        !databaseConnected ||
        !mongoose.connection.db
    ) {
        return res.status(503).json({
            success: false,
            message: "StudyMate is not ready",
            checks: {
                database: "disconnected"
            },
            timestamp: new Date().toISOString()
        });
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

        return res.status(503).json({
            success: false,
            message: "StudyMate is not ready",
            checks: {
                database: "unavailable"
            },
            timestamp: new Date().toISOString()
        });
    }
});

module.exports = router;
