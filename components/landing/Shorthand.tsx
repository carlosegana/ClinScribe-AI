import { useState } from 'react';

// `area` is the part of prescription.webp it turns into: [top, height] in percent of the page
const TYPED = [
  { text: 'mechanical low back pain', becomes: 'Diagnosis', area: [24.1, 2.9] },
  { text: 'acetaminophen 500 q8h x5d', becomes: 'Medicine, dose, schedule and duration', area: [33.4, 4.7] },
  { text: 'rest, local heat', becomes: 'Instructions', area: [45, 6.6] },
  { text: 'lumbar x-ray', becomes: 'Test to order', area: [39.4, 4.7] },
  { text: 'back in 5 days', becomes: 'Follow-up', area: [52.5, 4.6] },
];

const SAID = [
  { text: '“Any allergies?” “Yes, penicillin.”', becomes: 'Allergies', area: [21.5, 2.8] },
  { text: '“If your legs feel weak or numb, go to the emergency room.”', becomes: 'Warning sign', area: [57.8, 4.9] },
];

const ALL = [...TYPED, ...SAID];

export default function Shorthand() {
  const [active, setActive] = useState(1);

  const line = (item: (typeof ALL)[number]) => {
    const i = ALL.indexOf(item);
    return (
      <li key={item.text}>
        <button type="button" aria-pressed={i === active} onClick={() => setActive(i)} onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)}>
          {item.text}
          <span>{item.becomes}</span>
        </button>
      </li>
    );
  };

  const [top, height] = ALL[active].area;
  return (
    <div className="mapping">
      <div className="mapping-title">
        <h2>Four lines in. A full prescription out.</h2>
        <p className="lede mt-5">Pick a line to see where it ends up.</p>
      </div>
      <div className="mapping-lines">
        <h3>What the doctor typed</h3>
        <ul className="shorthand">{TYPED.map(line)}</ul>
        <h3 className="mt-8">What was said out loud</h3>
        <ul className="shorthand shorthand-said">{SAID.map(line)}</ul>
        <a className="btn mt-8 max-sm:w-full" href="/landing/example-prescription.pdf" target="_blank" rel="noopener">
          Open the example PDF
        </a>
      </div>
      <div className="paper">
        <div className="relative">
          <picture>
            <img src="/landing/prescription.webp" width={1500} height={1941} loading="lazy"
              alt="The resulting prescription: patient, allergies, diagnosis, medicine, tests, instructions, follow-up, warning signs, QR code and signature" />
          </picture>
          <span className="paper-mark" aria-hidden="true" style={{ top: `${top}%`, height: `${height}%` }} />
        </div>
      </div>
    </div>
  );
}
