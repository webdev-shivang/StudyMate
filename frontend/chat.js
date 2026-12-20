
(function () {
    const messagesContainer = document.getElementById("chat-messages");
    const chatForm = document.getElementById("chat-form");
    const chatInput = document.getElementById("chat-input");
    const sendButton = document.getElementById("chat-send-button");
    const errorElement = document.getElementById("chat-error");

    if (!messagesContainer || !chatForm) return;

    const renderedMessageIds = new Set();

    function displayMessage(message) {
        if (!message?._id || renderedMessageIds.has(message._id)) {
            return;
        }

        renderedMessageIds.add(message._id);

        const currentUser = JSON.parse(
            sessionStorage.getItem("user") || "{}"
        );

        const isOwnMessage =
            String(message.sender?._id) === String(currentUser.id);

        const messageElement = document.createElement("div");
        messageElement.className = isOwnMessage
            ? "chat-message own-message"
            : "chat-message partner-message";

        const senderElement = document.createElement("strong");
        senderElement.textContent = isOwnMessage
            ? "You"
            : message.sender?.displayName || "Partner";

        const contentElement = document.createElement("p");
        contentElement.textContent = message.content;

        const timeElement = document.createElement("small");
        timeElement.textContent = new Date(message.createdAt)
            .toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit"
            });

        messageElement.append(senderElement, contentElement, timeElement);
        messagesContainer.appendChild(messageElement);

        messagesContainer.scrollTop = messagesContainer.scrollHeight;
    }

    async function loadMessages() {
        try {
            const response = await window.api.get("/chat/messages");

            messagesContainer.innerHTML = "";
            renderedMessageIds.clear();

            response.messages.forEach(displayMessage);

            if (response.messages.length === 0) {
                messagesContainer.textContent = "No messages yet. Start a conversation!";
            }
        } catch (error) {
            errorElement.textContent = error.message;
        }
    }

    chatForm.addEventListener("submit", (event) => {
        event.preventDefault();

        const content = chatInput.value.trim();
        const socket = window.studyMateSocket;

        if (!content) return;

        if (!socket?.connected) {
            errorElement.textContent = "Chat connection unavailable. Please reconnect.";
            return;
        }

        sendButton.disabled = true;
        errorElement.textContent = "";

        socket.timeout(5000).emit(
            "chat:send",
            { content },
            (timeoutError, response) => {
                sendButton.disabled = false;

                if (timeoutError) {
                    errorElement.textContent = "Message sending timed out.";
                    return;
                }

                if (!response?.success) {
                    errorElement.textContent =
                        response?.message || "Message could not be sent.";
                    return;
                }

                chatInput.value = "";
                chatInput.focus();
            }
        );
    });

    window.addEventListener("studymate:chat", (event) => {
        displayMessage(event.detail);
    });

    loadMessages();
})();
