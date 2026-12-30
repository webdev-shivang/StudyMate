/**
 * @param {string} timezone IANA timezone name, such as "Asia/Kolkata".
 * @returns {boolean} Whether the runtime accepts the timezone.
 */
export function isValidTimezone(timezone) {
    try {
        new Intl.DateTimeFormat("en-US", {
            timeZone: timezone
        });
        return true;
    } catch {
        return false;
    }
}

/**
 * @param {string} timezone A valid IANA timezone name.
 * @param {Date} [date] Instant to convert. Defaults to now.
 * @returns {string} The calendar date in that timezone as YYYY-MM-DD.
 */
export function getDateInTimezone(timezone, date = new Date()) {
    const dateParts = new Intl.DateTimeFormat("en-US", {
        timeZone: timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).formatToParts(date);

    const dateValues = {};

    dateParts.forEach((part) => {
        if (part.type !== "literal") {
            dateValues[part.type] = part.value;
        }
    });

    return [
        dateValues.year,
        dateValues.month,
        dateValues.day
    ].join("-");
}

/**
 * Shifts a calendar date by a number of days.
 * UTC arithmetic avoids daylight-saving boundary issues.
 *
 * @param {string} dateString Date as YYYY-MM-DD.
 * @param {number} days Days to add; may be negative.
 * @returns {string} The shifted date as YYYY-MM-DD.
 */
export function shiftDate(dateString, days) {
    const [year, month, day] = dateString
        .split("-")
        .map(Number);

    const date = new Date(
        Date.UTC(year, month - 1, day + days)
    );

    return date.toISOString().slice(0, 10);
}
