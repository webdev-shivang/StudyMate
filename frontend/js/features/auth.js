import { api } from "../core/api.js";
import { appState } from "../core/state.js";
import {
    connectStudyMateSocket,
    disconnectStudyMateSocket
} from "../core/socket.js";
import { createAnnouncementRegion, announce } from "../core/dom.js";

/**
 * Sets up registration, login, logout and session restore. Dispatches
 * `studymate:authenticated` and `studymate:logged-out`, so modules that
 * listen for these must be initialized in the order used by main.js.
 */
export function initAuth() {
    const authSection = document.getElementById("auth-section");
    const dashboardSection = document.getElementById("dashboard-section");
    const loginForm = document.getElementById("login-form");
    const registerForm = document.getElementById("register-form");
    const loginError = document.getElementById("login-error");
    const registerError = document.getElementById("register-error");
    const currentUser = document.getElementById("current-user");
    const logoutButton = document.getElementById("logout-button");
    const sessionError = document.getElementById("session-error");

    // Accessible live regions for form submission feedback.
    const loginAnnouncement = createAnnouncementRegion(loginForm);
    const registerAnnouncement = createAnnouncementRegion(registerForm);

    const valueOf = (id) => document.getElementById(id).value;

    /** Invalidates responses to requests made before this point. */
    function advanceAuthGeneration() {
        appState.authGeneration++;
    }

    /** Shows the dashboard for a user and starts the real-time connection. */
    function showDashboard(user) {
        advanceAuthGeneration();

        if (!user) {
            throw new Error("Authenticated user information is missing");
        }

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

        connectStudyMateSocket();

        window.dispatchEvent(new CustomEvent("studymate:authenticated", {
            detail: normalizedUser
        }));
    }

    /** Clears the login and shows the login form. */
    function showAuth() {
        advanceAuthGeneration();
        disconnectStudyMateSocket();

        sessionStorage.removeItem("token");
        sessionStorage.removeItem("user");

        dashboardSection.hidden = true;
        authSection.hidden = false;
        loginForm.hidden = false;
        registerForm.hidden = true;

        window.dispatchEvent(new CustomEvent("studymate:logged-out"));
    }

    /** Pauses a running study session, then logs out. */
    async function handleLogout() {
        if (logoutButton.disabled) return;

        logoutButton.disabled = true;
        logoutButton.setAttribute("aria-busy", "true");

        const originalLogoutText = logoutButton.textContent;
        logoutButton.textContent = "Logging out...";

        if (sessionError) {
            sessionError.textContent = "";
        }

        try {
            const response = await api.get("/sessions/me/active");

            if (response.active && !response.session.pausedAt) {
                await api.patch("/sessions/pause");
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
            logoutButton.removeAttribute("aria-busy");
            logoutButton.textContent = originalLogoutText;
        }
    }

    /** Shows the other form and moves focus to its first field. */
    function setUpFormSwitch({ linkId, from, to, fromError, focusId, region, message }) {
        document.getElementById(linkId).addEventListener("click", (event) => {
            event.preventDefault();
            from.hidden = true;
            to.hidden = false;
            fromError.textContent = "";
            document.getElementById(focusId).focus();
            announce(region, message);
        });
    }

    /** Wires a login or registration form to its endpoint. */
    function setUpCredentialForm(options) {
        const { form, errorElement, region, endpoint, readValues } = options;
        const submitButton = form.querySelector('button[type="submit"]');
        let submitting = false;

        function setLoading(isLoading) {
            form.setAttribute("aria-busy", String(isLoading));
            submitButton.disabled = isLoading;
            submitButton.textContent = isLoading
                ? options.loadingText
                : options.defaultText;
        }

        form.addEventListener("submit", async (event) => {
            event.preventDefault();

            if (submitting) return;

            submitting = true;
            setLoading(true);
            errorElement.textContent = "";
            announce(region, options.pendingMessage);

            const values = readValues();

            try {
                const response = await api.post(endpoint, values);

                sessionStorage.setItem("token", response.token);
                form.reset();
                showDashboard(response.user);
            } catch (error) {
                sessionStorage.removeItem("token");
                sessionStorage.removeItem("user");

                errorElement.textContent = error.message;
                announce(region, `${options.failurePrefix} ${error.message}`);
            } finally {
                submitting = false;
                setLoading(false);
            }
        });
    }

    /** Restores the login after a page refresh. */
    async function initializeAuthentication() {
        const token = sessionStorage.getItem("token");

        if (!token) {
            showAuth();
            return;
        }

        try {
            const response = await api.get("/auth/me");
            showDashboard(response.user);
        } catch (error) {
            sessionStorage.removeItem("token");
            showAuth();
        }
    }

    setUpFormSwitch({
        linkId: "show-register",
        from: loginForm,
        to: registerForm,
        fromError: loginError,
        focusId: "register-name",
        region: registerAnnouncement,
        message: "Registration form opened."
    });

    setUpFormSwitch({
        linkId: "show-login",
        from: registerForm,
        to: loginForm,
        fromError: registerError,
        focusId: "login-email",
        region: loginAnnouncement,
        message: "Login form opened."
    });

    setUpCredentialForm({
        form: registerForm,
        errorElement: registerError,
        region: registerAnnouncement,
        endpoint: "/auth/register",
        loadingText: "Creating account...",
        defaultText: "Register",
        pendingMessage: "Creating your account. Please wait.",
        failurePrefix: "Registration failed.",
        readValues: () => ({
            displayName: valueOf("register-name"),
            email: valueOf("register-email"),
            password: valueOf("register-password")
        })
    });

    setUpCredentialForm({
        form: loginForm,
        errorElement: loginError,
        region: loginAnnouncement,
        endpoint: "/auth/login",
        loadingText: "Logging in...",
        defaultText: "Login",
        pendingMessage: "Logging in. Please wait.",
        failurePrefix: "Login failed.",
        readValues: () => ({
            email: valueOf("login-email"),
            password: valueOf("login-password")
        })
    });

    logoutButton.addEventListener("click", handleLogout);

    initializeAuthentication();
}
