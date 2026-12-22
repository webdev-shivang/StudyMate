
(function () {
    const elements = {
        content: document.getElementById("partner-content"),
        emptyState: document.getElementById("partner-empty-state"),
        emptyTitle: document.getElementById("partner-empty-title"),
        emptyMessage: document.getElementById("partner-empty-message"),
        name: document.getElementById("partner-name"),
        avatar: document.getElementById("partner-avatar"),
        presenceDot: document.getElementById("partner-presence-dot"),
        presenceText: document.getElementById("partner-presence-text"),
        studyStatus: document.getElementById("partner-study-status"),
        currentTopic: document.getElementById("partner-current-topic"),
        error: document.getElementById("partner-error"),
        sessionStatus: document.getElementById("partner-session-status"),
    };

    if (!elements.content || !elements.name) return;

    let partner = null;
    let onlineUsers = new Set();
    let studyingUsers = new Set();
    let authenticated = false;

    function renderPartner() {
        if (!partner) return;

        const isOnline = onlineUsers.has(String(partner.id));

        elements.content.hidden = false;
        elements.emptyState.hidden = true;

        elements.name.textContent = partner.displayName;
        elements.avatar.textContent =
            partner.displayName.charAt(0).toUpperCase();

        elements.presenceDot.classList.toggle("online", isOnline);
        elements.presenceText.textContent = isOnline ? "Online" : "Offline";

        elements.studyStatus.textContent =
            partner.currentStatus || "Offline";

        elements.currentTopic.textContent =
            partner.currentTopic || "Not specified";
        
        elements.sessionStatus.textContent =
        studyingUsers.has(String(partner.id))
            ? "Studying"
            : "Not studying";
    }

    function showEmptyState(title, message) {
        elements.content.hidden = true;
        elements.emptyState.hidden = false;
        elements.emptyTitle.textContent = title;
        elements.emptyMessage.textContent = message;
    }

    async function loadPartner() {
        if (!authenticated) return;

        try {
            elements.error.textContent = "";

            const dashboard = await window.api.get("/dashboard");

            if (!dashboard.success) {
                throw new Error("Unable to load dashboard information");
            }

            if (!dashboard.partner) {
                partner = null;
                showEmptyState(
                    "No study partner yet",
                    "Invite another learner to your study room."
                );
                return;
            }

            partner = {
                id: String(dashboard.partner.id),
                displayName: dashboard.partner.displayName,
                currentStatus: "Offline",
                currentTopic: ""
            };

            const statusResponse = await window.api.get("/status/partner");

            if (statusResponse.success && statusResponse.partner) {
                partner.currentStatus =
                    statusResponse.partner.currentStatus || "Offline";

                partner.currentTopic =
                    statusResponse.partner.currentTopic || "";
            }

            renderPartner();

        } catch (error) {
            elements.error.textContent = error.message;
            console.error("Partner dashboard error:", error);
        }
    }

    window.addEventListener("studymate:authenticated", () => {
        authenticated = true;
        partner = null;
        onlineUsers.clear();
        loadPartner();
    });

    window.addEventListener("studymate:presence-list", (event) => {
        onlineUsers = new Set(
            (event.detail || []).map(id => String(id))
        );

        renderPartner();
    });

    window.addEventListener("studymate:presence", (event) => {
        const { userId, status } = event.detail || {};
        if (!userId) return;

        if (status === "online") {
            onlineUsers.add(String(userId));
        } else {
            onlineUsers.delete(String(userId));
        }

        renderPartner();
    });

    window.addEventListener("studymate:status", (event) => {
        const data = event.detail || {};
        const updatedUserId = String(data.user?.id || "");

        if (!partner || updatedUserId !== partner.id) return;

        partner.currentStatus = data.currentStatus || "Offline";
        partner.currentTopic = data.currentTopic || "";

        renderPartner();
    });

        window.addEventListener("studymate:session-status", (event) => {
        const { userId, isStudying } = event.detail || {};

        if (!userId) return;

        if (isStudying) {
            studyingUsers.add(String(userId));
        } else {
            studyingUsers.delete(String(userId));
        }

        renderPartner();
    });
})();
