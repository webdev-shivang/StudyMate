import mongoose from "mongoose";

const activitySchema = new mongoose.Schema(
    {
        room: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "StudyRoom",
            required: true
        },

        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },

        type: {
            type: String,
            enum: [
                "STATUS_CHANGED",
                "TOPIC_CHANGED",
                "TASK_COMPLETED"
            ],
            required: true
        },

        message: {
            type: String,
            required: true,
            trim: true,
            maxlength: 200
        },

        task: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "RoadmapTask",
            default: null
        }
    },
    {
        timestamps: true
    }
);

activitySchema.index({
    room: 1,
    createdAt: -1
});

/** Study room activity: status change, topic change or completed task. */
const Activity = mongoose.model(
    "Activity",
    activitySchema
);

export default Activity;
