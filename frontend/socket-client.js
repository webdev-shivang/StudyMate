
(function () {
    let socket = null;

    function connectStudyMateSocket() {
        const token = sessionStorage.getItem("token");

        if (!token) {
            console.warn("No authentication token available");
            return;
        }

        if (socket?.connected) {
            return;
        }

        if (socket) {
            socket.disconnect();
        }

        socket = io({
            auth: {
                token
            }
        });

        socket.on("connect", () => {
            console.log("Connected to StudyMate real-time server");
        });

        socket.on("connect_error", (error) => {
            console.error("Socket connection failed:", error.message);
        });

        socket.on("disconnect", (reason) => {
            console.log("Disconnected from StudyMate:", reason);
        });

        socket.on("presence:list", (onlineUserIds) => {
            console.log("Currently online users:", onlineUserIds);
        });

        socket.on("presence:updated", (data) => {
            console.log("Presence updated:", data);

            window.dispatchEvent(
                new CustomEvent("studymate:presence", {
                    detail: data
                })
            );
        });

        socket.on("status:updated", (data) => {
            console.log("Partner status updated:", data);

            window.dispatchEvent(
                new CustomEvent("studymate:status", {
                    detail: data
                })
            );
        });

        socket.on("activity:new", (activity) => {
            console.log("New activity:", activity);

            window.dispatchEvent(
                new CustomEvent("studymate:activity", {
                    detail: activity
                })
            );
        });

        socket.on("chat:new", (message) => {
            window.dispatchEvent(
                new CustomEvent("studymate:chat", {
                    detail: message
                })
            );
        });
    }

    function disconnectStudyMateSocket() {
        if (socket) {
            socket.disconnect();
            socket = null;
        }
    }

    window.connectStudyMateSocket = connectStudyMateSocket;
    window.disconnectStudyMateSocket = disconnectStudyMateSocket;
})();
