/**
 * DOM rendering for the roadmap. Holds no API logic.
 */

const EMPTY_SUMMARY = {
    percentage: 0,
    completedTasks: 0,
    totalTasks: 0
};

/** @returns {string} The URL if it is http(s), otherwise "". */
function getSafeResourceUrl(value) {
    if (typeof value !== "string" || !value.trim()) {
        return "";
    }

    try {
        const url = new URL(value.trim());

        if (url.protocol !== "https:" && url.protocol !== "http:") {
            return "";
        }

        return url.href;
    } catch {
        return "";
    }
}

/** Adds the LeetCode and YouTube links a task has. */
function appendTaskResources(task, container) {
    const resources = task.resources || {};
    const links = [
        ["LeetCode", resources.leetcode || task.resourceUrl || ""],
        ["YouTube", resources.youtube]
    ];

    for (const [label, url] of links) {
        const safeUrl = getSafeResourceUrl(url);
        if (!safeUrl) continue;

        const link = document.createElement("a");
        link.href = safeUrl;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = `${label} ↗`;
        container.appendChild(link);
    }
}

/** Builds one problem card. */
function createTaskCard(task, { completed, partnerCompleted, isUpdating, onToggle }) {
    const card = document.createElement("div");
    card.className = "roadmap-task-card";

    if (completed) {
        card.classList.add("task-completed");
    }

    const taskMain = document.createElement("div");
    taskMain.className = "roadmap-task-main";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = completed;
    checkbox.disabled = isUpdating;
    checkbox.setAttribute(
        "aria-label",
        `Mark ${task.title} as completed`
    );

    const taskInfo = document.createElement("div");
    taskInfo.className = "roadmap-task-info";

    const title = document.createElement("h4");
    title.textContent = `${task.order}. ${task.title}`;

    const difficulty = document.createElement("span");
    const difficultyValue = ["Easy", "Medium", "Hard"].includes(task.difficulty)
        ? task.difficulty
        : "Unknown";
    difficulty.className =
        `difficulty-badge difficulty-${difficultyValue.toLowerCase()}`;
    difficulty.textContent = difficultyValue;

    taskInfo.append(title, difficulty);
    taskMain.append(checkbox, taskInfo);

    const partnerLabel = document.createElement("span");
    partnerLabel.className = "partner-task-progress";
    partnerLabel.textContent = partnerCompleted
        ? "Partner completed"
        : "Partner pending";

    const taskActions = document.createElement("div");
    taskActions.className = "roadmap-task-actions";

    if (isUpdating) {
        const savingLabel = document.createElement("span");
        savingLabel.textContent = "Saving...";
        savingLabel.className = "task-saving-status";
        taskActions.appendChild(savingLabel);
    }

    appendTaskResources(task, taskActions);
    card.append(taskMain, partnerLabel, taskActions);

    checkbox.addEventListener("change", () => onToggle(checkbox.checked));

    return card;
}

/**
 * Returns the roadmap's rendering functions.
 *
 * @returns {object|null} Null if the roadmap is not on the page.
 */
