const WINDOW_MS = 60 * 1000;
const MESSAGE_LIMIT = 20;

/**
 * Creates an in-memory, per-user sliding window limiter for chat messages.
 *
 * @returns {{tryConsume: (userId: string) => boolean}}
 *   `tryConsume` records an attempt and returns false when over the limit.
 */
export function createChatRateLimiter() {
    const timestampsByUser = new Map();

    return {
        tryConsume(userId) {
            const now = Date.now();

            // Opportunistically prune all expired users to keep the map bounded.
            for (const [key, timestamps] of timestampsByUser) {
                const active = timestamps.filter(
                    timestamp => now - timestamp < WINDOW_MS
                );

                if (active.length) timestampsByUser.set(key, active);
                else timestampsByUser.delete(key);
            }

            const userTimestamps = timestampsByUser.get(userId) || [];

            if (userTimestamps.length >= MESSAGE_LIMIT) return false;

            userTimestamps.push(now);
            timestampsByUser.set(userId, userTimestamps);

            return true;
        }
    };
}
