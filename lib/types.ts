export type Source = 'audio' | 'notes' | '';

export type Item = {
  text: string;
  source: Source;
  issues: string[];
};

export type Reported = Item & {
  kind: 'symptom' | 'history' | 'allergy' | 'current_medication' | 'concern';
};

export type Medication = {
  name: string;
  dose: string;
  route: string;
  frequency: string;
  duration: string;
  instructions: string;
  source: Source;
  issues: string[];
};

export type Visit = {
  summary: string;
  reported: Reported[];
  findings: Item[];
  allergies: Item;
  diagnosis: Item;
  medications: Medication[];
  tests: Item[];
  instructions: Item[];
  follow_up: Item;
  warning_signs: Item[];
  patient_message: string;
};

export type Patient = { name: string; birth_date: string; document: string };
export type Prescriber = { name: string; specialty: string; license: string };
