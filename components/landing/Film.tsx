import { useEffect, useRef, useState } from 'react';
import Icon from '@/components/icons';

type Props = {
  /** File in /public/landing, without extension */
  name: string;
  /** Portrait version for phones */
  phone?: string;
  label: string;
  className?: string;
  onTime?: (seconds: number, portrait: boolean) => void;
  seek?: { to: [number, number]; id: number };
};

const PHONE = '(max-width: 639px)';

/** Screen recording that plays only while it is on screen. The still image underneath shows until it loads. */
export default function Film({ name, phone, label, className = '', onTime, seek }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const stopped = useRef(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    stopped.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const watcher = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) el.pause();
        else if (!stopped.current) el.play().catch(() => {});
      },
      { threshold: 0.35 },
    );
    watcher.observe(el);
    return () => watcher.disconnect();
  }, []);

  function play() {
    stopped.current = false;
    video.current?.play().catch(() => {});
  }

  function toggle() {
    if (video.current?.paused) return play();
    stopped.current = true;
    video.current?.pause();
  }

  useEffect(() => {
    const el = video.current;
    if (!el || !seek) return;
    const jump = () => {
      el.currentTime = seek.to[el.videoWidth < el.videoHeight ? 1 : 0];
      play();
    };
    if (el.readyState > 0) return jump();
    el.addEventListener('loadedmetadata', jump, { once: true });
    el.load();
    return () => el.removeEventListener('loadedmetadata', jump);
  }, [seek]);

  return (
    <div className={`film ${className}`}>
      <picture>
        {phone && <source media={PHONE} srcSet={`/landing/${phone}.webp`} />}
        <img src={`/landing/${name}.webp`} alt="" />
      </picture>
      <video ref={video} muted loop playsInline preload="none" aria-label={label}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => onTime?.(e.currentTarget.currentTime, e.currentTarget.videoWidth < e.currentTarget.videoHeight)}>
        {phone && <source media={PHONE} src={`/landing/${phone}.mp4`} type="video/mp4" />}
        <source src={`/landing/${name}.mp4`} type="video/mp4" />
      </video>
      <button type="button" className="film-toggle" onClick={toggle} aria-label={playing ? 'Pause the video' : 'Play the video'}>
        <Icon name={playing ? 'pause' : 'play'} className="w-4 h-4" />
      </button>
    </div>
  );
}
