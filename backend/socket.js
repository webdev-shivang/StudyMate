const Message = require("./models/Message");
const StudySession = require("./models/StudySession");
const { Server } = require("socket.io");
const jwt = require("jsonwebtoken");

const { JWT_SECRET, CLIENT_URL } = require("./config");
const StudyRoom = require("./models/StudyRoom");

// Map<roomId, Map<userId, activeSocketCount>>
const roomPresence = new Map();

// Map<roomId:userId, timeoutId>
const pendingSessionPauses = new Map();

const RECONNECT_GRACE_PERIOD_MS = 60 * 1000;

function initializeSocket(server) {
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

    // Per-user sliding window: timestamps are pruned on every chat attempt.
    const chatMessageTimestamps = new Map();
    const CHAT_RATE_WINDOW_MS = 60 * 1000;
    const CHAT_RATE_LIMIT = 20;

    function scheduleSessionPause(roomId, userId) {
        const pauseKey = `${roomId}:${userId}`;
        const disconnectedAt = new Date();

        // Replace any existing pending timer.
        const existingTimer = pendingSessionPauses.get(pauseKey);

        if (existingTimer) {
            clearTimeout(existingTimer);
        }

        const timer = setTimeout(async () => {
            pendingSessionPauses.delete(pauseKey);

            try {
                const session = await StudySession.findOneAndUpdate(
                    {
                        user: userId,
                        endedAt: null,
                        pausedAt: null
                    },
                    {
                        $set: {
                            pausedAt: disconnectedAt
                        }
                    },
                    {
                        returnDocument: "after"
                    }
                ).select("_id user");

                if (!session) return;

                io.to(`study-room:${roomId}`).emit(
                    "session:status-updated",
                    {
                        userId: String(userId),
                        isStudying: false
                    }
                );

                console.log(
                    `Automatically paused disconnected user's session: ${session._id}`
                );

            } catch (error) {
                console.error("Automatic session pause error:", error);
            }

        }, RECONNECT_GRACE_PERIOD_MS);

        pendingSessionPauses.set(pauseKey, timer);
    }

    io.use((socket, next) => {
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
    });

    io.on("connection", (socket) => {
        // Register immediately; room lookup below is asynchronous.
        socket.on("chat:send", async (payload, acknowledge) => {
            const ack = typeof acknowledge === "function" ? acknowledge : () => {};

            try {
                const isPlainObject = payload !== null &&
                    typeof payload === "object" &&
                    !Array.isArray(payload) &&
                    (Object.getPrototypeOf(payload) === Object.prototype ||
                        Object.getPrototypeOf(payload) === null);
                const content = isPlainObject && typeof payload.content === "string"
                    ? payload.content.trim()
                    : "";

                if (!isPlainObject || content.length < 1 || content.length > 2000) {
                    return ack({ success: false, message: "Message must contain 1-2000 characters" });
                }

                const userKey = String(socket.userId);
                const now = Date.now();
                // Opportunistically prune all expired users to keep the map bounded.
                for (const [key, timestamps] of chatMessageTimestamps) {
                    const active = timestamps.filter(timestamp => now - timestamp < CHAT_RATE_WINDOW_MS);
                    if (active.length) chatMessageTimestamps.set(key, active);
                    else chatMessageTimestamps.delete(key);
                }
                const userTimestamps = chatMessageTimestamps.get(userKey) || [];
                if (userTimestamps.length >= CHAT_RATE_LIMIT) {
                    return ack({ success: false, message: "Too many messages. Please try again later." });
                }
                userTimestamps.push(now);
                chatMessageTimestamps.set(userKey, userTimestamps);

                const { roomId, userId } = socket.data;
                if (!roomId || !userId || !socket.rooms.has(`study-room:${roomId}`)) {
                    return ack({ success: false, message: "Study room connection is not ready" });
                }

                const message = await Message.create({
                    room: roomId,
                    sender: userId,
                    content
                });

                const populatedMessage = await Message.findById(message._id)
                    .populate("sender", "displayName")
                    .lean();

                if (!populatedMessage) {
                    return ack({ success: false, message: "Message was saved but could not be retrieved" });
                }

                io.to(`study-room:${roomId}`).emit("chat:new", populatedMessage);
                ack({ success: true, message: "Message sent successfully", data: populatedMessage });
            } catch (error) {
                console.error("Send chat message error:", error);
                ack({ success: false, message: "Failed to send message" });
            }
        });

        // Allow users to join their study room after joining through the API.
        socket.on("study-room:join", async (acknowledge) => {
            const ack = typeof acknowledge === "function"
                ? acknowledge
                : () => {};

            try {
                await joinStudyRoom(socket);

                const roomId = socket.data.roomId;

                if (roomId && socket.rooms.has(`study-room:${roomId}`)) {
                    ack({
                        success: true,
                        message: "Study room connection ready"
                    });
                } else {
                    ack({
                        success: false,
                        message: "Could not join study room"
                    });
                }
            } catch (error) {
                console.error("Socket room join error:", error);

                ack({
                    success: false,
                    message: "Failed to join study room"
                });
            }
        });

        socket.on("disconnect", () => {
            if (!socket.data.presenceRegistered) return;
            socket.data.presenceRegistered = false;

            const { roomId, userId } = socket.data;
            if (!roomId || !userId) return;

            const members = roomPresence.get(roomId);
            if (!members) return;

            const count = members.get(userId) || 0;
            if (count <= 1) {
                members.delete(userId);

                io.to(`study-room:${roomId}`).emit("presence:updated", {
                    userId,
                    status: "offline"
                });

                // Pause only after all tabs have disconnected.
                scheduleSessionPause(roomId, userId);

            } else {
                members.set(userId, count - 1);
            }

            if (members.size === 0) roomPresence.delete(roomId);
        });

        joinStudyRoom(socket).catch((error) => {
            console.error("Socket room initialization error:", error);
            socket.disconnect(true);
        });
    });

    function joinStudyRoom(socket) {
        if (socket.data.presenceRegistered) return Promise.resolve();
        if (socket.data.joinPromise) return socket.data.joinPromise;

        socket.data.joinPromise = performJoinStudyRoom(socket)
            .finally(() => {
                socket.data.joinPromise = null;
            });
        return socket.data.joinPromise;
    }

    async function performJoinStudyRoom(socket) {
        if (socket.data.presenceRegistered) return;
        const room = await StudyRoom.findOne({ members: socket.userId });

        if (!room || !socket.connected) {
            socket.emit("study-room:error", {
                message: "You are not a member of a study room"
            });
            return;
        }

        const roomId = room._id.toString();
        const userId = socket.userId.toString();
        const socketRoom = `study-room:${roomId}`;

        socket.data.roomId = roomId;
        socket.data.userId = userId;
        await socket.join(socketRoom);
        const activeSessions = await StudySession.find({
            user: { $in: room.members },
            endedAt: null,
            pausedAt: null
        }).select("user");

        for (const session of activeSessions) {
            socket.emit("session:status-updated", {
                userId: String(session.user),
                isStudying: true
            });
        }
        if (!socket.connected) return;

        // Cancel any pending automatic pause.
        const pauseKey = `${roomId}:${userId}`;
        const pendingTimer = pendingSessionPauses.get(pauseKey);

        if (pendingTimer) {
            clearTimeout(pendingTimer);
            pendingSessionPauses.delete(pauseKey);
        }

        if (!roomPresence.has(roomId)) roomPresence.set(roomId, new Map());
        const members = roomPresence.get(roomId);
        const previousCount = members.get(userId) || 0;
        members.set(userId, previousCount + 1);
        socket.data.presenceRegistered = true;

        if (previousCount === 0) {
            io.to(socketRoom).emit("presence:updated", { userId, status: "online" });
        }

        const onlineUserIds = [...members.entries()]
            .filter(([, count]) => count > 0)
            .map(([id]) => id);

        socket.emit("presence:list", onlineUserIds);
        socket.emit("study-room:ready", { roomId });
    }

    return io;
}

module.exports = initializeSocket;
