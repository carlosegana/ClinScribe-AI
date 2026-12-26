import { useId } from 'react';
import type { Item, Medication, Reported, Visit } from '@/lib/types';
import Icon from './icons';

type Change = (patch: Partial<Visit>) => void;

const KINDS: Record<Reported['kind'], string> = {
  symptom: 'Symptoms and discomfort',
  concern: 'Worries',
  allergy: 'Allergies',
  current_medication: 'Already taking',
  history: 'History',
};

function Issues({ issues, onConfirm }: { issues: string[]; onConfirm?: () => void }) {
  if (!issues.length) return null;
  return (
    <div className="issues">
      <Icon name="alert" className="w-4 h-4 shrink-0 mt-0.5" />
      <p className="grow">{issues.join(' ')}</p>
      {onConfirm && <button type="button" className="link shrink-0" onClick={onConfirm}>It&apos;s correct</button>}
    </div>
  );
}

function replaceAt<T>(list: T[], index: number, patch: Partial<T>) {
  return list.map((item, i) => (i === index ? { ...item, ...patch } : item));
}

export function VisitSummary({ visit, onChange }: { visit: Visit; onChange: Change }) {
  const groups = (Object.keys(KINDS) as Reported['kind'][])
    .map((kind) => ({ kind, items: visit.reported.filter((r) => r.kind === kind && r.text) }))
    .filter((g) => g.items.length > 0);
  const findings = visit.findings.filter((f) => f.text);

  return (
    <section className="panel" aria-labelledby="summary-title">
      <h2 id="summary-title" className="panel-title">What came up in the visit</h2>
      <p className="panel-hint">For your chart. Of this, only the allergies go on the prescription.</p>

      {groups.length === 0 && <p className="text-sm text-[var(--cs-fg-dim)] mt-5">The patient did not report anything in the audio or notes.</p>}
      {groups.map(({ kind, items }) => (
        <div key={kind} className="mt-6">
          <h3 className="group-title">{KINDS[kind]}</h3>
          <ul className="reported" data-kind={kind}>
            {items.map((item, i) => (
              <li key={i}>
                {item.text}
                <Issues issues={item.issues} />
              </li>
            ))}
          </ul>
        </div>
      ))}

      {findings.length > 0 && (
        <div className="mt-6">
          <h3 className="group-title">Exam findings</h3>
          <ul className="reported">
            {findings.map((item, i) => (
              <li key={i}>
                {item.text}
                <Issues issues={item.issues} />
              </li>
            ))}
          </ul>
        </div>
      )}

      <label className="field mt-6">
        <span>Summary for the chart</span>
        <textarea rows={5} value={visit.summary} onChange={(e) => onChange({ summary: e.target.value })} />
      </label>
    </section>
  );
}

const EMPTY_ITEM: Item = { text: '', source: '', issues: [] };
const EMPTY_MEDICATION: Medication = {
  name: '', dose: '', route: '', frequency: '', duration: '', instructions: '', source: '', issues: [],
};

function ItemList({ title, add, items, onChange }: {
  title: string;
  add: string;
  items: Item[];
  onChange: (items: Item[]) => void;
}) {
  return (
    <fieldset className="mt-7">
      <legend className="group-title">{title}</legend>
      {items.map((item, i) => (
        <div key={i} className="mt-2">
          <div className="flex items-center gap-2">
            <input className="input" aria-label={`${title} ${i + 1}`} value={item.text}
              onChange={(e) => onChange(replaceAt(items, i, { text: e.target.value }))} />
            <button type="button" className="icon-btn" aria-label={`Remove ${title.toLowerCase()} ${i + 1}`}
              onClick={() => onChange(items.filter((_, n) => n !== i))}>
              <Icon name="close" className="w-4 h-4" />
            </button>
          </div>
          <Issues issues={item.issues} onConfirm={() => onChange(replaceAt(items, i, { issues: [] }))} />
        </div>
      ))}
      <button type="button" className="add" onClick={() => onChange([...items, EMPTY_ITEM])}>
        <Icon name="plus" className="w-4 h-4" /> {add}
      </button>
    </fieldset>
  );
}

