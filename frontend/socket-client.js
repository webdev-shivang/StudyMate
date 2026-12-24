
(function () {
    let socket = null;

    function connectStudyMateSocket() {
        const token = sessionStorage.getItem("token");

        if (!token) {
            disconnectStudyMateSocket();
            console.warn("No authentication token available");
            return;
        }

        if (socket?.connected) return;

        if (socket) {
            const previousSocket = socket;
            socket = null;
            previousSocket.disconnect();
        }

        const authGeneration = window.studyMateAuthGeneration;
        const currentSocket = io({ auth: { token } });

        socket = currentSocket;
        window.studyMateSocket = currentSocket;
        window.studyMateSocketReady = false;

        function isCurrentSocket() {
            return (
                socket === currentSocket &&
                sessionStorage.getItem("token") === token &&
                window.studyMateAuthGeneration === authGeneration
            );
        }

        function listen(eventName, handler) {
            currentSocket.on(eventName, (...args) => {
                if (!isCurrentSocket()) return;
                handler(...args);
            });
        }

        listen("connect", () => {
            window.studyMateSocketReady = false;
            console.log("Connected to StudyMate real-time server; joining room...");
            window.dispatchEvent(new CustomEvent("studymate:socket-connecting"));
        });

        listen("study-room:ready", (data) => {
            window.studyMateSocketReady = true;
            console.log("Study room connection ready:", data.roomId);
            window.dispatchEvent(new CustomEvent("studymate:socket-ready", { detail: data }));
        });

        listen("study-room:error", (data) => {
            window.studyMateSocketReady = false;
            window.dispatchEvent(new CustomEvent("studymate:socket-error", { detail: data }));
        });

        listen("connect_error", (error) => {
            window.studyMateSocketReady = false;
            console.error("Socket connection failed:", error.message);
            window.dispatchEvent(new CustomEvent("studymate:socket-error", {
                detail: { message: error.message }
            }));
        });

        listen("disconnect", (reason) => {
            window.studyMateSocketReady = false;
            console.log("Disconnected from StudyMate:", reason);
            window.dispatchEvent(new CustomEvent("studymate:socket-disconnected"));
        });

        listen("presence:list", (onlineUserIds) => {
            window.dispatchEvent(new CustomEvent("studymate:presence-list", { detail: onlineUserIds }));
        });

        listen("presence:updated", (data) => {
            window.dispatchEvent(new CustomEvent("studymate:presence", { detail: data }));
        });

        listen("status:updated", (data) => {
            window.dispatchEvent(new CustomEvent("studymate:status", { detail: data }));
        });

        listen("session:status-updated", (data) => {
            window.dispatchEvent(new CustomEvent("studymate:session-status", { detail: data }));
        });

        listen("activity:new", (activity) => {
            window.dispatchEvent(new CustomEvent("studymate:activity", { detail: activity }));
        });

        listen("chat:new", (message) => {
            window.dispatchEvent(new CustomEvent("studymate:chat", { detail: message }));
        });

        listen("roadmap:progress-updated", (data) => {
            window.dispatchEvent(new CustomEvent("studymate:roadmap-progress", { detail: data }));
        });

        listen("study-room:members-updated", (data) => {
            window.dispatchEvent(new CustomEvent(
                "studymate:room-members-updated",
                { detail: data }
            ));
        });

    }

    function joinStudyMateRoom() {
        return new Promise((resolve, reject) => {
            if (!socket?.connected) {
                reject(new Error("Socket connection is not ready"));
                return;
            }

            socket.emit("study-room:join", (response) => {
                if (response?.success) {
                    resolve(response);
                } else {
                    reject(new Error(
                        response?.message || "Failed to join study room"
                    ));
                }
            });
        });
    }

    function disconnectStudyMateSocket() {
        const currentSocket = socket;

        // Invalidate the socket before disconnecting it.
        socket = null;
        window.studyMateSocket = null;
        window.studyMateSocketReady = false;

        if (currentSocket) {
            currentSocket.disconnect();
        }
    }

    window.connectStudyMateSocket = connectStudyMateSocket;
    window.disconnectStudyMateSocket = disconnectStudyMateSocket;
    window.joinStudyMateRoom = joinStudyMateRoom;    
})();
