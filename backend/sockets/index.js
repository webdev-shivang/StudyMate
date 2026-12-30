import { Server } from "socket.io";

import { CLIENT_URL } from "../config/env.js";
import authenticateSocket from "./socketAuth.js";
import { createChatRateLimiter } from "./chatRateLimiter.js";
import registerChatHandlers from "./chatHandlers.js";
import registerRoomHandlers from "./roomHandlers.js";
import { createSessionPauseScheduler } from "./sessionPause.js";

/**
 * Attaches the Socket.IO server to an HTTP server.
 *
 * @param {import("node:http").Server} server
 * @returns {Server}
 */
export default function initializeSocket(server) {
    // Same-origin deployments do not need a separate CORS policy.
    // For separately hosted frontends, CLIENT_URL explicitly
    // allowlists the frontend origin.
    const socketOptions = CLIENT_URL
        ? {
            cors: {
                origin: CLIENT_URL,
                methods: ["GET", "POST"]
            }
        }
        : {};

    const io = new Server(server, {
        ...socketOptions,
        maxHttpBufferSize: 16 * 1024
    });

    const chatRateLimiter = createChatRateLimiter();
    const sessionPauses = createSessionPauseScheduler(io);

    io.use(authenticateSocket);

    io.on("connection", (socket) => {
        // Listeners are registered synchronously, before the
        // asynchronous room lookup started by the room handlers.
        registerChatHandlers(io, socket, chatRateLimiter);
        registerRoomHandlers(io, socket, sessionPauses);
    });

    return io;
}
