const mongoose = require("mongoose");

const { MONGODB_URI } = require("./config");

async function connectDB() {
    if (!MONGODB_URI) {
        throw new Error("MONGODB_URI is not defined in .env");
    }

    await mongoose.connect(MONGODB_URI);

    console.log("MongoDB connected successfully");
}

module.exports = connectDB;