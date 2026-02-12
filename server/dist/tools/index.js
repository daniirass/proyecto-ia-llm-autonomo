// server/src/tools/index.ts
import { registerTool } from "./registry.js";
import { timeTool } from "./time.js";
import { mathEvalTool } from "./math.js";
import { memorySaveTool, memoryRecallTool, memorySearchTool } from "./memory.js";
import { toolListTool } from "./toolList.js";
import { notesUpsertTool, notesGetTool, notesSearchTool } from "./notes.js";
import { factsExtractTool } from "./facts.js";
import { swissBirthChartTool } from "./swiss_tools.js";
// ✅ Vimshottari + Jyotish avanzado
import { swissDashaVimshottariTool, swissAntardashaCurrentTool, swissNakshatraPositionsTool, swissJyotishSummaryTool, swissNavamsaD9Tool } from "./vimshottari.js";
export function initTools() {
    registerTool(timeTool);
    registerTool(mathEvalTool);
    registerTool(memorySaveTool);
    registerTool(memoryRecallTool);
    registerTool(memorySearchTool);
    registerTool(notesUpsertTool);
    registerTool(notesGetTool);
    registerTool(notesSearchTool);
    registerTool(factsExtractTool);
    registerTool(swissBirthChartTool);
    // ✅ Vimshottari
    registerTool(swissDashaVimshottariTool);
    registerTool(swissAntardashaCurrentTool);
    // ✅ Nakshatras + Jyotish
    registerTool(swissNakshatraPositionsTool);
    registerTool(swissJyotishSummaryTool);
    // ✅ Navamsa D9
    registerTool(swissNavamsaD9Tool);
    // ✅ Lista de tools
    registerTool(toolListTool);
}
