import Message from "../models/Message.js";

const MAX_CONTENT_LENGTH = 2000;
const DEFAULT_HISTORY_LIMIT = 50;
const MAX_HISTORY_LIMIT = 100;

/**
 * Validates a `chat:send` payload.
 *
 * @param {unknown} payload Data received from the client.
 * @returns {string|null} Trimmed content, or null if the payload is invalid.
 */
export function extractMessageContent(payload) {
    const isPlainObject = payload !== null &&
        typeof payload === "object" &&
        !Array.isArray(payload) &&
        (Object.getPrototypeOf(payload) === Object.prototype ||
            Object.getPrototypeOf(payload) === null);

    const content = isPlainObject && typeof payload.content === "string"
        ? payload.content.trim()
        : "";

    if (!isPlainObject || content.length < 1 || content.length > MAX_CONTENT_LENGTH) {
        return null;
    }

    return content;
}

/**
 * Returns a room's latest messages, ordered oldest to newest.
 *
 * @param {import("mongoose").Types.ObjectId} roomId Study room ID.
 * @param {unknown} requestedLimit Raw `limit` query value (1-100, default 50).
 * @returns {Promise<object[]>}
 */
export async function getRecentMessages(roomId, requestedLimit) {
    const limit = Math.min(
        Math.max(Number(requestedLimit) || DEFAULT_HISTORY_LIMIT, 1),
        MAX_HISTORY_LIMIT
    );

    const messages = await Message.find({
        room: roomId
    })
        .sort({ createdAt: -1 })
        .limit(limit)
        .populate("sender", "displayName")
        .lean();

    // Return oldest to newest for chat display.
    messages.reverse();

    return messages;
}

/**
 * Saves a message and reads it back with the sender's name.
 *
 * @param {{room: string, sender: string, content: string}} data
 * @returns {Promise<object|null>} Null if the saved message cannot be read.
 */
export async function createMessage({ room, sender, content }) {
    const message = await Message.create({ room, sender, content });

    return Message.findById(message._id)
        .populate("sender", "displayName")
        .lean();
}
