import mongoose from "mongoose";

const messageSchema = new mongoose.Schema(
    {
        room: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "StudyRoom",
            required: true
        },

        sender: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },

        content: {
            type: String,
            required: true,
            trim: true,
            minlength: 1,
            maxlength: 2000
        }
    },
    {
        timestamps: true
    }
);

// Efficient chronological retrieval of messages within a room.
messageSchema.index({ room: 1, createdAt: -1 });

/** Chat message sent inside a study room. */
const Message = mongoose.model("Message", messageSchema);

export default Message;
