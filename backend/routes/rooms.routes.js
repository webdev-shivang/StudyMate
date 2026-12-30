import { Router } from "express";

import {
    createRoom,
    joinRoom,
    getMyRoom
} from "../controllers/room.controller.js";
import authenticateToken from "../middleware/auth.js";

const router = Router();

// All room routes require authentication.
router.use(authenticateToken);

router.post("/", createRoom);
router.post("/join", joinRoom);
router.get("/me", getMyRoom);

export default router;
