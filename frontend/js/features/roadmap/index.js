import { api } from "../../core/api.js";
import { appState } from "../../core/state.js";
import { createRoadmapView } from "./view.js";
import {
    fetchProgress,
    assertValidProgress,
    fillProgressMap,
    filterTasks
} from "./progress.js";

const NO_FILTERS = { search: "", difficulty: "all", status: "all" };

/** @returns {string} The logged-in user's ID, or "" if unknown. */
function getCurrentUserId() {
    try {
        const user = JSON.parse(sessionStorage.getItem("user") || "{}");
        return String(user.id || user._id || "");
    } catch {
        return "";
    }
}

/** Sets up the DSA roadmap: topics, problems, filters and progress. */
export function initRoadmap() {
    const view = createRoadmapView();
    if (!view) return;

    let authenticated = false;
    let tasks = [];
    let topics = [];
    let selectedTopic = "";
    let filters = { ...NO_FILTERS };
    let loading = false;
    let roadmapRequestId = 0;
    const myProgress = new Map();
    const partnerProgress = new Map();
    const pendingTaskUpdates = new Set();

    /**
     * Captures the current login.
     *
     * @returns {() => boolean} True while that login is still active.
     */
    function captureSession() {
        const generation = appState.authGeneration;
        const userId = getCurrentUserId();

        return () =>
            authenticated &&
            generation === appState.authGeneration &&
            userId === getCurrentUserId() &&
            sessionStorage.getItem("user") !== null;
    }

    function renderTasks() {
        const topicTasks = tasks
            .filter(task => task.topic === selectedTopic)
            .sort((a, b) => a.order - b.order);

        view.renderTasks({
            selectedTopic,
            topicTasks,
            filteredTasks: filterTasks(topicTasks, filters, myProgress),
            myProgress,
            partnerProgress,
            pendingTaskUpdates,
            onToggle: updateTask
        });
    }

    function renderTopics() {
        view.renderTopics(topics, selectedTopic, (topic) => {
            if (selectedTopic === topic) return;

            selectedTopic = topic;
            renderTopics();
            renderTasks();
        });
    }

    /** Draws the topic list and problems, selecting a topic if needed. */
    function showRoadmap() {
        if (!topics.includes(selectedTopic)) {
            selectedTopic = topics[0] || "";
        }

        renderTopics();
        renderTasks();
    }

    /**
     * Refreshes both users' progress.
     *
     * @returns {Promise<boolean>} False if the room is not loaded yet or
     *   the login changed while fetching.
     */
    async function loadSummaries(isCurrent) {
        if (appState.room === undefined) return false;

        const progress = await fetchProgress();

        if (!isCurrent()) return false;

        assertValidProgress(progress);

        const { mine, partner } = progress;

        fillProgressMap(myProgress, mine.progress);
        fillProgressMap(partnerProgress, partner?.progress);
        view.renderSummary("my", mine.summary);
        view.renderSummary("partner", partner?.summary);

        return true;
    }

    /** Refreshes progress and, if still current, redraws the problems. */
    async function syncProgress(isCurrent) {
        const loaded = await loadSummaries(isCurrent);

        if (!loaded || !isCurrent()) return;

        // The topics are still undrawn if the roadmap arrived before the room.
        if (selectedTopic) {
            renderTasks();
        } else {
            showRoadmap();
        }
    }

    /** Saves a checkbox change. */
    async function updateTask(taskId, completed) {
        if (pendingTaskUpdates.has(taskId)) return;

        pendingTaskUpdates.add(taskId);
        view.setError("");
        renderTasks();

        const isCurrent = captureSession();

        try {
            const response = await api.patch(
                `/roadmap/progress/${taskId}`,
                { completed }
            );

            if (!isCurrent()) return;

            if (!response?.success) {
                throw new Error("Unable to update task progress.");
            }

            myProgress.set(taskId, completed);
            renderTasks();
            await syncProgress(isCurrent);
        } catch (error) {
            if (!isCurrent()) return;

            view.setError(error.message || "Unable to update task progress.");
            console.error("Roadmap progress update error:", error);
        } finally {
            pendingTaskUpdates.delete(taskId);

            if (isCurrent()) {
                renderTasks();
            }
        }
    }

    async function loadRoadmap() {
        if (!authenticated || loading) return;

        loading = true;

        const requestId = ++roadmapRequestId;
        const isSameSession = captureSession();
        const isCurrent = () =>
            requestId === roadmapRequestId && isSameSession();

        view.setError("");
        view.showLoading();

        try {
            const [roadmap, topicResponse] = await Promise.all([
                api.get("/roadmap"),
                api.get("/roadmap/topics")
            ]);

            if (!isCurrent()) return;

            if (!roadmap?.success || !topicResponse?.success) {
                throw new Error("Unable to load DSA roadmap.");
            }

            if (
                !Array.isArray(roadmap.tasks) ||
                !Array.isArray(topicResponse.topics)
            ) {
                throw new Error("Invalid roadmap response.");
            }

            tasks = roadmap.tasks;
            topics = topicResponse.topics;

            const summariesLoaded = await loadSummaries(isSameSession);

            if (!summariesLoaded || !isCurrent()) return;

            showRoadmap();
        } catch (error) {
            if (!isCurrent()) return;

            console.error("Roadmap loading error:", error);
            view.showLoadError(error.message || "Unable to load roadmap.");
        } finally {
            if (requestId === roadmapRequestId) {
                loading = false;
            }
        }
    }

    /** Clears all data and invalidates pending loads. */
    function reset() {
        roadmapRequestId++;
        loading = false;
        tasks = [];
        topics = [];
        selectedTopic = "";
        myProgress.clear();
        partnerProgress.clear();
        pendingTaskUpdates.clear();
        filters = { ...NO_FILTERS };
        view.resetFilterInputs();
    }

    view.onFiltersChange(() => {
        filters = view.readFilters();
        renderTasks();
    });

    window.addEventListener("studymate:authenticated", () => {
        authenticated = true;
        reset();
        loadRoadmap();
    });

    window.addEventListener("studymate:logged-out", () => {
        authenticated = false;
        reset();
        view.clear();
    });

    window.addEventListener("studymate:room-state-changed", async (event) => {
        if (!authenticated) return;

        const isCurrent = captureSession();

        if (!event.detail?.room) {
            partnerProgress.clear();
            view.renderSummary("partner");

            // Without a room, continue only if the roadmap is still undrawn.
            if (selectedTopic) return;
        }

        if (!tasks.length) return;

        try {
            await syncProgress(isCurrent);
        } catch (error) {
            if (!isCurrent()) return;

            console.error("Roadmap room synchronization error:", error);
        }
    });

    // Real-time roadmap synchronization.
    window.addEventListener("studymate:roadmap-progress", async (event) => {
        if (!authenticated || !event.detail?.taskId) return;

        const isCurrent = captureSession();

        try {
            await syncProgress(isCurrent);
        } catch (error) {
            if (!isCurrent()) return;

            view.setError(
                error.message || "Unable to synchronize roadmap progress."
            );
            console.error("Roadmap synchronization error:", error);
        }
    });
}
