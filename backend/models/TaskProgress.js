import mongoose from "mongoose";

const taskProgressSchema = new mongoose.Schema(
    {
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },

        task: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "RoadmapTask",
            required: true
        },

        completed: {
            type: Boolean,
            default: false
        },

        completedAt: {
            type: Date,
            default: null
        }
    },
    {
        timestamps: true
    }
);

taskProgressSchema.index(
    { user: 1, task: 1 },
    { unique: true }
);

/** A user's completion state for one roadmap task. */
const TaskProgress = mongoose.model(
    "TaskProgress",
    taskProgressSchema
);

export default TaskProgress;
