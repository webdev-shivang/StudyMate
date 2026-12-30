import { getStudyRoomChannel } from "../utils/studyRoom.js";

/**
 * Sends a Socket.IO event to everyone in a study room.
 * Does nothing when no Socket.IO server is attached.
 *
 * @param {import("socket.io").Server|undefined} io Socket.IO server.
 * @param {string|import("mongoose").Types.ObjectId} roomId Study room ID.
 * @param {string} event Event name.
 * @param {unknown} payload Event payload.
 */
export function emitToStudyRoom(io, roomId, event, payload) {
    io?.to(getStudyRoomChannel(roomId)).emit(event, payload);
}
