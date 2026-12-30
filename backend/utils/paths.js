import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * ES Module replacement for the CommonJS `__dirname` global.
 *
 * @param {string} metaUrl The caller's `import.meta.url`.
 * @returns {string} Absolute path of the caller's directory.
 */
export function getDirname(metaUrl) {
    return path.dirname(fileURLToPath(metaUrl));
}
