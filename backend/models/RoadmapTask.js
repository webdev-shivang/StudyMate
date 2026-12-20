
const mongoose = require("mongoose");

const roadmapTaskSchema = new mongoose.Schema(
    {
        topic: {
            type: String,
            required: true,
            trim: true
        },

        title: {
            type: String,
            required: true,
            trim: true
        },

        description: {
            type: String,
            trim: true,
            default: ""
        },

        difficulty: {
            type: String,
            enum: ["Easy", "Medium", "Hard"],
            required: true
        },

        order: {
            type: Number,
            required: true,
            min: 1
        },

        resourceUrl: {
            type: String,
            trim: true,
            default: ""
        }
    },
    {
        timestamps: true
    }
);

roadmapTaskSchema.index(
    { topic: 1, order: 1 },
    { unique: true }
);

const RoadmapTask = mongoose.model(
    "RoadmapTask",
    roadmapTaskSchema
);

module.exports = RoadmapTask;
