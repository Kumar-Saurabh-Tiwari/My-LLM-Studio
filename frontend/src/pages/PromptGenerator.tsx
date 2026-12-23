import { FormEvent, useEffect, useState } from "react";
import { Check, Copy, LoaderCircle, WandSparkles } from "lucide-react";

type SettingsData = { defaultModel: string; availableModels: string[] };

const templates = ["General task", "Writing", "Code", "Analysis", "Image prompt", "System prompt"];

export default function PromptGenerator() {
  const [goal, setGoal] = useState("");
  const [context, setContext] = useState("");
  const [template, setTemplate] = useState("General task");
  const [tone, setTone] = useState("Professional");
  const [model, setModel] = useState("");
  const [models, setModels] = useState<string[]>([]);
  const [output, setOutput] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [stage, setStage] = useState(0);

  const processingStages = ["Understanding your goal", "Structuring instructions", "Refining constraints", "Formatting final prompt"];

  useEffect(() => {
    if (!busy) return;
    setElapsed(0);
    setStage(0);
    const timer = window.setInterval(() => setElapsed((value) => value + 1), 1000);
    const stageTimer = window.setInterval(() => setStage((value) => (value + 1) % processingStages.length), 2200);
    return () => { window.clearInterval(timer); window.clearInterval(stageTimer); };
  }, [busy]);

  useEffect(() => {
    fetch("/api/settings").then((response) => response.json()).then((settings: SettingsData) => {
      setModels(settings.availableModels || []);
      setModel(settings.defaultModel || settings.availableModels?.[0] || "");
    }).catch(() => setModels([]));
  }, []);

  const generate = async (event: FormEvent) => {
    event.preventDefault();
    if (!goal.trim()) return;
    setBusy(true);
    setOutput("");
    const system = `Create a clear, detailed and reusable prompt for the following request. Return only the final prompt, with concise sections for role, objective, context, instructions, output format and constraints when useful. Prompt type: ${template}. Tone: ${tone}.`;
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          stream: false,
          messages: [
            { role: "system", content: system },
            { role: "user", content: `Goal: ${goal.trim()}${context.trim() ? `\n\nAdditional context:\n${context.trim()}` : ""}` }
          ]
        })
      });
      if (!response.ok) throw new Error(await response.text());
      const data = await response.json();
      setOutput(data.message?.content || data.response || "");
    } catch (error) {
      setOutput(`Unable to generate prompt: ${(error as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    await navigator.clipboard.writeText(output);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return <section className="prompt-page">
    <div className="page-heading"><div><p>AI utility</p><h1>Prompt Generator</h1></div><span className="live">● Local model</span></div>
    <div className="prompt-layout">
      <form className="card prompt-builder" onSubmit={generate}>
        <div className="prompt-heading"><div className="setting-icon"><WandSparkles size={20}/></div><div><h2>Build a prompt</h2><p>Describe the outcome and let the local model refine it.</p></div></div>
        <label>What do you want to accomplish?<textarea className="prompt-goal" value={goal} onChange={(event) => setGoal(event.target.value)} placeholder="Example: Create a social media campaign for a local bakery..." /></label>
        <label>Additional context <span>(optional)</span><textarea value={context} onChange={(event) => setContext(event.target.value)} placeholder="Audience, constraints, examples, tools or required format..." /></label>
        <div className="prompt-options">
          <label>Prompt type<select value={template} onChange={(event) => setTemplate(event.target.value)}>{templates.map((item) => <option key={item}>{item}</option>)}</select></label>
          <label>Tone<select value={tone} onChange={(event) => setTone(event.target.value)}>{["Professional", "Friendly", "Concise", "Creative", "Technical", "Formal"].map((item) => <option key={item}>{item}</option>)}</select></label>
        </div>
        <label>Generate with<select value={model} onChange={(event) => setModel(event.target.value)}>{models.map((item) => <option key={item}>{item}</option>)}</select></label>
        <button className="prompt-run" disabled={!goal.trim() || !model || busy}><WandSparkles size={18}/>        {busy ? <><LoaderCircle className="spin" size={18}/>Processing...</> : <><WandSparkles size={18}/>Generate prompt</>}</button>
      </form>
      <article className="card prompt-result">
        <div className="prompt-result-heading"><div><p>Generated result</p><h2>Ready prompt</h2></div>{output && <button type="button" className="secondary-button" onClick={copy}>{copied ? <Check size={16}/> : <Copy size={16}/>} {copied ? "Copied" : "Copy"}</button>}</div>
        {busy ? <div className="prompt-processing">
          <div className="processing-orb"><div className="orb-ring"/><WandSparkles size={27}/></div>
          <div className="processing-copy"><span>Local model is working</span><h2>{processingStages[stage]}</h2><p>Analyzing request · {elapsed}s elapsed</p></div>
          <div className="processing-track"><i/></div>
          <div className="processing-steps">{processingStages.map((item, index) => <div className={index <= stage ? "active" : ""} key={item}><i>{index < stage ? <Check size={12}/> : index + 1}</i><span>{item}</span></div>)}</div>
        </div> : output ? <pre>{output}</pre> : <div className="prompt-empty"><WandSparkles size={30}/><b>Your optimized prompt will appear here</b><span>Describe a goal and choose a prompt type to begin.</span></div>}
      </article>
    </div>
  </section>;
}
