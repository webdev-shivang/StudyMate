import User from "../models/User.js";
import StudyRoom from "../models/StudyRoom.js";
import RoadmapTask from "../models/RoadmapTask.js";
import TaskProgress from "../models/TaskProgress.js";
import { calculatePercentage } from "../utils/progress.js";

/** @returns {object} Progress totals in the dashboard response shape. */
function summarizeProgress(totalTasks, completedTasks) {
    return {
        totalTasks,
        completedTasks,
        remainingTasks: Math.max(totalTasks - completedTasks, 0),
        percentage: calculatePercentage(completedTasks, totalTasks)
    };
}

/** GET /api/dashboard - user, room, partner and progress in one response. */
export async function getDashboard(req, res) {
    try {
        const user = await User.findById(req.userId)
            .select("displayName email");

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        const room = await StudyRoom.findOne({
            members: req.userId
        }).populate("members", "displayName");

        const partner = room
            ? room.members.find(
                member => member._id.toString() !== req.userId
            )
            : null;

        const [
            totalTasks,
            completedTasks,
            recentCompletedTasks,
            partnerCompletedTasks
        ] = await Promise.all([
            RoadmapTask.countDocuments(),

            TaskProgress.countDocuments({
                user: req.userId,
                completed: true
            }),

            TaskProgress.find({
                user: req.userId,
                completed: true
            })
                .populate(
                    "task",
                    "title topic difficulty resourceUrl"
                )
                .sort({ completedAt: -1 })
                .limit(5),

            partner
                ? TaskProgress.countDocuments({
                    user: partner._id,
                    completed: true
                })
                : Promise.resolve(null)
        ]);

        return res.status(200).json({
            success: true,

            user: {
                id: user._id,
                displayName: user.displayName,
                email: user.email
            },

            studyRoom: room
                ? {
                    id: room._id,
                    inviteCode: room.inviteCode,
                    memberCount: room.members.length,
                    createdAt: room.createdAt
                }
                : null,

            partner: partner
                ? {
                    id: partner._id,
                    displayName: partner.displayName
                }
                : null,

            myProgress: summarizeProgress(totalTasks, completedTasks),

            partnerProgress: partner
                ? summarizeProgress(totalTasks, partnerCompletedTasks)
                : null,

            recentCompletedTasks
        });

    } catch (error) {
        console.error("Dashboard error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve dashboard"
        });
    }
}
