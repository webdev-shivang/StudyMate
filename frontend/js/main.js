/**
 * Frontend entry point. The order matters: modules that listen for
 * `studymate:*` events must be initialized before the module that
 * dispatches them during startup.
 */
import { initPartner } from "./features/partner.js";
import { initRoadmap } from "./features/roadmap/index.js";
import { initStreak } from "./features/streak.js";
import { initRoom } from "./features/room.js";
import { initAuth } from "./features/auth.js";
import { initSession } from "./features/session/index.js";
import { initChat } from "./features/chat.js";
import { initHealthCheck } from "./features/health.js";

initPartner();
initRoadmap();
initStreak();
initRoom();
initAuth();
initSession();
initChat();
initHealthCheck();
