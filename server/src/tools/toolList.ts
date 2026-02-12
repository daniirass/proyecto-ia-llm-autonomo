import type { ToolDef } from "./types.js";
import { listTools } from "./registry.js";

export const toolListTool: ToolDef = {
  name: "tool.list",
  description: "Devuelve la lista de tools registradas (name, description, schema).",
  schema: {
    type: "object",
    properties: {},
    additionalProperties: false
  },
  async run() {
    return { ok: true, data: { tools: listTools() } };
  }
};