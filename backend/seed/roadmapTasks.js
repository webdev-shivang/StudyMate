
require("dotenv").config();

const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");

const RoadmapTask = require("../models/RoadmapTask");
const { MONGODB_URI } = require("../config");

const DATASET_PATH = path.join(
    __dirname,
    "data",
    "striver-a2z-roadmap.json"
);

const ROADMAP_ID = "striver-a2z";
const EXPECTED_RECORD_COUNT = 474;
const BATCH_SIZE = 500;

function validateUrl(value, field, sourceId) {
    if (!value) {
        return;
    }

    let parsedUrl;

    try {
        parsedUrl = new URL(value);
    } catch {
        throw new Error(
            `Invalid ${field} URL for source ID ${sourceId}`
        );
    }

    if (!["http:", "https:"].includes(parsedUrl.protocol)) {
        throw new Error(
            `Unsupported ${field} URL protocol for source ID ${sourceId}`
        );
    }
}

function validateDataset(records) {
    if (!Array.isArray(records)) {
        throw new Error("Dataset must contain a JSON array");
    }

    if (records.length !== EXPECTED_RECORD_COUNT) {
        throw new Error(
            `Expected ${EXPECTED_RECORD_COUNT} records, received ${records.length}`
        );
    }

    const sourceIds = new Set();

    for (const record of records) {
        const {
            sourceId,
            title,
            topic,
            difficulty,
            resources
        } = record;

        if (
            !Number.isInteger(sourceId) ||
            sourceId < 1
        ) {
            throw new Error(
                `Invalid source ID: ${sourceId}`
            );
        }

        if (sourceIds.has(sourceId)) {
            throw new Error(
                `Duplicate source ID: ${sourceId}`
            );
        }

        sourceIds.add(sourceId);

        if (
            typeof title !== "string" ||
            !title.trim()
        ) {
            throw new Error(
                `Missing problem title for source ID ${sourceId}`
            );
        }

        if (
            typeof topic !== "string" ||
            !topic.trim()
        ) {
            throw new Error(
                `Missing topic for source ID ${sourceId}`
            );
        }

        if (
            !["Easy", "Medium", "Hard"].includes(difficulty)
        ) {
            throw new Error(
                `Invalid difficulty for source ID ${sourceId}`
            );
        }

        if (
            !resources ||
            typeof resources !== "object" ||
            Array.isArray(resources)
        ) {
            throw new Error(
                `Invalid resources for source ID ${sourceId}`
            );
        }

        validateUrl(
            resources.leetcode,
            "LeetCode",
            sourceId
        );

        validateUrl(
            resources.youtube,
            "YouTube",
            sourceId
        );

        validateUrl(
            resources.practice,
            "Practice",
            sourceId
        );

        validateUrl(
            resources.editorial,
            "Editorial",
            sourceId
        );
    }

    if (sourceIds.size !== EXPECTED_RECORD_COUNT) {
        throw new Error("Dataset source ID validation failed");
    }

    return {
        total: records.length,
        uniqueIds: sourceIds.size
    };
}

function buildOperations(records) {
    return records.map(record => {
        const resources = {
            leetcode: record.resources.leetcode || "",
            youtube: record.resources.youtube || "",
            practice: record.resources.practice || "",
            editorial: record.resources.editorial || ""
        };

        return {
            updateOne: {
                filter: {
                    roadmap: ROADMAP_ID,
                    sourceId: record.sourceId
                },

                update: {
                    $set: {
                        roadmap: ROADMAP_ID,

                        sourceId: record.sourceId,

                        topic: record.topicName || record.topic,

                        subtopic: record.subtopic || null,

                        sectionDescriptor:
                            record.sectionDescriptor || "",

                        title: record.title.trim(),

                        difficulty: record.difficulty,

                        order: record.order || record.sourceId,

                        resources,

                        // Preserve compatibility with existing code.
                        resourceUrl: resources.leetcode
                    }
                },

                upsert: true
            }
        };
    });
}

async function seedRoadmap() {
    let connected = false;

    try {
        if (!MONGODB_URI) {
            throw new Error("MONGODB_URI is missing");
        }

        if (!fs.existsSync(DATASET_PATH)) {
            throw new Error(
                `Dataset file not found: ${DATASET_PATH}`
            );
        }

        const fileContent = fs.readFileSync(
            DATASET_PATH,
            "utf8"
        );

        const records = JSON.parse(fileContent);

        const validation = validateDataset(records);

        console.log("Dataset validation successful");
        console.log(`Total records: ${validation.total}`);
        console.log(`Unique IDs: ${validation.uniqueIds}`);

        const operations = buildOperations(records);

        if (process.argv.includes("--dry-run")) {
            console.log("Dry run completed. No database changes made.");
            return;
        }

        await mongoose.connect(MONGODB_URI);
        connected = true;

        console.log("MongoDB connected");

        // Create missing indexes without dropping existing indexes.
        await RoadmapTask.createIndexes();

        let matched = 0;
        let modified = 0;
        let upserted = 0;

        for (
            let index = 0;
            index < operations.length;
            index += BATCH_SIZE
        ) {
            const batch = operations.slice(
                index,
                index + BATCH_SIZE
            );

            const result = await RoadmapTask.bulkWrite(
                batch,
                {
                    ordered: true
                }
            );

            matched += result.matchedCount;
            modified += result.modifiedCount;
            upserted += result.upsertedCount;
        }

        console.log("\nRoadmap import completed");
        console.log("------------------------");
        console.log(`Matched: ${matched}`);
        console.log(`Modified: ${modified}`);
        console.log(`Inserted: ${upserted}`);
        console.log(`Processed: ${records.length}`);

        const importedCount = await RoadmapTask.countDocuments({
            roadmap: ROADMAP_ID
        });

        console.log(`Total A2Z records in database: ${importedCount}`);

        if (importedCount !== EXPECTED_RECORD_COUNT) {
            throw new Error(
                `Expected ${EXPECTED_RECORD_COUNT} A2Z records, found ${importedCount}`
            );
        }

        console.log("All A2Z records verified successfully.");

    } catch (error) {
        console.error("\nRoadmap import failed:");
        console.error(error.message);

        process.exitCode = 1;

    } finally {
        if (connected) {
            await mongoose.disconnect();
            console.log("MongoDB disconnected");
        }
    }
}

seedRoadmap();
