import jwt from "jsonwebtoken";

import { JWT_SECRET } from "../config/env.js";

/**
 * Requires a valid `Authorization: Bearer <token>` header and
 * sets `req.userId` from the token. Responds with 401 otherwise.
 *
 * @type {import("express").RequestHandler}
 */
export default function authenticateToken(req, res, next) {
    const authHeader = req.headers.authorization;

    const token = authHeader?.startsWith("Bearer ")
        ? authHeader.split(" ")[1]
        : null;

    if (!token) {
        return res.status(401).json({
            success: false,
            message: "Authentication required"
        });
    }

    try {
        const decoded = jwt.verify(token, JWT_SECRET);

        req.userId = decoded.userId;

        next();

    } catch (error) {
        return res.status(401).json({
            success: false,
            message: "Invalid or expired token"
        });
    }
}
