import { useCallback, useEffect, useRef, useState } from 'react';
import { recordingType } from './audio';

// Long visits are cut into files of four minutes. Qwen takes up to five per request, and the
// extra minute covers browsers that slow down timers in background tabs.
const SEGMENT_SECONDS = 240;

export function useRecorder(onSegment: (audio: Blob) => void) {
  const [status, setStatus] = useState<'idle' | 'recording' | 'paused'>('idle');

  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const context = useRef<AudioContext | null>(null);
  const analyser = useRef<AnalyserNode | null>(null);
  const seconds = useRef(0);
  const segment = useRef(0);
  const deliver = useRef(onSegment);

  useEffect(() => {
    deliver.current = onSegment;
    return () => {
      deliver.current = () => {};
    };
  }, [onSegment]);

  const startSegment = useCallback(() => {
    if (!stream.current) return;
    const mimeType = recordingType();
    const next = new MediaRecorder(stream.current, { mimeType, audioBitsPerSecond: 32_000 });
    next.ondataavailable = (e) => {
      if (e.data.size) deliver.current(new Blob([e.data], { type: mimeType.split(';')[0] }));
    };
    next.start();
    recorder.current = next;
    segment.current = 0;
  }, []);

  /** Resolves once the last piece has been handed over. */
  const release = useCallback(async () => {
    const active = recorder.current;
    const delivered = new Promise<void>((resolve) => {
      if (!active || active.state === 'inactive') return resolve();
      active.addEventListener('stop', () => resolve(), { once: true });
      active.stop();
    });
    stream.current?.getTracks().forEach((t) => t.stop());
    context.current?.close();
    stream.current = null;
    recorder.current = null;
    context.current = null;
    analyser.current = null;
    await delivered;
  }, []);

  useEffect(() => () => void release(), [release]);

  useEffect(() => {
    if (status !== 'recording') return;
    let last = Date.now();
    const clock = setInterval(() => {
      const elapsed = (Date.now() - last) / 1000;
      last = Date.now();
      seconds.current += elapsed;
      segment.current += elapsed;
      if (segment.current >= SEGMENT_SECONDS) {
        const previous = recorder.current;
        startSegment();
        previous?.stop();
      }
    }, 500);
    return () => clearInterval(clock);
  }, [status, startSegment]);

  // Phones and tablets cut the microphone when the screen turns off
  const live = status !== 'idle';
  useEffect(() => {
    if (!live || !navigator.wakeLock) return;
    let lock: WakeLockSentinel | undefined;
    let over = false;
    const hold = async () => {
      if (document.visibilityState !== 'visible') return;
      const next = await navigator.wakeLock.request('screen').catch(() => undefined);
      if (over) next?.release();
      else lock = next;
    };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => {
      over = true;
      document.removeEventListener('visibilitychange', hold);
      lock?.release();
    };
  }, [live]);

  const stop = useCallback(async () => {
    setStatus('idle');
    await release();
  }, [release]);

  async function start() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      throw new Error('This browser cannot record audio. Upload a file instead.');
    }
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
    } catch {
      throw new Error('The microphone is blocked or not connected. Allow access in the browser and try again.');
    }
    // The microphone was unplugged. What was recorded so far is kept.
    stream.current.getAudioTracks()[0].onended = () => void stop();
    context.current = new AudioContext();
    analyser.current = context.current.createAnalyser();
    analyser.current.fftSize = 256;
    context.current.createMediaStreamSource(stream.current).connect(analyser.current);
    seconds.current = 0;
    startSegment();
    setStatus('recording');
  }

  function togglePause() {
    if (status === 'recording') {
      recorder.current?.pause();
      setStatus('paused');
    } else {
      recorder.current?.resume();
      setStatus('recording');
    }
  }

  // Polled by the component that draws the timer, so the rest of the page doesn't render with it
  const read = useCallback(() => {
    let peak = 0;
    if (analyser.current && recorder.current?.state === 'recording') {
      const samples = new Uint8Array(256);
      analyser.current.getByteTimeDomainData(samples);
      for (const s of samples) peak = Math.max(peak, Math.abs(s - 128));
    }
    return { seconds: seconds.current, level: Math.min(1, peak / 40) };
  }, []);

  return { status, read, start, togglePause, stop };
}
