
(function () {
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

    if (!elements.topicList || !elements.taskList) return;

    const progressBars = {
        my: elements.myBar?.parentElement,
        partner: elements.partnerBar?.parentElement
    };

    let authenticated = false;
    let tasks = [];
    let topics = [];
    let selectedTopic = "";

    let myProgress = new Map();
    let partnerProgress = new Map();

    let searchQuery = "";
    let selectedDifficulty = "all";
    let selectedStatus = "all";

    let loading = false;
    let roadmapRequestId = 0;

    const pendingTaskUpdates = new Set();

    // Authentication helpers

    function getCurrentUserId() {
        try {
            const user = JSON.parse(
                sessionStorage.getItem("user") || "{}"
            );

            return String(user.id || user._id || "");
        } catch {
            return "";
        }
    }

    function isRequestCurrent(requestGeneration, requestUserId) {
        return (
            authenticated &&
            requestGeneration === window.studyMateAuthGeneration &&
            requestUserId === getCurrentUserId() &&
            sessionStorage.getItem("user") !== null
        );
    }

    function getTaskId(item) {
        return String(
            item?.task?._id ||
            item?.task ||
            item?.taskId ||
            ""
        );
    }

    // Filter helpers

    function resetFilters() {
        searchQuery = "";
        selectedDifficulty = "all";
        selectedStatus = "all";

        if (elements.search) {
            elements.search.value = "";
        }

        if (elements.difficultyFilter) {
            elements.difficultyFilter.value = "all";
        }

        if (elements.statusFilter) {
            elements.statusFilter.value = "all";
        }
    }

    function getFilteredTasks(topicTasks) {
        return topicTasks.filter(task => {
            const matchesSearch =
                !searchQuery ||
                String(task.title || "")
                    .toLowerCase()
                    .includes(searchQuery);

            const matchesDifficulty =
                selectedDifficulty === "all" ||
                task.difficulty === selectedDifficulty;

            const completed =
                myProgress.get(String(task._id)) === true;

            const matchesStatus =
                selectedStatus === "all" ||
                (selectedStatus === "completed" && completed) ||
                (selectedStatus === "pending" && !completed);

            return (
                matchesSearch &&
                matchesDifficulty &&
                matchesStatus
            );
        });
    }

    function handleFiltersChange() {
        searchQuery = elements.search?.value
            .trim()
            .toLowerCase() || "";

        selectedDifficulty =
            elements.difficultyFilter?.value || "all";

        selectedStatus =
            elements.statusFilter?.value || "all";

        renderTasks();
    }

    // Resource helpers

    function getSafeResourceUrl(value) {
        if (typeof value !== "string" || !value.trim()) {
            return "";
        }

        try {
            const url = new URL(value.trim());

            if (
                url.protocol !== "https:" &&
                url.protocol !== "http:"
            ) {
                return "";
            }

            return url.href;
        } catch {
            return "";
        }
    }

    function createResourceLink(label, url) {
        const safeUrl = getSafeResourceUrl(url);

        if (!safeUrl) return null;

        const link = document.createElement("a");

        link.href = safeUrl;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = `${label} ↗`;

        return link;
    }

    function appendTaskResources(task, container) {
        const resources = task.resources || {};

        const leetcodeUrl =
            resources.leetcode || task.resourceUrl || "";

        const leetcodeLink = createResourceLink(
            "LeetCode",
            leetcodeUrl
        );

        const youtubeLink = createResourceLink(
            "YouTube",
            resources.youtube
        );

        if (leetcodeLink) {
            container.appendChild(leetcodeLink);
        }

        if (youtubeLink) {
            container.appendChild(youtubeLink);
        }
    }

    // Progress summary

    function renderSummary(summary, prefix) {
        const percentage = Number(summary?.percentage) || 0;
        const completed = Number(summary?.completedTasks) || 0;
        const total = Number(summary?.totalTasks) || 0;

        const percentageElement =
            elements[`${prefix}Percentage`];

        const barElement =
            elements[`${prefix}Bar`];

        const countElement =
            elements[`${prefix}Count`];

        const progressBar = progressBars[prefix];

        const normalizedPercentage = Math.min(
            100,
            Math.max(0, percentage)
        );

        if (percentageElement) {
            percentageElement.textContent =
                `${normalizedPercentage}%`;
        }

        if (barElement) {
            barElement.style.width =
                `${normalizedPercentage}%`;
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

        if (countElement) {
            countElement.textContent =
                `${completed} of ${total} completed`;
        }
    }

    // Topic rendering

    function renderTopics() {
        elements.topicList.replaceChildren();

        if (topics.length === 0) {
            elements.topicList.textContent =
                "No topics available.";
            return;
        }

        topics.forEach(topic => {
            const button = document.createElement("button");

            button.type = "button";
            button.className = "roadmap-topic-button";
            button.textContent = topic;

            const isSelected = topic === selectedTopic;

            button.classList.toggle("active", isSelected);
            button.setAttribute(
                "aria-pressed",
                String(isSelected)
            );

            button.addEventListener("click", () => {
                if (selectedTopic === topic) return;

                selectedTopic = topic;

                renderTopics();
                renderTasks();
            });

            elements.topicList.appendChild(button);
        });
    }

    // Loading and error states

    function showRoadmapLoadingState() {
        elements.topicList.textContent = "Loading topics...";
        elements.taskList.textContent = "Loading problems...";

        if (elements.selectedTopic) {
            elements.selectedTopic.textContent =
                "Loading roadmap...";
        }

        if (elements.taskCount) {
            elements.taskCount.textContent = "";
        }

        if (elements.topicProgress) {
            elements.topicProgress.textContent =
                "Loading topic progress...";
        }

        if (elements.myPercentage) {
            elements.myPercentage.textContent = "Loading...";
        }

        if (elements.myCount) {
            elements.myCount.textContent = "Loading progress...";
        }

        if (elements.myBar) {
            elements.myBar.style.width = "0%";
        }

        if (elements.partnerPercentage) {
            elements.partnerPercentage.textContent = "Loading...";
        }

        if (elements.partnerCount) {
            elements.partnerCount.textContent = "Loading progress...";
        }

        if (elements.partnerBar) {
            elements.partnerBar.style.width = "0%";
        }

        Object.values(progressBars).forEach(progressBar => {
            if (!progressBar) return;

            progressBar.removeAttribute("aria-valuenow");

            progressBar.setAttribute(
                "aria-valuetext",
                "Loading progress"
            );
        });
    }

    function showRoadmapError(message) {
        if (elements.error) {
            elements.error.textContent = message;
        }

        elements.topicList.replaceChildren();

        elements.taskList.textContent =
            "Unable to load roadmap. Please try again.";

        if (elements.topicProgress) {
            elements.topicProgress.textContent = "";
        }
    }

    // Topic progress

    function renderTopicProgress(topicTasks) {
        if (!elements.topicProgress) return;

        const total = topicTasks.length;

        const completed = topicTasks.filter(task =>
            myProgress.get(String(task._id)) === true
        ).length;

        const percentage = total > 0
            ? Math.round((completed / total) * 100)
            : 0;

        if (total === 0) {
            elements.topicProgress.textContent =
                "No problems available in this topic.";
            return;
        }

        elements.topicProgress.textContent =
            `${completed} of ${total} completed (${percentage}%)`;
    }

    // Task rendering

    function renderTasks() {
        elements.taskList.replaceChildren();

        if (elements.selectedTopic) {
            elements.selectedTopic.textContent =
                selectedTopic || "Select a topic";
        }

        const topicTasks = tasks
            .filter(task => task.topic === selectedTopic)
            .sort((a, b) => a.order - b.order);

        const filteredTasks = getFilteredTasks(topicTasks);

        renderTopicProgress(topicTasks);

        if (elements.taskCount) {
            elements.taskCount.textContent =
                `Showing ${filteredTasks.length} of ${topicTasks.length} problems`;
        }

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

            const completed =
                myProgress.get(taskId) === true;

            const partnerCompleted =
                partnerProgress.get(taskId) === true;

            const isUpdating =
                pendingTaskUpdates.has(taskId);

            const card = document.createElement("div");
            card.className = "roadmap-task-card";

            if (completed) {
                card.classList.add("task-completed");
            }

            // Task main section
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

            title.textContent =
                `${task.order}. ${task.title}`;

            const difficulty = document.createElement("span");

            const difficultyValue = [
                "Easy",
                "Medium",
                "Hard"
            ].includes(task.difficulty)
                ? task.difficulty
                : "Unknown";

            difficulty.className =
                `difficulty-badge difficulty-${difficultyValue.toLowerCase()}`;

            difficulty.textContent = difficultyValue;

            taskInfo.append(title, difficulty);
            taskMain.append(checkbox, taskInfo);

            // Partner progress
            const partnerLabel = document.createElement("span");

            partnerLabel.className = "partner-task-progress";

            partnerLabel.textContent = partnerCompleted
                ? "Partner completed"
                : "Partner pending";

            // Task actions and resources
            const taskActions = document.createElement("div");

            taskActions.className = "roadmap-task-actions";

            if (isUpdating) {
                const savingLabel = document.createElement("span");

                savingLabel.textContent = "Saving...";
                savingLabel.className = "task-saving-status";

                taskActions.appendChild(savingLabel);
            }

            appendTaskResources(task, taskActions);

            card.append(
                taskMain,
                partnerLabel,
                taskActions
            );

            // Progress update
            checkbox.addEventListener("change", async () => {
                if (pendingTaskUpdates.has(taskId)) return;

                const updatedValue = checkbox.checked;

                pendingTaskUpdates.add(taskId);

                if (elements.error) {
                    elements.error.textContent = "";
                }

                renderTasks();

                const requestGeneration =
                    window.studyMateAuthGeneration;

                const requestUserId = getCurrentUserId();

                try {
                    const response = await window.api.patch(
                        `/roadmap/progress/${taskId}`,
                        { completed: updatedValue }
                    );

                    if (
                        !isRequestCurrent(
                            requestGeneration,
                            requestUserId
                        )
                    ) {
                        return;
                    }

                    if (!response?.success) {
                        throw new Error(
                            "Unable to update task progress."
                        );
                    }

                    myProgress.set(taskId, updatedValue);

                    renderTasks();

                    const summariesLoaded = await loadSummaries(
                        requestGeneration,
                        requestUserId
                    );

                    if (
                        summariesLoaded &&
                        isRequestCurrent(
                            requestGeneration,
                            requestUserId
                        )
                    ) {
                        renderTasks();
                    }

                } catch (error) {
                    if (
                        !isRequestCurrent(
                            requestGeneration,
                            requestUserId
                        )
                    ) {
                        return;
                    }

                    if (elements.error) {
                        elements.error.textContent =
                            error.message ||
                            "Unable to update task progress.";
                    }

                    console.error(
                        "Roadmap progress update error:",
                        error
                    );

                } finally {
                    pendingTaskUpdates.delete(taskId);

                    if (
                        isRequestCurrent(
                            requestGeneration,
                            requestUserId
                        )
                    ) {
                        renderTasks();
                    }
                }
            });

            elements.taskList.appendChild(card);
        });
    }

    // Progress API

    async function loadSummaries(
        requestGeneration,
        requestUserId
    ) {
        if(window.studyMateRoom === undefined){
            return false;
        }
        const mine = await window.api.get("/roadmap/progress/me");

        let partner = null;

        if (window.studyMateRoom?.members?.length === 2) {
            partner = await window.api.get("/roadmap/progress/partner");
        }

        if (
            !isRequestCurrent(
                requestGeneration,
                requestUserId
            )
        ) {
            return false;
        }

        if (!mine?.success || !Array.isArray(mine.progress)) {
            throw new Error("Unable to load personal roadmap progress.");
        }

        if (
            partner &&
            (!partner.success || !Array.isArray(partner.progress))
        ) {
            throw new Error("Unable to load partner roadmap progress.");
        }

        myProgress.clear();
        partnerProgress.clear();

        mine.progress.forEach(item => {
            const taskId = getTaskId(item);

            if (taskId) {
                myProgress.set(
                    taskId,
                    Boolean(item.completed)
                );
            }
        });

        if (partner) {
            partner.progress.forEach(item => {
                const taskId = getTaskId(item);

                if (taskId) {
                    partnerProgress.set(
                        taskId,
                        Boolean(item.completed)
                    );
                }
            });
        }

        renderSummary(mine.summary, "my");

        renderSummary(
            partner?.summary || {
                percentage: 0,
                completedTasks: 0,
                totalTasks: 0
            },
            "partner"
        );

        return true;
    }

    // Roadmap API

    async function loadRoadmap() {
        if (!authenticated || loading) return;

        loading = true;

        const requestId = ++roadmapRequestId;

        const requestGeneration =
            window.studyMateAuthGeneration;

        const requestUserId = getCurrentUserId();

        if (elements.error) {
            elements.error.textContent = "";
        }

        showRoadmapLoadingState();

        try {
            const [roadmap, topicResponse] = await Promise.all([
                window.api.get("/roadmap"),
                window.api.get("/roadmap/topics")
            ]);

            if (
                requestId !== roadmapRequestId ||
                !isRequestCurrent(
                    requestGeneration,
                    requestUserId
                )
            ) {
                return;
            }

            if (
                !roadmap?.success ||
                !topicResponse?.success
            ) {
                throw new Error(
                    "Unable to load DSA roadmap."
                );
            }

            if (
                !Array.isArray(roadmap.tasks) ||
                !Array.isArray(topicResponse.topics)
            ) {
                throw new Error(
                    "Invalid roadmap response."
                );
            }

            tasks = roadmap.tasks;
            topics = topicResponse.topics;

            const summariesLoaded = await loadSummaries(
                requestGeneration,
                requestUserId
            );

            if (
                !summariesLoaded ||
                requestId !== roadmapRequestId ||
                !isRequestCurrent(
                    requestGeneration,
                    requestUserId
                )
            ) {
                return;
            }

            if (!topics.includes(selectedTopic)) {
                selectedTopic = topics[0] || "";
            }

            renderTopics();
            renderTasks();

        } catch (error) {
            if (
                requestId !== roadmapRequestId ||
                !isRequestCurrent(
                    requestGeneration,
                    requestUserId
                )
            ) {
                return;
            }

            console.error(
                "Roadmap loading error:",
                error
            );

            showRoadmapError(
                error.message || "Unable to load roadmap."
            );

        } finally {
            if (requestId === roadmapRequestId) {
                loading = false;
            }
        }
    }

    // Search and filter events

    elements.search?.addEventListener(
        "input",
        handleFiltersChange
    );

    elements.difficultyFilter?.addEventListener(
        "change",
        handleFiltersChange
    );

    elements.statusFilter?.addEventListener(
        "change",
        handleFiltersChange
    );

    // Authentication events

    window.addEventListener(
        "studymate:authenticated",
        () => {
            authenticated = true;

            roadmapRequestId++;
            loading = false;

            tasks = [];
            topics = [];

            myProgress.clear();
            partnerProgress.clear();

            pendingTaskUpdates.clear();

            selectedTopic = "";

            resetFilters();

            loadRoadmap();
        }
    );

    window.addEventListener(
        "studymate:room-state-changed",
        async (event) => {
            if (!authenticated) return;

            const requestGeneration =
                window.studyMateAuthGeneration;

            const requestUserId = getCurrentUserId();

            if (!event.detail?.room) {
                partnerProgress.clear();

                renderSummary({
                    percentage: 0,
                    completedTasks: 0,
                    totalTasks: 0
                }, "partner");

                return;
            }

            if (!tasks.length) return;

            try {
                const summariesLoaded = await loadSummaries(
                    requestGeneration,
                    requestUserId
                );

                if (
                    summariesLoaded &&
                    isRequestCurrent(
                        requestGeneration,
                        requestUserId
                    )
                ) {
                    renderTasks();
                }
            } catch (error) {
                if (
                    !isRequestCurrent(
                        requestGeneration,
                        requestUserId
                    )
                ) {
                    return;
                }

                console.error(
                    "Roadmap room synchronization error:",
                    error
                );
            }
        }
    );


    window.addEventListener(
        "studymate:logged-out",
        () => {
            authenticated = false;

            roadmapRequestId++;
            loading = false;

            tasks = [];
            topics = [];

            selectedTopic = "";

            myProgress.clear();
            partnerProgress.clear();

            pendingTaskUpdates.clear();

            resetFilters();

            if (elements.error) {
                elements.error.textContent = "";
            }

            elements.topicList.replaceChildren();
            elements.taskList.replaceChildren();

            if (elements.selectedTopic) {
                elements.selectedTopic.textContent =
                    "Select a topic";
            }

            if (elements.taskCount) {
                elements.taskCount.textContent = "";
            }

            if (elements.topicProgress) {
                elements.topicProgress.textContent = "";
            }

            renderSummary({
                percentage: 0,
                completedTasks: 0,
                totalTasks: 0
            }, "my");

            renderSummary({
                percentage: 0,
                completedTasks: 0,
                totalTasks: 0
            }, "partner");
        }
    );

    // Real-time roadmap synchronization

    window.addEventListener(
        "studymate:roadmap-progress",
        async event => {
            const update = event.detail;

            if (!authenticated || !update?.taskId) return;

            const requestGeneration =
                window.studyMateAuthGeneration;

            const requestUserId = getCurrentUserId();

            try {
                const summariesLoaded = await loadSummaries(
                    requestGeneration,
                    requestUserId
                );

                if (
                    summariesLoaded &&
                    isRequestCurrent(
                        requestGeneration,
                        requestUserId
                    )
                ) {
                    renderTasks();
                }

            } catch (error) {
                if (
                    !isRequestCurrent(
                        requestGeneration,
                        requestUserId
                    )
                ) {
                    return;
                }

                if (elements.error) {
                    elements.error.textContent =
                        error.message ||
                        "Unable to synchronize roadmap progress.";
                }

                console.error(
                    "Roadmap synchronization error:",
                    error
                );
            }
        }
    );

})();