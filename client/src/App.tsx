import { useRef, useState } from "react";

type Msg = {
  role: "user" | "assistant";
  content: string;
};

export default function App() {
  const API =
    (import.meta as any).env?.VITE_API_BASE || "http://localhost:8787";

  const [messages, setMessages] = useState<Msg[]>([
    {
      role: "assistant",
      content: "Listo. Streaming activado. Escribe algo 😄"
    }
  ]);

  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  const scrollDown = () => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const send = async () => {
    const content = input.trim();
    if (!content || loading) return;

    const userMsg: Msg = { role: "user", content };
    const nextMessages = [...messages, userMsg];

    // Placeholder assistant
    setMessages([...nextMessages, { role: "assistant", content: "" }]);
    setInput("");
    setLoading(true);

    try {
      const r = await fetch(`${API}/api/chat/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: nextMessages })
      });

      if (!r.ok || !r.body) {
        const txt = await r.text();
        throw new Error(txt || "No stream body");
      }

      const reader = r.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        const parts = buffer.split("\n\n");
        buffer = parts.pop() ?? "";

        for (const part of parts) {
          const lines = part.split("\n");
          const eventLine =
            lines.find((l) => l.startsWith("event:")) ?? "";
          const dataLine =
            lines.find((l) => l.startsWith("data:")) ?? "";

          const event = eventLine.replace("event:", "").trim();
          const dataStr = dataLine.replace("data:", "").trim();

          if (event === "token" && dataStr) {
            const { token } = JSON.parse(dataStr);

            setMessages((prev) => {
              const updated = [...prev];
              const lastIndex = updated.length - 1;
              const last = updated[lastIndex];

              if (!last) return prev;

              updated[lastIndex] = {
                ...last,
                content: (last.content ?? "") + token
              };

              return updated;
            });

            scrollDown();
          }

          if (event === "done") {
            setLoading(false);
            scrollDown();
          }

          if (event === "error") {
            setLoading(false);
          }
        }
      }
    } catch (e) {
      setMessages((prev) => {
        const updated = [...prev];
        updated[updated.length - 1] = {
          role: "assistant",
          content: `Error: ${String(e)}`
        };
        return updated;
      });
      setLoading(false);
    } finally {
      scrollDown();
    }
  };

  return (
    <div
      style={{
        maxWidth: 900,
        margin: "0 auto",
        padding: 20,
        fontFamily: "system-ui"
      }}
    >
      <h2>Chat local (LM Studio → Qwen) — Streaming</h2>

      <div
        style={{
          border: "1px solid #333",
          borderRadius: 12,
          padding: 16,
          minHeight: 420,
          marginBottom: 16
        }}
      >
        {messages.map((msg, i) => (
          <div key={i} style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 12, opacity: 0.6 }}>
              {msg.role}
            </div>
            <div style={{ whiteSpace: "pre-wrap" }}>
              {msg.content}
            </div>
          </div>
        ))}

        <div ref={bottomRef} />
      </div>

      <div style={{ display: "flex", gap: 10 }}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => (e.key === "Enter" ? send() : null)}
          placeholder="Escribe aquí..."
          style={{
            flex: 1,
            padding: 12,
            borderRadius: 8,
            border: "1px solid #444"
          }}
        />

        <button
          onClick={send}
          disabled={loading}
          style={{
            padding: "12px 18px",
            borderRadius: 8,
            cursor: "pointer"
          }}
        >
          {loading ? "..." : "Enviar"}
        </button>
      </div>
    </div>
  );
}