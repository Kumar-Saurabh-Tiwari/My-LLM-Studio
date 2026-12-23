import { FormEvent, useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import { Send } from "lucide-react";
import { api } from "../api";

type Model = { name: string };
type Message = { role: "user" | "assistant"; content: string };

export default function Chat() {
  const [models, setModels] = useState<Model[]>([]);
  const [model, setModel] = useState("qwen3.5:4b");
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  useEffect(() => {
    Promise.all([api<Model[]>("/models"), api<{ defaultModel: string }>("/settings")])
      .then(([items, settings]) => { setModels(items); setModel(settings.defaultModel || items[0]?.name || ""); })
      .catch(() => {});
  }, []);
  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (!input.trim() || streaming) return;
    const history = [...messages, { role: "user" as const, content: input }];
    setMessages([...history, { role: "assistant", content: "" }]); setInput(""); setStreaming(true);
    try {
      const response = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model, stream: true, messages: history }) });
      if (!response.ok || !response.body) throw new Error(await response.text());
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
        const lines = buffer.split("\n"); buffer = lines.pop() || "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const part = JSON.parse(line);
          const text = part.message?.content || "";
          setMessages((current) => current.map((m, i) => i === current.length - 1 ? { ...m, content: m.content + text } : m));
        }
        if (done) break;
      }
    } catch (e) { setMessages((current) => current.map((m, i) => i === current.length - 1 ? { ...m, content: `Error: ${(e as Error).message}` } : m)); }
    finally { setStreaming(false); }
  };
  return <section className="chat-page"><div className="page-heading"><div><p>Local conversation</p><h1>AI Chat</h1></div><select value={model} onChange={(e) => setModel(e.target.value)}>{models.map((item) => <option key={item.name}>{item.name}</option>)}</select></div>
    <div className="chat-panel"><div className="messages">{messages.length === 0 && <div className="empty-chat"><b>Start a local conversation</b><p>Messages are sent only to your configured Ollama server.</p></div>}{messages.map((message, i) => <div className={`message ${message.role}`} key={i}>{message.role === "assistant" ? <ReactMarkdown>{message.content}</ReactMarkdown> : message.content}</div>)}</div>
      <form onSubmit={send} className="composer"><textarea value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask a question..." /><button disabled={streaming}><Send size={18}/></button></form>
    </div>
  </section>;
}
