import { useState } from 'react';
import Film from './Film';

// Where each part starts, in seconds: [wide recording, phone recording]
const PARTS: { title: string; text: string; at: [number, number] }[] = [
  { title: 'Record', text: 'Press the button and talk to your patient.', at: [0, 0] },
  { title: 'Jot it down', text: 'Type the treatment in shorthand meanwhile.', at: [3.5, 5] },
  { title: 'Review', text: 'Read the draft and correct what you need.', at: [9.4, 11.4] },
  { title: 'Send', text: 'The patient gets this PDF by email.', at: [19.7, 23.1] },
];

export default function Demo() {
  const [part, setPart] = useState(0);
  const [seek, setSeek] = useState<{ to: [number, number]; id: number }>();

  function follow(seconds: number, portrait: boolean) {
    const now = PARTS.findLastIndex((p) => seconds >= p.at[portrait ? 1 : 0] - 0.05);
    setPart(Math.max(0, now));
  }

  return (
    <div className="demo">
      <Film name="demo" phone="demo-phone" className="film-demo" onTime={follow} seek={seek}
        label="Recording of a full visit in ClinScribe, from the first word to the email with the prescription" />
      <ol className="parts">
        {PARTS.map((p, i) => (
          <li key={p.title}>
            <button type="button" aria-current={i === part ? 'step' : undefined}
              onClick={() => {
                setPart(i);
                setSeek({ to: p.at, id: Date.now() });
              }}>
              <strong>{i + 1}. {p.title}</strong>
              <span>{p.text}</span>
            </button>
          </li>
        ))}
      </ol>
      <p className="demo-note">Recorded in the app with a made-up patient. The visit and the waiting are sped up.</p>
    </div>
  );
}
