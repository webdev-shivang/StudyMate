
const express = require("express");
const router = express.Router();

const authenticateToken = require("../middleware/auth");
const StudyRoom = require("../models/StudyRoom");
const Message = require("../models/Message");

// GET /api/chat/messages
router.get("/messages", authenticateToken, async (req, res) => {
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

        const limit = Math.min(
            Math.max(Number(req.query.limit) || 50, 1),
            100
        );

        const messages = await Message.find({
            room: room._id
        })
            .sort({ createdAt: -1 })
            .limit(limit)
            .populate("sender", "displayName")
            .lean();

        // Return oldest to newest for chat display.
        messages.reverse();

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
});

module.exports = router;
