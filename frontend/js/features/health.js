import { api } from "../core/api.js";

/** Checks the backend once and shows the result in the server indicator. */
export function initHealthCheck() {
    const serverIndicator = document.getElementById("server-indicator");
    const serverStatusText = document.getElementById("server-status-text");

    if (!serverIndicator || !serverStatusText) return;

    let currentStatus = null;

    function updateServerStatus(status, message) {
        if (currentStatus === status) return;

        currentStatus = status;
        serverIndicator.classList.remove("online", "offline", "checking");
        serverIndicator.classList.add(status);
        serverIndicator.setAttribute(
            "aria-label",
            `Server status: ${message}`
        );
        serverStatusText.textContent = message;
    }

    async function checkServerConnection() {
        updateServerStatus("checking", "Checking server...");

        try {
            const data = await api.get("/health");

            if (!data?.success) {
                throw new Error("Server health check failed");
            }

            updateServerStatus("online", "Server connected");
        } catch (error) {
            updateServerStatus("offline", "Server unavailable");
            console.error("Server connection failed:", error);
        }
    }

    checkServerConnection();
}
