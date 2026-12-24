(function () {
    const messagesContainer = document.getElementById("chat-messages");
    const chatForm = document.getElementById("chat-form");
    const chatInput = document.getElementById("chat-input");
    const sendButton = document.getElementById("chat-send-button");
    const errorElement = document.getElementById("chat-error");
    const partnerStatus = document.getElementById("chat-partner-status");

    if (!messagesContainer || !chatForm || !chatInput || !sendButton || !errorElement) return;

    const messagesById = new Map();
    const originalSendButtonText = sendButton.textContent;

    let authenticated = false;
    let chatRequestId = 0;
    let sendingMessage = false;
    let loadingMessages = false;

    // Separate live region for concise announcements.
    const announcementElement = document.createElement("div");
    announcementElement.className = "visually-hidden";
    announcementElement.setAttribute("role", "status");
    announcementElement.setAttribute("aria-live", "polite");
    announcementElement.setAttribute("aria-atomic", "true");

    messagesContainer.parentElement?.appendChild(announcementElement);

    // Keep the chat history readable without announcing every DOM update.
    messagesContainer.setAttribute("role", "log");
    messagesContainer.setAttribute("aria-label", "Chat messages");
    messagesContainer.setAttribute("aria-live", "off");
    messagesContainer.setAttribute("aria-relevant", "additions");

    chatInput.setAttribute("aria-label", "Type your message");

    sendButton.setAttribute("aria-label", "Send message");

    if (partnerStatus) {
        partnerStatus.setAttribute("role", "status");
        partnerStatus.setAttribute("aria-live", "polite");
        partnerStatus.setAttribute("aria-atomic", "true");
    }

    errorElement.setAttribute("role", "alert");
    errorElement.setAttribute("aria-live", "assertive");

    function announce(message) {
        announcementElement.textContent = "";

        // Allow repeated announcements of the same message.
        requestAnimationFrame(() => {
            announcementElement.textContent = message;
        });
    }

    function getCurrentUserId() {
        try {
            const user = JSON.parse(sessionStorage.getItem("user") || "{}");
            return String(user.id || user._id || "");
        } catch {
            return "";
        }
    }

    function createMessageElement(message) {
        const currentUserId = getCurrentUserId();

        const senderId = String(
            message.sender?._id ||
            message.sender?.id ||
            message.sender ||
            ""
        );

        const isOwnMessage = senderId === currentUserId;

        const senderName = isOwnMessage
            ? "You"
            : message.sender?.displayName || "Partner";

        const messageElement = document.createElement("div");
        messageElement.className = isOwnMessage
            ? "chat-message own-message"
            : "chat-message partner-message";

        messageElement.dataset.messageId = String(message._id);

        const senderElement = document.createElement("strong");
        senderElement.textContent = senderName;

        const contentElement = document.createElement("p");
        contentElement.textContent = message.content;

        const timeElement = document.createElement("small");
        const createdAt = new Date(message.createdAt);

        const formattedTime = Number.isNaN(createdAt.getTime())
            ? ""
            : createdAt.toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit"
            });

        timeElement.textContent = formattedTime;

        messageElement.setAttribute(
            "aria-label",
            `${senderName}: ${message.content}${formattedTime ? `, ${formattedTime}` : ""}`
        );

        messageElement.append(
            senderElement,
            contentElement,
            timeElement
        );

        return messageElement;
    }

    function renderMessages() {
        const messages = [...messagesById.values()].sort(
            (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
        );

        messagesContainer.replaceChildren();

        if (messages.length === 0) {
            const empty = document.createElement("p");
            empty.className = "chat-placeholder";

            empty.textContent = loadingMessages
                ? "Loading messages..."
                : "No messages yet. Start a conversation!";

            messagesContainer.appendChild(empty);
            return;
        }

        for (const message of messages) {
            messagesContainer.appendChild(createMessageElement(message));
        }

        messagesContainer.scrollTop = messagesContainer.scrollHeight;
    }

    function addMessage(message, announceIncoming = true) {
        if (!message?._id) return;

        const messageId = String(message._id);

        // Prevent duplicate messages from socket/history overlap.
        if (messagesById.has(messageId)) return;

        messagesById.set(messageId, message);
        renderMessages();

        if (announceIncoming) {
            const senderId = String(
                message.sender?._id ||
                message.sender?.id ||
                message.sender ||
                ""
            );

            const isOwnMessage = senderId === getCurrentUserId();

            if (!isOwnMessage) {
                const senderName =
                    message.sender?.displayName || "Your partner";

                announce(`New message from ${senderName}: ${message.content}`);
            }
        }
    }

    async function loadMessages() {
        if (!authenticated) return;

        if (!window.studyMateRoom) {
            loadingMessages = false;
            renderMessages();
            return;
        }
        const requestId = ++chatRequestId;
        const requestGeneration = window.studyMateAuthGeneration;
        const requestUserId = getCurrentUserId();

        loadingMessages = true;
        renderMessages();

        announce("Loading chat history.");

        try {
            errorElement.textContent = "";

            const response = await window.api.get("/chat/messages");

            if (
                !authenticated ||
                requestId !== chatRequestId ||
                requestGeneration !== window.studyMateAuthGeneration ||
                requestUserId !== getCurrentUserId()
            ) {
                return;
            }

            if (!Array.isArray(response?.messages)) {
                throw new Error("Unexpected chat history response");
            }

            // Merge history without removing messages received during the request.
            for (const message of response.messages) {
                if (message?._id) {
                    const messageId = String(message._id);

                    if (!messagesById.has(messageId)) {
                        messagesById.set(messageId, message);
                    }
                }
            }

            loadingMessages = false;
            renderMessages();

            announce("Chat history loaded.");

        } catch (error) {
            if (
                !authenticated ||
                requestId !== chatRequestId ||
                requestGeneration !== window.studyMateAuthGeneration ||
                requestUserId !== getCurrentUserId()
            ) {
                return;
            }

            loadingMessages = false;
            errorElement.textContent =
                error.message || "Unable to load chat history.";

            renderMessages();

        } finally {
            if (
                authenticated &&
                requestId === chatRequestId &&
                requestGeneration === window.studyMateAuthGeneration &&
                requestUserId === getCurrentUserId()
            ) {
                loadingMessages = false;
            }
        }
    }

    function updateConnectionStatus() {
        if (partnerStatus) {
            if (!authenticated) {
                partnerStatus.textContent = "Sign in to use chat";
            } else if (window.studyMateSocketReady) {
                partnerStatus.textContent = "Connected to study room";
            } else if (window.studyMateSocket?.connected) {
                partnerStatus.textContent = "Joining study room...";
            } else {
                partnerStatus.textContent = "Reconnecting...";
            }
        }

        sendButton.disabled =
            !authenticated ||
            !window.studyMateSocketReady ||
            sendingMessage;

        sendButton.textContent = sendingMessage
            ? "Sending..."
            : originalSendButtonText;

        sendButton.setAttribute(
            "aria-label",
            sendingMessage ? "Sending message" : "Send message"
        );
    }

    chatForm.addEventListener("submit", (event) => {
        event.preventDefault();

        if (sendingMessage) return;

        const content = chatInput.value.trim();
        const socket = window.studyMateSocket;

        if (!content) return;

        if (!authenticated) {
            errorElement.textContent =
                "Please sign in before sending messages.";
            return;
        }

        if (!socket?.connected || !window.studyMateSocketReady) {
            errorElement.textContent =
                "Study room connection is not ready. Please wait.";

            updateConnectionStatus();
            return;
        }

        sendingMessage = true;
        errorElement.textContent = "";

        announce("Sending message.");

        updateConnectionStatus();

        const requestGeneration = window.studyMateAuthGeneration;
        const requestUserId = getCurrentUserId();

        socket.timeout(10000).emit(
            "chat:send",
            { content },
            (timeoutError, response) => {
                if (
                    !authenticated ||
                    requestGeneration !== window.studyMateAuthGeneration ||
                    requestUserId !== getCurrentUserId()
                ) {
                    return;
                }

                sendingMessage = false;
                updateConnectionStatus();

                if (timeoutError) {
                    errorElement.textContent =
                        "Message sending timed out. Check your connection.";
                    announce("Message sending timed out.");
                    return;
                }

                if (!response?.success) {
                    errorElement.textContent =
                        response?.message || "Message could not be sent.";

                    announce("Message could not be sent.");
                    return;
                }

                chatInput.value = "";
                chatInput.focus();

                announce("Message sent.");
            }
        );
    });

    window.addEventListener("studymate:authenticated", () => {
        authenticated = true;
        chatRequestId++;

        sendingMessage = false;
        loadingMessages = false;

        messagesById.clear();
        renderMessages();
        updateConnectionStatus();

    });

    window.addEventListener("studymate:logged-out", () => {
        authenticated = false;
        chatRequestId++;

        sendingMessage = false;
        loadingMessages = false;

        messagesById.clear();
        chatInput.value = "";
        errorElement.textContent = "";
        announcementElement.textContent = "";

        renderMessages();
        updateConnectionStatus();
    });

    window.addEventListener("studymate:chat", (event) => {
        addMessage(event.detail);
    });

    window.addEventListener("studymate:socket-ready", () => {
        updateConnectionStatus();
        loadMessages();
    });

    window.addEventListener("studymate:room-state-changed", (event) => {
        if (!authenticated) return;

        if (!event.detail?.room) {
            chatRequestId++;
            loadingMessages = false;
            messagesById.clear();
            renderMessages();
            updateConnectionStatus();
            return;
        }

        updateConnectionStatus();

        if (window.studyMateSocketReady) {
            loadMessages();
        }
    });   

    window.addEventListener("studymate:socket-connecting", updateConnectionStatus);
    window.addEventListener("studymate:socket-disconnected", updateConnectionStatus);

    window.addEventListener("studymate:socket-error", (event) => {
        updateConnectionStatus();

        errorElement.textContent =
            event.detail?.message || "Real-time connection failed.";
    });

    updateConnectionStatus();
})();