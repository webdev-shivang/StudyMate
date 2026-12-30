import { api } from "../core/api.js";
import { appState } from "../core/state.js";
import { createAnnouncementRegion, announce } from "../core/dom.js";

/** Sets up the study partner card: presence, status, topic and session. */
export function initPartner() {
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
        sessionStatus: document.getElementById("partner-session-status")
    };

    if (!elements.content || !elements.name) return;

    let partner = null;
    let onlineUsers = new Set();
    let studyingUsers = new Set();
    let authenticated = false;

    // Dedicated live region for partner-related announcements.
    const announcement = createAnnouncementRegion(elements.content.parentElement);

    elements.content.setAttribute("aria-busy", "false");
    elements.presenceDot?.setAttribute("aria-hidden", "true");
    elements.avatar?.setAttribute("aria-hidden", "true");

    if (elements.error) {
        elements.error.setAttribute("role", "alert");
        elements.error.setAttribute("aria-live", "assertive");
    }

    function renderPartner() {
        if (!partner) return;

        const isOnline = onlineUsers.has(String(partner.id));
        const isStudying = studyingUsers.has(String(partner.id));

        elements.content.hidden = false;
        elements.emptyState.hidden = true;
        elements.name.textContent = partner.displayName;
        elements.avatar.textContent =
            partner.displayName.charAt(0).toUpperCase();
        elements.presenceDot.classList.toggle("online", isOnline);
        elements.presenceText.textContent = isOnline
            ? "Online"
            : "Offline";
        elements.presenceText.setAttribute(
            "aria-label",
            `${partner.displayName} is ${isOnline ? "online" : "offline"}`
        );
        elements.studyStatus.textContent =
            partner.currentStatus || "Offline";
        elements.currentTopic.textContent =
            partner.currentTopic || "Not specified";
        elements.sessionStatus.textContent = isStudying
            ? "Studying"
            : "Not studying";
        elements.sessionStatus.setAttribute(
            "aria-label",
            `${partner.displayName} is ${isStudying ? "currently studying" : "not currently studying"}`
        );
    }

    function showEmptyState(title, message) {
        elements.content.hidden = true;
        elements.emptyState.hidden = false;
        elements.emptyState.setAttribute("role", "status");
        elements.emptyTitle.textContent = title;
        elements.emptyMessage.textContent = message;
        elements.content.setAttribute("aria-busy", "false");
    }

    function showLoadingState() {
        elements.content.hidden = false;
        elements.emptyState.hidden = true;
        elements.content.setAttribute("aria-busy", "true");
        elements.error.textContent = "";
        elements.name.textContent = "Loading partner...";
        elements.avatar.textContent = "?";
        elements.presenceDot.classList.remove("online");
        elements.presenceText.textContent = "Checking presence...";
        elements.studyStatus.textContent = "Loading...";
        elements.currentTopic.textContent = "Loading...";
        elements.sessionStatus.textContent = "Loading...";
        announce(announcement, "Loading study partner information.");
    }

    async function loadPartner() {
        if (!authenticated) return;

        const requestGeneration = appState.authGeneration;
        const isStale = () =>
            !authenticated || requestGeneration !== appState.authGeneration;

        showLoadingState();

        try {
            elements.error.textContent = "";

            const dashboard = await api.get("/dashboard");

            if (isStale()) return;

            if (!dashboard.success) {
                throw new Error("Unable to load dashboard information");
            }

            if (!dashboard.partner) {
                partner = null;
                showEmptyState(
                    "No study partner yet",
                    "Invite another learner to your study room."
                );
                announce(announcement, "No study partner is currently available.");
                return;
            }

            partner = {
                id: String(dashboard.partner.id),
                displayName: dashboard.partner.displayName,
                currentStatus: "Offline",
                currentTopic: ""
            };

            const statusResponse = await api.get("/status/partner");

            if (isStale()) return;

            if (statusResponse.success && statusResponse.partner) {
                partner.currentStatus =
                    statusResponse.partner.currentStatus || "Offline";
                partner.currentTopic =
                    statusResponse.partner.currentTopic || "";
            }

            elements.content.setAttribute("aria-busy", "false");
            renderPartner();
            announce(announcement, `Study partner loaded: ${partner.displayName}.`);
        } catch (error) {
            if (isStale()) return;

            partner = null;
            elements.content.hidden = true;
            elements.emptyState.hidden = true;
            elements.content.setAttribute("aria-busy", "false");
            elements.error.textContent =
                `${error.message} Please try again.`;
            console.error("Partner dashboard error:", error);
        }
    }

    function resetPartner(isAuthenticated) {
        authenticated = isAuthenticated;
        partner = null;
        onlineUsers.clear();
        studyingUsers.clear();
    }

    window.addEventListener("studymate:authenticated", () => {
        resetPartner(true);
        loadPartner();
    });

    window.addEventListener("studymate:logged-out", () => {
        resetPartner(false);
        elements.error.textContent = "";
        elements.content.hidden = true;
        elements.emptyState.hidden = true;
        elements.content.setAttribute("aria-busy", "false");
        announcement.textContent = "";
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

        const updatedUserId = String(userId);

        if (status === "online") {
            onlineUsers.add(updatedUserId);
        } else {
            onlineUsers.delete(updatedUserId);
        }

        renderPartner();

        if (partner && updatedUserId === partner.id) {
            announce(
                announcement,
                `${partner.displayName} is now ${status === "online" ? "online" : "offline"}.`
            );
        }
    });

    window.addEventListener("studymate:status", (event) => {
        const data = event.detail || {};
        const updatedUserId = String(data.user?.id || "");

        if (!partner || updatedUserId !== partner.id) return;

        partner.currentStatus = data.currentStatus || "Offline";
        partner.currentTopic = data.currentTopic || "";
        renderPartner();
        announce(
            announcement,
            `${partner.displayName}'s study status updated to ${partner.currentStatus}.`
        );
    });

    window.addEventListener("studymate:session-status", (event) => {
        const { userId, isStudying } = event.detail || {};
        if (!userId) return;

        const updatedUserId = String(userId);

        if (isStudying) {
            studyingUsers.add(updatedUserId);
        } else {
            studyingUsers.delete(updatedUserId);
        }

        renderPartner();

        if (partner && updatedUserId === partner.id) {
            announce(
                announcement,
                `${partner.displayName} ${isStudying ? "started studying" : "stopped studying"}.`
            );
        }
    });
}
