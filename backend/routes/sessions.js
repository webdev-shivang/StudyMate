
const express = require("express");

const StudySession = require("../models/StudySession");
const authenticateToken = require("../middleware/auth");

const router = express.Router();

router.use(authenticateToken);

// POST /api/sessions/start
// Start a private study session.
router.post("/start", async (req, res) => {
    try {
        // Check whether the user already has an active session.
        const existingSession = await StudySession.findOne({
            user: req.userId,
            endedAt: null
        });

        if (existingSession) {
            return res.status(409).json({
                success: false,
                message: "You already have an active study session",
                session: {
                    id: existingSession._id,
                    startedAt: existingSession.startedAt
                }
            });
        }

        // Create a new session.
        const session = await StudySession.create({
            user: req.userId,
            startedAt: new Date()
        });

        return res.status(201).json({
            success: true,
            message: "Study session started successfully",
            session: {
                id: session._id,
                startedAt: session.startedAt
            }
        });

    } catch (error) {
        // Handle concurrent requests protected by the unique index.
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "You already have an active study session"
            });
        }

        console.error("Start study session error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to start study session"
        });
    }
});

// PATCH /api/sessions/end
// End the authenticated user's active study session.
router.patch("/end", async (req, res) => {
    try {
        const activeSession = await StudySession.findOne({
            user: req.userId,
            endedAt: null
        });

        if (!activeSession) {
            return res.status(404).json({
                success: false,
                message: "No active study session found"
            });
        }

        const endedAt = new Date();

        const durationSeconds = Math.max(
            0,
            Math.floor(
                (endedAt.getTime() - activeSession.startedAt.getTime()) / 1000
            )
        );

        // Atomically end the session only if it is still active.
        const session = await StudySession.findOneAndUpdate(
            {
                _id: activeSession._id,
                user: req.userId,
                endedAt: null
            },
            {
                $set: {
                    endedAt,
                    durationSeconds
                }
            },
            {
                returnDocument: "after",
                runValidators: true
            }
        );

        if (!session) {
            return res.status(409).json({
                success: false,
                message: "Study session has already ended"
            });
        }

        return res.status(200).json({
            success: true,
            message: "Study session ended successfully",
            session: {
                id: session._id,
                startedAt: session.startedAt,
                endedAt: session.endedAt,
                durationSeconds: session.durationSeconds
            }
        });

    } catch (error) {
        console.error("End study session error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to end study session"
        });
    }
});

module.exports = router;
