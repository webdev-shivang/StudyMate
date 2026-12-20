const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
    {
        displayName: {
            type: String,
            required: true,
            trim: true,
            minlength: 2,
            maxlength: 50
        },

        email: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true
        },

        passwordHash: {
            type: String,
            required: true
        },

        currentStatus: {
            type: String,
            enum: ["Studying", "Taking a Break", "Offline"],
            default: "Offline"
        },

        currentTopic: {
            type: String,
            trim: true,
            maxlength: 100,
            default: ""
        }

    },
    {
        timestamps: true
    }
);

const User = mongoose.model("User", userSchema);

module.exports = User;