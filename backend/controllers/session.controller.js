import * as sessionService from "../services/session.service.js";
import {
    MINIMUM_STREAK_SECONDS,
    getQualifyingDates,
    calculateStreaks
} from "../services/streak.service.js";
import { isValidTimezone, getDateInTimezone } from "../utils/dates.js";

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const STATE_CHANGED_MESSAGE = "Study session state changed. Please try again.";
const NO_SESSION_MESSAGE = "No active study session found";

/** Sends a failed JSON response. */
function fail(res, status, message) {
    return res.status(status).json({
        success: false,
        message
    });
}

/** Tells the user's room whether they are studying. */
function broadcast(req, isStudying) {
    return sessionService.broadcastSessionStatus(
        req.app.get("io"),
        req.userId,
        isStudying
    );
}

/** @returns {object} Session fields returned after pausing or resuming. */
function toPauseState(session) {
    return {
        id: session._id,
        startedAt: session.startedAt,
        pausedAt: session.pausedAt,
        totalPausedSeconds: session.totalPausedSeconds
    };
}

/** POST /api/sessions/start - starts a private study session. */
export async function startSession(req, res) {
    try {
        const existingSession =
            await sessionService.findActiveSession(req.userId);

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

        const session = await sessionService.createSession(req.userId);

        await broadcast(req, true);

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
            return fail(res, 409, "You already have an active study session");
        }

        console.error("Start study session error:", error);

        return fail(res, 500, "Failed to start study session");
    }
}

/** PATCH /api/sessions/pause - pauses the running session. */
export async function pauseSession(req, res) {
    try {
        const session =
            await sessionService.pauseRunningSession(req.userId);

        if (!session) {
            const activeSession =
                await sessionService.findActiveSession(req.userId);

            return activeSession
                ? fail(res, 409, "Study session is already paused")
                : fail(res, 404, NO_SESSION_MESSAGE);
        }

        await broadcast(req, false);

        return res.status(200).json({
            success: true,
            message: "Study session paused successfully",
            session: toPauseState(session)
        });

    } catch (error) {
        console.error("Pause study session error:", error);

        return fail(res, 500, "Failed to pause study session");
    }
}

/** PATCH /api/sessions/resume - resumes the paused session. */
export async function resumeSession(req, res) {
    try {
        const pausedSession =
            await sessionService.findPausedSession(req.userId);

        if (!pausedSession) {
            const existingSession =
                await sessionService.findActiveSession(req.userId);

            return existingSession
                ? fail(res, 409, "Study session is not paused")
                : fail(res, 404, NO_SESSION_MESSAGE);
        }

        const session = await sessionService.resumeSession(
            pausedSession,
            req.userId
        );

        if (!session) {
            return fail(res, 409, STATE_CHANGED_MESSAGE);
        }

        await broadcast(req, true);

        return res.status(200).json({
            success: true,
            message: "Study session resumed successfully",
            session: toPauseState(session)
        });

    } catch (error) {
        console.error("Resume study session error:", error);

        return fail(res, 500, "Failed to resume study session");
    }
}

/** PATCH /api/sessions/end - ends the active session. */
export async function endSession(req, res) {
    try {
        const activeSession =
            await sessionService.findActiveSession(req.userId);

        if (!activeSession) {
            return fail(res, 404, NO_SESSION_MESSAGE);
        }

        const session = await sessionService.endSession(
            activeSession,
            req.userId
        );

        if (!session) {
            return fail(res, 409, STATE_CHANGED_MESSAGE);
        }

        await broadcast(req, false);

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

        return fail(res, 500, "Failed to end study session");
    }
}

/** GET /api/sessions/me/active - the unfinished session, if any. */
export async function getActiveSession(req, res) {
    try {
        const session =
            await sessionService.getActiveSessionSummary(req.userId);

        return res.status(200).json({
            success: true,
            active: Boolean(session),
            session: session || null
        });

    } catch (error) {
        console.error("Get active session error:", error);

        return fail(res, 500, "Failed to retrieve active session");
    }
}

/** GET /api/sessions/me/history - paginated completed sessions. */
export async function getHistory(req, res) {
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
            return fail(
                res,
                400,
                "Page must be positive and limit must be between 1 and 50"
            );
        }

        const { sessions, totalSessions } =
            await sessionService.getSessionHistory(req.userId, page, limit);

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

        return fail(res, 500, "Failed to retrieve session history");
    }
}

/** GET /api/sessions/me/stats - private study totals. */
export async function getStats(req, res) {
    try {
        const stats = await sessionService.getSessionStats(req.userId);

        return res.status(200).json({
            success: true,
            stats
        });

    } catch (error) {
        console.error("Get session statistics error:", error);

        return fail(res, 500, "Failed to retrieve session statistics");
    }
}

/** GET /api/sessions/me/streak - streaks and one month of study dates. */
export async function getStreak(req, res) {
    try {
        const timezone = req.query.timezone || "UTC";
        const requestedMonth = req.query.month;

        if (!isValidTimezone(timezone)) {
            return fail(res, 400, "Invalid timezone");
        }

        const today = getDateInTimezone(timezone);
        const month = requestedMonth || today.slice(0, 7);

        if (!MONTH_PATTERN.test(month)) {
            return fail(res, 400, "Month must use YYYY-MM format");
        }

        const qualifyingDates =
            await getQualifyingDates(req.userId, timezone);

        return res.status(200).json({
            success: true,
            streak: calculateStreaks(qualifyingDates, today),
            calendar: {
                month,
                today,
                qualifyingDates: qualifyingDates.filter(
                    date => date.startsWith(month)
                )
            },
            rules: {
                minimumDurationSeconds: MINIMUM_STREAK_SECONDS,
                comparison: "greater_than",
                dateAttribution: "startedAt",
                activeSessionsCount: false
            }
        });

    } catch (error) {
        console.error("Get study streak error:", error);

        return fail(res, 500, "Failed to retrieve study streak");
    }
}
