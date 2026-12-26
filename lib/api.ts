import type { Patient, Prescriber, Visit } from './types';

type GetToken = () => Promise<string | null>;

async function request(getToken: GetToken, path: string, init: RequestInit = {}) {
  const token = await getToken();
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.');
  }
  if (res.ok) return res;

  const body = await res.json().catch(() => null);
  if (typeof body?.detail === 'string') throw new Error(body.detail);
  if (res.status === 422) throw new Error('Some fields are incomplete or not valid.');
  throw new Error(`The server did not respond correctly (${res.status}). Try again.`);
}

const json = (data: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(data),
});

export async function transcribe(getToken: GetToken, audio: Blob): Promise<string> {
  const res = await request(getToken, '/api/transcribe', {
    method: 'POST',
    headers: { 'Content-Type': audio.type },
    body: audio,
  });
  return (await res.json()).text;
}

export async function structureVisit(
  getToken: GetToken,
  data: { transcript: string; notes: string },
): Promise<Visit> {
  const draft: Omit<Visit, 'allergies'> = await (await request(getToken, '/api/consultation', json(data))).json();
  const allergies = draft.reported.filter((r) => r.kind === 'allergy' && r.text);
  return {
    ...draft,
    allergies: {
      text: allergies.map((a) => a.text).join(', '),
      source: allergies[0]?.source ?? '',
      issues: [...new Set(allergies.flatMap((a) => a.issues))],
    },
  };
}

export function prescriptionPayload(visit: Visit, patient: Patient, prescriber: Prescriber, date: string, validDays: number) {
  const texts = (items: { text: string }[]) => items.map((i) => i.text.trim()).filter(Boolean);
  return {
    date,
    valid_days: validDays,
    patient: { ...patient, birth_date: patient.birth_date || null },
    prescriber,
    allergies: visit.allergies.text,
    diagnosis: visit.diagnosis.text,
    medications: visit.medications
      .filter((m) => m.name.trim())
      .map(({ name, dose, route, frequency, duration, instructions }) => ({
        name, dose, route, frequency, duration, instructions,
      })),
    tests: texts(visit.tests),
    instructions: texts(visit.instructions),
    follow_up: visit.follow_up.text,
    warning_signs: texts(visit.warning_signs),
  };
}

export type PrescriptionPayload = ReturnType<typeof prescriptionPayload>;

export async function downloadPdf(getToken: GetToken, prescription: PrescriptionPayload) {
  const res = await request(getToken, '/api/prescription', json(prescription));
  const name = res.headers.get('Content-Disposition')?.match(/filename="(.+)"/)?.[1] ?? 'prescription.pdf';
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function mailConfigured(getToken: GetToken): Promise<boolean> {
  return (await (await request(getToken, '/api/send')).json()).configured;
}

export async function sendPrescription(
  getToken: GetToken,
  data: { to: string; message: string; prescription: PrescriptionPayload },
) {
  await request(getToken, '/api/send', json(data));
}

export type Verification =
  | { status: 'invalid' }
  | {
      status: 'valid' | 'expired';
      number: string;
      issued: string;
      expires: string;
      patient: string;
      prescriber: string;
      license: string;
      medications: { name: string; frequency: string; duration: string }[];
      omitted: number;
    };

export async function verifyPrescription(token: string): Promise<Verification> {
  const res = await fetch('/api/verify', json({ token }));
  if (res.status === 422) return { status: 'invalid' };
  if (!res.ok) throw new Error();
  return res.json();
}
