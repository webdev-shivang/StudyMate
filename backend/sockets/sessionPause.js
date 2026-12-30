import { pauseDisconnectedSession } from "../services/session.service.js";
import { emitToStudyRoom } from "../services/realtime.service.js";

const RECONNECT_GRACE_PERIOD_MS = 60 * 1000;

/** Map<roomId:userId, timeoutId> */
const pendingSessionPauses = new Map();

/**
 * Creates the scheduler that pauses a user's study session if they
 * stay disconnected for longer than the reconnect grace period.
 *
 * @param {import("socket.io").Server} io
 * @returns {{schedule: (roomId: string, userId: string) => void,
 *            cancel: (roomId: string, userId: string) => void}}
 */
export function createSessionPauseScheduler(io) {
    /** Cancels a pending automatic pause, if there is one. */
    function cancel(roomId, userId) {
        const pauseKey = `${roomId}:${userId}`;
        const timer = pendingSessionPauses.get(pauseKey);

        if (timer) {
            clearTimeout(timer);
            pendingSessionPauses.delete(pauseKey);
        }
    }

    /** Starts, or restarts, the grace period for a disconnected user. */
    function schedule(roomId, userId) {
        const pauseKey = `${roomId}:${userId}`;
        const disconnectedAt = new Date();

        // Replace any existing pending timer.
        cancel(roomId, userId);

        const timer = setTimeout(async () => {
            pendingSessionPauses.delete(pauseKey);

            try {
                const session =
                    await pauseDisconnectedSession(userId, disconnectedAt);

                if (!session) return;

                emitToStudyRoom(io, roomId, "session:status-updated", {
                    userId: String(userId),
                    isStudying: false
                });

                console.log(
                    `Automatically paused disconnected user's session: ${session._id}`
                );

            } catch (error) {
                console.error("Automatic session pause error:", error);
            }

        }, RECONNECT_GRACE_PERIOD_MS);

        pendingSessionPauses.set(pauseKey, timer);
    }

    return { schedule, cancel };
}
