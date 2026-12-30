/**
 * Responds to unknown `/api` endpoints with a JSON 404.
 *
 * @type {import("express").RequestHandler}
 */
export function apiNotFound(req, res) {
    res.status(404).json({
        success: false,
        message: "API endpoint not found"
    });
}

/**
 * Forwards unknown non-API routes to the error handler as a 404.
 *
 * @type {import("express").RequestHandler}
 */
export function routeNotFound(req, res, next) {
    const error = new Error("Route not found");
    error.status = 404;
    next(error);
}
