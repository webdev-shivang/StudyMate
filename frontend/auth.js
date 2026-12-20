(() => {
    const authSection = document.getElementById("auth-section");
    const dashboardSection = document.getElementById("dashboard-section");

    const loginForm = document.getElementById("login-form");
    const registerForm = document.getElementById("register-form");

    const loginError = document.getElementById("login-error");
    const registerError = document.getElementById("register-error");

    const currentUser = document.getElementById("current-user");

    // Switch between login and registration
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


    // Display authenticated dashboard
    function showDashboard(user) {
        authSection.hidden = true;
        dashboardSection.hidden = false;

        currentUser.textContent = `Welcome, ${user.displayName}`;
        window.connectStudyMateSocket();
    }


    // Display authentication screen
    function showAuth() {
        dashboardSection.hidden = true;
        authSection.hidden = false;

        loginForm.hidden = false;
        registerForm.hidden = true;
    }


    // Register
    registerForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        registerError.textContent = "";

        const userData = {
            displayName: document.getElementById("register-name").value,
            email: document.getElementById("register-email").value,
            password: document.getElementById("register-password").value
        };

        try {
            const response = await window.api.post(
                "/auth/register",
                userData
            );

            sessionStorage.setItem("token", response.token);

            const result = await window.api.get("/auth/me");

            registerForm.reset();

            showDashboard(result.user);

        } catch (error) {
            sessionStorage.removeItem("token");

            registerError.textContent = error.message;
        }
    });


    // Login
    loginForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        loginError.textContent = "";

        const credentials = {
            email: document.getElementById("login-email").value,
            password: document.getElementById("login-password").value
        };

        try {
            const response = await window.api.post(
                "/auth/login",
                credentials
            );

            sessionStorage.setItem("token", response.token);

            const result = await window.api.get("/auth/me");

            loginForm.reset();

            showDashboard(result.user);

        } catch (error) {
            sessionStorage.removeItem("token");

            loginError.textContent = error.message;
        }
    });


    // Logout
    document.getElementById("logout-button").addEventListener("click", () => {
        window.disconnectStudyMateSocket();
        sessionStorage.removeItem("token");

        showAuth();
    });


    // Restore session after page refresh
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