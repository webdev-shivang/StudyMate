const Message = require("./models/Message");
const { Server } = require("socket.io");
const jwt = require("jsonwebtoken");

const { JWT_SECRET } = require("./config");
const StudyRoom = require("./models/StudyRoom");

// Tracks active socket connections per room and user.
// Structure: Map<roomId, Map<userId, socketCount>>
const roomPresence = new Map();

function initializeSocket(server) {
    const io = new Server(server, {
        cors: {
            origin: process.env.CLIENT_URL || "http://localhost:3000",
            methods: ["GET", "POST"]
        }
    });

    // Authenticate every socket connection.
    io.use((socket, next) => {
        try {
            const token = socket.handshake.auth?.token;

            if (!token) {
                return next(new Error("Authentication required"));
            }

            const decoded = jwt.verify(token, JWT_SECRET);

            if (!decoded.userId) {
                return next(new Error("Invalid token payload"));
            }

            socket.userId = decoded.userId;

            next();
        } catch (error) {
            next(new Error("Invalid or expired token"));
        }
    });

    io.on("connection", (socket) => {

        // Handle disconnection.
        socket.on("disconnect", () => {
            const { roomId, userId } = socket.data;

            if (!roomId || !userId) {
                return;
            }

            const members = roomPresence.get(roomId);

            if (!members) {
                return;
            }

            const count = members.get(userId) || 0;

            if (count <= 1) {
                members.delete(userId);

                io.to(`study-room:${roomId}`).emit(
                    "presence:updated",
                    {
                        userId,
                        status: "offline"
                    }
                );
            } else {
                members.set(userId, count - 1);
            }

            // Remove empty room presence records.
            if (members.size === 0) {
                roomPresence.delete(roomId);
            }
        });

        // Find the user's study room and join its socket room.
        async function joinStudyRoom() {
            try {
                const room = await StudyRoom.findOne({
                    members: socket.userId
                });

                // A user without a study room can still connect.
                if (!room || !socket.connected) {
                    return;
                }

                const roomId = room._id.toString();
                const userId = socket.userId.toString();
                const socketRoom = `study-room:${roomId}`;

                // Save room information for disconnect handling.
                socket.data.roomId = roomId;
                socket.data.userId = userId;


                // Handle one-to-one chat messages
                socket.on("chat:send", async (payload, acknowledge) => {
                    try {
                        const content = typeof payload?.content === "string"
                            ? payload.content.trim()
                            : "";

                        // Validate message content
                        if (!content || content.length > 2000) {
                            return acknowledge?.({
                                success: false,
                                message: "Message must contain 1-2000 characters"
                            });
                        }

                        // Confirm that the connection has valid room data
                        if (!socket.data.roomId || !socket.data.userId) {
                            return acknowledge?.({
                                success: false,
                                message: "You are not connected to a study room"
                            });
                        }

                        // Save message in MongoDB
                        const message = await Message.create({
                            room: socket.data.roomId,
                            sender: socket.data.userId,
                            content
                        });

                        // Populate sender information
                        const populatedMessage = await Message.findById(message._id)
                            .populate("sender", "displayName")
                            .lean();

                        // Broadcast to both room members
                        io.to(`study-room:${socket.data.roomId}`).emit(
                            "chat:new",
                            populatedMessage
                        );

                        // Confirm successful delivery to sender
                        acknowledge?.({
                            success: true,
                            message: "Message sent successfully",
                            data: populatedMessage
                        });

                    } catch (error) {
                        console.error("Send chat message error:", error);

                        acknowledge?.({
                            success: false,
                            message: "Failed to send message"
                        });
                    }
                });


                // Join the Socket.IO room.
                socket.join(socketRoom);

                if (!roomPresence.has(roomId)) {
                    roomPresence.set(roomId, new Map());
                }

                const members = roomPresence.get(roomId);

                const previousCount = members.get(userId) || 0;

                members.set(userId, previousCount + 1);

                // Announce online only on the first connection.
                if (previousCount === 0) {
                    io.to(socketRoom).emit("presence:updated", {
                        userId,
                        status: "online"
                    });
                }

                // Send current online members to this socket.
                const onlineUserIds = [...members.entries()]
                    .filter(([, count]) => count > 0)
                    .map(([id]) => id);

                socket.emit("presence:list", onlineUserIds);

            } catch (error) {
                console.error("Socket connection error:", error);
                socket.disconnect(true);
            }
        }

        joinStudyRoom();
    });

    return io;
}

module.exports = initializeSocket;
