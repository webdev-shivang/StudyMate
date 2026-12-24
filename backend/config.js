
require("dotenv").config();

const PORT = Number(process.env.PORT) || 3000;
const NODE_ENV = process.env.NODE_ENV || "development";
const MONGODB_URI = process.env.MONGODB_URI;
const JWT_SECRET = process.env.JWT_SECRET;
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "7d";

const CLIENT_URL = process.env.CLIENT_URL
    ? process.env.CLIENT_URL.replace(/\/$/, "")
    : undefined;

// Required MongoDB configuration.
if (!MONGODB_URI || !MONGODB_URI.trim()) {
    throw new Error(
        "Missing required environment variable: MONGODB_URI"
    );
}

// Require a sufficiently long JWT signing secret.
const PUBLISHED_EXAMPLE_JWT_SECRET = "f6bbf5f6ba9d45864ebfa9bb683cfaa53e47dea507b94361b5832b1763f7cfa40e0cd1c58bafabc399328c14a6ab6934";

if (
    !JWT_SECRET ||
    JWT_SECRET.length < 32 ||
    JWT_SECRET === PUBLISHED_EXAMPLE_JWT_SECRET
) {
    throw new Error(
        "JWT_SECRET must be set, contain at least 32 characters, and not use the published example secret"
    );
}

// Validate optional frontend origin.
if (CLIENT_URL) {
    try {
        const parsedClientUrl = new URL(CLIENT_URL);

        if (
            !["http:", "https:"].includes(parsedClientUrl.protocol) ||
            parsedClientUrl.pathname !== "/" ||
            parsedClientUrl.search ||
            parsedClientUrl.hash
        ) {
            throw new Error(
                "CLIENT_URL must contain only an http:// or https:// origin"
            );
        }
    } catch {
        throw new Error(
            "CLIENT_URL must be a valid http:// or https:// origin"
        );
    }
}

module.exports = {
    PORT,
    NODE_ENV,
    MONGODB_URI,
    JWT_SECRET,
    JWT_EXPIRES_IN,
    CLIENT_URL
};
