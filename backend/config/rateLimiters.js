import { rateLimit } from "express-rate-limit";

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

/** Limits login and registration attempts. Both routes share one counter. */
export const authLimiter = rateLimit({
    windowMs: FIFTEEN_MINUTES_MS,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        success: false,
        message:
            "Too many authentication attempts. Please try again later."
    }
});

/** Limits invite-code guessing on the room join endpoint. */
export const inviteJoinLimiter = rateLimit({
    windowMs: FIFTEEN_MINUTES_MS,
    limit: 5,
    standardHeaders: "draft-8",
    legacyHeaders: false
});
