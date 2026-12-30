/**
 * Appends a visually hidden live region for screen reader messages.
 *
 * @param {Element|null|undefined} parent Where to add the region.
 * @returns {HTMLDivElement}
 */
export function createAnnouncementRegion(parent) {
    const region = document.createElement("div");

    region.className = "visually-hidden";
    region.setAttribute("role", "status");
    region.setAttribute("aria-live", "polite");
    region.setAttribute("aria-atomic", "true");
    parent?.appendChild(region);

    return region;
}

/**
 * Announces a message. The region is cleared first so that repeating
 * the same message is announced again.
 *
 * @param {Element} region Live region to write to.
 * @param {string} message
 */
export function announce(region, message) {
    region.textContent = "";

    requestAnimationFrame(() => {
        region.textContent = message;
    });
}
