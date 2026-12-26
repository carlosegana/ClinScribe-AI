import { useCallback, useRef, useState } from 'react';
import { transcribe } from './api';
import { prepareFile } from './audio';
import { useRecorder } from './useRecorder';

export function useVisitAudio(getToken: () => Promise<string | null>) {
  const [transcript, setTranscript] = useState('');
  const [pending, setPending] = useState(0);
  const [failed, setFailed] = useState<Blob[]>([]);
  const [error, setError] = useState('');
  const [silent, setSilent] = useState(false);

  // finish() needs the values as they are when the last piece arrives, not when it was called
  const text = useRef('');
  const failures = useRef(0);
  const accepted = useRef(0);
  // Goes up on every restart, so answers about deleted audio are ignored
  const take = useRef(0);
  const discarding = useRef(false);
  const queue = useRef<Promise<void>>(Promise.resolve());

  const edit = useCallback((value: string) => {
    text.current = value;
    setTranscript(value);
  }, []);

  async function send(audio: Blob, from: number) {
    try {
      if (from !== take.current) return;
      const heard = await transcribe(getToken, audio);
      if (from !== take.current) return;
      setSilent(!heard);
      if (heard) edit(text.current ? `${text.current}\n\n${heard}` : heard);
    } catch (e) {
      if (from !== take.current) return;
      failures.current += 1;
      setFailed((f) => [...f, audio]);
      setError((e as Error).message);
    } finally {
      setPending((n) => n - 1);
    }
  }

  // One at a time, so the pieces of a long visit stay in order
  function enqueue(job: (from: number) => Promise<void>) {
    const from = take.current;
    setPending((n) => n + 1);
    queue.current = queue.current.then(() => job(from));
  }

  const recorder = useRecorder((audio) => {
    if (!discarding.current) enqueue((from) => send(audio, from));
  });

  function reset() {
    setError('');
    setSilent(false);
  }

  async function start() {
    reset();
    try {
      await recorder.start();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function upload(file: File | undefined) {
    if (!file) return;
    reset();
    enqueue(async (from) => {
      let pieces: Blob[];
      try {
        pieces = await prepareFile(file);
      } catch (e) {
        if (from === take.current) {
          failures.current += 1;
          setError((e as Error).message);
        }
        setPending((n) => n - 1);
        return;
      }
      setPending((n) => n + pieces.length - 1);
      for (const piece of pieces) await send(piece, from);
    });
  }

  function retry() {
    reset();
    failures.current = accepted.current = 0;
    setFailed([]);
    failed.forEach((audio) => enqueue((from) => send(audio, from)));
  }

  async function restart() {
    discarding.current = true;
    await recorder.stop();
    discarding.current = false;
    take.current += 1;
    queue.current = Promise.resolve();
    failures.current = accepted.current = 0;
    setFailed([]);
    edit('');
    await start();
  }

  /** Stops the recording and waits for everything to be transcribed. Reports missing audio only once. */
  async function finish() {
    await recorder.stop();
    let last;
    do {
      last = queue.current;
      await last;
    } while (last !== queue.current);
    const complete = failures.current === accepted.current;
    accepted.current = failures.current;
    return { transcript: text.current, complete };
  }

  return {
    transcript, edit, pending, failed: failed.length, error, silent,
    status: recorder.status, read: recorder.read, togglePause: recorder.togglePause,
    start, stop: recorder.stop, upload, retry, restart, finish,
  };
}

export type VisitAudio = ReturnType<typeof useVisitAudio>;
