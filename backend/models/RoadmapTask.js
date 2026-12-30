import mongoose from "mongoose";

const roadmapTaskSchema = new mongoose.Schema(
    {
        // Roadmap identification
        roadmap: {
            type: String,
            enum: ["striver-a2z"],
            required: true,
            trim: true,
            lowercase: true,
            default: "striver-a2z"
        },

        // Original dataset identification
        sourceId: {
            type: Number,
            min: 1,
            default: undefined
        },

        // Topic hierarchy
        topic: {
            type: String,
            required: true,
            trim: true
        },

        subtopic: {
            type: String,
            trim: true,
            default: null
        },

        sectionDescriptor: {
            type: String,
            trim: true,
            default: ""
        },

        // Problem information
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

        // Original resource links
        resources: {
            leetcode: {
                type: String,
                trim: true,
                default: ""
            },

            youtube: {
                type: String,
                trim: true,
                default: ""
            },

            practice: {
                type: String,
                trim: true,
                default: ""
            },

            editorial: {
                type: String,
                trim: true,
                default: ""
            }
        },

        // Legacy field retained for existing implementation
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

// Preserve the existing uniqueness constraint.
roadmapTaskSchema.index(
    { topic: 1, order: 1 },
    { unique: true }
);

// Prevent duplicate source records within a roadmap.
roadmapTaskSchema.index(
    { roadmap: 1, sourceId: 1 },
    {
        unique: true,
        partialFilterExpression: {
            sourceId: { $type: "number" }
        }
    }
);

// Efficient roadmap retrieval.
roadmapTaskSchema.index(
    { roadmap: 1, topic: 1, order: 1 }
);

/** One problem in a study roadmap, with topic hierarchy and resource links. */
const RoadmapTask = mongoose.model(
    "RoadmapTask",
    roadmapTaskSchema
);

export default RoadmapTask;
