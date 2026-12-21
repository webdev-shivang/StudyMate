(() => {
    const API_BASE_URL = "/api";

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

    window.api = {
        get(endpoint) {
            return request(endpoint);
        },

        post(endpoint, body) {
            return request(endpoint, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(body)
            });
        },
        patch(endpoint, body) {
            return request(endpoint, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(body)
            });
        }
    };
})();