import mongoose from "mongoose";

const studySessionSchema = new mongoose.Schema(
    {
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },

        startedAt: {
            type: Date,
            required: true,
            default: Date.now
        },

        pausedAt: {
            type: Date,
            default: null
        },

        totalPausedSeconds: {
            type: Number,
            default: 0,
            min: 0
        },

        endedAt: {
            type: Date,
            default: null
        },

        durationSeconds: {
            type: Number,
            default: null,
            min: 0
        }
    },
    {
        timestamps: true
    }
);

// A user can have only one active session at a time.
studySessionSchema.index(
    { user: 1 },
    {
        unique: true,
        partialFilterExpression: {
            endedAt: null
        }
    }
);

// Retrieve a user's session history efficiently.
studySessionSchema.index({
    user: 1,
    startedAt: -1
});

/** Timed study session. A user can have only one unfinished session. */
const StudySession = mongoose.model(
    "StudySession",
    studySessionSchema
);

export default StudySession;
