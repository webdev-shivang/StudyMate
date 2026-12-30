/**
 * Central Express error handler. Returns a JSON error response and
 * hides internal details for server errors in production.
 *
 * @type {import("express").ErrorRequestHandler}
 */
export default function errorHandler(error, req, res, next) {
    if (res.headersSent) {
        return next(error);
    }

    console.error("Unhandled application error:", error);

    let statusCode = Number(
        error.statusCode || error.status
    ) || 500;

    // Handle oversized JSON payloads.
    if (error.type === "entity.too.large") {
        statusCode = 413;
    }

    // Handle malformed JSON requests.
    else if (
        error instanceof SyntaxError &&
        Object.prototype.hasOwnProperty.call(error, "body")
    ) {
        statusCode = 400;
    }

    if (statusCode < 400 || statusCode > 599) {
        statusCode = 500;
    }

    const message = statusCode >= 500
        ? "An unexpected server error occurred"
        : error.message || "Request failed";

    return res.status(statusCode).json({
        success: false,
        message,

        ...(process.env.NODE_ENV !== "production" &&
            statusCode >= 500
            ? { error: error.message }
            : {})
    });
}
