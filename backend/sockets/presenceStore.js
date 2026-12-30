/**
 * In-memory presence, shared by all connections in this process.
 * Shape: Map<roomId, Map<userId, activeSocketCount>>
 */
const roomPresence = new Map();

/**
 * Records a new connection (for example, another browser tab).
 *
 * @returns {number} The user's connection count before this one.
 */
export function addConnection(roomId, userId) {
    if (!roomPresence.has(roomId)) roomPresence.set(roomId, new Map());

    const members = roomPresence.get(roomId);
    const previousCount = members.get(userId) || 0;

    members.set(userId, previousCount + 1);

    return previousCount;
}

/**
 * Removes one connection.
 *
 * @returns {boolean} True if that was the user's last connection.
 */
export function removeConnection(roomId, userId) {
    const members = roomPresence.get(roomId);
    if (!members) return false;

    const count = members.get(userId) || 0;
    const wentOffline = count <= 1;

    if (wentOffline) members.delete(userId);
    else members.set(userId, count - 1);

    if (members.size === 0) roomPresence.delete(roomId);

    return wentOffline;
}

/** @returns {string[]} IDs of the room's connected users. */
export function listOnlineUserIds(roomId) {
    return [...(roomPresence.get(roomId) || new Map()).entries()]
        .filter(([, count]) => count > 0)
        .map(([id]) => id);
}
