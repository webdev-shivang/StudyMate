(() => {
    const authSection = document.getElementById("auth-section");
    const dashboardSection = document.getElementById("dashboard-section");
    const loginForm = document.getElementById("login-form");
    const registerForm = document.getElementById("register-form");
    const loginError = document.getElementById("login-error");
    const registerError = document.getElementById("register-error");
    const currentUser = document.getElementById("current-user");
    const logoutButton = document.getElementById("logout-button");
    const sessionError = document.getElementById("session-error");

    document.getElementById("show-register").addEventListener("click", (event) => {
        event.preventDefault();
        loginForm.hidden = true;
        registerForm.hidden = false;
        loginError.textContent = "";
    });

    document.getElementById("show-login").addEventListener("click", (event) => {
        event.preventDefault();
        registerForm.hidden = true;
        loginForm.hidden = false;
        registerError.textContent = "";
    });

    function showDashboard(user) {
        if (!user) throw new Error("Authenticated user information is missing");

        const normalizedUser = {
            id: String(user.id || user._id || ""),
            displayName: user.displayName,
            email: user.email
        };

        if (!normalizedUser.id || !normalizedUser.displayName) {
            throw new Error("Authenticated user information is incomplete");
        }

        sessionStorage.setItem("user", JSON.stringify(normalizedUser));
        authSection.hidden = true;
        dashboardSection.hidden = false;
        currentUser.textContent = `Welcome, ${normalizedUser.displayName}`;

        window.connectStudyMateSocket();
        window.dispatchEvent(new CustomEvent("studymate:authenticated", {
            detail: normalizedUser
        }));
    }

    function showAuth() {
        window.disconnectStudyMateSocket();
        sessionStorage.removeItem("token");
        sessionStorage.removeItem("user");
        dashboardSection.hidden = true;
        authSection.hidden = false;
        loginForm.hidden = false;
        registerForm.hidden = true;

        window.dispatchEvent(new CustomEvent("studymate:logged-out"));
    }

    async function handleLogout() {
        if (logoutButton.disabled) return;

        logoutButton.disabled = true;

        if (sessionError) {
            sessionError.textContent = "";
        }

        try {
            // Check whether an active session needs to be paused.
            const response = await window.api.get("/sessions/me/active");

            if (response.active && !response.session.pausedAt) {
                await window.api.patch("/sessions/pause");
            }

            // Clear authentication only after session handling succeeds.
            showAuth();

        } catch (error) {
            console.error("Logout error:", error);

            if (sessionError) {
                sessionError.textContent =
                    `Could not safely pause your study session. Please try again. ${error.message}`;
            } else {
                alert(`Logout failed: ${error.message}`);
            }

        } finally {
            logoutButton.disabled = false;
        }
    }

    registerForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        registerError.textContent = "";

        const userData = {
            displayName: document.getElementById("register-name").value,
            email: document.getElementById("register-email").value,
            password: document.getElementById("register-password").value
        };

        try {
            const response = await window.api.post("/auth/register", userData);
            sessionStorage.setItem("token", response.token);
            registerForm.reset();
            showDashboard(response.user);
        } catch (error) {
            sessionStorage.removeItem("token");
            sessionStorage.removeItem("user");
            registerError.textContent = error.message;
        }
    });

    loginForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        loginError.textContent = "";

        const credentials = {
            email: document.getElementById("login-email").value,
            password: document.getElementById("login-password").value
        };

        try {
            const response = await window.api.post("/auth/login", credentials);
            sessionStorage.setItem("token", response.token);
            loginForm.reset();
            showDashboard(response.user);
        } catch (error) {
            sessionStorage.removeItem("token");
            sessionStorage.removeItem("user");
            loginError.textContent = error.message;
        }
    });

    logoutButton.addEventListener("click", handleLogout);

    async function initializeAuthentication() {
        const token = sessionStorage.getItem("token");

        if (!token) {
            showAuth();
            return;
        }

        try {
            const response = await window.api.get("/auth/me");
            showDashboard(response.user);
        } catch (error) {
            sessionStorage.removeItem("token");
            showAuth();
        }
    }

    initializeAuthentication();
})();