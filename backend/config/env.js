/**
 * Loads and validates environment variables.
 * Importing this module throws if the configuration is unusable,
 * so the application fails fast at startup.
 */
import dotenv from "dotenv";

dotenv.config();

export const PORT = Number(process.env.PORT) || 3000;
export const NODE_ENV = process.env.NODE_ENV || "development";
export const MONGODB_URI = process.env.MONGODB_URI;
export const JWT_SECRET = process.env.JWT_SECRET;
export const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "7d";

export const CLIENT_URL = process.env.CLIENT_URL
    ? process.env.CLIENT_URL.replace(/\/$/, "")
    : undefined;

// A secret that was once published as an example and must never be used.
const PUBLISHED_EXAMPLE_JWT_SECRET = "f6bbf5f6ba9d45864ebfa9bb683cfaa53e47dea507b94361b5832b1763f7cfa40e0cd1c58bafabc399328c14a6ab6934";

/**
 * Ensures a client origin is a bare http(s) origin.
 *
 * @param {string} clientUrl Origin with any trailing slash removed.
 * @throws {Error} If the value is not a valid http:// or https:// origin.
 */
function validateClientUrl(clientUrl) {
    try {
        const parsedClientUrl = new URL(clientUrl);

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

// Required MongoDB configuration.
if (!MONGODB_URI || !MONGODB_URI.trim()) {
    throw new Error(
        "Missing required environment variable: MONGODB_URI"
    );
}

// Require a sufficiently long JWT signing secret.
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
    validateClientUrl(CLIENT_URL);
}
