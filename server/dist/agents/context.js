export function buildPreludeUserMessage(systemPrompt) {
    return {
        role: "user",
        content: "INSTRUCCIONES DEL AGENTE (síguelas estrictamente):\n" +
            systemPrompt +
            "\n\n---\nA continuación está la conversación.\n"
    };
}
export function notesToContextMessage(notes, max = 40) {
    if (!notes?.length)
        return null;
    const lines = notes
        .slice(0, max)
        .map((n) => `- ${n.key} = ${n.value}`)
        .join("\n");
    return {
        role: "user",
        content: "CONTEXTO (NOTAS KV / memoria semántica). Úsalo como hechos:\n" +
            lines +
            "\n"
    };
}
export function memoryRowsToChat(messages) {
    if (!Array.isArray(messages))
        return [];
    return messages
        .filter((m) => m && (m.role === "user" || m.role === "assistant"))
        .map((m) => ({ role: m.role, content: String(m.content ?? "") }))
        .filter((m) => m.content.trim().length > 0);
}
