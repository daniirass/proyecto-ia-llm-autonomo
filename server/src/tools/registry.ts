import type { ToolDef } from "./types.js";

const tools = new Map<string, ToolDef>();

export function registerTool(tool: ToolDef) {
  tools.set(tool.name, tool);
}

export function getTool(name: string) {
  return tools.get(name);
}

export function listTools() {
  return Array.from(tools.values()).map((t) => ({
    name: t.name,
    description: t.description,
    schema: t.schema
  }));
}