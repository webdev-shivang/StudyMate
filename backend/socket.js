const Message = require("./models/Message");
const StudySession = require("./models/StudySession");
const { Server } = require("socket.io");
const jwt = require("jsonwebtoken");

const { JWT_SECRET } = require("./config");
const StudyRoom = require("./models/StudyRoom");

// Map<roomId, Map<userId, activeSocketCount>>
const roomPresence = new Map();

function initializeSocket(server) {
    const io = new Server(server, {
        cors: {
            origin: process.env.CLIENT_URL || "http://localhost:3000",
            methods: ["GET", "POST"]
        }
    });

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
                const content = typeof payload?.content === "string"
                    ? payload.content.trim()
                    : "";

                if (!content || content.length > 2000) {
                    return ack({ success: false, message: "Message must contain 1-2000 characters" });
                }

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

        socket.on("disconnect", () => {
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

    async function joinStudyRoom(socket) {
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
            endedAt: null
        }).select("user");

        for (const session of activeSessions) {
            socket.emit("session:status-updated", {
                userId: String(session.user),
                isStudying: true
            });
        }
        if (!socket.connected) return;

        if (!roomPresence.has(roomId)) roomPresence.set(roomId, new Map());
        const members = roomPresence.get(roomId);
        const previousCount = members.get(userId) || 0;
        members.set(userId, previousCount + 1);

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
