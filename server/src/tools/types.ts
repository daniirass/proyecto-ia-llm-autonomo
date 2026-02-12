export type ToolContext = {
  conversation_id?: string;
};

export type ToolResult = {
  ok: boolean;
  data?: any;
  error?: string;
};

export type ToolDef = {
  name: string;
  description: string;
  schema: Record<string, any>;
  run: (args: any, ctx: ToolContext) => Promise<ToolResult>;
};