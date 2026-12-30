import StudyRoom from "../models/StudyRoom.js";
import StudySession from "../models/StudySession.js";
import { emitToStudyRoom } from "../services/realtime.service.js";
import { getStudyRoomChannel } from "../utils/studyRoom.js";
import {
    addConnection,
    removeConnection,
    listOnlineUserIds
} from "./presenceStore.js";

/**
 * Joins a socket to its user's study room. Concurrent calls for the
 * same socket share one attempt.
 *
 * @returns {Promise<void>}
 */
function joinStudyRoom(io, socket, sessionPauses) {
    if (socket.data.presenceRegistered) return Promise.resolve();
    if (socket.data.joinPromise) return socket.data.joinPromise;

    socket.data.joinPromise = performJoinStudyRoom(io, socket, sessionPauses)
        .finally(() => {
            socket.data.joinPromise = null;
        });

    return socket.data.joinPromise;
}

/**
 * Looks up the room, joins its channel, sends current session and
 * presence state, and marks the user online.
 */
async function performJoinStudyRoom(io, socket, sessionPauses) {
    if (socket.data.presenceRegistered) return;

    const room = await StudyRoom.findOne({ members: socket.userId });

    if (!room || !socket.connected) {
        socket.emit("study-room:error", {
            message: "You are not a member of a study room"
        });
        return;
    }

    const roomId = room._id.toString();
    const userId = socket.userId.toString();

    socket.data.roomId = roomId;
    socket.data.userId = userId;
    await socket.join(getStudyRoomChannel(roomId));

    const activeSessions = await StudySession.find({
        user: { $in: room.members },
        endedAt: null,
        pausedAt: null
    }).select("user");

    for (const session of activeSessions) {
        socket.emit("session:status-updated", {
            userId: String(session.user),
            isStudying: true
        });
    }
    if (!socket.connected) return;

    // Cancel any pending automatic pause.
    sessionPauses.cancel(roomId, userId);

    const previousCount = addConnection(roomId, userId);
    socket.data.presenceRegistered = true;

    if (previousCount === 0) {
        emitToStudyRoom(io, roomId, "presence:updated", {
            userId,
            status: "online"
        });
    }

    socket.emit("presence:list", listOnlineUserIds(roomId));
    socket.emit("study-room:ready", { roomId });
}

/**
 * Registers `study-room:join` and `disconnect`, then joins the room.
 *
 * @param {import("socket.io").Server} io
 * @param {import("socket.io").Socket} socket
 * @param {{schedule: Function, cancel: Function}} sessionPauses
 */
export default function registerRoomHandlers(io, socket, sessionPauses) {
    // Allow users to join their study room after joining through the API.
    socket.on("study-room:join", async (acknowledge) => {
        const ack = typeof acknowledge === "function"
            ? acknowledge
            : () => {};

        try {
            await joinStudyRoom(io, socket, sessionPauses);

            const roomId = socket.data.roomId;

            if (roomId && socket.rooms.has(getStudyRoomChannel(roomId))) {
                ack({
                    success: true,
                    message: "Study room connection ready"
                });
            } else {
                ack({
                    success: false,
                    message: "Could not join study room"
                });
            }
        } catch (error) {
            console.error("Socket room join error:", error);

            ack({
                success: false,
                message: "Failed to join study room"
            });
        }
    });

    socket.on("disconnect", () => {
        if (!socket.data.presenceRegistered) return;
        socket.data.presenceRegistered = false;

        const { roomId, userId } = socket.data;
        if (!roomId || !userId) return;

        if (removeConnection(roomId, userId)) {
            emitToStudyRoom(io, roomId, "presence:updated", {
                userId,
                status: "offline"
            });

            // Pause only after all tabs have disconnected.
            sessionPauses.schedule(roomId, userId);
        }
    });

    joinStudyRoom(io, socket, sessionPauses).catch((error) => {
        console.error("Socket room initialization error:", error);
        socket.disconnect(true);
    });
}
