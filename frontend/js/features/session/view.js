/**
 * DOM rendering for the study session card. Holds no API logic.
 */

/** @returns {number} Whole hours and remaining minutes of a duration. */
function splitDuration(totalSeconds) {
    const seconds = Math.max(0, Math.floor(totalSeconds || 0));

    return {
        hours: Math.floor(seconds / 3600),
        minutes: Math.floor((seconds % 3600) / 60),
        seconds: seconds % 60
    };
}

/** @returns {string} HH:MM:SS. */
function formatDuration(totalSeconds) {
    const { hours, minutes, seconds } = splitDuration(totalSeconds);

    return [hours, minutes, seconds]
        .map(part => String(part).padStart(2, "0"))
        .join(":");
}

/** @returns {string} For example "1h 5m" or "12m". */
function formatShortDuration(totalSeconds) {
    const { hours, minutes } = splitDuration(totalSeconds);

    return hours > 0
        ? `${hours}h ${minutes}m`
        : `${minutes}m`;
}

/** @returns {string} Local clock time, hours and minutes. */
function formatTime(value) {
    return new Date(value).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit"
    });
}

/** @returns {HTMLParagraphElement} */
function createPlaceholder(text) {
    const message = document.createElement("p");
    message.className = "chat-placeholder";
    message.textContent = text;
    return message;
}

/** @returns {HTMLDivElement} One completed session in the history list. */
function createHistoryItem(session) {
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
        `${formatTime(session.startedAt)} – ${formatTime(session.endedAt)}`;

    const duration = document.createElement("span");
    duration.className = "session-history-duration";
    duration.textContent = formatShortDuration(session.durationSeconds);

    details.append(date, time);
    item.append(details, duration);

    return item;
}

/**
 * Prepares the card for accessibility and returns its rendering functions.
 *
 * @returns {object|null} Null if the card is not on the page.
 */
export function createSessionView() {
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

    if (!elements.timer || !elements.startButton) return null;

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

    const originalEndButtonText = elements.endButton?.textContent || "End Session";
    let timerInterval = null;

    function updateTimer(session) {
        const startedAt = new Date(session.startedAt).getTime();
        if (Number.isNaN(startedAt)) return;

        // A paused timer stays at the moment it was paused.
        const referenceTime = session.pausedAt
            ? new Date(session.pausedAt).getTime()
            : Date.now();
        if (Number.isNaN(referenceTime)) return;

        const elapsedSeconds = Math.floor(
            (referenceTime - startedAt) / 1000
        ) - Number(session.totalPausedSeconds || 0);

        elements.timer.textContent = formatDuration(elapsedSeconds);
    }

    function stopTimer() {
        clearInterval(timerInterval);
        timerInterval = null;
    }

    /** Draws the buttons, badge and timer for the current session. */
    function renderState(session, busy) {
        const isActive = Boolean(session);
        const isPaused = Boolean(session?.pausedAt);

        const [buttonText, buttonLabel, badge] = !isActive
            ? ["Start Studying", "Start studying session", "Not started"]
            : isPaused
                ? ["Resume Session", "Resume paused study session", "Paused"]
                : ["Pause Session", "Pause current study session", "Studying"];

        elements.startButton.disabled = busy;
        elements.startButton.textContent = buttonText;
        elements.startButton.setAttribute("aria-label", buttonLabel);

        if (elements.endButton) {
            elements.endButton.disabled = !isActive || busy;
            elements.endButton.textContent = originalEndButtonText;
            elements.endButton.setAttribute(
                "aria-label",
                "End current study session"
            );
        }

        elements.statusBadge.textContent = badge;

        if (!isActive) {
            elements.startedAt.textContent = "No active session";
            elements.timer.textContent = "00:00:00";
            stopTimer();
            return;
        }

        elements.startedAt.textContent =
            `Started at ${formatTime(session.startedAt)}`;

        stopTimer();
        updateTimer(session);

        if (!isPaused) {
            timerInterval = setInterval(() => updateTimer(session), 1000);
        }
    }

    /** Disables the buttons while an action is in progress. */
    function showActionLoading(action) {
        elements.startButton.disabled = true;

        if (elements.endButton) {
            elements.endButton.disabled = true;
        }

        const labels = {
            start: "Starting...",
            pause: "Pausing...",
            resume: "Resuming..."
        };

        if (labels[action]) {
            elements.startButton.textContent = labels[action];
        } else if (action === "end" && elements.endButton) {
            elements.endButton.textContent = "Ending...";
        }
    }

    function showDashboardLoading() {
        elements.totalTime.textContent = "Loading...";
        elements.totalCount.textContent = "...";
        elements.averageDuration.textContent = "Loading...";
        elements.history.setAttribute("aria-busy", "true");
        elements.history.replaceChildren(
            createPlaceholder("Loading session history...")
        );
    }

    function renderStatistics(stats) {
        elements.totalTime.textContent =
            `${Math.floor(stats.totalStudyMinutes / 60)}h ${stats.totalStudyMinutes % 60}m`;
        elements.totalCount.textContent = stats.totalSessions;
        elements.averageDuration.textContent =
            formatShortDuration(stats.averageSessionSeconds);
    }

    function renderHistory(sessions) {
        elements.history.replaceChildren();

        if (!sessions.length) {
            elements.history.appendChild(
                createPlaceholder("No completed study sessions yet.")
            );
            return;
        }

        sessions.forEach((session) => {
            elements.history.appendChild(createHistoryItem(session));
        });
    }

    function resetDashboard() {
        elements.totalTime.textContent = "0h 0m";
        elements.totalCount.textContent = "0";
        elements.averageDuration.textContent = "0m";
        elements.history.setAttribute("aria-busy", "false");
        renderHistory([]);
    }

    return {
        startButton: elements.startButton,
        endButton: elements.endButton,
        setError: (message) => { elements.error.textContent = message; },
        finishDashboardLoading: () => elements.history.setAttribute("aria-busy", "false"),
        renderState,
        showActionLoading,
        showDashboardLoading,
        renderStatistics,
        renderHistory,
        resetDashboard
    };
}
