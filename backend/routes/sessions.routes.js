import { Router } from "express";

import {
    startSession,
    pauseSession,
    resumeSession,
    endSession,
    getActiveSession,
    getHistory,
    getStats,
    getStreak
} from "../controllers/session.controller.js";
import authenticateToken from "../middleware/auth.js";

const router = Router();

router.use(authenticateToken);

router.post("/start", startSession);
router.patch("/pause", pauseSession);
router.patch("/resume", resumeSession);
router.patch("/end", endSession);
router.get("/me/active", getActiveSession);
router.get("/me/history", getHistory);
router.get("/me/stats", getStats);
router.get("/me/streak", getStreak);

export default router;
