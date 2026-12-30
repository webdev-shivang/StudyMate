import { appState } from "./state.js";

// `io` is the global provided by /socket.io/socket.io.js.

/** Server events that are re-dispatched unchanged as window events. */
const FORWARDED_EVENTS = {
    "presence:list": "studymate:presence-list",
    "presence:updated": "studymate:presence",
    "status:updated": "studymate:status",
    "session:status-updated": "studymate:session-status",
    "activity:new": "studymate:activity",
    "chat:new": "studymate:chat",
    "roadmap:progress-updated": "studymate:roadmap-progress",
    "study-room:members-updated": "studymate:room-members-updated"
};

let socket = null;

/** Dispatches a `studymate:*` event on the window. */
function dispatch(name, detail) {
    window.dispatchEvent(new CustomEvent(name, { detail }));
}

/**
 * Opens the real-time connection for the logged-in user. Does nothing
 * if already connected.
 */
export function connectStudyMateSocket() {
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

    const authGeneration = appState.authGeneration;
    const currentSocket = io({ auth: { token } });

    socket = currentSocket;
    appState.socket = currentSocket;
    appState.socketReady = false;

    /** Ignores events from a replaced socket or an earlier login. */
    function listen(eventName, handler) {
        currentSocket.on(eventName, (...args) => {
            const isCurrent =
                socket === currentSocket &&
                sessionStorage.getItem("token") === token &&
                appState.authGeneration === authGeneration;

            if (isCurrent) handler(...args);
        });
    }

    listen("connect", () => {
        appState.socketReady = false;
        console.log("Connected to StudyMate real-time server; joining room...");
        dispatch("studymate:socket-connecting");
    });

    listen("study-room:ready", (data) => {
        appState.socketReady = true;
        console.log("Study room connection ready:", data.roomId);
        dispatch("studymate:socket-ready", data);
    });

    listen("study-room:error", (data) => {
        appState.socketReady = false;
        dispatch("studymate:socket-error", data);
    });

    listen("connect_error", (error) => {
        appState.socketReady = false;
        console.error("Socket connection failed:", error.message);
        dispatch("studymate:socket-error", { message: error.message });
    });

    listen("disconnect", (reason) => {
        appState.socketReady = false;
        console.log("Disconnected from StudyMate:", reason);
        dispatch("studymate:socket-disconnected");
    });

    for (const [serverEvent, windowEvent] of Object.entries(FORWARDED_EVENTS)) {
        listen(serverEvent, (data) => dispatch(windowEvent, data));
    }
}

/**
 * Asks the server to join this connection to the user's study room.
 *
 * @returns {Promise<{success: boolean, message: string}>}
 */
export function joinStudyMateRoom() {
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

/** Closes the real-time connection. */
export function disconnectStudyMateSocket() {
    const currentSocket = socket;

    // Invalidate the socket before disconnecting it.
    socket = null;
    appState.socket = null;
    appState.socketReady = false;

    if (currentSocket) {
        currentSocket.disconnect();
    }
}
