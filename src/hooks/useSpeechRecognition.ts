import { useCallback, useEffect, useRef, useState } from 'react';

/** Tipagem mínima da Web Speech API (ainda não faz parte do lib.dom do TypeScript). */
interface SpeechResultList {
  length: number;
  [i: number]: { isFinal: boolean; 0: { transcript: string } };
}
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { resultIndex: number; results: SpeechResultList }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type RecognitionCtor = new () => Recognition;

function getCtor(): RecognitionCtor | undefined {
  if (typeof window === 'undefined') return undefined;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

const ERRORS: Record<string, string> = {
  'not-allowed': 'Permita o uso do microfone nas configurações do navegador.',
  'service-not-allowed': 'O reconhecimento de voz não está disponível neste navegador.',
  'no-speech': 'Não ouvi nada. Toque no microfone e fale de novo.',
  'audio-capture': 'Nenhum microfone encontrado.',
  network: 'O reconhecimento de voz precisa de internet. Você pode digitar a frase.',
  'language-not-supported': 'Português não está disponível no reconhecimento de voz deste aparelho.',
};

export type ListenState = 'idle' | 'listening' | 'error';

/**
 * Reconhecimento de voz em português.
 * `onFinal` recebe a frase completa quando a pessoa para de falar.
 */
export function useSpeechRecognition(onFinal: (text: string) => void) {
  const supported = Boolean(getCtor());
  const [state, setState] = useState<ListenState>('idle');
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<Recognition | null>(null);
  const finalRef = useRef('');
  const onFinalRef = useRef(onFinal);
  onFinalRef.current = onFinal;

  const stop = useCallback(() => recRef.current?.stop(), []);

  const start = useCallback(() => {
    const Ctor = getCtor();
    if (!Ctor) return;
    recRef.current?.abort();
    const rec = new Ctor();
    rec.lang = 'pt-BR';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    finalRef.current = '';
    let failed = false;
    rec.onresult = (e) => {
      let live = '';
      let final = '';
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) final += r[0].transcript;
        else live += r[0].transcript;
      }
      // Alguns navegadores encerram sem marcar o trecho como final: usa o que foi ouvido.
      finalRef.current = (final + ' ' + live).trim();
      setInterim(finalRef.current);
    };
    rec.onerror = (e) => {
      if (e.error === 'aborted') return;
      failed = true;
      setError(ERRORS[e.error] ?? 'Não foi possível ouvir. Tente de novo ou digite a frase.');
      setState('error');
    };
    rec.onend = () => {
      recRef.current = null;
      if (failed) return;
      setState('idle');
      if (finalRef.current) onFinalRef.current(finalRef.current);
    };
    setError(null);
    setInterim('');
    setState('listening');
    recRef.current = rec;
    try {
      rec.start();
    } catch {
      setState('error');
      setError('Não foi possível iniciar o microfone.');
    }
  }, []);

  useEffect(() => () => recRef.current?.abort(), []);

  return { supported, state, interim, error, start, stop };
}
