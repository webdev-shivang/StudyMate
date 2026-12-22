(function () {
    let socket = null;

    function connectStudyMateSocket() {
        const token = sessionStorage.getItem("token");
        if (!token) {
            console.warn("No authentication token available");
            return;
        }

        if (socket?.connected) return;
        if (socket) socket.disconnect();

        socket = io({ auth: { token } });
        window.studyMateSocket = socket;
        window.studyMateSocketReady = false;

        socket.on("connect", () => {
            window.studyMateSocketReady = false;
            console.log("Connected to StudyMate real-time server; joining room...");
            window.dispatchEvent(new CustomEvent("studymate:socket-connecting"));
        });

        socket.on("study-room:ready", (data) => {
            window.studyMateSocketReady = true;
            console.log("Study room connection ready:", data.roomId);
            window.dispatchEvent(new CustomEvent("studymate:socket-ready", { detail: data }));
        });

        socket.on("study-room:error", (data) => {
            window.studyMateSocketReady = false;
            window.dispatchEvent(new CustomEvent("studymate:socket-error", { detail: data }));
        });

        socket.on("connect_error", (error) => {
            window.studyMateSocketReady = false;
            console.error("Socket connection failed:", error.message);
            window.dispatchEvent(new CustomEvent("studymate:socket-error", {
                detail: { message: error.message }
            }));
        });

        socket.on("disconnect", (reason) => {
            window.studyMateSocketReady = false;
            console.log("Disconnected from StudyMate:", reason);
            window.dispatchEvent(new CustomEvent("studymate:socket-disconnected"));
        });

        socket.on("presence:list", (onlineUserIds) => {
            window.dispatchEvent(new CustomEvent("studymate:presence-list", { detail: onlineUserIds }));
        });
        socket.on("presence:updated", (data) => {
            window.dispatchEvent(new CustomEvent("studymate:presence", { detail: data }));
        });
        socket.on("status:updated", (data) => {
            window.dispatchEvent(new CustomEvent("studymate:status", { detail: data }));
        });
        socket.on("session:status-updated", (data) => {
            window.dispatchEvent(
                new CustomEvent("studymate:session-status", {
                    detail: data
                })
            );
        });
        socket.on("activity:new", (activity) => {
            window.dispatchEvent(new CustomEvent("studymate:activity", { detail: activity }));
        });
        socket.on("chat:new", (message) => {
            window.dispatchEvent(new CustomEvent("studymate:chat", { detail: message }));
        });
        socket.on("roadmap:progress-updated", data => {
            window.dispatchEvent(
                new CustomEvent("studymate:roadmap-progress", {
                    detail: data
                })
            );
        });
    }

    function disconnectStudyMateSocket() {
        if (socket) {
            socket.disconnect();
            socket = null;
        }
        window.studyMateSocket = null;
        window.studyMateSocketReady = false;
    }

    window.connectStudyMateSocket = connectStudyMateSocket;
    window.disconnectStudyMateSocket = disconnectStudyMateSocket;
})();
