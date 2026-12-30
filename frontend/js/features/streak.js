import { api } from "../core/api.js";
import { appState } from "../core/state.js";

/** @returns {string} A local date's month as YYYY-MM. */
function getMonthKey(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    return `${year}-${month}`;
}

/** @returns {string} YYYY-MM-DD, from a zero-based month. */
function getDateKey(year, month, day) {
    return [
        year,
        String(month + 1).padStart(2, "0"),
        String(day).padStart(2, "0")
    ].join("-");
}

/** @returns {string} The YYYY-MM-DD date moved by `amount` days. */
function shiftDate(dateKey, amount) {
    const [year, month, day] = dateKey.split("-").map(Number);
    const date = new Date(
        Date.UTC(year, month - 1, day + amount)
    );
    return date.toISOString().slice(0, 10);
}

/** @returns {string} A short month label, such as "Dec 2026". */
function formatShortMonth(date) {
    return date.toLocaleDateString("en-IN", {
        month: "short",
        year: "numeric"
    });
}

/** Sets up the streak statistics and the monthly study calendar. */
export function initStreak() {
    const elements = {
        currentStreak: document.getElementById("current-streak"),
        bestStreak: document.getElementById("best-streak"),
        totalDays: document.getElementById("total-streak-days"),
        month: document.getElementById("calendar-month"),
        calendar: document.getElementById("streak-calendar"),
        previous: document.getElementById("calendar-previous"),
        next: document.getElementById("calendar-next"),
        error: document.getElementById("streak-error")
    };

    if (!elements.calendar) return;

    const timezone =
        Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

    // Announce month changes to screen readers.
    elements.month.setAttribute("aria-live", "polite");
    elements.month.setAttribute("aria-atomic", "true");

    const state = {
        viewedMonth: new Date(),
        today: null,
        qualifyingDates: new Set(),
        currentStreak: 0,
        bestStreak: 0,
        totalDays: 0,
        initializedUserId: null,
        requestId: 0
    };

    /** Enables navigation, never past the current month. */
    function enableNavigation() {
        elements.previous.disabled = false;
        elements.next.disabled =
            getMonthKey(state.viewedMonth) >= getMonthKey(new Date());
    }

    function updateStatistics() {
        elements.currentStreak.textContent = state.currentStreak;
        elements.bestStreak.textContent = state.bestStreak;
        elements.totalDays.textContent = state.totalDays;
    }

    function showLoadingState() {
        elements.month.textContent = "Loading...";
        elements.calendar.replaceChildren();
        elements.calendar.setAttribute("aria-busy", "true");
        elements.currentStreak.textContent = "...";
        elements.bestStreak.textContent = "...";
        elements.totalDays.textContent = "...";
        elements.previous.disabled = true;
        elements.next.disabled = true;
    }

    /** Builds one day cell, joining consecutive study days within a week. */
    function createDayCell(year, month, day) {
        const dateKey = getDateKey(year, month, day);
        const isQualified = state.qualifyingDates.has(dateKey);
        const isToday = dateKey === state.today;
        const isFuture = state.today && dateKey > state.today;

        const cell = document.createElement("span");
        cell.className = "calendar-day";
        cell.textContent = day;

        let accessibleDescription = new Date(year, month, day)
            .toLocaleDateString("en-IN", {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric"
            });

        if (isQualified) {
            cell.classList.add("qualified");
            accessibleDescription += ", study completed";

            const previousInSameRow =
                state.qualifyingDates.has(shiftDate(dateKey, -1)) &&
                new Date(year, month, day - 1).getDay() !== 6;
            const nextInSameRow =
                state.qualifyingDates.has(shiftDate(dateKey, 1)) &&
                new Date(year, month, day + 1).getDay() !== 0;

            if (!previousInSameRow) {
                cell.classList.add("qualified-start");
            }
            if (!nextInSameRow) {
                cell.classList.add("qualified-end");
            }
        } else if (!isFuture) {
            accessibleDescription += ", no qualifying study activity";
        }

        if (isToday) {
            cell.classList.add("today");
            cell.setAttribute("aria-current", "date");
            accessibleDescription += ", today";
        }

        if (isFuture) {
            cell.classList.add("future");
            accessibleDescription += ", future date";
        }

        cell.setAttribute("aria-label", accessibleDescription);

        return cell;
    }

    function renderCalendar() {
        const year = state.viewedMonth.getFullYear();
        const month = state.viewedMonth.getMonth();
        const firstDay = new Date(year, month, 1).getDay();
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        const monthLabel = state.viewedMonth.toLocaleDateString("en-IN", {
            month: "long",
            year: "numeric"
        });

        elements.month.textContent = formatShortMonth(state.viewedMonth);
        elements.calendar.setAttribute(
            "aria-label",
            `Study activity calendar for ${monthLabel}`
        );
        elements.calendar.setAttribute("aria-busy", "false");
        elements.calendar.replaceChildren();

        const fragment = document.createDocumentFragment();

        // Empty cells are decorative and should be skipped by screen readers.
        for (let i = 0; i < firstDay; i++) {
            const empty = document.createElement("span");
            empty.className = "calendar-day empty";
            empty.setAttribute("aria-hidden", "true");
            fragment.appendChild(empty);
        }

        for (let day = 1; day <= daysInMonth; day++) {
            fragment.appendChild(createDayCell(year, month, day));
        }

        elements.calendar.appendChild(fragment);
        enableNavigation();
    }

    async function loadStreak() {
        const requestId = ++state.requestId;
        const requestGeneration = appState.authGeneration;
        const requestToken = sessionStorage.getItem("token");
        const requestMonth = getMonthKey(state.viewedMonth);
        const isStale = () =>
            requestId !== state.requestId ||
            requestGeneration !== appState.authGeneration ||
            requestToken !== sessionStorage.getItem("token");

        elements.error.textContent = "";
        showLoadingState();

        try {
            const response = await api.get(
                `/sessions/me/streak?timezone=${encodeURIComponent(timezone)}&month=${requestMonth}`
            );

            // Ignore outdated requests.
            if (isStale()) return;

            if (!response.success) {
                throw new Error(
                    response.message || "Unable to load streak."
                );
            }

            state.currentStreak = response.streak.currentStreak;
            state.bestStreak = response.streak.bestStreak;
            state.totalDays = response.streak.totalDays;
            state.today = response.calendar.today;
            state.qualifyingDates = new Set(
                response.calendar.qualifyingDates
            );

            updateStatistics();
            renderCalendar();
        } catch (error) {
            if (isStale()) return;

            console.error("Streak loading error:", error);
            elements.error.textContent =
                error.message || "Unable to load streak data.";
            elements.calendar.setAttribute("aria-busy", "false");
            elements.month.textContent = formatShortMonth(state.viewedMonth);
            elements.calendar.textContent =
                "Unable to load calendar.";
            enableNavigation();
        }
    }

    /** Moves the calendar by whole months, but not into the future. */
    function changeMonth(offset) {
        const target = new Date(
            state.viewedMonth.getFullYear(),
            state.viewedMonth.getMonth() + offset,
            1
        );

        if (offset > 0 && getMonthKey(target) > getMonthKey(new Date())) return;

        state.viewedMonth = target;
        loadStreak();
    }

    /** Loads data after login, or resets the card after logout. */
    function initialize() {
        const token = sessionStorage.getItem("token");

        // Invalidate all pending requests.
        state.requestId++;

        if (!token) {
            state.initializedUserId = null;
            state.currentStreak = 0;
            state.bestStreak = 0;
            state.totalDays = 0;
            state.today = null;
            state.qualifyingDates.clear();
            updateStatistics();
            renderCalendar();
            elements.error.textContent = "";
            return;
        }

        if (state.initializedUserId === token) return;

        state.initializedUserId = token;
        state.viewedMonth = new Date(
            new Date().getFullYear(),
            new Date().getMonth(),
            1
        );
        loadStreak();
    }

    elements.previous.addEventListener("click", () => changeMonth(-1));
    elements.next.addEventListener("click", () => changeMonth(1));

    window.addEventListener("studymate:authenticated", initialize);
    window.addEventListener("studymate:logged-out", initialize);
}
