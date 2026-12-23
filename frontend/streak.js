(function () {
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

    function getMonthKey(date) {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, "0");

        return `${year}-${month}`;
    }

    function getDateKey(year, month, day) {
        return [
            year,
            String(month + 1).padStart(2, "0"),
            String(day).padStart(2, "0")
        ].join("-");
    }

    function shiftDate(dateKey, amount) {
        const [year, month, day] = dateKey.split("-").map(Number);

        const date = new Date(
            Date.UTC(year, month - 1, day + amount)
        );

        return date.toISOString().slice(0, 10);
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

    function renderCalendar() {
        const year = state.viewedMonth.getFullYear();
        const month = state.viewedMonth.getMonth();

        const firstDay = new Date(year, month, 1).getDay();
        const daysInMonth = new Date(year, month + 1, 0).getDate();

        const monthLabel = state.viewedMonth.toLocaleDateString("en-IN", {
            month: "long",
            year: "numeric"
        });

        elements.month.textContent =
            state.viewedMonth.toLocaleDateString("en-IN", {
                month: "short",
                year: "numeric"
            });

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
            const dateKey = getDateKey(year, month, day);
            const isQualified = state.qualifyingDates.has(dateKey);
            const isToday = dateKey === state.today;
            const isFuture = state.today && dateKey > state.today;

            const cell = document.createElement("span");
            cell.className = "calendar-day";
            cell.textContent = day;

            const date = new Date(year, month, day);

            const accessibleDate = date.toLocaleDateString("en-IN", {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric"
            });

            let accessibleDescription = accessibleDate;

            if (isQualified) {
                cell.classList.add("qualified");

                accessibleDescription += ", study completed";

                const previousDate = shiftDate(dateKey, -1);
                const nextDate = shiftDate(dateKey, 1);

                const previousInSameRow =
                    state.qualifyingDates.has(previousDate) &&
                    new Date(year, month, day - 1).getDay() !== 6;

                const nextInSameRow =
                    state.qualifyingDates.has(nextDate) &&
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

            fragment.appendChild(cell);
        }

        elements.calendar.appendChild(fragment);

        const currentMonth = getMonthKey(new Date());
        const viewedMonth = getMonthKey(state.viewedMonth);

        elements.next.disabled = viewedMonth >= currentMonth;
        elements.previous.disabled = false;
    }

    async function loadStreak() {
        const requestId = ++state.requestId;
        const requestGeneration = window.studyMateAuthGeneration;
        const requestToken = sessionStorage.getItem("token");
        const requestMonth = getMonthKey(state.viewedMonth);

        elements.error.textContent = "";
        showLoadingState();

        try {
            const response = await window.api.get(
                `/sessions/me/streak?timezone=${encodeURIComponent(timezone)}&month=${requestMonth}`
            );

            // Ignore outdated requests.
            if (
                requestId !== state.requestId ||
                requestGeneration !== window.studyMateAuthGeneration ||
                requestToken !== sessionStorage.getItem("token")
            ) {
                return;
            }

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
            if (
                requestId !== state.requestId ||
                requestGeneration !== window.studyMateAuthGeneration ||
                requestToken !== sessionStorage.getItem("token")
            ) {
                return;
            }

            console.error("Streak loading error:", error);

            elements.error.textContent =
                error.message || "Unable to load streak data.";

            elements.calendar.setAttribute("aria-busy", "false");

            elements.month.textContent =
                state.viewedMonth.toLocaleDateString("en-IN", {
                    month: "short",
                    year: "numeric"
                });

            elements.calendar.textContent =
                "Unable to load calendar.";

            elements.previous.disabled = false;
            elements.next.disabled =
                getMonthKey(state.viewedMonth) >= getMonthKey(new Date());
        }
    }

    elements.previous.addEventListener("click", () => {
        state.viewedMonth = new Date(
            state.viewedMonth.getFullYear(),
            state.viewedMonth.getMonth() - 1,
            1
        );

        loadStreak();
    });

    elements.next.addEventListener("click", () => {
        const currentMonth = getMonthKey(new Date());

        const nextMonth = new Date(
            state.viewedMonth.getFullYear(),
            state.viewedMonth.getMonth() + 1,
            1
        );

        if (getMonthKey(nextMonth) > currentMonth) return;

        state.viewedMonth = nextMonth;
        loadStreak();
    });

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

            elements.month.textContent =
                state.viewedMonth.toLocaleDateString("en-IN", {
                    month: "short",
                    year: "numeric"
                });

            elements.previous.disabled = false;
            elements.next.disabled =
                getMonthKey(state.viewedMonth) >= getMonthKey(new Date());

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

    window.addEventListener("studymate:authenticated", initialize);
    window.addEventListener("studymate:logged-out", initialize);

})();