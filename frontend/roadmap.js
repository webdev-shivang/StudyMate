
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

    let authenticated = false;
    let tasks = [];
    let topics = [];
    let selectedTopic = "";
    let myProgress = new Map();
    let partnerProgress = new Map();
    let loading = false;

    function getTaskId(item) {
        return String(item.task?._id || item.task || item.taskId || "");
    }

    function renderSummary(summary, prefix) {
        const percentage = Number(summary?.percentage) || 0;
        const completed = Number(summary?.completedTasks) || 0;
        const total = Number(summary?.totalTasks) || 0;

        const percentageElement = elements[`${prefix}Percentage`];
        const barElement = elements[`${prefix}Bar`];
        const countElement = elements[`${prefix}Count`];

        percentageElement.textContent = `${percentage}%`;
        barElement.style.width = `${Math.min(100, Math.max(0, percentage))}%`;
        countElement.textContent = `${completed} of ${total} completed`;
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

    function renderTasks() {
        elements.taskList.replaceChildren();
        elements.selectedTopic.textContent = selectedTopic || "Select a topic";

        const topicTasks = tasks
            .filter(task => task.topic === selectedTopic)
            .sort((a, b) => a.order - b.order);

        elements.taskCount.textContent = `${topicTasks.length} problems`;

        if (topicTasks.length === 0) {
            elements.taskList.textContent = "No problems available in this topic.";
            return;
        }

        topicTasks.forEach(task => {
            const taskId = String(task._id);
            const completed = myProgress.get(taskId) === true;
            const partnerCompleted = partnerProgress.get(taskId) === true;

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
                checkbox.disabled = true;
                elements.error.textContent = "";

                try {
                    const response = await window.api.patch(
                        `/roadmap/progress/${taskId}`,
                        { completed: checkbox.checked }
                    );

                    if (!response.success) {
                        throw new Error("Unable to update task progress");
                    }

                    myProgress.set(taskId, checkbox.checked);
                    renderTasks();

                    await loadSummaries();

                } catch (error) {
                    elements.error.textContent = error.message;
                    console.error("Roadmap progress update error:", error);
                    checkbox.checked = myProgress.get(taskId) === true;
                    checkbox.disabled = false;
                }
            });

            elements.taskList.appendChild(card);
        });
    }

    async function loadSummaries() {
        const [mine, partner] = await Promise.all([
            window.api.get("/roadmap/progress/me"),
            window.api.get("/roadmap/progress/partner")
        ]);

        if (!mine.success || !partner.success) {
            throw new Error("Unable to load roadmap progress");
        }

        myProgress.clear();
        partnerProgress.clear();

        mine.progress.forEach(item => {
            myProgress.set(getTaskId(item), Boolean(item.completed));
        });

        partner.progress.forEach(item => {
            partnerProgress.set(getTaskId(item), Boolean(item.completed));
        });

        renderSummary(mine.summary, "my");
        renderSummary(partner.summary, "partner");
    }

    async function loadRoadmap() {
        if (!authenticated || loading) return;

        loading = true;
        elements.error.textContent = "";

        try {
            const [roadmap, topicResponse] = await Promise.all([
                window.api.get("/roadmap"),
                window.api.get("/roadmap/topics")
            ]);

            if (!roadmap.success || !topicResponse.success) {
                throw new Error("Unable to load DSA roadmap");
            }

            tasks = roadmap.tasks || [];
            topics = topicResponse.topics || [];

            await loadSummaries();

            if (!topics.includes(selectedTopic)) {
                selectedTopic = topics[0] || "";
            }

            renderTopics();
            renderTasks();

        } catch (error) {
            elements.error.textContent = error.message;
            console.error("Roadmap loading error:", error);
        } finally {
            loading = false;
        }
    }

    window.addEventListener("studymate:authenticated", () => {
        authenticated = true;
        tasks = [];
        topics = [];
        myProgress.clear();
        partnerProgress.clear();
        selectedTopic = "";
        loadRoadmap();
    });

    // Refresh partner progress when a partner completes a task.
    window.addEventListener("studymate:activity", event => {
        const activity = event.detail;

        if (
            authenticated &&
            activity?.type === "TASK_COMPLETED" &&
            String(activity.user?._id || activity.user?.id || activity.user) !==
                getCurrentUserId()
        ) {
            loadSummaries()
                .then(renderTasks)
                .catch(error => {
                    elements.error.textContent = error.message;
                });
        }
    });

    function getCurrentUserId() {
        try {
            const user = JSON.parse(sessionStorage.getItem("user") || "{}");
            return String(user.id || user._id || "");
        } catch {
            return "";
        }
    }
})();