export function createRoadmapView() {
    const elements = {
        topicList: document.getElementById("roadmap-topic-list"),
        taskList: document.getElementById("roadmap-task-list"),
        selectedTopic: document.getElementById("roadmap-selected-topic"),
        taskCount: document.getElementById("roadmap-task-count"),
        error: document.getElementById("roadmap-error"),
        search: document.getElementById("roadmap-search"),
        difficultyFilter: document.getElementById("roadmap-difficulty-filter"),
        statusFilter: document.getElementById("roadmap-status-filter"),
        topicProgress: document.getElementById("roadmap-topic-progress"),
        myPercentage: document.getElementById("my-progress-percentage"),
        myBar: document.getElementById("my-progress-bar"),
        myCount: document.getElementById("my-progress-count"),
        partnerPercentage: document.getElementById("partner-progress-percentage"),
        partnerBar: document.getElementById("partner-progress-bar"),
        partnerCount: document.getElementById("partner-progress-count")
    };

    if (!elements.topicList || !elements.taskList) return null;

    const progressBars = {
        my: elements.myBar?.parentElement,
        partner: elements.partnerBar?.parentElement
    };

    /** Sets an element's text if the element exists. */
    function setText(element, text) {
        if (element) element.textContent = text;
    }

    /** @param {"my"|"partner"} prefix Whose progress bar to draw. */
    function renderSummary(prefix, summary = EMPTY_SUMMARY) {
        const percentage = Number(summary?.percentage) || 0;
        const completed = Number(summary?.completedTasks) || 0;
        const total = Number(summary?.totalTasks) || 0;
        const normalizedPercentage = Math.min(100, Math.max(0, percentage));
        const bar = elements[`${prefix}Bar`];
        const progressBar = progressBars[prefix];

        setText(elements[`${prefix}Percentage`], `${normalizedPercentage}%`);
        setText(elements[`${prefix}Count`], `${completed} of ${total} completed`);

        if (bar) {
            bar.style.width = `${normalizedPercentage}%`;
        }

        if (progressBar) {
            progressBar.setAttribute(
                "aria-valuenow",
                String(normalizedPercentage)
            );
            progressBar.setAttribute(
                "aria-valuetext",
                `${normalizedPercentage}% completed, ${completed} of ${total} tasks`
            );
        }
    }

    function renderTopics(topics, selectedTopic, onSelect) {
        elements.topicList.replaceChildren();

        if (topics.length === 0) {
            elements.topicList.textContent = "No topics available.";
            return;
        }

        topics.forEach(topic => {
            const button = document.createElement("button");
            const isSelected = topic === selectedTopic;

            button.type = "button";
            button.className = "roadmap-topic-button";
            button.textContent = topic;
            button.classList.toggle("active", isSelected);
            button.setAttribute("aria-pressed", String(isSelected));
            button.addEventListener("click", () => onSelect(topic));
            elements.topicList.appendChild(button);
        });
    }

    function renderTopicProgress(topicTasks, myProgress) {
        if (!elements.topicProgress) return;

        const total = topicTasks.length;

        if (total === 0) {
            elements.topicProgress.textContent =
                "No problems available in this topic.";
            return;
        }

        const completed = topicTasks.filter(task =>
            myProgress.get(String(task._id)) === true
        ).length;

        elements.topicProgress.textContent =
            `${completed} of ${total} completed (${Math.round((completed / total) * 100)}%)`;
    }

    /**
     * Draws the selected topic's heading, progress and problem cards.
     * `onToggle(taskId, checked)` runs when a checkbox changes.
     */
    function renderTasks({
        selectedTopic,
        topicTasks,
        filteredTasks,
        myProgress,
        partnerProgress,
        pendingTaskUpdates,
        onToggle
    }) {
        elements.taskList.replaceChildren();
        setText(elements.selectedTopic, selectedTopic || "Select a topic");
        renderTopicProgress(topicTasks, myProgress);
        setText(
            elements.taskCount,
            `Showing ${filteredTasks.length} of ${topicTasks.length} problems`
        );

        if (topicTasks.length === 0) {
            elements.taskList.textContent =
                "No problems available in this topic.";
            return;
        }

        if (filteredTasks.length === 0) {
            elements.taskList.textContent =
                "No problems match your filters.";
            return;
        }

        filteredTasks.forEach(task => {
            const taskId = String(task._id);

            elements.taskList.appendChild(createTaskCard(task, {
                completed: myProgress.get(taskId) === true,
                partnerCompleted: partnerProgress.get(taskId) === true,
                isUpdating: pendingTaskUpdates.has(taskId),
                onToggle: (checked) => onToggle(taskId, checked)
            }));
        });
    }

    function showLoading() {
        elements.topicList.textContent = "Loading topics...";
        elements.taskList.textContent = "Loading problems...";
        setText(elements.selectedTopic, "Loading roadmap...");
        setText(elements.taskCount, "");
        setText(elements.topicProgress, "Loading topic progress...");

        for (const prefix of ["my", "partner"]) {
            setText(elements[`${prefix}Percentage`], "Loading...");
            setText(elements[`${prefix}Count`], "Loading progress...");

            const bar = elements[`${prefix}Bar`];
            if (bar) bar.style.width = "0%";

            const progressBar = progressBars[prefix];
            progressBar?.removeAttribute("aria-valuenow");
            progressBar?.setAttribute("aria-valuetext", "Loading progress");
        }
    }

    const setError = (message) => setText(elements.error, message);

    function showLoadError(message) {
        setError(message);
        elements.topicList.replaceChildren();
        elements.taskList.textContent =
            "Unable to load roadmap. Please try again.";
        setText(elements.topicProgress, "");
    }

    /** Empties the roadmap after logout. */
    function clear() {
        setError("");
        elements.topicList.replaceChildren();
        elements.taskList.replaceChildren();
        setText(elements.selectedTopic, "Select a topic");
        setText(elements.taskCount, "");
        setText(elements.topicProgress, "");
        renderSummary("my");
        renderSummary("partner");
    }

    /** @returns {{search: string, difficulty: string, status: string}} */
    function readFilters() {
        return {
            search: elements.search?.value.trim().toLowerCase() || "",
            difficulty: elements.difficultyFilter?.value || "all",
            status: elements.statusFilter?.value || "all"
        };
    }

    function resetFilterInputs() {
        if (elements.search) elements.search.value = "";
        if (elements.difficultyFilter) elements.difficultyFilter.value = "all";
        if (elements.statusFilter) elements.statusFilter.value = "all";
    }

    function onFiltersChange(handler) {
        elements.search?.addEventListener("input", handler);
        elements.difficultyFilter?.addEventListener("change", handler);
        elements.statusFilter?.addEventListener("change", handler);
    }

    return {
        renderSummary,
        renderTopics,
        renderTasks,
        showLoading,
        showLoadError,
        setError,
        clear,
        readFilters,
        resetFilterInputs,
        onFiltersChange
    };
}
