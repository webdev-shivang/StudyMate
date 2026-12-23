(function () {
    const elements = {
        topicList: document.getElementById("roadmap-topic-list"),
        taskList: document.getElementById("roadmap-task-list"),
        selectedTopic: document.getElementById("roadmap-selected-topic"),
        taskCount: document.getElementById("roadmap-task-count"),
        error: document.getElementById("roadmap-error"),

        myPercentage: document.getElementById("my-progress-percentage"),
        myBar: document.getElementById("my-progress-bar"),
        myCount: document.getElementById("my-progress-count"),

        partnerPercentage: document.getElementById("partner-progress-percentage"),
        partnerBar: document.getElementById("partner-progress-bar"),
        partnerCount: document.getElementById("partner-progress-count")
    };

    if (!elements.topicList || !elements.taskList) return;

    const progressBars = {
        my: elements.myBar.parentElement,
        partner: elements.partnerBar.parentElement
    };

    let authenticated = false;
    let tasks = [];
    let topics = [];
    let selectedTopic = "";
    let myProgress = new Map();
    let partnerProgress = new Map();
    let loading = false;
    let roadmapRequestId = 0;

    const pendingTaskUpdates = new Set();

    function getTaskId(item) {
        return String(item.task?._id || item.task || item.taskId || "");
    }

    function isRequestCurrent(requestGeneration, requestUserId) {
        return (
            authenticated &&
            requestGeneration === window.studyMateAuthGeneration &&
            requestUserId === getCurrentUserId() &&
            sessionStorage.getItem("user") !== null
        );
    }

    function getCurrentUserId() {
        try {
            const user = JSON.parse(sessionStorage.getItem("user") || "{}");
            return String(user.id || user._id || "");
        } catch {
            return "";
        }
    }

    function renderSummary(summary, prefix) {
        const percentage = Number(summary?.percentage) || 0;
        const completed = Number(summary?.completedTasks) || 0;
        const total = Number(summary?.totalTasks) || 0;

        const percentageElement = elements[`${prefix}Percentage`];
        const barElement = elements[`${prefix}Bar`];
        const countElement = elements[`${prefix}Count`];
        const progressBar = progressBars[prefix];

        const normalizedPercentage = Math.min(
            100,
            Math.max(0, percentage)
        );

        percentageElement.textContent = `${percentage}%`;

        barElement.style.width = `${normalizedPercentage}%`;

        progressBar.setAttribute(
            "aria-valuenow",
            String(normalizedPercentage)
        );

        progressBar.setAttribute(
            "aria-valuetext",
            `${percentage}% completed, ${completed} of ${total} tasks`
        );

        countElement.textContent =
            `${completed} of ${total} completed`;
    }

    function renderTopics() {
        elements.topicList.replaceChildren();

        if (topics.length === 0) {
            elements.topicList.textContent = "No topics available.";
            return;
        }

        topics.forEach(topic => {
            const button = document.createElement("button");

            button.type = "button";
            button.className = "roadmap-topic-button";

            if (topic === selectedTopic) {
                button.classList.add("active");
                button.setAttribute("aria-pressed", "true");
            } else {
                button.setAttribute("aria-pressed", "false");
            }

            button.textContent = topic;

            button.addEventListener("click", () => {
                selectedTopic = topic;
                renderTopics();
                renderTasks();
            });

            elements.topicList.appendChild(button);
        });
    }

    function showRoadmapLoadingState() {
        elements.topicList.textContent = "Loading topics...";
        elements.taskList.textContent = "Loading problems...";
        elements.selectedTopic.textContent = "Loading roadmap...";
        elements.taskCount.textContent = "";

        elements.myPercentage.textContent = "Loading...";
        elements.myCount.textContent = "Loading progress...";
        elements.myBar.style.width = "0%";

        elements.partnerPercentage.textContent = "Loading...";
        elements.partnerCount.textContent = "Loading progress...";
        elements.partnerBar.style.width = "0%";

        Object.values(progressBars).forEach(progressBar => {
            progressBar.removeAttribute("aria-valuenow");
            progressBar.setAttribute(
                "aria-valuetext",
                "Loading progress"
            );
        });
    }

    function showRoadmapError(message) {
        elements.error.textContent = message;

        elements.topicList.replaceChildren();
        elements.taskList.textContent =
            "Unable to load roadmap. Please try again.";
    }

    function renderTasks() {
        elements.taskList.replaceChildren();

        elements.selectedTopic.textContent =
            selectedTopic || "Select a topic";

        const topicTasks = tasks
            .filter(task => task.topic === selectedTopic)
            .sort((a, b) => a.order - b.order);

        elements.taskCount.textContent =
            `${topicTasks.length} problems`;

        if (topicTasks.length === 0) {
            elements.taskList.textContent =
                "No problems available in this topic.";
            return;
        }

        topicTasks.forEach(task => {
            const taskId = String(task._id);
            const completed = myProgress.get(taskId) === true;
            const partnerCompleted =
                partnerProgress.get(taskId) === true;

            const isUpdating = pendingTaskUpdates.has(taskId);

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
            difficulty.className =
                `difficulty-badge difficulty-${task.difficulty.toLowerCase()}`;

            difficulty.textContent = task.difficulty;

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

            if (task.resourceUrl) {
                const resourceLink = document.createElement("a");
                resourceLink.href = task.resourceUrl;
                resourceLink.target = "_blank";
                resourceLink.rel = "noopener noreferrer";
                resourceLink.textContent = "Solve problem ↗";

                taskActions.appendChild(resourceLink);
            }

            card.append(taskMain, partnerLabel, taskActions);

            checkbox.addEventListener("change", async () => {
                if (pendingTaskUpdates.has(taskId)) return;

                pendingTaskUpdates.add(taskId);
                renderTasks();

                elements.error.textContent = "";

                const requestGeneration =
                    window.studyMateAuthGeneration;

                const requestUserId = getCurrentUserId();
                const updatedValue = checkbox.checked;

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

                    if (!response.success) {
                        throw new Error(
                            "Unable to update task progress"
                        );
                    }

                    myProgress.set(taskId, updatedValue);

                    renderTasks();

                    const summariesLoaded =
                        await loadSummaries(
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

                    elements.error.textContent =
                        error.message ||
                        "Unable to update task progress.";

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

    async function loadSummaries(
        requestGeneration,
        requestUserId
    ) {
        const [mine, partner] = await Promise.all([
            window.api.get("/roadmap/progress/me"),
            window.api.get("/roadmap/progress/partner")
        ]);

        if (
            !isRequestCurrent(
                requestGeneration,
                requestUserId
            )
        ) {
            return false;
        }

        if (!mine.success || !partner.success) {
            throw new Error(
                "Unable to load roadmap progress"
            );
        }

        myProgress.clear();
        partnerProgress.clear();

        mine.progress.forEach(item =>
            myProgress.set(
                getTaskId(item),
                Boolean(item.completed)
            )
        );

        partner.progress.forEach(item =>
            partnerProgress.set(
                getTaskId(item),
                Boolean(item.completed)
            )
        );

        renderSummary(mine.summary, "my");
        renderSummary(partner.summary, "partner");

        return true;
    }

    async function loadRoadmap() {
        if (!authenticated || loading) return;

        loading = true;

        const requestId = ++roadmapRequestId;
        const requestGeneration =
            window.studyMateAuthGeneration;

        const requestUserId = getCurrentUserId();

        elements.error.textContent = "";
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

            if (!roadmap.success || !topicResponse.success) {
                throw new Error("Unable to load DSA roadmap");
            }

            tasks = roadmap.tasks || [];
            topics = topicResponse.topics || [];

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

            console.error("Roadmap loading error:", error);

            showRoadmapError(
                error.message || "Unable to load roadmap."
            );

        } finally {
            if (requestId === roadmapRequestId) {
                loading = false;
            }
        }
    }

    window.addEventListener("studymate:authenticated", () => {
        authenticated = true;

        roadmapRequestId++;
        loading = false;

        tasks = [];
        topics = [];
        myProgress.clear();
        partnerProgress.clear();
        pendingTaskUpdates.clear();
        selectedTopic = "";

        loadRoadmap();
    });

    window.addEventListener("studymate:logged-out", () => {
        authenticated = false;

        roadmapRequestId++;
        loading = false;

        tasks = [];
        topics = [];
        selectedTopic = "";

        myProgress.clear();
        partnerProgress.clear();
        pendingTaskUpdates.clear();

        elements.error.textContent = "";
        elements.topicList.replaceChildren();
        elements.taskList.replaceChildren();

        elements.selectedTopic.textContent = "Select a topic";
        elements.taskCount.textContent = "";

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
    });

    // Refresh roadmap progress whenever either room member
    // completes or uncompletes a task.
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

                elements.error.textContent =
                    error.message ||
                    "Unable to synchronize roadmap progress.";

                console.error(
                    "Roadmap synchronization error:",
                    error
                );
            }
        }
    );

})();