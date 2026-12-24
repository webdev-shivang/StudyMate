
const express = require("express");
const crypto = require("crypto");

const StudyRoom = require("../models/StudyRoom");
const authenticateToken = require("../middleware/auth");

const router = express.Router();

// All room routes require authentication.
router.use(authenticateToken);

// Generate an 8-character invite code.
function generateInviteCode() {
    return crypto.randomBytes(4).toString("hex").toUpperCase();
}

// POST /api/rooms
// Create a new study room.
router.post("/", async (req, res) => {
    try {
        const existingRoom = await StudyRoom.findOne({
            members: req.userId
        });

        if (existingRoom) {
            return res.status(409).json({
                success: false,
                message: "You already belong to a study room"
            });
        }

        // Retry if an invite code happens to collide.
        let room;

        for (let attempt = 0; attempt < 3; attempt++) {
            try {
                const inviteCode = generateInviteCode();

                room = await StudyRoom.create({
                    createdBy: req.userId,
                    members: [req.userId],
                    inviteCode
                });

                break;
            } catch (error) {
                const inviteCodeCollision =
                    error.code === 11000 &&
                    error.keyPattern?.inviteCode;

                if (!inviteCodeCollision) {
                    throw error;
                }
            }
        }

        if (!room) {
            return res.status(500).json({
                success: false,
                message: "Could not generate a unique invite code"
            });
        }

        return res.status(201).json({
            success: true,
            message: "Study room created successfully",
            room
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "You already belong to a study room"
            });
        }

        console.error("Create room error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to create study room"
        });
    }
});

// POST /api/rooms/join
// Join a room using an invite code.
router.post("/join", async (req, res) => {
    try {
        const inviteCode = req.body.inviteCode
            ?.trim()
            .toUpperCase();

        if (!inviteCode) {
            return res.status(400).json({
                success: false,
                message: "Invite code is required"
            });
        }

        const room = await StudyRoom.findOne({ inviteCode });

        if (!room) {
            return res.status(404).json({
                success: false,
                message: "Invalid invite code"
            });
        }

        const isMember = room.members.some(
            memberId => memberId.toString() === req.userId
        );

        if (isMember) {
            return res.status(409).json({
                success: false,
                message: "You are already a member of this room"
            });
        }

        if (room.members.length >= 2) {
            return res.status(409).json({
                success: false,
                message: "This study room is full"
            });
        }

        // Atomic update: only add the user if the room
        // still has space and they are not already a member.
        const updatedRoom = await StudyRoom.findOneAndUpdate(
            {
                _id: room._id,
                members: { $ne: req.userId },
                $expr: {
                    $lt: [{ $size: "$members" }, 2]
                }
            },
            {
                $addToSet: { members: req.userId }
            },
            {
                returnDocument: "after",
                runValidators: true
            }
        );

        if (!updatedRoom) {
            return res.status(409).json({
                success: false,
                message: "Room is no longer available to join"
            });
        }

        // Notify existing room members about the membership change.
        const io = req.app.get("io");

        io?.to(`study-room:${updatedRoom._id}`).emit(
            "study-room:members-updated",
            {
                roomId: updatedRoom._id.toString()
            }
        );

        return res.status(200).json({
            success: true,
            message: "Joined study room successfully",
            room: updatedRoom
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "You already belong to another study room"
            });
        }

        console.error("Join room error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to join study room"
        });
    }
});

// GET /api/rooms/me
// Retrieve the logged-in user's room.
router.get("/me", async (req, res) => {
    try {
        const room = await StudyRoom.findOne({
            members: req.userId
        }).populate("members", "displayName email");

        if (!room) {
            return res.status(200).json({
                success: true,
                room: null
            });
        }

        return res.status(200).json({
            success: true,
            room
        });
    } catch (error) {
        console.error("Get room error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve study room"
        });
    }
});

module.exports = router;