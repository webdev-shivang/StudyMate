/**
 * Builds the Socket.IO channel name for a study room.
 *
 * @param {string|import("mongoose").Types.ObjectId} roomId Study room ID.
 * @returns {string} Channel name shared by the REST and socket layers.
 */
export function getStudyRoomChannel(roomId) {
    return `study-room:${roomId}`;
}
