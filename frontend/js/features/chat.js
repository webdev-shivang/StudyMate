import { api } from "../core/api.js";
import { appState } from "../core/state.js";
import { createAnnouncementRegion, announce } from "../core/dom.js";

const SEND_TIMEOUT_MS = 10000;

/** @returns {string} The logged-in user's ID, or "" if unknown. */
function getCurrentUserId() {
    try {
        const user = JSON.parse(sessionStorage.getItem("user") || "{}");
        return String(user.id || user._id || "");
    } catch {
        return "";
    }
}

/** @returns {string} Sender ID, whether or not the sender is populated. */
function getSenderId(message) {
    return String(
        message.sender?._id ||
        message.sender?.id ||
        message.sender ||
        ""
    );
}

/** Builds the DOM element for one message. Text is never parsed as HTML. */
function createMessageElement(message) {
    const isOwnMessage = getSenderId(message) === getCurrentUserId();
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
    messageElement.append(senderElement, contentElement, timeElement);

    return messageElement;
}

/** Sets up the study room chat: history, live messages and sending. */
export function initChat() {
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
    const announcement = createAnnouncementRegion(messagesContainer.parentElement);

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

    /** Adds a live message, ignoring duplicates, and announces the partner's. */
    function addMessage(message) {
        if (!message?._id) return;

        const messageId = String(message._id);

        // Prevent duplicate messages from socket/history overlap.
        if (messagesById.has(messageId)) return;

        messagesById.set(messageId, message);
        renderMessages();

        if (getSenderId(message) !== getCurrentUserId()) {
            const senderName =
                message.sender?.displayName || "Your partner";
            announce(announcement, `New message from ${senderName}: ${message.content}`);
        }
    }

    async function loadMessages() {
        if (!authenticated) return;

        if (!appState.room) {
            loadingMessages = false;
            renderMessages();
            return;
        }

        const requestId = ++chatRequestId;
        const requestGeneration = appState.authGeneration;
        const requestUserId = getCurrentUserId();
        const isStale = () =>
            !authenticated ||
            requestId !== chatRequestId ||
            requestGeneration !== appState.authGeneration ||
            requestUserId !== getCurrentUserId();

        loadingMessages = true;
        renderMessages();
        announce(announcement, "Loading chat history.");

        try {
            errorElement.textContent = "";

            const response = await api.get("/chat/messages");

            if (isStale()) return;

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
            announce(announcement, "Chat history loaded.");
        } catch (error) {
            if (isStale()) return;

            loadingMessages = false;
            errorElement.textContent =
                error.message || "Unable to load chat history.";
            renderMessages();
        }
    }

    /** Updates the connection label and the send button. */
    function updateConnectionStatus() {
        if (partnerStatus) {
            if (!authenticated) {
                partnerStatus.textContent = "Sign in to use chat";
            } else if (appState.socketReady) {
                partnerStatus.textContent = "Connected to study room";
            } else if (appState.socket?.connected) {
                partnerStatus.textContent = "Joining study room...";
            } else {
                partnerStatus.textContent = "Reconnecting...";
            }
        }

        sendButton.disabled =
            !authenticated ||
            !appState.socketReady ||
            sendingMessage;
        sendButton.textContent = sendingMessage
            ? "Sending..."
            : originalSendButtonText;
        sendButton.setAttribute(
            "aria-label",
            sendingMessage ? "Sending message" : "Send message"
        );
    }

    /** Sends the typed message and waits for the server's acknowledgement. */
    function sendMessage(event) {
        event.preventDefault();

        if (sendingMessage) return;

        const content = chatInput.value.trim();
        const socket = appState.socket;

        if (!content) return;

        if (!authenticated) {
            errorElement.textContent =
                "Please sign in before sending messages.";
            return;
        }

        if (!socket?.connected || !appState.socketReady) {
            errorElement.textContent =
                "Study room connection is not ready. Please wait.";
            updateConnectionStatus();
            return;
        }

        sendingMessage = true;
        errorElement.textContent = "";
        announce(announcement, "Sending message.");
        updateConnectionStatus();

        const requestGeneration = appState.authGeneration;
        const requestUserId = getCurrentUserId();

        socket.timeout(SEND_TIMEOUT_MS).emit(
            "chat:send",
            { content },
            (timeoutError, response) => {
                if (
                    !authenticated ||
                    requestGeneration !== appState.authGeneration ||
                    requestUserId !== getCurrentUserId()
                ) {
                    return;
                }

                sendingMessage = false;
                updateConnectionStatus();

                if (timeoutError) {
                    errorElement.textContent =
                        "Message sending timed out. Check your connection.";
                    announce(announcement, "Message sending timed out.");
                    return;
                }

                if (!response?.success) {
                    errorElement.textContent =
                        response?.message || "Message could not be sent.";
                    announce(announcement, "Message could not be sent.");
                    return;
                }

                chatInput.value = "";
                chatInput.focus();
                announce(announcement, "Message sent.");
            }
        );
    }

    /** Discards messages and pending requests. */
    function clearConversation() {
        chatRequestId++;
        loadingMessages = false;
        messagesById.clear();
    }

    chatForm.addEventListener("submit", sendMessage);

    window.addEventListener("studymate:authenticated", () => {
        authenticated = true;
        sendingMessage = false;
        clearConversation();
        renderMessages();
        updateConnectionStatus();
    });

    window.addEventListener("studymate:logged-out", () => {
        authenticated = false;
        sendingMessage = false;
        clearConversation();
        chatInput.value = "";
        errorElement.textContent = "";
        announcement.textContent = "";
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
            clearConversation();
            renderMessages();
            updateConnectionStatus();
            return;
        }

        updateConnectionStatus();

        if (appState.socketReady) {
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
}
