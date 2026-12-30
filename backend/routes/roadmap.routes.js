import { Router } from "express";

import {
    getRoadmap,
    getTopics,
    getTopicTasks,
    updateTaskProgress,
    getMyProgress,
    getPartnerProgress
} from "../controllers/roadmap.controller.js";
import authenticateToken from "../middleware/auth.js";

const router = Router();

router.use(authenticateToken);

router.get("/", getRoadmap);
router.get("/topics", getTopics);
router.get("/topics/:topic", getTopicTasks);
router.patch("/progress/:taskId", updateTaskProgress);
router.get("/progress/me", getMyProgress);
router.get("/progress/partner", getPartnerProgress);

export default router;
