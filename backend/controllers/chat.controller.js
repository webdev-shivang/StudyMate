import StudyRoom from "../models/StudyRoom.js";
import { getRecentMessages } from "../services/chat.service.js";

/** GET /api/chat/messages - the room's recent messages, oldest first. */
export async function getMessages(req, res) {
    try {
        const room = await StudyRoom.findOne({
            members: req.userId
        });

        if (!room) {
            return res.status(404).json({
                success: false,
                message: "You are not a member of any study room"
            });
        }

        const messages = await getRecentMessages(room._id, req.query.limit);

        return res.status(200).json({
            success: true,
            count: messages.length,
            messages
        });
    } catch (error) {
        console.error("Get chat messages error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve chat messages"
        });
    }
}
