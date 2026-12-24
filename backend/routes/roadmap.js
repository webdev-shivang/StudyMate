const express = require("express");
const mongoose = require("mongoose");

const RoadmapTask = require("../models/RoadmapTask");
const TaskProgress = require("../models/TaskProgress");
const StudyRoom = require("../models/StudyRoom");
const Activity = require("../models/Activity");

const authenticateToken = require("../middleware/auth");

const router = express.Router();

const ROADMAP_ID = "striver-a2z";

router.use(authenticateToken);

// GET /api/roadmap
// Retrieve the complete Striver A2Z roadmap.
router.get("/", async (req, res) => {
    try {
        const tasks = await RoadmapTask.find({
            roadmap: ROADMAP_ID
        }).sort({ topic: 1, order: 1 });

        return res.status(200).json({
            success: true,
            count: tasks.length,
            tasks
        });

    } catch (error) {
        console.error("Get roadmap error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve roadmap"
        });
    }
});

// GET /api/roadmap/topics
// Retrieve unique Striver A2Z topic names.
router.get("/topics", async (req, res) => {
    try {
        const topics = await RoadmapTask.distinct(
            "topic",
            { roadmap: ROADMAP_ID }
        );

        return res.status(200).json({
            success: true,
            topics: topics.sort()
        });

    } catch (error) {
        console.error("Get topics error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve topics"
        });
    }
});

// GET /api/roadmap/topics/:topic
// Retrieve tasks belonging to one topic.
router.get("/topics/:topic", async (req, res) => {
    try {
        const topic = req.params.topic.trim();

        const tasks = await RoadmapTask.find({
            roadmap: ROADMAP_ID,
            topic: {
                $regex: `^${topic.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
                $options: "i"
            }
        }).sort({ order: 1 });

        return res.status(200).json({
            success: true,
            topic,
            count: tasks.length,
            tasks
        });

    } catch (error) {
        console.error("Get topic tasks error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve topic tasks"
        });
    }
});

// PATCH /api/roadmap/progress/:taskId
// Update the logged-in user's task completion.
router.patch("/progress/:taskId", async (req, res) => {
    try {
        const { taskId } = req.params;
        const { completed } = req.body || {};

        if (!mongoose.Types.ObjectId.isValid(taskId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid task ID"
            });
        }

        if (typeof completed !== "boolean") {
            return res.status(400).json({
                success: false,
                message: "Completed must be a boolean"
            });
        }

        const task = await RoadmapTask.findOne({
            _id: taskId,
            roadmap: ROADMAP_ID
        });

        if (!task) {
            return res.status(404).json({
                success: false,
                message: "Roadmap task not found"
            });
        }

        const existingProgress = await TaskProgress.findOne({
            user: req.userId,
            task: taskId
        });

        const progress = await TaskProgress.findOneAndUpdate(
            {
                user: req.userId,
                task: taskId
            },
            {
                $set: {
                    completed,
                    completedAt: completed ? new Date() : null
                }
            },
            {
                returnDocument: "after",
                upsert: true,
                runValidators: true,
                setDefaultsOnInsert: true
            }
        );

        const room = await StudyRoom.findOne({
            members: req.userId
        });

        const io = req.app.get("io");

        if (room && io) {
            io.to(`study-room:${room._id}`).emit(
                "roadmap:progress-updated",
                {
                    userId: String(req.userId),
                    taskId: String(task._id),
                    completed
                }
            );
        }

        // Create activity only when a task changes
        // from incomplete to completed.
        if (completed && !existingProgress?.completed && room) {
            const activity = await Activity.create({
                room: room._id,
                user: req.userId,
                type: "TASK_COMPLETED",
                message: `Completed ${task.title}`,
                task: task._id
            });

            if (io) {
                const populatedActivity = await Activity.findById(
                    activity._id
                )
                    .populate("user", "displayName")
                    .populate("task", "title topic difficulty");

                io.to(`study-room:${room._id}`).emit(
                    "activity:new",
                    populatedActivity
                );
            }
        }

        return res.status(200).json({
            success: true,
            message: "Task progress updated",
            progress
        });

    } catch (error) {
        console.error("Update progress error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to update task progress"
        });
    }
});

// GET /api/roadmap/progress/me
// Retrieve the logged-in user's Striver A2Z progress.
router.get("/progress/me", async (req, res) => {
    try {
        const roadmapTasks = await RoadmapTask.find({
            roadmap: ROADMAP_ID
        }).select("_id");

        const taskIds = roadmapTasks.map(task => task._id);

        const progress = await TaskProgress.find({
            user: req.userId,
            task: { $in: taskIds }
        }).populate({
            path: "task",
            match: { roadmap: ROADMAP_ID }
        });

        const totalTasks = taskIds.length;

        const completedTasks = progress.filter(
            item => item.completed && item.task
        ).length;

        return res.status(200).json({
            success: true,
            summary: {
                totalTasks,
                completedTasks,
                remainingTasks: totalTasks - completedTasks,
                percentage: totalTasks === 0
                    ? 0
                    : Math.round(
                        (completedTasks / totalTasks) * 100
                    )
            },
            progress
        });

    } catch (error) {
        console.error("Get my progress error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve your progress"
        });
    }
});

// GET /api/roadmap/progress/partner
// Retrieve the other member's Striver A2Z progress.
router.get("/progress/partner", async (req, res) => {
    try {
        const room = await StudyRoom.findOne({
            members: req.userId
        }).populate("members", "displayName email");

        if (!room) {
            return res.status(404).json({
                success: false,
                message: "You do not belong to a study room"
            });
        }

        const partner = room.members.find(
            member => member._id.toString() !== String(req.userId)
        );

        if (!partner) {
            return res.status(404).json({
                success: false,
                message: "Your study room does not have a partner yet"
            });
        }

        const roadmapTasks = await RoadmapTask.find({
            roadmap: ROADMAP_ID
        }).select("_id");

        const taskIds = roadmapTasks.map(task => task._id);

        const progress = await TaskProgress.find({
            user: partner._id,
            task: { $in: taskIds }
        }).populate({
            path: "task",
            match: { roadmap: ROADMAP_ID }
        });

        const totalTasks = taskIds.length;

        const completedTasks = progress.filter(
            item => item.completed && item.task
        ).length;

        return res.status(200).json({
            success: true,
            partner: {
                id: partner._id,
                displayName: partner.displayName
            },
            summary: {
                totalTasks,
                completedTasks,
                remainingTasks: totalTasks - completedTasks,
                percentage: totalTasks === 0
                    ? 0
                    : Math.round(
                        (completedTasks / totalTasks) * 100
                    )
            },
            progress
        });

    } catch (error) {
        console.error("Get partner progress error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve partner progress"
        });
    }
});

module.exports = router;