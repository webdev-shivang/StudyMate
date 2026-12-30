import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";

import User from "../models/User.js";
import { JWT_SECRET, JWT_EXPIRES_IN } from "../config/env.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * bcrypt only processes the first 72 bytes, so passwords outside
 * the safe range are rejected.
 */
function validatePassword(password) {
    if (typeof password !== "string") return false;

    const byteLength = Buffer.byteLength(password, "utf8");

    return byteLength >= 8 && byteLength <= 72;
}

/** @returns {string} A signed authentication token for the user. */
function generateToken(userId) {
    return jwt.sign(
        { userId },
        JWT_SECRET,
        { expiresIn: JWT_EXPIRES_IN }
    );
}

/** @returns {object} The user fields that are safe to return to a client. */
function toPublicUser(user) {
    return {
        id: user._id,
        displayName: user.displayName,
        email: user.email
    };
}

/** POST /api/auth/register - creates an account and returns a token. */
export async function register(req, res) {
    try {
        const { displayName, email, password } = req.body;

        if (
            typeof displayName !== "string" ||
            typeof email !== "string" ||
            typeof password !== "string"
        ) {
            return res.status(400).json({
                success: false,
                message: "All fields are required"
            });
        }

        const normalizedName = displayName.trim();
        const normalizedEmail = email.trim().toLowerCase();

        if (
            normalizedName.length < 2 ||
            normalizedName.length > 50
        ) {
            return res.status(400).json({
                success: false,
                message: "Display name must be between 2 and 50 characters"
            });
        }

        if (!EMAIL_PATTERN.test(normalizedEmail)) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid email address"
            });
        }

        if (!validatePassword(password)) {
            return res.status(400).json({
                success: false,
                message: "Password must contain 8-72 UTF-8 bytes"
            });
        }

        const existingUser = await User.findOne({
            email: normalizedEmail
        });

        if (existingUser) {
            return res.status(409).json({
                success: false,
                message: "Email is already registered"
            });
        }

        const passwordHash = await bcrypt.hash(password, 12);

        const user = await User.create({
            displayName: normalizedName,
            email: normalizedEmail,
            passwordHash
        });

        const token = generateToken(user._id.toString());

        return res.status(201).json({
            success: true,
            message: "Registration successful",
            token,
            user: toPublicUser(user)
        });

    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "Email is already registered"
            });
        }

        console.error("Registration error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Registration failed"
        });
    }
}

/** POST /api/auth/login - checks credentials and returns a token. */
export async function login(req, res) {
    try {
        const { email, password } = req.body;

        if (
            typeof email !== "string" ||
            typeof password !== "string"
        ) {
            return res.status(400).json({
                success: false,
                message: "Email and password are required"
            });
        }

        if (!validatePassword(password)) {
            return res.status(400).json({
                success: false,
                message: "Password must contain 8-72 UTF-8 bytes"
            });
        }

        const normalizedEmail = email.trim().toLowerCase();

        const user = await User.findOne({
            email: normalizedEmail
        });

        const passwordMatch = user
            ? await bcrypt.compare(password, user.passwordHash)
            : false;

        if (!passwordMatch) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password"
            });
        }

        const token = generateToken(user._id.toString());

        return res.status(200).json({
            success: true,
            message: "Login successful",
            token,
            user: toPublicUser(user)
        });

    } catch (error) {
        console.error("Login error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Login failed"
        });
    }
}

/** GET /api/auth/me - returns the authenticated user without the hash. */
export async function getCurrentUser(req, res) {
    try {
        const user = await User.findById(req.userId)
            .select("-passwordHash");

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        return res.status(200).json({
            success: true,
            user
        });

    } catch (error) {
        console.error("User retrieval error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Unable to retrieve user"
        });
    }
}
