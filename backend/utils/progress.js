/**
 * Rounds a completion ratio to a whole percentage.
 *
 * @param {number} completedTasks Completed task count.
 * @param {number} totalTasks Total task count.
 * @returns {number} Rounded percentage, or 0 when there are no tasks.
 */
export function calculatePercentage(completedTasks, totalTasks) {
    return totalTasks === 0
        ? 0
        : Math.round((completedTasks / totalTasks) * 100);
}
