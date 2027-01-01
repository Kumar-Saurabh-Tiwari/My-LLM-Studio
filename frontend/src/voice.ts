export function splitSpeechChunks(text: string, flush = false) {
  const chunks: string[] = [];
  let remainder = text;
  while (remainder.trim()) {
    // Start speaking a long first fragment before the model reaches a sentence
    // boundary. This keeps text and speech streaming in parallel instead of
    // leaving the browser silent while the full answer is generated.
    if (!flush && remainder.length >= 96) {
      const wordCount = remainder.trim().split(/\s+/).filter(Boolean).length;
      if (wordCount >= 12) {
        const softEnd = remainder.lastIndexOf(" ", 96);
        if (softEnd >= 48) {
          chunks.push(remainder.slice(0, softEnd).trim());
          remainder = remainder.slice(softEnd + 1);
          continue;
        }
      }
    }
    const boundary = /[.!?](?:["')\]]*)\s+|\n{1,}|[,;:]\s+/.exec(remainder);
    if (boundary) {
      const end = boundary.index + boundary[0].length;
      const isSentenceBoundary = /[.!?]/.test(boundary[0]) || /\n/.test(boundary[0]);
      const wordCount = remainder.slice(0, boundary.index).trim().split(/\s+/).filter(Boolean).length;
      // The first long spoken fragment can end at a comma after at least 12 words,
      // which lowers time-to-first-audio without making short sentences overly abrupt.
      if (!isSentenceBoundary && wordCount < 12) break;
      chunks.push(remainder.slice(0, end).trim());
      remainder = remainder.slice(end);
      continue;
    }
    if (remainder.length >= 150) {
      const end = remainder.lastIndexOf(" ", 150);
      if (end > 70) {
        chunks.push(remainder.slice(0, end).trim());
        remainder = remainder.slice(end + 1);
        continue;
      }
    }
    break;
  }
  if (flush && remainder.trim()) chunks.push(remainder.trim());
  return { chunks, remainder: flush ? "" : remainder };
}

export function cleanSpeechText(text: string) {
  return text.replace(/```[\s\S]*?```/g, "Code block omitted.")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, "")
    .replace(/[`*_>#•●▪◦–—]/g, "")
    .replace(/^\s*(?:[-+]|\d+[.)])\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function liveJarvisSystemContext() {
  const now = new Date();
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "local timezone";
  const date = new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric"
  }).format(now);
  const time = new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  }).format(now);
  return [
    "You are Jarvis, a fast, accurate local voice and chat assistant.",
    `Live local context: ${date}; exact local time ${time}; timezone ${timezone}.`,
    "Use this live context for date/time answers. Answer directly in short, natural spoken sentences when voice mode is active.",
    "Never guess or hallucinate live facts such as dates, holidays, weather, or news.",
    "If verified web search results are not available, say so briefly in one sentence instead of making it up."
  ].join("\n");
}

export function isSpeechEcho(heardText: string, spokenText: string) {
  const heard = heardText.toLowerCase().match(/[a-z0-9']+/g) || [];
  const spoken = spokenText.toLowerCase().match(/[a-z0-9']+/g) || [];
  if (!heard.length || !spoken.length) return false;
  for (let start = 0; start < spoken.length; start += 1) {
    let heardIndex = 0;
    let matches = 0;
    let lastMatchedIndex = -1;
    for (let index = start; index < spoken.length && index < start + heard.length + 2 && heardIndex < heard.length; index += 1) {
      if (heard[heardIndex] === spoken[index]) {
        matches += 1;
        lastMatchedIndex = heardIndex;
        heardIndex += 1;
      }
    }
    const trailingWords = heard.length - lastMatchedIndex - 1;
    if (matches / heard.length >= (heard.length >= 3 ? 0.66 : 1) && trailingWords <= 1) return true;
  }
  return false;
}

export function preferredSpeechVoice() {
  const voices = window.speechSynthesis.getVoices();
  const language = navigator.language.toLowerCase().split("-")[0];
  const maleName = /\b(male|david|mark|guy|daniel|alex|fred|james|tom)\b/i;
  return voices.find((voice) => voice.lang.toLowerCase().startsWith(language) && maleName.test(voice.name))
    || voices.find((voice) => maleName.test(voice.name))
    || voices.find((voice) => voice.lang.toLowerCase().startsWith(language));
}

export function isVoiceStopCommand(phrase: string) {
  return /^(?:(?:hey\s+)?jarvis[,]?\s*)?(?:(?:please\s+)?stop(?: talking| please| it| now)?|be quiet|quiet|shut up|cancel|pause|hold on|wait|never mind|that's enough)[.! ]*$/i.test(phrase.trim());
}
