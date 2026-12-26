import { useEffect, useRef, useState } from 'react';
import type { VisitAudio } from '@/lib/useVisitAudio';
import ConfirmDialog from './ConfirmDialog';
import Icon from './icons';

const clock = (s: number) => [s / 60, s % 60].map((n) => String(Math.floor(n)).padStart(2, '0')).join(':');

function Meter({ read }: { read: VisitAudio['read'] }) {
  const time = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLElement>(null);

  useEffect(() => {
    const draw = () => {
      const { seconds, level } = read();
      const text = clock(seconds);
      if (time.current && time.current.textContent !== text) time.current.textContent = text;
      if (bar.current) bar.current.style.transform = `scaleX(${level})`;
    };
    draw();
    const timer = setInterval(draw, 100);
    return () => clearInterval(timer);
  }, [read]);

  return (
    <>
      <span ref={time} className="font-[family-name:var(--cs-mono)] text-xl tabular-nums" role="timer" />
      <span className="level" aria-hidden="true"><i ref={bar} /></span>
    </>
  );
}

export default function AudioCapture({ audio, locked }: { audio: VisitAudio; locked: boolean }) {
  const [restarting, setRestarting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const live = audio.status !== 'idle';
  const paused = audio.status === 'paused';

  const restart = (
    <button type="button" className="btn max-sm:grow max-sm:px-3" aria-label="Restart recording" onClick={() => setRestarting(true)}>
      <Icon name="restart" /> Restart
    </button>
  );

  return (
    <div className="recorder" data-live={live}>
      {live ? (
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex grow items-center gap-3 max-sm:w-full">
            <span className={`rec-dot ${paused ? 'opacity-30' : 'animate-pulse'}`} />
            <Meter read={audio.read} />
          </div>
          <button type="button" className="icon-btn" onClick={audio.togglePause}
            aria-label={paused ? 'Resume recording' : 'Pause recording'}>
            <Icon name={paused ? 'play' : 'pause'} />
          </button>
          {restart}
          <button type="button" className="btn btn-stop max-sm:grow max-sm:px-3" onClick={audio.stop}><Icon name="stop" /> Stop</button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" className="btn btn-primary max-sm:w-full" onClick={audio.start}>
            <Icon name="mic" /> {audio.transcript ? 'Record more' : 'Record the visit'}
          </button>
          <button type="button" className="btn max-sm:w-full" onClick={() => fileInput.current?.click()}>
            <Icon name="upload" /> Upload audio
          </button>
          <input ref={fileInput} type="file" accept="audio/*,video/mp4,video/webm" className="hidden" aria-label="Audio file"
            onChange={(e) => {
              audio.upload(e.target.files?.[0]);
              e.target.value = '';
            }} />
          {(audio.transcript || audio.failed > 0) && !locked && restart}
          <p className="text-sm text-[var(--cs-fg-dim)]">Ask the patient for permission first.</p>
        </div>
      )}

      <div aria-live="polite" className="text-sm mt-3 empty:hidden">
        {audio.pending > 0 && (
          <p className="text-[var(--cs-teal)] flex items-center gap-2">
            <span className="spinner" />
            {audio.pending > 1 ? `Transcribing, ${audio.pending} parts left` : 'Transcribing'}. You can keep writing.
          </p>
        )}
        {audio.silent && !audio.pending && (
          <p className="notice">We couldn&apos;t hear anyone speaking. Check that the microphone is on and close enough, then record again.</p>
        )}
        {audio.error && (
          <p className="notice notice-error">
            {audio.error}
            {audio.failed > 0 && <button type="button" className="link ml-2" onClick={audio.retry}>Retry</button>}
          </p>
        )}
      </div>

      {restarting && (
        <ConfirmDialog title="Restart the recording?"
          text="Everything recorded or uploaded for this visit and its transcript will be deleted, and a new recording starts right away. Your notes stay."
          confirm="Delete and restart" cancel={live ? 'Keep recording' : 'Keep it'}
          onConfirm={audio.restart} onClose={() => setRestarting(false)} />
      )}
    </div>
  );
}
