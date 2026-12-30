import { Router } from "express";

import healthRoutes from "./health.routes.js";
import authRoutes from "./auth.routes.js";
import roomRoutes from "./rooms.routes.js";
import roadmapRoutes from "./roadmap.routes.js";
import dashboardRoutes from "./dashboard.routes.js";
import statusRoutes from "./status.routes.js";
import activityRoutes from "./activity.routes.js";
import chatRoutes from "./chat.routes.js";
import sessionRoutes from "./sessions.routes.js";

/** All REST endpoints. Mounted under `/api` by the application. */
const apiRouter = Router();

apiRouter.use(healthRoutes);
apiRouter.use("/auth", authRoutes);
apiRouter.use("/rooms", roomRoutes);
apiRouter.use("/roadmap", roadmapRoutes);
apiRouter.use("/dashboard", dashboardRoutes);
apiRouter.use("/status", statusRoutes);
apiRouter.use("/activity", activityRoutes);
apiRouter.use("/chat", chatRoutes);
apiRouter.use("/sessions", sessionRoutes);

export default apiRouter;
