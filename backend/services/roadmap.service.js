import RoadmapTask from "../models/RoadmapTask.js";
import TaskProgress from "../models/TaskProgress.js";
import Activity from "../models/Activity.js";
import { calculatePercentage } from "../utils/progress.js";

export const ROADMAP_ID = "striver-a2z";

/** @returns {Promise<object[]>} All roadmap tasks, sorted by topic and order. */
export function getRoadmapTasks() {
    return RoadmapTask.find({
        roadmap: ROADMAP_ID
    }).sort({ topic: 1, order: 1 });
}

/** @returns {Promise<string[]>} Sorted, unique topic names. */
export async function getTopics() {
    const topics = await RoadmapTask.distinct(
        "topic",
        { roadmap: ROADMAP_ID }
    );

    return topics.sort();
}

/**
 * @param {string} topic Topic name, matched exactly but ignoring case.
 * @returns {Promise<object[]>} The topic's tasks in order.
 */
export function getTasksByTopic(topic) {
    const escapedTopic = topic.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    return RoadmapTask.find({
        roadmap: ROADMAP_ID,
        topic: {
            $regex: `^${escapedTopic}$`,
            $options: "i"
        }
    }).sort({ order: 1 });
}

/** @returns {Promise<object|null>} A task belonging to this roadmap. */
export function findRoadmapTask(taskId) {
    return RoadmapTask.findOne({
        _id: taskId,
        roadmap: ROADMAP_ID
    });
}

/**
 * Creates or updates a user's completion state for a task.
 *
 * @param {string} userId
 * @param {string} taskId
 * @param {boolean} completed
 * @returns {Promise<{progress: object, newlyCompleted: boolean}>}
 *   `newlyCompleted` is true only when the task goes from incomplete to complete.
 */
export async function setTaskProgress(userId, taskId, completed) {
    const existingProgress = await TaskProgress.findOne({
        user: userId,
        task: taskId
    });

    const progress = await TaskProgress.findOneAndUpdate(
        {
            user: userId,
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

    return {
        progress,
        newlyCompleted: completed && !existingProgress?.completed
    };
}

/** @returns {Promise<object>} The saved "task completed" activity. */
export function createTaskCompletedActivity(roomId, userId, task) {
    return Activity.create({
        room: roomId,
        user: userId,
        type: "TASK_COMPLETED",
        message: `Completed ${task.title}`,
        task: task._id
    });
}

/**
 * Reads an activity with user and task details, ready to broadcast.
 *
 * @returns {Promise<object|null>}
 */
export function getPopulatedActivity(activityId) {
    return Activity.findById(activityId)
        .populate("user", "displayName")
        .populate("task", "title topic difficulty");
}

/**
 * @param {string|import("mongoose").Types.ObjectId} userId
 * @returns {Promise<{summary: object, progress: object[]}>}
 *   Roadmap totals and the user's progress records.
 */
export async function getRoadmapProgress(userId) {
    const roadmapTasks = await RoadmapTask.find({
        roadmap: ROADMAP_ID
    }).select("_id");

    const taskIds = roadmapTasks.map(task => task._id);

    const progress = await TaskProgress.find({
        user: userId,
        task: { $in: taskIds }
    }).populate({
        path: "task",
        match: { roadmap: ROADMAP_ID }
    });

    const totalTasks = taskIds.length;

    const completedTasks = progress.filter(
        item => item.completed && item.task
    ).length;

    return {
        summary: {
            totalTasks,
            completedTasks,
            remainingTasks: totalTasks - completedTasks,
            percentage: calculatePercentage(completedTasks, totalTasks)
        },
        progress
    };
}
