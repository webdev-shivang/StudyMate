(function () {
    const messagesContainer = document.getElementById("chat-messages");
    const chatForm = document.getElementById("chat-form");
    const chatInput = document.getElementById("chat-input");
    const sendButton = document.getElementById("chat-send-button");
    const errorElement = document.getElementById("chat-error");
    const partnerStatus = document.getElementById("chat-partner-status");

    if (!messagesContainer || !chatForm || !chatInput || !sendButton || !errorElement) return;

    const messagesById = new Map();
    let authenticated = false;

    function getCurrentUserId() {
        try {
            const user = JSON.parse(sessionStorage.getItem("user") || "{}");
            return String(user.id || user._id || "");
        } catch {
            return "";
        }
    }

    function renderMessages() {
        const messages = [...messagesById.values()].sort(
            (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
        );
        messagesContainer.replaceChildren();

        if (messages.length === 0) {
            const empty = document.createElement("p");
            empty.className = "chat-placeholder";
            empty.textContent = "No messages yet. Start a conversation!";
            messagesContainer.appendChild(empty);
            return;
        }

        const currentUserId = getCurrentUserId();
        for (const message of messages) {
            const senderId = String(message.sender?._id || message.sender?.id || message.sender || "");
            const isOwnMessage = senderId === currentUserId;
            const messageElement = document.createElement("div");
            messageElement.className = isOwnMessage
                ? "chat-message own-message"
                : "chat-message partner-message";
            messageElement.dataset.messageId = String(message._id);

            const senderElement = document.createElement("strong");
            senderElement.textContent = isOwnMessage ? "You" : message.sender?.displayName || "Partner";

            const contentElement = document.createElement("p");
            contentElement.textContent = message.content;

            const timeElement = document.createElement("small");
            const createdAt = new Date(message.createdAt);
            timeElement.textContent = Number.isNaN(createdAt.getTime()) ? "" :
                createdAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

            messageElement.append(senderElement, contentElement, timeElement);
            messagesContainer.appendChild(messageElement);
        }
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
    }

    function addMessage(message) {
        if (!message?._id) return;
        messagesById.set(String(message._id), message);
        renderMessages();
    }

    async function loadMessages() {
        if (!authenticated) return;

        try {
            errorElement.textContent = "";
            const response = await window.api.get("/chat/messages");
            if (!Array.isArray(response?.messages)) {
                throw new Error("Unexpected chat history response");
            }

            // Merge history; do not erase messages that arrived while the request was in flight.
            for (const message of response.messages) {
                if (message?._id) messagesById.set(String(message._id), message);
            }
            renderMessages();
        } catch (error) {
            errorElement.textContent = error.message;
        }
    }

    function updateConnectionStatus() {
        if (partnerStatus) {
            if (!authenticated) partnerStatus.textContent = "Sign in to use chat";
            else if (window.studyMateSocketReady) partnerStatus.textContent = "Connected to study room";
            else if (window.studyMateSocket?.connected) partnerStatus.textContent = "Joining study room...";
            else partnerStatus.textContent = "Reconnecting...";
        }
        sendButton.disabled = !window.studyMateSocketReady;
    }

    chatForm.addEventListener("submit", (event) => {
        event.preventDefault();
        const content = chatInput.value.trim();
        const socket = window.studyMateSocket;
        if (!content) return;

        if (!authenticated) {
            errorElement.textContent = "Please sign in before sending messages.";
            return;
        }
        if (!socket?.connected || !window.studyMateSocketReady) {
            errorElement.textContent = "Study room connection is not ready. Please wait.";
            updateConnectionStatus();
            return;
        }

        sendButton.disabled = true;
        errorElement.textContent = "";
        socket.timeout(10000).emit("chat:send", { content }, (timeoutError, response) => {
            updateConnectionStatus();
            if (timeoutError) {
                errorElement.textContent = "Message sending timed out. Check your connection.";
                return;
            }
            if (!response?.success) {
                errorElement.textContent = response?.message || "Message could not be sent.";
                return;
            }

            // chat:new broadcasts the persisted message to the sender too.
            chatInput.value = "";
            chatInput.focus();
        });
    });

    window.addEventListener("studymate:authenticated", () => {
        authenticated = true;
        messagesById.clear();
        renderMessages();
        updateConnectionStatus();
        loadMessages();
    });

    window.addEventListener("studymate:chat", (event) => addMessage(event.detail));
    window.addEventListener("studymate:socket-ready", updateConnectionStatus);
    window.addEventListener("studymate:socket-connecting", updateConnectionStatus);
    window.addEventListener("studymate:socket-disconnected", updateConnectionStatus);
    window.addEventListener("studymate:socket-error", (event) => {
        updateConnectionStatus();
        errorElement.textContent = event.detail?.message || "Real-time connection failed.";
    });

    // auth.js is loaded before this file and dispatches this event only after
    // the token has been validated (including restored sessions).
    updateConnectionStatus();
})();
