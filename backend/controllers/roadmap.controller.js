import mongoose from "mongoose";

import StudyRoom from "../models/StudyRoom.js";
import * as roadmapService from "../services/roadmap.service.js";
import { emitToStudyRoom } from "../services/realtime.service.js";

/** GET /api/roadmap - the complete Striver A2Z roadmap. */
export async function getRoadmap(req, res) {
    try {
        const tasks = await roadmapService.getRoadmapTasks();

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
}

/** GET /api/roadmap/topics - unique topic names. */
export async function getTopics(req, res) {
    try {
        const topics = await roadmapService.getTopics();

        return res.status(200).json({
            success: true,
            topics
        });
    } catch (error) {
        console.error("Get topics error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve topics"
        });
    }
}

/** GET /api/roadmap/topics/:topic - tasks belonging to one topic. */
export async function getTopicTasks(req, res) {
    try {
        const topic = req.params.topic.trim();
        const tasks = await roadmapService.getTasksByTopic(topic);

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
}

/**
 * PATCH /api/roadmap/progress/:taskId - sets the user's completion state,
 * notifies the room and records an activity on first completion.
 */
export async function updateTaskProgress(req, res) {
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

        const task = await roadmapService.findRoadmapTask(taskId);

        if (!task) {
            return res.status(404).json({
                success: false,
                message: "Roadmap task not found"
            });
        }

        const { progress, newlyCompleted } =
            await roadmapService.setTaskProgress(req.userId, taskId, completed);

        const room = await StudyRoom.findOne({
            members: req.userId
        });

        const io = req.app.get("io");

        if (room) {
            emitToStudyRoom(io, room._id, "roadmap:progress-updated", {
                userId: String(req.userId),
                taskId: String(task._id),
                completed
            });
        }

        // Create activity only when a task changes
        // from incomplete to completed.
        if (newlyCompleted && room) {
            const activity = await roadmapService.createTaskCompletedActivity(
                room._id,
                req.userId,
                task
            );

            if (io) {
                const populatedActivity =
                    await roadmapService.getPopulatedActivity(activity._id);

                emitToStudyRoom(io, room._id, "activity:new", populatedActivity);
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
}

/** GET /api/roadmap/progress/me - the user's roadmap progress. */
export async function getMyProgress(req, res) {
    try {
        const { summary, progress } =
            await roadmapService.getRoadmapProgress(req.userId);

        return res.status(200).json({
            success: true,
            summary,
            progress
        });

    } catch (error) {
        console.error("Get my progress error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve your progress"
        });
    }
}

/** GET /api/roadmap/progress/partner - the other member's progress. */
export async function getPartnerProgress(req, res) {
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

        const { summary, progress } =
            await roadmapService.getRoadmapProgress(partner._id);

        return res.status(200).json({
            success: true,
            partner: {
                id: partner._id,
                displayName: partner.displayName
            },
            summary,
            progress
        });

    } catch (error) {
        console.error("Get partner progress error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve partner progress"
        });
    }
}
