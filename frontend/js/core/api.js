const API_BASE_URL = "/api";

/**
 * Calls the REST API, adding the session token when there is one.
 *
 * @param {string} endpoint Path below `/api`, starting with "/".
 * @param {RequestInit} [options] Fetch options.
 * @returns {Promise<any>} Parsed JSON body, or null for other content types.
 * @throws {Error} With the server's message when the response is not OK.
 */
async function request(endpoint, options = {}) {
    const headers = {
        ...options.headers
    };

    const token = sessionStorage.getItem("token");

    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        ...options,
        headers
    });

    const contentType = response.headers.get("content-type") || "";

    let data = null;

    if (contentType.includes("application/json")) {
        data = await response.json();
    }

    if (!response.ok) {
        throw new Error(
            data?.message || `HTTP error: ${response.status}`
        );
    }

    return data;
}

/** Sends a request with a JSON body. */
function sendJson(method, endpoint, body) {
    return request(endpoint, {
        method,
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify(body)
    });
}

export const api = {
    get: (endpoint) => request(endpoint),
    post: (endpoint, body) => sendJson("POST", endpoint, body),
    patch: (endpoint, body) => sendJson("PATCH", endpoint, body)
};
