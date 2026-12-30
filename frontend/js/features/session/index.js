import { api } from "../../core/api.js";
import { appState } from "../../core/state.js";
import { createSessionView } from "./view.js";

const ACTION_REQUESTS = {
    start: () => api.post("/sessions/start", {}),
    pause: () => api.patch("/sessions/pause", {}),
    resume: () => api.patch("/sessions/resume", {}),
    end: () => api.patch("/sessions/end", {})
};

/** Sets up the study session timer, controls, statistics and history. */
export function initSession() {
    const view = createSessionView();
    if (!view) return;

    let activeSession = null;
    let initializedUserId = null;
    let requestInProgress = false;
    let sessionActionId = 0;

    /** @returns {boolean} Whether a response still belongs to this login. */
    function isRequestCurrent(requestGeneration, requestUserId) {
        return (
            initializedUserId === requestUserId &&
            requestGeneration === appState.authGeneration &&
            sessionStorage.getItem("user") !== null
        );
    }

    const render = () => view.renderState(activeSession, requestInProgress);

    /** Fetches data and applies it only if the login hasn't changed. */
    async function load(endpoint, requestGeneration, requestUserId, apply) {
        const response = await api.get(endpoint);

        if (isRequestCurrent(requestGeneration, requestUserId)) {
            apply(response);
        }
    }

    const loadActiveSession = (generation, userId) =>
        load("/sessions/me/active", generation, userId, (response) => {
            activeSession = response.active
                ? response.session
                : null;
            render();
        });

    const loadStatistics = (generation, userId) =>
        load("/sessions/me/stats", generation, userId, (response) => {
            view.renderStatistics(response.stats);
        });

    const loadHistory = (generation, userId) =>
        load("/sessions/me/history?page=1&limit=5", generation, userId, (response) => {
            view.renderHistory(response.sessions || []);
        });

    /** Loads the whole card after login. */
    async function refreshDashboard() {
        const requestGeneration = appState.authGeneration;
        const requestUserId = initializedUserId;

        view.setError("");
        view.showDashboardLoading();

        const results = await Promise.allSettled([
            loadActiveSession(requestGeneration, requestUserId),
            loadStatistics(requestGeneration, requestUserId),
            loadHistory(requestGeneration, requestUserId)
        ]);

        if (!isRequestCurrent(requestGeneration, requestUserId)) return;

        view.finishDashboardLoading();

        const failedRequests = results.filter(
            result => result.status === "rejected"
        );

        if (failedRequests.length) {
            console.error(
                "Some session dashboard data could not be loaded:",
                failedRequests.map(result => result.reason)
            );
            view.setError(
                "Some session information could not be loaded. Please refresh."
            );
        }
    }

    /** Runs start, pause, resume or end and updates the card. */
    async function runAction(action) {
        const requestGeneration = appState.authGeneration;
        const requestUserId = initializedUserId;
        const currentActionId = ++sessionActionId;
        const isStale = () =>
            currentActionId !== sessionActionId ||
            !isRequestCurrent(requestGeneration, requestUserId);
        const refreshTotals = () => Promise.all([
            loadStatistics(requestGeneration, requestUserId),
            loadHistory(requestGeneration, requestUserId)
        ]);

        requestInProgress = true;
        view.setError("");
        view.showActionLoading(action);

        try {
            const response = await ACTION_REQUESTS[action]();

            if (isStale()) return;

            if (action === "start") {
                activeSession = {
                    ...response.session,
                    pausedAt: null,
                    totalPausedSeconds: 0
                };
                await refreshTotals();
            } else if (action === "end") {
                activeSession = null;
                render();
                await refreshTotals();
            } else {
                activeSession = response.session;
            }
        } catch (error) {
            if (isStale()) return;

            view.setError(
                error.message || (action === "end"
                    ? "Unable to end study session."
                    : "Unable to update study session.")
            );
        } finally {
            if (currentActionId === sessionActionId) {
                requestInProgress = false;

                if (isRequestCurrent(requestGeneration, requestUserId)) {
                    render();
                }
            }
        }
    }

    view.startButton.addEventListener("click", () => {
        if (requestInProgress) return;

        runAction(
            !activeSession
                ? "start"
                : activeSession.pausedAt ? "resume" : "pause"
        );
    });

    view.endButton?.addEventListener("click", () => {
        if (requestInProgress || !activeSession) return;

        runAction("end");
    });

    window.addEventListener("studymate:authenticated", (event) => {
        const userId = String(event.detail?.id || "");
        if (!userId || initializedUserId === userId) return;

        sessionActionId++;
        requestInProgress = false;
        initializedUserId = userId;
        activeSession = null;
        view.setError("");
        render();
        refreshDashboard();
    });

    window.addEventListener("studymate:logged-out", () => {
        sessionActionId++;
        initializedUserId = null;
        activeSession = null;
        requestInProgress = false;
        view.setError("");
        render();
        view.resetDashboard();
    });
}
