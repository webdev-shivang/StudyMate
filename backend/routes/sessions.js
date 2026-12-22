
const express = require("express");
const mongoose = require("mongoose");

const StudySession = require("../models/StudySession");
const StudyRoom = require("../models/StudyRoom");
const authenticateToken = require("../middleware/auth");

const router = express.Router();

router.use(authenticateToken);

async function broadcastSessionStatus(req, isStudying) {
    const room = await StudyRoom.findOne({
        members: req.userId
    });

    if (!room) return;

    const io = req.app.get("io");

    if (!io) return;

    io.to(`study-room:${room._id}`).emit(
        "session:status-updated",
        {
            userId: String(req.userId),
            isStudying
        }
    );
}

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

        await broadcastSessionStatus(req, true);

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

        await broadcastSessionStatus(req, false);
        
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


// GET /api/sessions/me/active
// Retrieve the authenticated user's active session.
router.get("/me/active", async (req, res) => {
    try {
        const session = await StudySession.findOne({
            user: req.userId,
            endedAt: null
        }).select("startedAt");

        return res.status(200).json({
            success: true,
            active: Boolean(session),
            session: session || null
        });

    } catch (error) {
        console.error("Get active session error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve active session"
        });
    }
});


// GET /api/sessions/me/history
// Retrieve the authenticated user's completed sessions.
router.get("/me/history", async (req, res) => {
    try {
        const page = Number(req.query.page) || 1;
        const limit = Number(req.query.limit) || 10;

        if (
            !Number.isInteger(page) ||
            !Number.isInteger(limit) ||
            page < 1 ||
            limit < 1 ||
            limit > 50
        ) {
            return res.status(400).json({
                success: false,
                message: "Page must be positive and limit must be between 1 and 50"
            });
        }

        const skip = (page - 1) * limit;

        const filter = {
            user: req.userId,
            endedAt: { $ne: null }
        };

        const [sessions, totalSessions] = await Promise.all([
            StudySession.find(filter)
                .select("startedAt endedAt durationSeconds")
                .sort({ startedAt: -1 })
                .skip(skip)
                .limit(limit)
                .lean(),

            StudySession.countDocuments(filter)
        ]);

        return res.status(200).json({
            success: true,
            pagination: {
                page,
                limit,
                totalSessions,
                totalPages: Math.ceil(totalSessions / limit)
            },
            sessions
        });

    } catch (error) {
        console.error("Get session history error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve session history"
        });
    }
});


// GET /api/sessions/me/stats
// Retrieve the authenticated user's private study statistics.
router.get("/me/stats", async (req, res) => {
    try {
        const result = await StudySession.aggregate([
            {
                $match: {
                    user: new mongoose.Types.ObjectId(req.userId),
                    endedAt: { $ne: null },
                    durationSeconds: { $ne: null }
                }
            },
            {
                $group: {
                    _id: null,
                    totalSessions: { $sum: 1 },
                    totalStudySeconds: {
                        $sum: "$durationSeconds"
                    },
                    averageSessionSeconds: {
                        $avg: "$durationSeconds"
                    }
                }
            }
        ]);

        const stats = result[0] || {
            totalSessions: 0,
            totalStudySeconds: 0,
            averageSessionSeconds: 0
        };

        return res.status(200).json({
            success: true,
            stats: {
                totalSessions: stats.totalSessions,
                totalStudySeconds: stats.totalStudySeconds,
                totalStudyMinutes: Math.floor(
                    stats.totalStudySeconds / 60
                ),
                totalStudyHours: Number(
                    (stats.totalStudySeconds / 3600).toFixed(2)
                ),
                averageSessionSeconds: Math.floor(
                    stats.averageSessionSeconds
                )
            }
        });

    } catch (error) {
        console.error("Get session statistics error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve session statistics"
        });
    }
});


module.exports = router;
