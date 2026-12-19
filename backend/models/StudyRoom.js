const mongoose = require("mongoose");

const studyRoomSchema = new mongoose.Schema(
    {
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },

        members: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: "User",
                required: true
            }
        ],

        inviteCode: {
            type: String,
            required: true,
            unique: true,
            uppercase: true,
            trim: true
        }
    },
    {
        timestamps: true
    }
);

studyRoomSchema.index(
    { members: 1 },
    { unique: true }
);

const StudyRoom = mongoose.model(
    "StudyRoom",
    studyRoomSchema
);

module.exports = StudyRoom;