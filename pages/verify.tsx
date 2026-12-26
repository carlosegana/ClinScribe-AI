import { useEffect, useState } from 'react';
import Head from 'next/head';
import Icon from '@/components/icons';
import Logo from '@/components/Logo';
import { verifyPrescription, type Verification } from '@/lib/api';

const day = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

const HEADLINES = {
  valid: { title: 'Valid prescription', text: 'It was issued through ClinScribe AI and has not been altered.' },
  expired: { title: 'Expired prescription', text: 'It is authentic, but it can no longer be used. The patient needs a new one.' },
  invalid: { title: 'Not authentic', text: 'This code was not issued by ClinScribe AI or it was altered. Do not dispense.' },
};

// The PDF on the landing page points here
const EXAMPLE: Verification = {
  status: 'valid',
  number: 'EXAM-PLE1',
  issued: '2026-12-26',
  expires: '2027-01-02',
  patient: 'M.L.',
  prescriber: 'Dr. Lucia Peña',
  license: 'A48221',
  medications: [{ name: 'Acetaminophen 500 mg', frequency: 'every 8 hours', duration: '5 days' }],
  omitted: 0,
};

export default function Verify() {
  const [result, setResult] = useState<Verification | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    function check() {
      setFailed(false);
      setResult(null);
      if (window.location.hash === '#example') return setResult(EXAMPLE);
      verifyPrescription(window.location.hash.slice(1)).then(setResult, () => setFailed(true));
    }
    check();
    window.addEventListener('hashchange', check);
    return () => window.removeEventListener('hashchange', check);
  }, []);

  return (
    <div className="cs-app min-h-screen">
      <Head>
        <title>Verify a prescription · ClinScribe AI</title>
        <meta name="robots" content="noindex" />
      </Head>
      <main className="max-w-xl mx-auto px-5 py-8 sm:py-14">
        <Logo />
        <div aria-live="polite" className="mt-5">
          {failed && (
            <p className="notice notice-error">
              The prescription could not be checked right now.
              <button type="button" className="link ml-2" onClick={() => window.location.reload()}>Try again</button>
            </p>
          )}
          {!result && !failed && <p className="flex items-center gap-3"><span className="spinner" /> Checking the prescription…</p>}
          {result === EXAMPLE && (
            <p className="notice mb-4">This is an example with a made-up patient and doctor. It can&apos;t be used at a pharmacy.</p>
          )}
          {result && (
            <section className="panel !p-0 overflow-hidden">
              <div className="verdict" data-status={result.status}>
                <Icon name={result.status === 'valid' ? 'check' : 'alert'} className="w-7 h-7 shrink-0 mt-0.5" />
                <div>
                  <h1 className="text-2xl font-bold tracking-[-0.02em]">{HEADLINES[result.status].title}</h1>
                  <p className="mt-1">{HEADLINES[result.status].text}</p>
                </div>
              </div>
              {result.status !== 'invalid' && <Details rx={result} />}
            </section>
          )}
        </div>
      </main>
    </div>
  );
}

function Details({ rx }: { rx: Exclude<Verification, { status: 'invalid' }> }) {
  const facts = [
    ['Number', rx.number],
    ['Patient', rx.patient],
    ['Prescriber', [rx.prescriber, rx.license && `License ${rx.license}`].filter(Boolean).join(', ')],
    ['Issued', day(rx.issued)],
    [rx.status === 'valid' ? 'Valid until' : 'Expired after', day(rx.expires)],
  ];
  return (
    <div className="p-6">
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
        {facts.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-[var(--cs-fg-dim)]">{label}</dt>
            <dd className="font-semibold">{value}</dd>
          </div>
        ))}
      </dl>

      {rx.medications.length > 0 && (
        <>
          <h2 className="group-title mt-7">Medicines it was issued with</h2>
          <ul className="reported">
            {rx.medications.map((med, i) => (
              <li key={i}>
                <strong>{med.name}</strong>
                <br />
                {[med.frequency, med.duration].filter(Boolean).join(', ')}
              </li>
            ))}
          </ul>
        </>
      )}
      {rx.omitted > 0 && (
        <p className="notice mt-3">{rx.omitted} more did not fit in the code. Confirm them with the prescriber.</p>
      )}
      <p className="text-sm text-[var(--cs-fg-dim)] mt-6">
        If the paper shows anything different, contact the prescriber before dispensing. This check doesn&apos;t
        confirm the prescriber&apos;s license or whether the prescription was already filled.
      </p>
    </div>
  );
}
