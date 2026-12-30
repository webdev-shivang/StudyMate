import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import request from "supertest";
import mongoose from "mongoose";

// --------------------------------------------------
// TEST ENVIRONMENT
// --------------------------------------------------

const TEST_MONGODB_URI =
    process.env.TEST_MONGODB_URI ||
    "mongodb://127.0.0.1:27017/studymate_test";

// Prevent accidental use of production database.
const databaseName = new URL(
    TEST_MONGODB_URI
).pathname.replace(/^\/+/, "").split("?")[0];

if (!/(^|[_-])test($|[_-])/i.test(databaseName)) {
    throw new Error(
        "Integration tests require a dedicated test database."
    );
}

// Set test environment before importing application.
process.env.NODE_ENV = "test";
process.env.MONGODB_URI = TEST_MONGODB_URI;

process.env.JWT_SECRET =
    "studymate-integration-test-secret-0123456789";

process.env.JWT_EXPIRES_IN = "1h";

// Import the application and models. These must be dynamic imports: static
// imports run before the lines above, so the app would load without them.
const { default: app } = await import("../app.js");

const { default: User } = await import("../models/User.js");
const { default: StudyRoom } = await import("../models/StudyRoom.js");

// --------------------------------------------------
// TEST DATA
// --------------------------------------------------

const uniqueId = crypto.randomUUID();

const owner = {
    displayName: "StudyMate Owner",
    email: `owner-${uniqueId}@example.com`,
    password: "OwnerPassword123"
};

const partner = {
    displayName: "StudyMate Partner",
    email: `partner-${uniqueId}@example.com`,
    password: "PartnerPassword123"
};

let ownerToken;
let partnerToken;
let inviteCode;

// --------------------------------------------------
// DATABASE SETUP
// --------------------------------------------------

before(async () => {
    await mongoose.connect(TEST_MONGODB_URI);

    // Clean only the dedicated test database.
    await mongoose.connection.dropDatabase();

    // Ensure model indexes exist.
    await Promise.all([
        User.init(),
        StudyRoom.init()
    ]);
});

after(async () => {
    await mongoose.disconnect();
});

// --------------------------------------------------
// INTEGRATION TESTS
// --------------------------------------------------

test("StudyMate authentication and database integration", async (t) => {

    // ----------------------------------------------
    // 1. HEALTH ENDPOINT
    // ----------------------------------------------

    await t.test(
        "GET /api/health returns healthy database status",
        async () => {

            const response = await request(app)
                .get("/api/health");

            assert.equal(response.status, 200);
            assert.equal(response.body.success, true);

            assert.equal(
                response.body.checks.database,
                "connected"
            );
        }
    );

    // ----------------------------------------------
    // 2. USER REGISTRATION
    // ----------------------------------------------

    await t.test(
        "POST /api/auth/register creates a new user",
        async () => {

            const response = await request(app)
                .post("/api/auth/register")
                .send({
                    ...owner,
                    email: owner.email.toUpperCase()
                });

            assert.equal(response.status, 201);
            assert.equal(response.body.success, true);

            assert.ok(response.body.token);
            assert.equal(
                response.body.user.email,
                owner.email
            );

            assert.equal(
                response.body.user.displayName,
                owner.displayName
            );

            ownerToken = response.body.token;

            // Confirm actual database persistence.
            const savedUser = await User.findOne({
                email: owner.email
            });

            assert.ok(savedUser);

            // Password must never be stored as plaintext.
            assert.notEqual(
                savedUser.passwordHash,
                owner.password
            );

            assert.ok(savedUser.passwordHash);
        }
    );

    // ----------------------------------------------
    // 3. SUCCESSFUL LOGIN
    // ----------------------------------------------

    await t.test(
        "POST /api/auth/login accepts valid credentials",
        async () => {

            const response = await request(app)
                .post("/api/auth/login")
                .send({
                    email: owner.email,
                    password: owner.password
                });

            assert.equal(response.status, 200);
            assert.equal(response.body.success, true);

            assert.ok(response.body.token);

            // Verify login token is usable.
            const protectedResponse = await request(app)
                .get("/api/auth/me")
                .set(
                    "Authorization",
                    `Bearer ${response.body.token}`
                );

            assert.equal(protectedResponse.status, 200);
            assert.equal(
                protectedResponse.body.user.email,
                owner.email
            );
        }
    );

    // ----------------------------------------------
    // 4. FAILED LOGIN
    // ----------------------------------------------

    await t.test(
        "POST /api/auth/login rejects incorrect password",
        async () => {

            const response = await request(app)
                .post("/api/auth/login")
                .send({
                    email: owner.email,
                    password: "WrongPassword123"
                });

            assert.equal(response.status, 401);
            assert.equal(response.body.success, false);
        }
    );

    // ----------------------------------------------
    // 5. PROTECTED ROUTE REJECTION
    // ----------------------------------------------

    await t.test(
        "Protected routes reject requests without JWT",
        async () => {

            const response = await request(app)
                .get("/api/rooms/me");

            assert.equal(response.status, 401);
            assert.equal(response.body.success, false);
        }
    );

    await t.test(
        "Protected routes reject invalid JWT",
        async () => {

            const response = await request(app)
                .get("/api/rooms/me")
                .set(
                    "Authorization",
                    "Bearer invalid.jwt.token"
                );

            assert.equal(response.status, 401);
            assert.equal(response.body.success, false);
        }
    );

    // ----------------------------------------------
    // 6. CREATE SECOND USER
    // ----------------------------------------------

    await t.test(
        "Second user can register",
        async () => {

            const response = await request(app)
                .post("/api/auth/register")
                .send(partner);

            assert.equal(response.status, 201);
            assert.ok(response.body.token);

            partnerToken = response.body.token;
        }
    );

    // ----------------------------------------------
    // 7. STUDY ROOM CREATION
    // ----------------------------------------------

    await t.test(
        "Authenticated user can create a study room",
        async () => {

            const response = await request(app)
                .post("/api/rooms")
                .set(
                    "Authorization",
                    `Bearer ${ownerToken}`
                )
                .send({});

            assert.equal(response.status, 201);
            assert.equal(response.body.success, true);

            assert.ok(response.body.room._id);
            assert.ok(response.body.room.inviteCode);

            inviteCode = response.body.room.inviteCode;

            assert.equal(
                response.body.room.members.length,
                1
            );

            // Confirm persistence in MongoDB.
            const savedRoom = await StudyRoom.findById(
                response.body.room._id
            );

            assert.ok(savedRoom);
            assert.equal(
                savedRoom.inviteCode,
                inviteCode
            );
        }
    );

    // ----------------------------------------------
    // 8. JOIN STUDY ROOM
    // ----------------------------------------------

    await t.test(
        "Second authenticated user can join using invite code",
        async () => {

            const response = await request(app)
                .post("/api/rooms/join")
                .set(
                    "Authorization",
                    `Bearer ${partnerToken}`
                )
                .send({
                    inviteCode
                });

            assert.equal(response.status, 200);
            assert.equal(response.body.success, true);

            assert.equal(
                response.body.room.members.length,
                2
            );

            // Verify actual database membership.
            const savedRoom = await StudyRoom.findOne({
                inviteCode
            });

            assert.ok(savedRoom);
            assert.equal(savedRoom.members.length, 2);
        }
    );

});
