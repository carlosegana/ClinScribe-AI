import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { readFile } from 'node:fs/promises';
import type { GetStaticProps } from 'next';
import Head from 'next/head';
import { PricingTable, Protect, useAuth, useUser } from '@clerk/nextjs';
import AppHeader from '@/components/AppHeader';
import AudioCapture from '@/components/AudioCapture';
import Icon from '@/components/icons';
import Notes from '@/components/Notes';
import { countIssues, PrescriptionEditor, VisitSummary } from '@/components/Review';
import SendDialog from '@/components/SendDialog';
import { downloadPdf, prescriptionPayload, structureVisit } from '@/lib/api';
import { load, save } from '@/lib/storage';
import { remember, type Regimen } from '@/lib/suggestions';
import type { Patient, Prescriber, Visit } from '@/lib/types';
import { useVisitAudio } from '@/lib/useVisitAudio';

const PRESCRIBER_KEY = 'clinscribe.prescriber';
const VALID_DAYS = 7;

function today() {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

function usePrescriber() {
  const { user } = useUser();
  const [saved, setSaved] = useState<Partial<Prescriber>>({});

  useEffect(() => setSaved(load(PRESCRIBER_KEY, {})), []);

  const prescriber: Prescriber = { name: user?.fullName ?? '', specialty: '', license: '', ...saved };

  function update(patch: Partial<Prescriber>) {
    const next = { ...saved, ...patch };
    setSaved(next);
    save(PRESCRIBER_KEY, next);
  }

  return [prescriber, update] as const;
}

function useRegimens() {
  const { user } = useUser();
  const key = `clinscribe.regimens.en.${user?.id ?? ''}`;
  const [regimens, setRegimens] = useState<Regimen[]>([]);

  useEffect(() => setRegimens(load(key, [])), [key]);

  function update(next: Regimen[]) {
    setRegimens(next);
    save(key, next);
  }

  return [regimens, update] as const;
}

const focus = (id: string) => document.getElementById(id)?.focus();

function Consultation({ drugs, onNext }: { drugs: string[]; onNext: () => void }) {
  const { getToken } = useAuth();
  const [patient, setPatient] = useState<Patient>({ name: '', birth_date: '', document: '' });
  const [date, setDate] = useState('');
  const [validDays, setValidDays] = useState(VALID_DAYS);
  const [prescriber, setPrescriber] = usePrescriber();
  const [regimens, setRegimens] = useRegimens();

  const audio = useVisitAudio(getToken);
  const [notes, setNotes] = useState('');
  const [dropping, setDropping] = useState(false);

  const [visit, setVisit] = useState<Visit | null>(null);
  const [step, setStep] = useState<'' | 'audio' | 'writing'>('');
  const [downloading, setDownloading] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState('');
  const [delivered, setDelivered] = useState(false);
  const [error, setError] = useState('');
  const review = useRef<HTMLDivElement>(null);
  const latestNotes = useRef('');
  const open = useRef(true);

  useEffect(() => {
    setDate(today());
    // On a phone this would cover half the screen with the keyboard
    if (window.matchMedia('(pointer: fine)').matches) focus('patient');
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  // The doctor can keep typing while the audio is being transcribed
  useEffect(() => {
    latestNotes.current = notes;
  }, [notes]);

  const live = audio.status !== 'idle';
  const started = Boolean(audio.transcript || notes || visit || live || audio.pending);
  const unsaved = started && !delivered;
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  function edit(patch: Partial<Visit>) {
    setVisit((v) => v && { ...v, ...patch });
    setReviewed(false);
    setSentTo('');
    setDelivered(false);
  }

  function next() {
    if (unsaved && !window.confirm('This clears the current consultation. Continue?')) return;
    onNext();
  }

  const canWrite = !step && Boolean(audio.transcript.trim() || notes.trim() || live || audio.pending);

  async function write() {
    if (!canWrite) return;
    if (visit && !window.confirm('This replaces the current prescription, including your edits. Continue?')) return;
    setError('');
    setStep('audio');
    try {
      const { transcript, complete } = await audio.finish();
      if (!open.current) return;
      if (!complete) {
        throw new Error('Some of the audio is not in the transcript. Check the message above, or press the button again to go on without it.');
      }
      if (!transcript.trim() && !latestNotes.current.trim()) {
        throw new Error('There is nothing to write yet. The recording had no speech and the notes are empty.');
      }
      setStep('writing');
      const result = await structureVisit(getToken, { transcript, notes: latestNotes.current });
      setVisit(result);
      setReviewed(false);
      setSentTo('');
      setDelivered(false);
      requestAnimationFrame(() => review.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStep('');
    }
  }

  function finished() {
    setDelivered(true);
    if (visit && !delivered) setRegimens(remember(regimens, visit));
  }

  async function download() {
    if (!prescription) return;
    setError('');
    setDownloading(true);
    try {
      await downloadPdf(getToken, prescription);
      finished();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDownloading(false);
    }
  }

  function onDrag(e: DragEvent) {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    if (e.type === 'dragleave' && e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setDropping(e.type === 'dragover');
    if (e.type === 'drop') audio.upload(e.dataTransfer.files[0]);
  }

  function onShortcut(e: KeyboardEvent) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      write();
    }
  }

  const prescription = visit && prescriptionPayload(visit, patient, prescriber, date, validDays);
  const issues = visit ? countIssues(visit) : 0;
  const missing = [
    !patient.name.trim() && { id: 'patient', label: "the patient's name" },
    !date && { id: 'date', label: 'the date' },
    validDays < 1 && { id: 'valid-days', label: 'how many days it is valid' },
    !prescriber.name.trim() && { id: 'prescriber-name', label: 'your name' },
  ].filter((m) => m !== false);
  const ready = reviewed && issues === 0 && missing.length === 0;
  const words = audio.transcript.split(/\s+/).filter(Boolean).length;

  return (
    <main className="max-w-[1240px] mx-auto px-5 lg:px-10 py-6 lg:py-8">
      <div className="flex items-center justify-between gap-4 min-h-11">
        <h1 className="cs-h2 text-2xl">New consultation</h1>
        {started && <button type="button" className="add !mt-0" onClick={next}>{delivered ? 'Next patient' : 'Start over'}</button>}
      </div>

      <section className="panel mt-3" aria-label="Visit details" data-dropping={dropping} onKeyDown={onShortcut}
        onDragOver={onDrag} onDragLeave={onDrag} onDrop={onDrag}>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-[2fr_1fr_1fr_1fr] gap-4"
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.metaKey || e.ctrlKey) return;
            e.preventDefault();
            focus('notes');
          }}>
          <label className="field col-span-2 sm:col-span-3 lg:col-span-1">
            <span>Patient</span>
            <input id="patient" autoComplete="off" value={patient.name} placeholder="Full name"
              onChange={(e) => setPatient({ ...patient, name: e.target.value })} />
          </label>
          <label className="field max-lg:col-span-2 sm:max-lg:col-span-1">
            <span>Date of birth (optional)</span>
            <input type="date" max={date} value={patient.birth_date}
              onChange={(e) => setPatient({ ...patient, birth_date: e.target.value })} />
          </label>
          <label className="field">
            <span>ID number (optional)</span>
            <input autoComplete="off" value={patient.document} onChange={(e) => setPatient({ ...patient, document: e.target.value })} />
          </label>
          <label className="field">
            <span>Date</span>
            <input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>

        <AudioCapture audio={audio} locked={step !== ''} />

        <Notes value={notes} onChange={setNotes} drugs={drugs} regimens={regimens}
          onForget={(text) => setRegimens(regimens.filter((r) => r.text !== text))} />

        {audio.transcript && (
          <details className="transcript">
            <summary>Transcript, {words} {words === 1 ? 'word' : 'words'}</summary>
            <textarea className="input" rows={10} aria-label="Transcript" value={audio.transcript}
              onChange={(e) => audio.edit(e.target.value)} />
          </details>
        )}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 mt-5">
          <button type="button" className="btn btn-primary btn-lg w-full sm:w-auto" onClick={write} disabled={!canWrite}>
            {step && <span className="spinner" />}
            {step === 'audio' ? 'Finishing the transcript…'
              : step === 'writing' ? 'Writing the prescription…'
              : live ? 'Stop and write the prescription'
              : visit ? 'Write it again' : 'Write the prescription'}
          </button>
          <span className="shortcut"><kbd>Ctrl</kbd> or <kbd>⌘</kbd> + <kbd>Enter</kbd></span>
        </div>
        {error && !visit && <p className="notice notice-error mt-4" role="alert">{error}</p>}
      </section>

      {visit && prescription && (
        <div ref={review} className="scroll-mt-20 pt-8">
          <div className="grid lg:grid-cols-[5fr_7fr] gap-5 items-start">
            <VisitSummary visit={visit} onChange={(patch) => setVisit({ ...visit, ...patch })} />
            <PrescriptionEditor visit={visit} onChange={edit} />
          </div>

          <section className="panel mt-5" aria-labelledby="sign-title">
            <h2 id="sign-title" className="panel-title">Prescriber</h2>
            <p className="panel-hint">Printed next to the signature and remembered on this device.</p>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-5">
              {([['name', 'Name'], ['specialty', 'Specialty'], ['license', 'License number']] as const).map(
                ([key, label]) => (
                  <label key={key} className="field">
                    <span>{label}</span>
                    <input id={`prescriber-${key}`} value={prescriber[key]} onChange={(e) => setPrescriber({ [key]: e.target.value })} />
                  </label>
                ),
              )}
              <label className="field">
                <span>Prescription valid for (days)</span>
                <input type="number" min={1} max={365} required value={validDays || ''}
                  onChange={(e) => setValidDays(Math.min(365, Math.floor(e.target.valueAsNumber) || 0))} id="valid-days" />
              </label>
            </div>
          </section>

          <div className="actions">
            <div className="grow">
              <label className="flex items-start gap-3 font-semibold">
                <input type="checkbox" className="mt-1 w-4 h-4 accent-[var(--cs-teal)]" checked={reviewed && issues === 0}
                  disabled={issues > 0} onChange={(e) => setReviewed(e.target.checked)} />
                I reviewed this prescription
              </label>
              <p className="text-[13px] text-[var(--cs-fg-dim)] mt-1 ml-7">
                {issues > 0
                  ? `Correct or confirm the ${issues === 1 ? 'highlighted item' : `${issues} highlighted items`} first.`
                  : missing.length > 0
                    ? missing.map((m, i) => (
                        <span key={m.id}>
                          {i === 0 ? 'Add ' : ' and '}
                          <button type="button" className="link" onClick={() => focus(m.id)}>{m.label}</button>
                        </span>
                      ))
                    : 'Check drug names, doses and durations before it reaches the patient.'}
              </p>
            </div>
            <button type="button" className="btn" disabled={!ready || downloading} onClick={download}>
              {downloading ? <span className="spinner" /> : <Icon name="download" />} Download PDF
            </button>
            <button type="button" className="btn btn-primary" disabled={!ready} onClick={() => setSending(true)}>
              <Icon name="mail" /> Send by email
            </button>
          </div>
          <div aria-live="polite">
            {sentTo && <p className="notice notice-ok mt-4"><Icon name="check" className="w-4 h-4" /> Sent to {sentTo}.</p>}
            {error && <p className="notice notice-error mt-4">{error}</p>}
            {delivered && (
              <button type="button" className="btn btn-lg mt-4" onClick={next}><Icon name="plus" /> Next patient</button>
            )}
          </div>

          {sending && (
            <SendDialog prescription={prescription} message={visit.patient_message}
              onClose={() => setSending(false)}
              onSent={(to) => {
                setSending(false);
                setSentTo(to);
                finished();
              }} />
          )}
        </div>
      )}
    </main>
  );
}

