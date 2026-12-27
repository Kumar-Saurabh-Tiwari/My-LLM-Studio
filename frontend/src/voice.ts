export function splitSpeechChunks(text: string, flush = false) {
  const chunks: string[] = [];
  let remainder = text;
  while (remainder.trim()) {
    const boundary = /[.!?](?:["')\]]*)\s+|\n{2,}|[,;:]\s+/.exec(remainder);
    if (boundary) {
      const end = boundary.index + boundary[0].length;
      if (end < 55 && !/[.!?]/.test(boundary[0])) break;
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
    .replace(/[`*_>#]/g, "")
    .trim();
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
