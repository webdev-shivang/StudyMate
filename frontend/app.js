const serverIndicator = document.getElementById("server-indicator");
const serverStatusText = document.getElementById("server-status-text");

async function checkServerConnection() {
    try {
        const data = await window.api.get("/health");

        // Keep your existing success UI logic here.
        console.log(data.message);

    } catch (error) {
        // Keep your existing failure UI logic here.
        console.error("Server connection failed:", error);
    }
}

checkServerConnection();