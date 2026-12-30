import jwt from "jsonwebtoken";

import { JWT_SECRET } from "../config/env.js";

/**
 * Socket.IO middleware. Verifies `handshake.auth.token`
 * and sets `socket.userId`.
 *
 * @param {import("socket.io").Socket} socket
 * @param {(error?: Error) => void} next
 */
export default function authenticateSocket(socket, next) {
    try {
        const token = socket.handshake.auth?.token;
        if (!token) return next(new Error("Authentication required"));

        const decoded = jwt.verify(token, JWT_SECRET);
        if (!decoded.userId) return next(new Error("Invalid token payload"));

        socket.userId = decoded.userId;
        next();
    } catch (error) {
        next(new Error("Invalid or expired token"));
    }
}
