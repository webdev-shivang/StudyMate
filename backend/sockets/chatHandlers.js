import {
    extractMessageContent,
    createMessage
} from "../services/chat.service.js";
import { emitToStudyRoom } from "../services/realtime.service.js";
import { getStudyRoomChannel } from "../utils/studyRoom.js";

/**
 * Registers the `chat:send` event. The result is reported through the
 * client's acknowledgement callback; saved messages are broadcast to
 * the room as `chat:new`.
 *
 * @param {import("socket.io").Server} io
 * @param {import("socket.io").Socket} socket
 * @param {{tryConsume: (userId: string) => boolean}} rateLimiter
 */
export default function registerChatHandlers(io, socket, rateLimiter) {
    socket.on("chat:send", async (payload, acknowledge) => {
        const ack = typeof acknowledge === "function" ? acknowledge : () => {};

        try {
            const content = extractMessageContent(payload);

            if (content === null) {
                return ack({ success: false, message: "Message must contain 1-2000 characters" });
            }

            if (!rateLimiter.tryConsume(String(socket.userId))) {
                return ack({ success: false, message: "Too many messages. Please try again later." });
            }

            const { roomId, userId } = socket.data;
            if (!roomId || !userId || !socket.rooms.has(getStudyRoomChannel(roomId))) {
                return ack({ success: false, message: "Study room connection is not ready" });
            }

            const message = await createMessage({
                room: roomId,
                sender: userId,
                content
            });

            if (!message) {
                return ack({ success: false, message: "Message was saved but could not be retrieved" });
            }

            emitToStudyRoom(io, roomId, "chat:new", message);
            ack({ success: true, message: "Message sent successfully", data: message });
        } catch (error) {
            console.error("Send chat message error:", error);
            ack({ success: false, message: "Failed to send message" });
        }
    });
}