const MED_FIELDS = [
  { key: 'name', label: 'Medicine', wide: true },
  { key: 'dose', label: 'Dose' },
  { key: 'frequency', label: 'How often' },
  { key: 'duration', label: 'For how long' },
  { key: 'route', label: 'Route' },
  { key: 'instructions', label: 'Notes for the patient', wide: true },
] as const;

function MedicationCard({ med, number, onChange, onRemove }: {
  med: Medication;
  number: number;
  onChange: (patch: Partial<Medication>) => void;
  onRemove: () => void;
}) {
  const id = useId();
  return (
    <div className="med" data-flagged={med.issues.length > 0}>
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm font-bold text-[var(--cs-teal)]">{number}</span>
        <button type="button" className="icon-btn" aria-label={`Remove medicine ${number}`} onClick={onRemove}>
          <Icon name="close" className="w-4 h-4" />
        </button>
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3">
        {MED_FIELDS.map((f) => (
          <label key={f.key} htmlFor={`${id}-${f.key}`} className={`field ${'wide' in f ? 'col-span-2' : ''}`}>
            <span>{f.label}</span>
            <input id={`${id}-${f.key}`} value={med[f.key]} onChange={(e) => onChange({ [f.key]: e.target.value })} />
          </label>
        ))}
      </div>
      <Issues issues={med.issues} onConfirm={() => onChange({ issues: [] })} />
    </div>
  );
}

export function PrescriptionEditor({ visit, onChange }: { visit: Visit; onChange: Change }) {
  const { medications } = visit;
  return (
    <section className="panel" aria-labelledby="rx-title">
      <h2 id="rx-title" className="panel-title">Prescription</h2>
      <p className="panel-hint">Everything here is editable and goes on the PDF.</p>

      <label className="field mt-6">
        <span>Allergies</span>
        <input value={visit.allergies.text} placeholder="Left out of the PDF when empty"
          onChange={(e) => onChange({ allergies: { ...visit.allergies, text: e.target.value } })} />
      </label>
      <Issues issues={visit.allergies.issues} onConfirm={() => onChange({ allergies: { ...visit.allergies, issues: [] } })} />

      <label className="field mt-6">
        <span>Diagnosis</span>
        <input value={visit.diagnosis.text}
          onChange={(e) => onChange({ diagnosis: { ...visit.diagnosis, text: e.target.value } })} />
      </label>
      <Issues issues={visit.diagnosis.issues} onConfirm={() => onChange({ diagnosis: { ...visit.diagnosis, issues: [] } })} />

      <fieldset className="mt-7">
        <legend className="group-title">Medicines</legend>
        {medications.map((med, i) => (
          <MedicationCard key={i} med={med} number={i + 1}
            onChange={(patch) => onChange({ medications: replaceAt(medications, i, patch) })}
            onRemove={() => onChange({ medications: medications.filter((_, n) => n !== i) })} />
        ))}
        <button type="button" className="add" onClick={() => onChange({ medications: [...medications, EMPTY_MEDICATION] })}>
          <Icon name="plus" className="w-4 h-4" /> Add medicine
        </button>
      </fieldset>

      <ItemList title="Tests" add="Add test" items={visit.tests} onChange={(tests) => onChange({ tests })} />
      <ItemList title="Instructions" add="Add instruction" items={visit.instructions}
        onChange={(instructions) => onChange({ instructions })} />
      <ItemList title="Warning signs" add="Add warning sign" items={visit.warning_signs}
        onChange={(warning_signs) => onChange({ warning_signs })} />

      <label className="field mt-7">
        <span>Follow-up</span>
        <input value={visit.follow_up.text}
          onChange={(e) => onChange({ follow_up: { ...visit.follow_up, text: e.target.value } })} />
      </label>
      <Issues issues={visit.follow_up.issues} onConfirm={() => onChange({ follow_up: { ...visit.follow_up, issues: [] } })} />
    </section>
  );
}

export function countIssues(visit: Visit) {
  const reviewed = [
    visit.allergies, visit.diagnosis, visit.follow_up, ...visit.medications, ...visit.tests, ...visit.instructions, ...visit.warning_signs,
  ];
  return reviewed.filter((item) => item.issues.length > 0).length;
}
