import { Router } from "express";

import {
    updateStatus,
    getPartnerStatus
} from "../controllers/status.controller.js";
import authenticateToken from "../middleware/auth.js";

const router = Router();

router.use(authenticateToken);

router.patch("/", updateStatus);
router.get("/partner", getPartnerStatus);

export default router;
