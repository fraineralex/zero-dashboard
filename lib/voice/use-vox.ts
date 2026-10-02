"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Locale } from "@/lib/dashboard/locale";

export const VOICE_FINAL_PAUSE_MS = 450;

type SpeechResultEvent = { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string; confidence?: number } }> };
type Recognition = {
  continuous: boolean; interimResults: boolean; lang: string;
  start: () => void; abort: () => void;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};
declare global {
  interface Window {
    SpeechRecognition?: new () => Recognition;
    webkitSpeechRecognition?: new () => Recognition;
  }
}

// Microphone energy alone never triggers an AI call.
export function voiceCommand(text: string): string | null {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length < 5 || cleaned.length > 500) return null;
  if (cleaned.split(/\s+/).length < 2 && !/^(?:ventas|compras|inventario|n[oó]mina|asistencia|clientes|contabilidad|reinicia|sales|purchases|inventory|payroll|attendance|customers|accounting|reset)$/i.test(cleaned)) return null;
  if (/^(?:(?:eh|ah|uh|mmm|hola|gracias|si|no|hello|thanks|thank you|yes)[\s,.!?]*)+$/i.test(cleaned)) return null;
  return cleaned;
}

export function useVox(onFinal: (transcript: string) => Promise<void>, busy = false, locale: Locale = "es") {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [active, setActive] = useState(false);
  const [listening, setListening] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [level, setLevel] = useState(0);
  const callback = useRef(onFinal);
  const busyRef = useRef(busy);
  const session = useRef(0);
  const recognition = useRef<Recognition | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restart = useRef<ReturnType<typeof setTimeout> | null>(null);
  const captionClear = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef("");
  const working = useRef(false);
  const enabled = useRef(false);
  const listen = useRef<() => void>(() => {});
  const meter = useRef<{ stream: MediaStream; context: AudioContext; frame: number } | null>(null);

  useEffect(() => { callback.current = onFinal; busyRef.current = busy; }, [onFinal, busy]);

  const detach = useCallback(() => {
    const current = recognition.current;
    recognition.current = null;
    if (current) {
      current.onresult = current.onerror = current.onend = null;
      current.abort();
    }
    setListening(false);
  }, []);

  const stop = useCallback(() => {
    enabled.current = false;
    session.current += 1;
    if (timer.current) clearTimeout(timer.current);
    if (restart.current) clearTimeout(restart.current);
    if (captionClear.current) clearTimeout(captionClear.current);
    timer.current = restart.current = null;
    pending.current = "";
    detach();
    if (meter.current) {
      cancelAnimationFrame(meter.current.frame);
      meter.current.stream.getTracks().forEach((track) => track.stop());
      void meter.current.context.close();
      meter.current = null;
    }
    setActive(false);
    setTranscript("");
    setLevel(0);
  }, [detach]);

  const execute = useCallback(async () => {
    timer.current = null;
    const command = voiceCommand(pending.current);
    pending.current = "";
    if (!enabled.current || working.current || busyRef.current) return;
    if (!command) {
      detach();
      restart.current = setTimeout(() => listen.current(), 180);
      return;
    }
    const id = session.current;
    working.current = true;
    setProcessing(true);
    setTranscript(command);
    detach();
    try { await callback.current(command); }
    catch { if (id === session.current) setError("No pude aplicar la petición. Puedes intentarlo otra vez."); }
    finally {
      working.current = false;
      setProcessing(false);
      if (enabled.current && id === session.current) captionClear.current = setTimeout(() => setTranscript(""), 2400);
      if (enabled.current && id === session.current) restart.current = setTimeout(() => listen.current(), 180);
    }
  }, [detach]);

  const startRecognition = useCallback(() => {
    if (!enabled.current || working.current || recognition.current) return;
    if (busyRef.current) { restart.current = setTimeout(() => listen.current(), 350); return; }
    const Constructor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Constructor) return;
    const current = new Constructor();
    current.continuous = true;
    current.interimResults = true;
    current.lang = locale === "es" ? (/^es(?:-|$)/i.test(navigator.language) ? navigator.language : "es-DO") : "en-US";
    recognition.current = current;
    pending.current = "";
    current.onresult = (event) => {
      if (!enabled.current || working.current || busyRef.current) return;
      if (timer.current) clearTimeout(timer.current);
      if (captionClear.current) clearTimeout(captionClear.current);
      timer.current = null;
      let final = "";
      let interim = "";
      for (let index = 0; index < event.results.length; index += 1) {
        const result = event.results[index];
        const confidence = result[0].confidence;
        if (result.isFinal && (confidence == null || confidence === 0 || confidence >= 0.55)) final += result[0].transcript + " ";
        else if (!result.isFinal) interim += result[0].transcript + " ";
      }
      pending.current = final.trim();
      setTranscript((final + interim).trim());
      // A completed recognized phrase plus a pause, never volume or interim text.
      if (pending.current && !interim.trim()) timer.current = setTimeout(() => void execute(), VOICE_FINAL_PAUSE_MS);
    };
    current.onerror = ({ error: code }) => {
      if (code === "no-speech" || code === "aborted") return;
      stop();
      setError(code === "not-allowed" || code === "service-not-allowed"
        ? "Permite el micrófono en tu navegador para usar el modo voz."
        : code === "audio-capture" ? "No se encontró un micrófono disponible."
          : "El servicio de voz del navegador no está disponible. Intenta de nuevo.");
    };
    current.onend = () => {
      if (recognition.current !== current) return;
      recognition.current = null;
      setListening(false);
      if (!enabled.current || working.current) return;
      if (pending.current) {
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => void execute(), 300);
      } else restart.current = setTimeout(() => listen.current(), 500);
    };
    try { current.start(); setListening(true); }
    catch { stop(); setError("No se pudo iniciar la escucha. Intenta de nuevo."); }
  }, [execute, stop, locale]);

  // Stop a session before changing its recognition language; no queued old-language commands.
  useEffect(() => { return () => stop(); }, [locale, stop]);

  useEffect(() => { listen.current = startRecognition; }, [startRecognition]);

  const start = useCallback(() => {
    if (enabled.current || working.current) return;
    const available = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
    setSupported(available);
    setError(null);
    if (!available) { setError("El modo voz requiere reconocimiento del navegador, como en Chrome o Edge."); return; }
    enabled.current = true;
    const id = ++session.current;
    setActive(true);
    startRecognition();
    if (!enabled.current) return;
    // Optional on-device amplitude meter. No MediaRecorder, saved audio or app uploads.
    void navigator.mediaDevices?.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then((stream) => {
      if (!enabled.current || session.current !== id) { stream.getTracks().forEach((track) => track.stop()); return; }
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 256;
      context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      const resource = { stream, context, frame: 0 };
      meter.current = resource;
      let lastUpdate = 0;
      const update = (now: number) => {
        if (now - lastUpdate >= 65) {
          analyser.getByteTimeDomainData(samples);
          const rms = Math.sqrt(samples.reduce((sum, value) => sum + ((value - 128) / 128) ** 2, 0) / samples.length);
          setLevel(Math.min(1, Math.max(0, (rms - 0.015) * 9)));
          lastUpdate = now;
        }
        resource.frame = requestAnimationFrame(update);
      };
      void context.resume();
      resource.frame = requestAnimationFrame(update);
    }).catch(() => { /* Recognition owns permission errors; the optional meter can fail independently. */ });
  }, [startRecognition]);

  useEffect(() => {
    const handle = setTimeout(() => setSupported(Boolean(window.SpeechRecognition || window.webkitSpeechRecognition)), 0);
    const onVisibility = () => { if (document.hidden) stop(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => { clearTimeout(handle); document.removeEventListener("visibilitychange", onVisibility); stop(); };
  }, [stop]);

  return { supported, active, listening, processing, transcript, error, level, start, stop, clearError: () => setError(null) };
}
