import mongoose from "mongoose";

import { MONGODB_URI } from "./env.js";

/**
 * Connects Mongoose to MongoDB.
 *
 * @returns {Promise<void>}
 * @throws {Error} If the URI is missing or the connection fails.
 */
export default async function connectDB() {
    if (!MONGODB_URI) {
        throw new Error("MONGODB_URI is not defined in .env");
    }

    await mongoose.connect(MONGODB_URI);

    console.log("MongoDB connected successfully");
}
