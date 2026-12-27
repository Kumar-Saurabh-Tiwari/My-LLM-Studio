const wakeWordSettingKey = "localai-jarvis-wake-word";
const launcherSettingKey = "localai-jarvis-floating-button";
const wakeWordSettingEvent = "localai-jarvis-wake-word-change";
const chatVoiceSessionEvent = "localai-jarvis-chat-voice-session";

export function getJarvisWakeWordEnabled() {
  return localStorage.getItem(wakeWordSettingKey) === "true";
}

export function setJarvisWakeWordEnabled(enabled: boolean) {
  localStorage.setItem(wakeWordSettingKey, String(enabled));
  window.dispatchEvent(new Event(wakeWordSettingEvent));
}

export function getJarvisFloatingLauncherEnabled() {
  return localStorage.getItem(launcherSettingKey) !== "false";
}

export function setJarvisFloatingLauncherEnabled(enabled: boolean) {
  localStorage.setItem(launcherSettingKey, String(enabled));
  window.dispatchEvent(new Event(wakeWordSettingEvent));
}

export function subscribeToJarvisWakeWordSetting(onChange: () => void) {
  window.addEventListener(wakeWordSettingEvent, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(wakeWordSettingEvent, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function setJarvisChatVoiceSession(active: boolean) {
  window.dispatchEvent(new CustomEvent(chatVoiceSessionEvent, { detail: active }));
}

export function subscribeToJarvisChatVoiceSession(onChange: (active: boolean) => void) {
  const handleChange = (event: Event) => onChange((event as CustomEvent<boolean>).detail);
  window.addEventListener(chatVoiceSessionEvent, handleChange);
  return () => window.removeEventListener(chatVoiceSessionEvent, handleChange);
}
