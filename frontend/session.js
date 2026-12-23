(function () {
    const elements = {
        statusBadge: document.getElementById("session-status-badge"),
        timer: document.getElementById("session-timer"),
        startedAt: document.getElementById("session-started-at"),
        startButton: document.getElementById("start-session-button"),
        endButton: document.getElementById("end-session-button"),
        error: document.getElementById("session-error"),
        totalTime: document.getElementById("session-total-time"),
        totalCount: document.getElementById("session-total-count"),
        averageDuration: document.getElementById("session-average-duration"),
        history: document.getElementById("session-history-list")
    };

    if (!elements.timer || !elements.startButton) return;

    // Accessible announcements without repeatedly announcing timer ticks.
    elements.statusBadge.setAttribute("role", "status");
    elements.statusBadge.setAttribute("aria-live", "polite");
    elements.statusBadge.setAttribute("aria-atomic", "true");

    elements.timer.setAttribute("role", "timer");
    elements.timer.setAttribute("aria-live", "off");
    elements.timer.setAttribute("aria-label", "Study session elapsed time");

    elements.error.setAttribute("role", "alert");
    elements.error.setAttribute("aria-live", "assertive");

    elements.history.setAttribute("aria-busy", "false");

    const originalStartButtonText = elements.startButton.textContent;
    const originalEndButtonText = elements.endButton?.textContent || "End Session";

    let activeSession = null;
    let timerInterval = null;
    let initializedUserId = null;
    let requestInProgress = false;
    let sessionActionId = 0;

    function isRequestCurrent(requestGeneration, requestUserId) {
        return (
            initializedUserId === requestUserId &&
            requestGeneration === window.studyMateAuthGeneration &&
            sessionStorage.getItem("user") !== null
        );
    }

    function formatDuration(totalSeconds) {
        const seconds = Math.max(0, Math.floor(totalSeconds || 0));

        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const remainingSeconds = seconds % 60;

        return [
            String(hours).padStart(2, "0"),
            String(minutes).padStart(2, "0"),
            String(remainingSeconds).padStart(2, "0")
        ].join(":");
    }

    function formatShortDuration(totalSeconds) {
        const seconds = Math.max(0, Math.floor(totalSeconds || 0));

        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);

        if (hours > 0) {
            return `${hours}h ${minutes}m`;
        }

        return `${minutes}m`;
    }

    function updateTimer() {
        if (!activeSession) return;

        const startedAt = new Date(activeSession.startedAt).getTime();

        if (Number.isNaN(startedAt)) return;

        const isPaused = Boolean(activeSession.pausedAt);

        const referenceTime = isPaused
            ? new Date(activeSession.pausedAt).getTime()
            : Date.now();

        if (Number.isNaN(referenceTime)) return;

        const totalPausedSeconds = Number(
            activeSession.totalPausedSeconds || 0
        );

        const elapsedSeconds = Math.floor(
            (referenceTime - startedAt) / 1000
        ) - totalPausedSeconds;

        elements.timer.textContent = formatDuration(elapsedSeconds);
    }

    function startTimer() {
        clearInterval(timerInterval);

        updateTimer();

        timerInterval = setInterval(updateTimer, 1000);
    }

    function stopTimer() {
        clearInterval(timerInterval);
        timerInterval = null;
    }

    function renderSessionState() {
        const isActive = Boolean(activeSession);
        const isPaused = Boolean(activeSession?.pausedAt);

        elements.startButton.disabled = requestInProgress;

        if (elements.endButton) {
            elements.endButton.disabled = !isActive || requestInProgress;
        }

        elements.startButton.textContent = !isActive
            ? "Start Studying"
            : isPaused
                ? "Resume Session"
                : "Pause Session";

        elements.startButton.setAttribute(
            "aria-label",
            !isActive
                ? "Start studying session"
                : isPaused
                    ? "Resume paused study session"
                    : "Pause current study session"
        );

        if (elements.endButton) {
            elements.endButton.textContent = originalEndButtonText;
            elements.endButton.setAttribute(
                "aria-label",
                "End current study session"
            );
        }

        elements.statusBadge.textContent = !isActive
            ? "Not started"
            : isPaused
                ? "Paused"
                : "Studying";

        if (isActive) {
            elements.startedAt.textContent =
                `Started at ${new Date(activeSession.startedAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit"
                })}`;

            if (isPaused) {
                stopTimer();
                updateTimer();
            } else {
                startTimer();
            }
        } else {
            elements.startedAt.textContent = "No active session";
            elements.timer.textContent = "00:00:00";
            stopTimer();
        }
    }

    function showDashboardLoadingState() {
        elements.totalTime.textContent = "Loading...";
        elements.totalCount.textContent = "...";
        elements.averageDuration.textContent = "Loading...";

        elements.history.setAttribute("aria-busy", "true");

        const message = document.createElement("p");
        message.className = "chat-placeholder";
        message.textContent = "Loading session history...";

        elements.history.replaceChildren(message);
    }

    function showSessionActionLoading(action) {
        elements.startButton.disabled = true;

        if (elements.endButton) {
            elements.endButton.disabled = true;
        }

        if (action === "start") {
            elements.startButton.textContent = "Starting...";
        } else if (action === "pause") {
            elements.startButton.textContent = "Pausing...";
        } else if (action === "resume") {
            elements.startButton.textContent = "Resuming...";
        } else if (action === "end" && elements.endButton) {
            elements.endButton.textContent = "Ending...";
        }
    }

    function resetDashboard() {
        elements.totalTime.textContent = "0h 0m";
        elements.totalCount.textContent = "0";
        elements.averageDuration.textContent = "0m";

        elements.history.setAttribute("aria-busy", "false");
        elements.history.replaceChildren();

        const message = document.createElement("p");
        message.className = "chat-placeholder";
        message.textContent = "No completed study sessions yet.";

        elements.history.appendChild(message);
    }

    async function loadActiveSession(requestGeneration, requestUserId) {
        const response = await window.api.get("/sessions/me/active");

        if (!isRequestCurrent(requestGeneration, requestUserId)) {
            return;
        }

        activeSession = response.active
            ? response.session
            : null;

        renderSessionState();
    }

    async function loadStatistics(requestGeneration, requestUserId) {
        const response = await window.api.get("/sessions/me/stats");

        if (!isRequestCurrent(requestGeneration, requestUserId)) {
            return;
        }

        const stats = response.stats;

        elements.totalTime.textContent =
            `${Math.floor(stats.totalStudyMinutes / 60)}h ${stats.totalStudyMinutes % 60}m`;

        elements.totalCount.textContent = stats.totalSessions;

        elements.averageDuration.textContent =
            formatShortDuration(stats.averageSessionSeconds);
    }

    function renderHistory(sessions) {
        elements.history.replaceChildren();

        if (!sessions.length) {
            const message = document.createElement("p");
            message.className = "chat-placeholder";
            message.textContent = "No completed study sessions yet.";

            elements.history.appendChild(message);
            return;
        }

        sessions.forEach((session) => {
            const item = document.createElement("div");
            item.className = "session-history-item";

            const details = document.createElement("div");
            details.className = "session-history-details";

            const date = document.createElement("strong");
            date.textContent = new Date(
                session.startedAt
            ).toLocaleDateString([], {
                day: "numeric",
                month: "short",
                year: "numeric"
            });

            const time = document.createElement("p");
            time.textContent =
                `${new Date(session.startedAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit"
                })} – ${new Date(session.endedAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit"
                })}`;

            const duration = document.createElement("span");
            duration.className = "session-history-duration";
            duration.textContent = formatShortDuration(
                session.durationSeconds
            );

            details.append(date, time);
            item.append(details, duration);
            elements.history.appendChild(item);
        });
    }

    async function loadHistory(requestGeneration, requestUserId) {
        const response = await window.api.get(
            "/sessions/me/history?page=1&limit=5"
        );

        if (!isRequestCurrent(requestGeneration, requestUserId)) {
            return;
        }

        renderHistory(response.sessions || []);
    }

    async function refreshDashboard() {
        const requestGeneration = window.studyMateAuthGeneration;
        const requestUserId = initializedUserId;

        elements.error.textContent = "";
        showDashboardLoadingState();

        const results = await Promise.allSettled([
            loadActiveSession(requestGeneration, requestUserId),
            loadStatistics(requestGeneration, requestUserId),
            loadHistory(requestGeneration, requestUserId)
        ]);

        if (!isRequestCurrent(requestGeneration, requestUserId)) {
            return;
        }

        elements.history.setAttribute("aria-busy", "false");

        const failedRequests = results.filter(
            result => result.status === "rejected"
        );

        if (failedRequests.length) {
            console.error(
                "Some session dashboard data could not be loaded:",
                failedRequests.map(result => result.reason)
            );

            elements.error.textContent =
                "Some session information could not be loaded. Please refresh.";
        }
    }

    elements.startButton.addEventListener("click", async () => {
        if (requestInProgress) return;

        const isPaused = Boolean(activeSession?.pausedAt);

        const requestGeneration = window.studyMateAuthGeneration;
        const requestUserId = initializedUserId;
        const currentActionId = ++sessionActionId;

        const action = !activeSession
            ? "start"
            : isPaused
                ? "resume"
                : "pause";

        requestInProgress = true;
        elements.error.textContent = "";

        showSessionActionLoading(action);

        try {
            if (!activeSession) {
                const response = await window.api.post(
                    "/sessions/start",
                    {}
                );

                if (
                    currentActionId !== sessionActionId ||
                    !isRequestCurrent(requestGeneration, requestUserId)
                ) {
                    return;
                }

                activeSession = {
                    ...response.session,
                    pausedAt: null,
                    totalPausedSeconds: 0
                };

                await Promise.all([
                    loadStatistics(requestGeneration, requestUserId),
                    loadHistory(requestGeneration, requestUserId)
                ]);

            } else if (isPaused) {
                const response = await window.api.patch(
                    "/sessions/resume",
                    {}
                );

                if (
                    currentActionId !== sessionActionId ||
                    !isRequestCurrent(requestGeneration, requestUserId)
                ) {
                    return;
                }

                activeSession = response.session;

            } else {
                const response = await window.api.patch(
                    "/sessions/pause",
                    {}
                );

                if (
                    currentActionId !== sessionActionId ||
                    !isRequestCurrent(requestGeneration, requestUserId)
                ) {
                    return;
                }

                activeSession = response.session;
            }

        } catch (error) {
            if (
                currentActionId !== sessionActionId ||
                !isRequestCurrent(requestGeneration, requestUserId)
            ) {
                return;
            }

            elements.error.textContent =
                error.message || "Unable to update study session.";

        } finally {
            if (currentActionId === sessionActionId) {
                requestInProgress = false;

                if (isRequestCurrent(requestGeneration, requestUserId)) {
                    renderSessionState();
                }
            }
        }
    });

    elements.endButton?.addEventListener("click", async () => {
        if (requestInProgress || !activeSession) return;

        const requestGeneration = window.studyMateAuthGeneration;
        const requestUserId = initializedUserId;
        const currentActionId = ++sessionActionId;

        requestInProgress = true;
        elements.error.textContent = "";

        showSessionActionLoading("end");

        try {
            await window.api.patch("/sessions/end", {});

            if (
                currentActionId !== sessionActionId ||
                !isRequestCurrent(requestGeneration, requestUserId)
            ) {
                return;
            }

            activeSession = null;
            renderSessionState();

            await Promise.all([
                loadStatistics(requestGeneration, requestUserId),
                loadHistory(requestGeneration, requestUserId)
            ]);

        } catch (error) {
            if (
                currentActionId !== sessionActionId ||
                !isRequestCurrent(requestGeneration, requestUserId)
            ) {
                return;
            }

            elements.error.textContent =
                error.message || "Unable to end study session.";

        } finally {
            if (currentActionId === sessionActionId) {
                requestInProgress = false;

                if (isRequestCurrent(requestGeneration, requestUserId)) {
                    renderSessionState();
                }
            }
        }
    });

    window.addEventListener("studymate:authenticated", (event) => {
        const userId = String(event.detail?.id || "");

        if (!userId || initializedUserId === userId) return;

        sessionActionId++;
        requestInProgress = false;

        initializedUserId = userId;
        activeSession = null;
        elements.error.textContent = "";

        renderSessionState();
        refreshDashboard();
    });

    window.addEventListener("studymate:logged-out", () => {
        sessionActionId++;
        initializedUserId = null;
        activeSession = null;
        requestInProgress = false;

        elements.error.textContent = "";

        stopTimer();
        renderSessionState();
        resetDashboard();
    });
})();