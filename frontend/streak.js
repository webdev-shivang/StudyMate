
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

    const state = {
        viewedMonth: new Date(),
        today: null,
        qualifyingDates: new Set(),
        currentStreak: 0,
        bestStreak: 0,
        totalDays: 0,
        initializedUserId: null,
        loading: false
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

    function renderCalendar() {
        const year = state.viewedMonth.getFullYear();
        const month = state.viewedMonth.getMonth();

        const firstDay = new Date(year, month, 1).getDay();
        const daysInMonth = new Date(year, month + 1, 0).getDate();

        elements.month.textContent =
            state.viewedMonth.toLocaleDateString("en-IN", {
                month: "short",
                year: "numeric"
            });

        elements.calendar.replaceChildren();

        const fragment = document.createDocumentFragment();

        for (let i = 0; i < firstDay; i++) {
            const empty = document.createElement("span");
            empty.className = "calendar-day empty";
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

            if (isQualified) {
                cell.classList.add("qualified");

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
            }

            if (isToday) {
                cell.classList.add("today");
            }

            if (isFuture) {
                cell.classList.add("future");
            }

            fragment.appendChild(cell);
        }

        elements.calendar.appendChild(fragment);

        const currentMonth = getMonthKey(new Date());
        const viewedMonth = getMonthKey(state.viewedMonth);

        elements.next.disabled = viewedMonth >= currentMonth;
    }

    async function loadStreak() {
        if (state.loading) return;

        state.loading = true;
        elements.error.textContent = "";

        try {
            const month = getMonthKey(state.viewedMonth);

            const response = await window.api.get(
                `/sessions/me/streak?timezone=${encodeURIComponent(timezone)}&month=${month}`
            );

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
            console.error("Streak loading error:", error);
            elements.error.textContent =
                error.message || "Unable to load streak data.";
        } finally {
            state.loading = false;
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

    
    function initialize(event) {
        const token = sessionStorage.getItem("token");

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


    window.addEventListener("studymate:authenticated", initialize);
    window.addEventListener("studymate:logged-out", initialize);

    initialize();
})();
