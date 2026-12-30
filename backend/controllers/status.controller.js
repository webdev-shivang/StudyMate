import User from "../models/User.js";
import StudyRoom from "../models/StudyRoom.js";
import Activity from "../models/Activity.js";
import { emitToStudyRoom } from "../services/realtime.service.js";

const ALLOWED_STATUSES = [
    "Studying",
    "Taking a Break",
    "Offline"
];

/**
 * Describes the activities to record for a status and/or topic change.
 *
 * @returns {object[]} Unsaved activity documents.
 */
function buildStatusActivities(roomId, userId, user, { statusChanged, topicChanged }) {
    const activities = [];

    if (statusChanged) {
        activities.push({
            room: roomId,
            user: userId,
            type: "STATUS_CHANGED",
            message: `Changed study status to ${user.currentStatus}`
        });
    }

    if (topicChanged) {
        activities.push({
            room: roomId,
            user: userId,
            type: "TOPIC_CHANGED",
            message: user.currentTopic
                ? `Started studying ${user.currentTopic}`
                : "Cleared current study topic"
        });
    }

    return activities;
}

/** PATCH /api/status - updates the user's study status and/or topic. */
export async function updateStatus(req, res) {
    try {
        const { currentStatus, currentTopic } = req.body || {};

        if (
            currentStatus === undefined &&
            currentTopic === undefined
        ) {
            return res.status(400).json({
                success: false,
                message: "Provide a status or topic to update"
            });
        }

        if (
            currentStatus !== undefined &&
            !ALLOWED_STATUSES.includes(currentStatus)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid study status"
            });
        }

        if (
            currentTopic !== undefined &&
            (
                typeof currentTopic !== "string" ||
                currentTopic.trim().length > 100
            )
        ) {
            return res.status(400).json({
                success: false,
                message: "Topic must be a string of at most 100 characters"
            });
        }

        const user = await User.findById(req.userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        const previousStatus = user.currentStatus;
        const previousTopic = user.currentTopic || "";

        if (currentStatus !== undefined) {
            user.currentStatus = currentStatus;
        }

        if (currentTopic !== undefined) {
            user.currentTopic = currentTopic.trim();
        }

        await user.save();

        const statusChanged =
            currentStatus !== undefined &&
            previousStatus !== user.currentStatus;

        const topicChanged =
            currentTopic !== undefined &&
            previousTopic !== user.currentTopic;

        // Process real-time updates only when something changes.
        if (statusChanged || topicChanged) {
            const room = await StudyRoom.findOne({
                members: req.userId
            });

            // Record activity only when the user belongs to a room.
            if (room) {
                const savedActivities = await Activity.insertMany(
                    buildStatusActivities(room._id, req.userId, user, {
                        statusChanged,
                        topicChanged
                    })
                );

                const io = req.app.get("io");

                emitToStudyRoom(io, room._id, "status:updated", {
                    user: {
                        id: user._id,
                        displayName: user.displayName
                    },
                    currentStatus: user.currentStatus,
                    currentTopic: user.currentTopic
                });

                for (const activity of savedActivities) {
                    emitToStudyRoom(io, room._id, "activity:new", activity);
                }
            }
        }

        return res.status(200).json({
            success: true,
            message: "Study status updated successfully",
            status: {
                currentStatus: user.currentStatus,
                currentTopic: user.currentTopic
            }
        });

    } catch (error) {
        console.error("Update status error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to update study status"
        });
    }
}

/** GET /api/status/partner - the study partner's status and topic. */
export async function getPartnerStatus(req, res) {
    try {
        const room = await StudyRoom.findOne({
            members: req.userId
        }).populate(
            "members",
            "displayName currentStatus currentTopic"
        );

        if (!room) {
            return res.status(404).json({
                success: false,
                message: "You do not belong to a study room"
            });
        }

        const partner = room.members.find(
            member => member._id.toString() !== req.userId
        );

        if (!partner) {
            return res.status(404).json({
                success: false,
                message: "Your study room does not have a partner yet"
            });
        }

        return res.status(200).json({
            success: true,
            partner: {
                id: partner._id,
                displayName: partner.displayName,
                currentStatus: partner.currentStatus,
                currentTopic: partner.currentTopic
            }
        });

    } catch (error) {
        console.error("Get partner status error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve partner status"
        });
    }
}
