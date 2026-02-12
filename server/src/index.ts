import express from "express";
import cors from "cors";
import dotenv from "dotenv";

import chatRouter from "./routes/chat.js";
import healthRouter from "./routes/health.js";
import conversationsRouter from "./routes/conversations.js";
import agentRouter from "./routes/agent.js";
import { initTools } from "./tools/index.js";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

initTools();

app.use("/api/chat", chatRouter);
app.use("/api/health", healthRouter);
app.use("/api/conversations", conversationsRouter);
app.use("/api/agent", agentRouter);

const PORT = Number(process.env.PORT) || 8787;

app.listen(PORT, () => {
  console.log(`🚀 API running on http://localhost:${PORT}`);
});