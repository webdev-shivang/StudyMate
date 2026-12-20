
const express = require("express");

const User = require("../models/User");
const StudyRoom = require("../models/StudyRoom");
const RoadmapTask = require("../models/RoadmapTask");
const TaskProgress = require("../models/TaskProgress");

const authenticateToken = require("../middleware/auth");

const router = express.Router();

router.use(authenticateToken);

// GET /api/dashboard
// Retrieve all information required by the dashboard.
router.get("/", async (req, res) => {
    try {
        // 1. Find the logged-in user.
        const user = await User.findById(req.userId)
            .select("displayName email");

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        // 2. Find the user's study room and its members.
        const room = await StudyRoom.findOne({
            members: req.userId
        }).populate("members", "displayName");

        // 3. Identify the partner, if one exists.
        const partner = room
            ? room.members.find(
                member => member._id.toString() !== req.userId
            )
            : null;

        // 4. Retrieve progress information.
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

        // 5. Calculate your progress percentage.
        const remainingTasks = Math.max(
            totalTasks - completedTasks,
            0
        );

        const percentage = totalTasks === 0
            ? 0
            : Math.round(
                (completedTasks / totalTasks) * 100
            );

        // 6. Calculate partner progress if available.
        const partnerProgress = partner
            ? {
                totalTasks,
                completedTasks: partnerCompletedTasks,
                remainingTasks: Math.max(
                    totalTasks - partnerCompletedTasks,
                    0
                ),
                percentage: totalTasks === 0
                    ? 0
                    : Math.round(
                        (partnerCompletedTasks / totalTasks) * 100
                    )
            }
            : null;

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

            myProgress: {
                totalTasks,
                completedTasks,
                remainingTasks,
                percentage
            },

            partnerProgress,

            recentCompletedTasks
        });
    } catch (error) {
        console.error("Dashboard error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve dashboard"
        });
    }
});

module.exports = router;
