import Activity from "../models/Activity.js";
import StudyRoom from "../models/StudyRoom.js";

/** GET /api/activity - recent room activity, newest first (limit 1-50). */
export async function getActivities(req, res) {
    try {
        const room = await StudyRoom.findOne({
            members: req.userId
        });

        if (!room) {
            return res.status(404).json({
                success: false,
                message: "You do not belong to a study room"
            });
        }

        const requestedLimit = Number(req.query.limit) || 20;
        const limit = Math.min(
            Math.max(requestedLimit, 1),
            50
        );

        const activities = await Activity.find({
            room: room._id
        })
            .populate("user", "displayName")
            .populate("task", "title topic difficulty")
            .sort({ createdAt: -1 })
            .limit(limit);

        return res.status(200).json({
            success: true,
            count: activities.length,
            activities
        });

    } catch (error) {
        console.error("Get activities error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve activities"
        });
    }
}
