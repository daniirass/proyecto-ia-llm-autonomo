import { Router } from "express";
import { getLmConfig, listModels } from "../core/lmstudio.js";
const router = Router();
router.get("/", async (_req, res) => {
    try {
        const { base, model } = getLmConfig();
        const models = await listModels();
        res.json({ ok: true, base, model, models });
    }
    catch (e) {
        res.status(500).json({ ok: false, error: String(e) });
    }
});
export default router;
