import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { ArrowUp, Bot, Check, Copy, MessageSquarePlus, Pencil, Plus, RotateCcw, Square, Trash2 } from "lucide-react";
import { api } from "../api";

type Model = { name: string };
type Message = { role: "user" | "assistant"; content: string };
type Conversation = { _id: string; title?: string; model?: string; messages?: Message[]; updatedAt?: string };

export default function Chat() {
  const [models, setModels] = useState<Model[]>([]);
  const [model, setModel] = useState("qwen3.5:4b");
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editText, setEditText] = useState("");
  const messagesRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => {
    Promise.all([api<Model[]>("/models"), api<{ defaultModel: string }>("/settings")])
      .then(([items, settings]) => { setModels(items); setModel(settings.defaultModel || items[0]?.name || ""); })
      .catch(() => {});
    api<Conversation[]>("/conversations").then(setConversations).catch(() => {});
  }, []);
  useEffect(() => {
    if (!activeId || !messages.length) return;
    const timer = window.setTimeout(() => {
      api<Conversation>(`/conversations/${activeId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: messages.find((item) => item.role === "user")?.content.slice(0, 48) || "New conversation", model, messages }) })
        .then((saved) => setConversations((current) => [saved, ...current.filter((item) => item._id !== saved._id)]))
        .catch(() => {});
    }, 350);
    return () => window.clearTimeout(timer);
  }, [messages, activeId, model]);
  useEffect(() => {
    const element = messagesRef.current;
    if (element) element.scrollTo({ top: element.scrollHeight, behavior: streaming ? "smooth" : "auto" });
  }, [messages, streaming]);
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "0px";
      textareaRef.current.style.height = `${Math.min(160, textareaRef.current.scrollHeight)}px`;
    }
  }, [input]);
  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (!input.trim() || streaming) return;
    const history = [...messages, { role: "user" as const, content: input.trim() }];
    if (!activeId) {
      void api<Conversation>("/conversations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: input.trim().slice(0, 48), model, messages: history }) })
        .then((created) => {
          setActiveId(created._id);
          setConversations((current) => [created, ...current.filter((item) => item._id !== created._id)]);
        })
        .catch(() => {});
    }
    setMessages([...history, { role: "assistant", content: "" }]); setInput(""); setStreaming(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const response = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal, body: JSON.stringify({ model, stream: true, messages: history }) });
      if (!response.ok) throw new Error(await response.text());
      if (!response.body) throw new Error("The chat server did not return a readable response.");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      const appendStreamPart = (part: unknown) => {
        if (!part || typeof part !== "object") return;
        const payload = part as {
          message?: { content?: string; thinking?: string };
          response?: string;
          content?: string;
          error?: string;
        };
        const text = payload.error
          || payload.message?.content
          || payload.message?.thinking
          || payload.response
          || payload.content
          || "";
        if (text) setMessages((current) => current.map((message, index) => index === current.length - 1 ? { ...message, content: message.content + text } : message));
      };
      const parseLines = (text: string) => {
        text.split(/\r?\n/).forEach((line) => {
          const trimmed = line.trim();
          if (!trimmed) return;
          try { appendStreamPart(JSON.parse(trimmed)); } catch { /* ignore incomplete/non-JSON lines */ }
        });
      };
      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
        const newlineIndex = buffer.lastIndexOf("\n");
        if (newlineIndex >= 0) {
          parseLines(buffer.slice(0, newlineIndex));
          buffer = buffer.slice(newlineIndex + 1);
        }
        if (done) {
          if (buffer.trim()) parseLines(buffer);
          break;
        }
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") setMessages((current) => current.map((m, i) => i === current.length - 1 ? { ...m, content: `Error: ${(e as Error).message}` } : m));
    }
    finally { abortRef.current = null; setStreaming(false); }
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  };
  const copyMessage = async (content: string, index: number) => {
    await navigator.clipboard.writeText(content);
    setCopiedIndex(index);
    window.setTimeout(() => setCopiedIndex(null), 1400);
  };
  const openConversation = (conversation: Conversation) => {
    setActiveId(conversation._id);
    setMessages(conversation.messages || []);
  };
  const newConversation = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
    setActiveId(null);
    setMessages([]);
    setInput("");
  };
  const editUserMessage = (index: number) => {
    setInput(messages[index].content);
    setMessages((current) => current.slice(0, index));
    setEditingIndex(null);
    window.setTimeout(() => textareaRef.current?.focus(), 0);
  };
  const saveEditedMessage = (index: number) => {
    setMessages((current) => current.map((message, i) => i === index ? { ...message, content: editText } : message));
    setEditingIndex(null);
  };
  const deleteConversation = async (id: string) => {
    try { await api(`/conversations/${id}`, { method: "DELETE" }); } catch { return; }
    setConversations((current) => current.filter((item) => item._id !== id));
    if (activeId === id) newConversation();
  };
  const suggestions = ["Explain a difficult topic", "Help me write professionally", "Plan a project step by step"];

  return <section className="chat-page">
    <div className="chat-topbar">
      <div><p>Local conversation</p><h1>AI Chat</h1></div>
      <label className="model-select"><span>Model</span><select value={model} onChange={(e) => setModel(e.target.value)}>{models.map((item) => <option key={item.name}>{item.name}</option>)}</select></label>
    </div>
    <div className="chat-layout">
      <aside className="chat-history">
        <button type="button" className="new-chat" onClick={newConversation}><MessageSquarePlus size={17}/>New chat</button>
        <div className="history-list">
          {conversations.map((conversation) => <div className={`history-item ${activeId === conversation._id ? "active" : ""}`} key={conversation._id}>
            <button type="button" className="history-open" onClick={() => openConversation(conversation)}><b>{conversation.title || "New conversation"}</b><span>{conversation.updatedAt ? new Date(conversation.updatedAt).toLocaleDateString() : ""}</span></button>
            <button type="button" className="history-delete" title="Delete conversation" onClick={() => void deleteConversation(conversation._id)}><Trash2 size={14}/></button>
          </div>)}
        </div>
      </aside>
      <div className="chat-panel">
      <div className="messages" ref={messagesRef}>
        {messages.length === 0 && <div className="empty-chat">
          <div className="chat-orb"><Bot size={30}/><i/></div>
          <p>How can I help?</p>
          <span>Private local conversation powered by {model || "Ollama"}</span>
          <div className="chat-suggestions">{suggestions.map((suggestion) => <button type="button" key={suggestion} onClick={() => setInput(suggestion)}>{suggestion}</button>)}</div>
        </div>}
        {messages.map((message, index) => <div className={`message-row ${message.role}`} key={index}>
          {message.role === "assistant" && <div className="chat-avatar"><Bot size={17}/></div>}
          <div className="message-wrap">
            {editingIndex === index ? <div className="message-editor"><textarea value={editText} onChange={(event) => setEditText(event.target.value)} autoFocus/><div><button type="button" onClick={() => setEditingIndex(null)}>Cancel</button><button type="button" onClick={() => saveEditedMessage(index)}>Save</button></div></div> :
              <div className={`message ${message.role}`}>
                {message.role === "assistant" ? message.content ? <ReactMarkdown>{message.content}</ReactMarkdown> : <div className="thinking-dots"><i/><i/><i/></div> : message.content}
              </div>}
            {message.role === "user" && editingIndex !== index && <div className="message-actions user-actions"><button type="button" onClick={() => editUserMessage(index)}><Pencil size={13}/><span>Edit & resend</span></button></div>}
            {message.role === "assistant" && message.content && <div className="message-actions">
              <button type="button" title="Copy response" onClick={() => void copyMessage(message.content, index)}>{copiedIndex === index ? <Check size={14}/> : <Copy size={14}/>}<span>{copiedIndex === index ? "Copied" : "Copy"}</span></button>
              <button type="button" onClick={() => { setEditingIndex(index); setEditText(message.content); }}><Pencil size={14}/><span>Edit</span></button>
              <button type="button" title="Reset from this response" onClick={() => setMessages((current) => current.slice(0, index))}><RotateCcw size={14}/><span>Reset</span></button>
            </div>}
          </div>
        </div>)}
      </div>
      <div className="composer-wrap">
        <form onSubmit={send} className="composer">
          <button type="button" className="composer-add" title="Attachments coming soon"><Plus size={19}/></button>
          <textarea ref={textareaRef} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={onKeyDown} placeholder="Message LocalAI..." rows={1}/>
          {streaming ? <button type="button" className="composer-send stop" title="Stop response" onClick={() => abortRef.current?.abort()}><Square size={15} fill="currentColor"/></button> : <button className="composer-send" disabled={!input.trim()} title="Send message"><ArrowUp size={19}/></button>}
        </form>
        <p>LocalAI can make mistakes. Check important information.</p>
      </div>
      </div>
    </div>
  </section>;
}
