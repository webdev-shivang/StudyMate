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

    let activeSession = null;
    let timerInterval = null;
    let initializedUserId = null;
    let requestInProgress = false;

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
    elements.endButton.disabled = !isActive || requestInProgress;

    elements.startButton.textContent = !isActive
        ? "Start Studying"
        : isPaused
            ? "Resume Session"
            : "Pause Session";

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

    async function loadActiveSession() {
        const response = await window.api.get("/sessions/me/active");

        activeSession = response.active
            ? response.session
            : null;

        renderSessionState();
    }

    async function loadStatistics() {
        const response = await window.api.get("/sessions/me/stats");

        const stats = response.stats;

        elements.totalTime.textContent =`${Math.floor(stats.totalStudyMinutes / 60)}h ${stats.totalStudyMinutes % 60}m`;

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

    async function loadHistory() {
        const response = await window.api.get(
            "/sessions/me/history?page=1&limit=5"
        );

        renderHistory(response.sessions || []);
    }

    async function refreshDashboard() {
        const results = await Promise.allSettled([
            loadActiveSession(),
            loadStatistics(),
            loadHistory()
        ]);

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

    requestInProgress = true;
    elements.error.textContent = "";
    renderSessionState();

    try {
        if (!activeSession) {
            // Start a new session.
            const response = await window.api.post(
                "/sessions/start",
                {}
            );

            activeSession = {
                ...response.session,
                pausedAt: null,
                totalPausedSeconds: 0
            };

            await Promise.all([
                loadStatistics(),
                loadHistory()
            ]);

        } else if (isPaused) {
            // Resume an existing paused session.
            const response = await window.api.patch(
                "/sessions/resume",
                {}
            );

            activeSession = response.session;

        } else {
            // Pause the currently running session.
            const response = await window.api.patch(
                "/sessions/pause",
                {}
            );

            activeSession = response.session;
        }

    } catch (error) {
        elements.error.textContent = error.message;

    } finally {
        requestInProgress = false;
        renderSessionState();
    }
});

    elements.endButton.addEventListener("click", async () => {
        if (requestInProgress || !activeSession) return;

        requestInProgress = true;
        elements.error.textContent = "";
        renderSessionState();

        try {
            await window.api.patch("/sessions/end", {});

            activeSession = null;
            renderSessionState();

            await Promise.all([
                loadStatistics(),
                loadHistory()
            ]);

        } catch (error) {
            elements.error.textContent = error.message;
        } finally {
            requestInProgress = false;
            renderSessionState();
        }
    });

    window.addEventListener("studymate:authenticated", (event) => {
        const userId = String(event.detail?.id || "");

        if (!userId || initializedUserId === userId) return;

        initializedUserId = userId;
        activeSession = null;
        elements.error.textContent = "";

        renderSessionState();
        refreshDashboard();
    });

    window.addEventListener("studymate:logged-out", () => {
    initializedUserId = null;
    activeSession = null;
    requestInProgress = false;

    elements.error.textContent = "";

    stopTimer();
    renderSessionState();
});

    
})();