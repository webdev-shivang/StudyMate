/**
 * Roadmap progress data: fetching, mapping and filtering. No DOM access.
 */
import { api } from "../../core/api.js";
import { appState } from "../../core/state.js";

/** @returns {string} Task ID from a progress record or update. */
function getTaskId(item) {
    return String(
        item?.task?._id ||
        item?.task ||
        item?.taskId ||
        ""
    );
}

/**
 * Fetches the user's progress and, in a two-member room, the partner's.
 *
 * @returns {Promise<{mine: object, partner: object|null}>}
 */
export async function fetchProgress() {
    const mine = await api.get("/roadmap/progress/me");
    let partner = null;

    if (appState.room?.members?.length === 2) {
        partner = await api.get("/roadmap/progress/partner");
    }

    return { mine, partner };
}

/** @throws {Error} If either response is not usable. */
export function assertValidProgress({ mine, partner }) {
    if (!mine?.success || !Array.isArray(mine.progress)) {
        throw new Error("Unable to load personal roadmap progress.");
    }

    if (partner && (!partner.success || !Array.isArray(partner.progress))) {
        throw new Error("Unable to load partner roadmap progress.");
    }
}

/**
 * Replaces the contents of a task-to-completion map.
 *
 * @param {Map<string, boolean>} map
 * @param {object[]} [records] Progress records; omit to just clear.
 */
export function fillProgressMap(map, records = []) {
    map.clear();

    records.forEach(item => {
        const taskId = getTaskId(item);

        if (taskId) {
            map.set(taskId, Boolean(item.completed));
        }
    });
}

/**
 * Applies the title search, difficulty and status filters.
 *
 * @param {object[]} tasks
 * @param {{search: string, difficulty: string, status: string}} filters
 * @param {Map<string, boolean>} myProgress
 * @returns {object[]}
 */
export function filterTasks(tasks, filters, myProgress) {
    return tasks.filter(task => {
        const matchesSearch =
            !filters.search ||
            String(task.title || "")
                .toLowerCase()
                .includes(filters.search);

        const matchesDifficulty =
            filters.difficulty === "all" ||
            task.difficulty === filters.difficulty;

        const completed = myProgress.get(String(task._id)) === true;

        const matchesStatus =
            filters.status === "all" ||
            (filters.status === "completed" && completed) ||
            (filters.status === "pending" && !completed);

        return matchesSearch && matchesDifficulty && matchesStatus;
    });
}
