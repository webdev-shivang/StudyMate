export const EXPECTED_RECORD_COUNT = 474;

/**
 * Accepts an empty value or an http(s) URL.
 *
 * @throws {Error} If the URL is malformed or uses another protocol.
 */
function validateUrl(value, field, sourceId) {
    if (!value) {
        return;
    }

    let parsedUrl;

    try {
        parsedUrl = new URL(value);
    } catch {
        throw new Error(
            `Invalid ${field} URL for source ID ${sourceId}`
        );
    }

    if (!["http:", "https:"].includes(parsedUrl.protocol)) {
        throw new Error(
            `Unsupported ${field} URL protocol for source ID ${sourceId}`
        );
    }
}

/**
 * Checks record count, unique source IDs, required fields and URLs.
 *
 * @param {object[]} records Parsed dataset.
 * @returns {{total: number, uniqueIds: number}}
 * @throws {Error} On the first invalid record.
 */
export function validateDataset(records) {
    if (!Array.isArray(records)) {
        throw new Error("Dataset must contain a JSON array");
    }

    if (records.length !== EXPECTED_RECORD_COUNT) {
        throw new Error(
            `Expected ${EXPECTED_RECORD_COUNT} records, received ${records.length}`
        );
    }

    const sourceIds = new Set();

    for (const record of records) {
        const {
            sourceId,
            title,
            topic,
            difficulty,
            resources
        } = record;

        if (
            !Number.isInteger(sourceId) ||
            sourceId < 1
        ) {
            throw new Error(
                `Invalid source ID: ${sourceId}`
            );
        }

        if (sourceIds.has(sourceId)) {
            throw new Error(
                `Duplicate source ID: ${sourceId}`
            );
        }

        sourceIds.add(sourceId);

        if (
            typeof title !== "string" ||
            !title.trim()
        ) {
            throw new Error(
                `Missing problem title for source ID ${sourceId}`
            );
        }

        if (
            typeof topic !== "string" ||
            !topic.trim()
        ) {
            throw new Error(
                `Missing topic for source ID ${sourceId}`
            );
        }

        if (
            !["Easy", "Medium", "Hard"].includes(difficulty)
        ) {
            throw new Error(
                `Invalid difficulty for source ID ${sourceId}`
            );
        }

        if (
            !resources ||
            typeof resources !== "object" ||
            Array.isArray(resources)
        ) {
            throw new Error(
                `Invalid resources for source ID ${sourceId}`
            );
        }

        validateUrl(
            resources.leetcode,
            "LeetCode",
            sourceId
        );

        validateUrl(
            resources.youtube,
            "YouTube",
            sourceId
        );

        validateUrl(
            resources.practice,
            "Practice",
            sourceId
        );

        validateUrl(
            resources.editorial,
            "Editorial",
            sourceId
        );
    }

    if (sourceIds.size !== EXPECTED_RECORD_COUNT) {
        throw new Error("Dataset source ID validation failed");
    }

    return {
        total: records.length,
        uniqueIds: sourceIds.size
    };
}