function Plans() {
  return (
    <main className="max-w-4xl mx-auto px-5 py-16">
      <h1 className="cs-h2 text-[clamp(1.8rem,4vw,2.6rem)] text-center">Choose a plan to start</h1>
      <p className="cs-lead text-center mt-3 mb-10">Recording, prescriptions and email are part of the professional plan.</p>
      <PricingTable />
    </main>
  );
}

export const getStaticProps: GetStaticProps<{ drugs: string[] }> = async () => {
  const lines = (await readFile('clinscribe/drugs.txt', 'utf8')).split('\n').filter((l) => l.trim() && !l.startsWith('#'));
  // Spanish / English / other English names, or one name when it is the same in both
  const english = lines.flatMap((line) => {
    const names = line.split('/').map((name) => name.trim());
    return names.length > 1 ? names.slice(1) : names;
  });
  return { props: { drugs: english.sort() } };
};

export default function Product({ drugs }: { drugs: string[] }) {
  const [number, setNumber] = useState(1);

  function next() {
    setNumber(number + 1);
    window.scrollTo(0, 0);
  }

  return (
    <div className="cs-app min-h-screen">
      <Head>
        <title>New consultation · ClinScribe AI</title>
      </Head>
      <AppHeader />
      <Protect plan="premium_subscription" fallback={<Plans />}>
        <Consultation key={number} drugs={drugs} onNext={next} />
      </Protect>
    </div>
  );
}
