import mongoose from "mongoose";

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

/** Invite-code study room. A user can belong to only one room. */
const StudyRoom = mongoose.model(
    "StudyRoom",
    studyRoomSchema
);

export default StudyRoom;
