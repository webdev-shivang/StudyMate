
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

// PATCH /api/sessions/pause
// Pause the authenticated user's active study session.
router.patch("/pause", async (req, res) => {
    try {
        const pausedAt = new Date();

        // Atomically pause only a currently running session.
        const session = await StudySession.findOneAndUpdate(
            {
                user: req.userId,
                endedAt: null,
                pausedAt: null
            },
            {
                $set: {
                    pausedAt
                }
            },
            {
                returnDocument: "after",
                runValidators: true
            }
        );

        if (!session) {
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

            return res.status(409).json({
                success: false,
                message: "Study session is already paused"
            });
        }

        await broadcastSessionStatus(req, false);

        return res.status(200).json({
            success: true,
            message: "Study session paused successfully",
            session: {
                id: session._id,
                startedAt: session.startedAt,
                pausedAt: session.pausedAt,
                totalPausedSeconds: session.totalPausedSeconds
            }
        });

    } catch (error) {
        console.error("Pause study session error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to pause study session"
        });
    }
});

// PATCH /api/sessions/resume
// Resume the authenticated user's paused study session.
router.patch("/resume", async (req, res) => {
    try {
        const activeSession = await StudySession.findOne({
            user: req.userId,
            endedAt: null,
            pausedAt: { $ne: null }
        });

        if (!activeSession) {
            const existingSession = await StudySession.findOne({
                user: req.userId,
                endedAt: null
            });

            if (!existingSession) {
                return res.status(404).json({
                    success: false,
                    message: "No active study session found"
                });
            }

            return res.status(409).json({
                success: false,
                message: "Study session is not paused"
            });
        }

        const resumedAt = new Date();

        const pausedSeconds = Math.max(
            0,
            Math.floor(
                (resumedAt.getTime() - activeSession.pausedAt.getTime()) / 1000
            )
        );

        // Only resume if the session still has the same pause timestamp.
        const session = await StudySession.findOneAndUpdate(
            {
                _id: activeSession._id,
                user: req.userId,
                endedAt: null,
                pausedAt: activeSession.pausedAt
            },
            {
                $set: {
                    pausedAt: null
                },
                $inc: {
                    totalPausedSeconds: pausedSeconds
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
                message: "Study session state changed. Please try again."
            });
        }

        await broadcastSessionStatus(req, true);

        return res.status(200).json({
            success: true,
            message: "Study session resumed successfully",
            session: {
                id: session._id,
                startedAt: session.startedAt,
                pausedAt: session.pausedAt,
                totalPausedSeconds: session.totalPausedSeconds
            }
        });

    } catch (error) {
        console.error("Resume study session error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to resume study session"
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

        const totalPausedSeconds =
            activeSession.totalPausedSeconds || 0;

        // Include the unfinished pause if the session is currently paused.
        const currentPauseSeconds = activeSession.pausedAt
            ? Math.max(
                0,
                Math.floor(
                    (endedAt.getTime() - activeSession.pausedAt.getTime()) / 1000
                )
            )
            : 0;

        const totalElapsedSeconds = Math.floor(
            (endedAt.getTime() - activeSession.startedAt.getTime()) / 1000
        );

        const durationSeconds = Math.max(
            0,
            totalElapsedSeconds -
            totalPausedSeconds -
            currentPauseSeconds
        );

        // Atomically end the session only if its state has not changed.
        const session = await StudySession.findOneAndUpdate(
            {
                _id: activeSession._id,
                user: req.userId,
                endedAt: null,
                pausedAt: activeSession.pausedAt || null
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
                message: "Study session state changed. Please try again."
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
                durationSeconds: session.durationSeconds,
                totalPausedSeconds: session.totalPausedSeconds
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
        }).select("startedAt pausedAt totalPausedSeconds");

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

// GET /api/sessions/me/streak
// Retrieve the authenticated user's study streak and calendar activity.
router.get("/me/streak", async (req, res) => {
    try {
        const timezone = req.query.timezone || "UTC";
        const requestedMonth = req.query.month;

        // Validate the timezone.
        try {
            new Intl.DateTimeFormat("en-US", {
                timeZone: timezone
            });
        } catch {
            return res.status(400).json({
                success: false,
                message: "Invalid timezone"
            });
        }

        // Get today's date in the requested timezone.
        const dateParts = new Intl.DateTimeFormat("en-US", {
            timeZone: timezone,
            year: "numeric",
            month: "2-digit",
            day: "2-digit"
        }).formatToParts(new Date());

        const dateValues = {};

        dateParts.forEach((part) => {
            if (part.type !== "literal") {
                dateValues[part.type] = part.value;
            }
        });

        const today = [
            dateValues.year,
            dateValues.month,
            dateValues.day
        ].join("-");

        // Validate the requested calendar month.
        const month = requestedMonth || today.slice(0, 7);

        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
            return res.status(400).json({
                success: false,
                message: "Month must use YYYY-MM format"
            });
        }

        // Retrieve distinct qualifying study dates.
        const qualifyingResults = await StudySession.aggregate([
            {
                $match: {
                    user: new mongoose.Types.ObjectId(req.userId),
                    endedAt: { $ne: null },
                    durationSeconds: { $gt: 2700 }
                }
            },
            {
                $group: {
                    _id: {
                        $dateToString: {
                            format: "%Y-%m-%d",
                            date: "$startedAt",
                            timezone
                        }
                    }
                }
            },
            {
                $sort: {
                    _id: 1
                }
            }
        ]);

        const qualifyingDates = qualifyingResults.map(
            result => result._id
        );

        const qualifyingDateSet = new Set(qualifyingDates);

        // Shift a calendar date by a number of days.
        // UTC arithmetic avoids daylight-saving boundary issues.
        function shiftDate(dateString, days) {
            const [year, month, day] = dateString
                .split("-")
                .map(Number);

            const date = new Date(
                Date.UTC(year, month - 1, day + days)
            );

            return date.toISOString().slice(0, 10);
        }

        // Calculate the current streak.
        const yesterday = shiftDate(today, -1);

        let currentStreak = 0;

        let currentDate = qualifyingDateSet.has(today)
            ? today
            : yesterday;

        if (qualifyingDateSet.has(currentDate)) {
            while (qualifyingDateSet.has(currentDate)) {
                currentStreak++;

                currentDate = shiftDate(currentDate, -1);
            }
        }

        // Calculate the best historical streak.
        let bestStreak = 0;
        let runningStreak = 0;
        let previousDate = null;

        for (const date of qualifyingDates) {
            if (
                previousDate &&
                shiftDate(previousDate, 1) === date
            ) {
                runningStreak++;
            } else {
                runningStreak = 1;
            }

            bestStreak = Math.max(
                bestStreak,
                runningStreak
            );

            previousDate = date;
        }

        // Get qualifying dates for the requested calendar month.
        const monthlyQualifyingDates = qualifyingDates.filter(
            date => date.startsWith(month)
        );

        return res.status(200).json({
            success: true,
            streak: {
                currentStreak,
                bestStreak,
                totalDays: qualifyingDates.length
            },
            calendar: {
                month,
                today,
                qualifyingDates: monthlyQualifyingDates
            },
            rules: {
                minimumDurationSeconds: 2700,
                comparison: "greater_than",
                dateAttribution: "startedAt",
                activeSessionsCount: false
            }
        });

    } catch (error) {
        console.error("Get study streak error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve study streak"
        });
    }
});

module.exports = router;
