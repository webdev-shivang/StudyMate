
require("dotenv").config();

const mongoose = require("mongoose");
const RoadmapTask = require("../models/RoadmapTask");

const tasks = [
    {
        topic: "Arrays",
        title: "Two Sum",
        difficulty: "Easy",
        order: 1,
        resourceUrl: "https://leetcode.com/problems/two-sum/"
    },
    {
        topic: "Arrays",
        title: "Best Time to Buy and Sell Stock",
        difficulty: "Easy",
        order: 2,
        resourceUrl: "https://leetcode.com/problems/best-time-to-buy-and-sell-stock/"
    },
    {
        topic: "Arrays",
        title: "Maximum Subarray",
        difficulty: "Medium",
        order: 3,
        resourceUrl: "https://leetcode.com/problems/maximum-subarray/"
    },
    {
        topic: "Strings",
        title: "Valid Anagram",
        difficulty: "Easy",
        order: 1,
        resourceUrl: "https://leetcode.com/problems/valid-anagram/"
    },
    {
        topic: "Strings",
        title: "Longest Substring Without Repeating Characters",
        difficulty: "Medium",
        order: 2,
        resourceUrl: "https://leetcode.com/problems/longest-substring-without-repeating-characters/"
    },
    {
        topic: "Linked Lists",
        title: "Reverse Linked List",
        difficulty: "Easy",
        order: 1,
        resourceUrl: "https://leetcode.com/problems/reverse-linked-list/"
    },
    {
        topic: "Linked Lists",
        title: "Linked List Cycle",
        difficulty: "Easy",
        order: 2,
        resourceUrl: "https://leetcode.com/problems/linked-list-cycle/"
    },
    {
        topic: "Stacks and Queues",
        title: "Valid Parentheses",
        difficulty: "Easy",
        order: 1,
        resourceUrl: "https://leetcode.com/problems/valid-parentheses/"
    },
    {
        topic: "Trees",
        title: "Maximum Depth of Binary Tree",
        difficulty: "Easy",
        order: 1,
        resourceUrl: "https://leetcode.com/problems/maximum-depth-of-binary-tree/"
    },
    {
        topic: "Trees",
        title: "Invert Binary Tree",
        difficulty: "Easy",
        order: 2,
        resourceUrl: "https://leetcode.com/problems/invert-binary-tree/"
    },
    {
        topic: "Graphs",
        title: "Number of Islands",
        difficulty: "Medium",
        order: 1,
        resourceUrl: "https://leetcode.com/problems/number-of-islands/"
    },
    {
        topic: "Dynamic Programming",
        title: "Climbing Stairs",
        difficulty: "Easy",
        order: 1,
        resourceUrl: "https://leetcode.com/problems/climbing-stairs/"
    }
];

async function seedRoadmap() {
    try {
        if (!process.env.MONGODB_URI) {
            throw new Error("MONGODB_URI is missing");
        }

        await mongoose.connect(process.env.MONGODB_URI);

        for (const task of tasks) {
            await RoadmapTask.updateOne(
                {
                    topic: task.topic,
                    order: task.order
                },
                {
                    $set: task
                },
                {
                    upsert: true
                }
            );
        }

        console.log(`${tasks.length} roadmap tasks seeded successfully`);
    } catch (error) {
        console.error("Roadmap seeding failed:", error);
        process.exitCode = 1;
    } finally {
        await mongoose.disconnect();
    }
}

seedRoadmap();
