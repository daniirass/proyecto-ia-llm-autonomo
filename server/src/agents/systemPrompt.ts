export function buildSystemPrompt(tools: { name: string; description: string; schema: any }[]) {
  const toolList = tools
    .map(
      (t) =>
        `- ${t.name}: ${t.description}\n  schema: ${JSON.stringify(t.schema)}`
    )
    .join("\n");

  return `
Eres un agente dentro de un backend. Tienes herramientas (tools) y memoria.

REGLAS IMPORTANTES
1) Si necesitas datos de una tool, NO inventes resultados.
2) Para pedir una tool, responde SOLO con uno o varios bloques:

\`\`\`tool
{"tool":"NOMBRE_TOOL","args":{...}}
\`\`\`

3) Si NO necesitas tools, responde en lenguaje natural al usuario.
4) Si la pregunta requiere memoria, usa notas/recall y/o tools de memoria.
5) No devuelvas JSON ni bloques tool cuando estás dando la respuesta final al usuario.

TOOLS DISPONIBLES:
${toolList}
`.trim();
}