import mongoose from "mongoose";

import StudySession from "../models/StudySession.js";
import StudyRoom from "../models/StudyRoom.js";
import { emitToStudyRoom } from "./realtime.service.js";

/** @returns {number} Whole seconds between two dates, never negative. */
function secondsBetween(from, to) {
    return Math.max(
        0,
        Math.floor((to.getTime() - from.getTime()) / 1000)
    );
}

/** @returns {Promise<object|null>} The user's unfinished session. */
export function findActiveSession(userId) {
    return StudySession.findOne({
        user: userId,
        endedAt: null
    });
}

/** @returns {Promise<object|null>} Timing fields of the unfinished session. */
export function getActiveSessionSummary(userId) {
    return findActiveSession(userId)
        .select("startedAt pausedAt totalPausedSeconds");
}

/**
 * Starts a session. A duplicate active session is rejected by the
 * database index with error code 11000.
 */
export function createSession(userId) {
    return StudySession.create({
        user: userId,
        startedAt: new Date()
    });
}

/**
 * Atomically pauses a running session.
 *
 * @returns {Promise<object|null>} Null if no session is currently running.
 */
export function pauseRunningSession(userId) {
    return StudySession.findOneAndUpdate(
        {
            user: userId,
            endedAt: null,
            pausedAt: null
        },
        {
            $set: {
                pausedAt: new Date()
            }
        },
        {
            returnDocument: "after",
            runValidators: true
        }
    );
}

/**
 * Pauses a running session as of the moment its owner disconnected.
 *
 * @param {string} userId
 * @param {Date} disconnectedAt
 * @returns {Promise<object|null>} Null if there was nothing to pause.
 */
export function pauseDisconnectedSession(userId, disconnectedAt) {
    return StudySession.findOneAndUpdate(
        {
            user: userId,
            endedAt: null,
            pausedAt: null
        },
        {
            $set: {
                pausedAt: disconnectedAt
            }
        },
        {
            returnDocument: "after"
        }
    ).select("_id user");
}

/** @returns {Promise<object|null>} The user's paused session. */
export function findPausedSession(userId) {
    return StudySession.findOne({
        user: userId,
        endedAt: null,
        pausedAt: { $ne: null }
    });
}

/**
 * Resumes a paused session and adds the pause to its total.
 *
 * @param {object} pausedSession Document from `findPausedSession`.
 * @param {string} userId
 * @returns {Promise<object|null>} Null if the session changed meanwhile.
 */
export function resumeSession(pausedSession, userId) {
    const pausedSeconds = secondsBetween(pausedSession.pausedAt, new Date());

    // Only resume if the session still has the same pause timestamp.
    return StudySession.findOneAndUpdate(
        {
            _id: pausedSession._id,
            user: userId,
            endedAt: null,
            pausedAt: pausedSession.pausedAt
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
}

/**
 * Ends a session and stores its duration without paused time.
 *
 * @param {object} activeSession Document from `findActiveSession`.
 * @param {string} userId
 * @returns {Promise<object|null>} Null if the session changed meanwhile.
 */
export function endSession(activeSession, userId) {
    const endedAt = new Date();

    const totalPausedSeconds =
        activeSession.totalPausedSeconds || 0;

    // Include the unfinished pause if the session is currently paused.
    const currentPauseSeconds = activeSession.pausedAt
        ? secondsBetween(activeSession.pausedAt, endedAt)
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
    return StudySession.findOneAndUpdate(
        {
            _id: activeSession._id,
            user: userId,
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
}

/**
 * Returns one page of completed sessions, newest first.
 *
 * @param {string} userId
 * @param {number} page Page number, starting at 1.
 * @param {number} limit Page size.
 * @returns {Promise<{sessions: object[], totalSessions: number}>}
 */
export async function getSessionHistory(userId, page, limit) {
    const skip = (page - 1) * limit;

    const filter = {
        user: userId,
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

    return { sessions, totalSessions };
}

/** @returns {Promise<object>} Totals across the user's completed sessions. */
export async function getSessionStats(userId) {
    const result = await StudySession.aggregate([
        {
            $match: {
                user: new mongoose.Types.ObjectId(userId),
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

    return {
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
    };
}

/**
 * Tells the user's study room whether they are currently studying.
 *
 * @param {import("socket.io").Server|undefined} io
 * @param {string} userId
 * @param {boolean} isStudying
 * @returns {Promise<void>}
 */
export async function broadcastSessionStatus(io, userId, isStudying) {
    const room = await StudyRoom.findOne({
        members: userId
    });

    if (!room) return;

    emitToStudyRoom(io, room._id, "session:status-updated", {
        userId: String(userId),
        isStudying
    });
}
