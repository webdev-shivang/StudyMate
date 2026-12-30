import { Router } from "express";

import { getMessages } from "../controllers/chat.controller.js";
import authenticateToken from "../middleware/auth.js";

const router = Router();

// Authentication is per route, so unknown chat URLs return 404, not 401.
router.get("/messages", authenticateToken, getMessages);

export default router;
