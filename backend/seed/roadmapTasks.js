import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";

import { MONGODB_URI } from "../config/env.js";
import RoadmapTask from "../models/RoadmapTask.js";
import { getDirname } from "../utils/paths.js";
import {
    validateDataset,
    EXPECTED_RECORD_COUNT
} from "./validateDataset.js";

const __dirname = getDirname(import.meta.url);

const DATASET_PATH = path.join(
    __dirname,
    "data",
    "striver-a2z-roadmap.json"
);

const ROADMAP_ID = "striver-a2z";
const BATCH_SIZE = 500;

/** Turns dataset records into idempotent upsert operations. */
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

/**
 * Validates the dataset and upserts it into MongoDB.
 * With `--dry-run`, only validates.
 */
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
