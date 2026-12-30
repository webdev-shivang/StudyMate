import mongoose from "mongoose";

import StudySession from "../models/StudySession.js";
import { shiftDate } from "../utils/dates.js";

/** A session must be longer than this to count towards a streak. */
export const MINIMUM_STREAK_SECONDS = 2700;

/**
 * Lists the distinct dates on which the user completed a qualifying session.
 *
 * @param {string} userId
 * @param {string} timezone Timezone used to assign a session to a date.
 * @returns {Promise<string[]>} Dates as YYYY-MM-DD, oldest first.
 */
export async function getQualifyingDates(userId, timezone) {
    const results = await StudySession.aggregate([
        {
            $match: {
                user: new mongoose.Types.ObjectId(userId),
                endedAt: { $ne: null },
                durationSeconds: { $gt: MINIMUM_STREAK_SECONDS }
            }
        },
        {
            $group: {
                _id: {
                    $dateToString: {
                        format: "%Y-%m-%d",
                        date: "$startedAt",
                        timezone
                    }
                }
            }
        },
        {
            $sort: {
                _id: 1
            }
        }
    ]);

    return results.map(result => result._id);
}

/**
 * Calculates streaks from qualifying dates. The current streak stays
 * alive if the latest qualifying date is today or yesterday.
 *
 * @param {string[]} qualifyingDates Sorted YYYY-MM-DD dates.
 * @param {string} today Today's date as YYYY-MM-DD.
 * @returns {{currentStreak: number, bestStreak: number, totalDays: number}}
 */
export function calculateStreaks(qualifyingDates, today) {
    const qualifyingDateSet = new Set(qualifyingDates);
    const yesterday = shiftDate(today, -1);

    let currentStreak = 0;
    let currentDate = qualifyingDateSet.has(today)
        ? today
        : yesterday;

    while (qualifyingDateSet.has(currentDate)) {
        currentStreak++;
        currentDate = shiftDate(currentDate, -1);
    }

    let bestStreak = 0;
    let runningStreak = 0;
    let previousDate = null;

    for (const date of qualifyingDates) {
        if (
            previousDate &&
            shiftDate(previousDate, 1) === date
        ) {
            runningStreak++;
        } else {
            runningStreak = 1;
        }

        bestStreak = Math.max(
            bestStreak,
            runningStreak
        );

        previousDate = date;
    }

    return {
        currentStreak,
        bestStreak,
        totalDays: qualifyingDates.length
    };
}
