<div align="center">

<img src="img/Logo.jpeg" width="440" alt="ClinScribe AI. Streams documentation. Restores care." />

### The visit is over. The paperwork isn't.

Doctors finish a consultation and then sit down to write it all again. ClinScribe listens to the
visit, reads the doctor's shorthand, and hands back a clean prescription to review, print or email.

<br/>

[![Next.js](https://img.shields.io/badge/Next.js_16-000000?style=flat-square&logo=next.js&logoColor=white)](https://nextjs.org)
[![React](https://img.shields.io/badge/React_19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![OpenAI](https://img.shields.io/badge/OpenAI-412991?style=flat-square&logo=openai&logoColor=white)](https://platform.openai.com)
[![Clerk](https://img.shields.io/badge/Clerk-6C47FF?style=flat-square&logo=clerk&logoColor=white)](https://clerk.com)
[![Vercel](https://img.shields.io/badge/Vercel-000000?style=flat-square&logo=vercel&logoColor=white)](https://vercel.com)

</div>

---

<div align="center">
  <img src="img/landing.jpg" width="880" alt="ClinScribe landing page" />
</div>

## What it does

**Listens.** Record the visit in the browser or upload an audio file. ClinScribe transcribes it and
pulls out what the patient mentioned: symptoms, allergies, current medicines, worries.

**Reads shorthand.** The doctor types the diagnosis and treatment the way they would on paper:

```
mechanical low back pain
ibuprofen 400 q8h x5d
lumbar x-ray, follow up in 5 days
```

Visits and notes can be in Spanish or English. The prescription is always in English. Three letters of a medicine and `Tab` complete it, with the names in
`clinscribe/drugs.txt`. Treatments already prescribed are one click away. They are learned from
what was sent or downloaded, on this device only. The notes can be written while the
visit is being recorded: one button stops the recording, waits for the transcript and writes the prescription.

<div align="center">
  <img src="img/capture.png" width="880" alt="Patient, recording and quick notes on one screen" />
</div>

**Writes the prescription.** Every field can be edited. Anything that doesn't match the recording or
the notes, such as a different dose or a drug the doctor said to avoid, is highlighted and has to be
confirmed before the prescription can leave the app.

<div align="center">
  <img src="img/review.png" width="880" alt="What the patient reported, next to the editable prescription" />
</div>

**Sends it.** Download the PDF or email it. The patient gets the diagnosis, each medicine and the next steps
laid out in plain language, with the PDF attached.

**Can be verified.** Every prescription is valid for 7 days unless the doctor changes it, and carries a signed QR
code. Scanning it shows if it is authentic, if it is still valid and which medicines it was issued with, so a dose
changed on paper is easy to spot. Nothing is stored: the signed data travels inside the code.

<div align="center">
  <img src="img/prescription.png" width="620" alt="Prescription PDF with the QR code" />
</div>

## Run it

You need Node.js 20+, Python 3.10+, an [Alibaba Model Studio key](https://modelstudio.console.alibabacloud.com/ap-southeast-1/model/settings/api-key) (Qwen) or an [OpenAI API key](https://platform.openai.com/api-keys), and a
[Clerk](https://clerk.com) application with a plan called `premium_subscription`.

```bash
git clone https://github.com/carlosegana/ClinScribe-AI.git
cd ClinScribe-AI
npm run setup        # installs everything and creates .env.local
npm run dev          # http://localhost:3000
```

Fill in `.env.local` before starting:

| Variable | |
|:--|:--|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Clerk API keys |
| `CLERK_JWKS_URL` | `https://<your-clerk-domain>/.well-known/jwks.json` |
| `OPENAI_API_KEY` | OpenAI key. Only needed if you don't use Qwen |
| `DASHSCOPE_API_KEY`, `QWEN_API_HOST` | Qwen transcribes (telling speakers apart) and writes the prescription. Without them, OpenAI does both |
| `TRANSCRIBE_PROVIDER`, `STRUCTURE_PROVIDER` | `qwen` or `openai`, to force one for transcription or for the prescription |
| `QWEN_MODEL` | Model that writes the prescription. Defaults to `qwen-flash` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` | Outgoing mail. Only needed to email prescriptions |
| `MAIL_FROM` | Sender address. Defaults to `SMTP_USER` |
| `PUBLIC_URL` | Where the QR codes point to. On Vercel it defaults to the production domain |
| `PRESCRIPTION_SECRET` | Signs the QR codes. Defaults to `CLERK_SECRET_KEY`. Changing it invalidates the codes already issued |
| `OPENAI_MODEL`, `TRANSCRIBE_MODEL` | Default to `gpt-6-luna` and `gpt-transcribe` |
| `REQUIRED_PLAN` | Clerk plan the API asks for. Defaults to `premium_subscription` |

To deploy, import the repository in Vercel and add the same variables.

```bash
npm test             # API and dosage checks
npm run lint
```

## How it works

```mermaid
flowchart LR
    A["Audio"] -->|"/api/transcribe"| B["Transcript"]
    N["Quick notes"] --> C
    B -->|"/api/consultation"| C["Structured draft<br/>+ source quotes"]
    C --> D["Dose and negation<br/>checks"]
    D --> E["Doctor reviews"]
    E -->|"/api/prescription"| F["PDF"]
    E -->|"/api/send"| G["Email"]
    F -->|"QR code, /verify"| H["Pharmacy"]
```

- `pages/` and `components/` hold the Next.js app. `lib/` has the recorder, audio splitting and API client.
- `clinscribe/` is the FastAPI app. The files in `api/` expose it as Vercel functions.
- Long recordings are split into four-minute files, and large uploads into two-minute pieces, to stay
  under Vercel's 4.5 MB and Qwen's five-minute limits.
- `clinscribe/drugs.txt` lists the drug names Qwen should listen for. Edit it to match your practice.
- For each medicine the model must quote the words it came from. `clinscribe/checks.py` then compares
  numbers, units, drug name and negations against that quote in plain Python.
- The API checks the Clerk session and the plan on every request.

## Limits

- Qwen labels speakers, but not which one is the doctor, and the numbers start over in each piece of a
  long recording. The model infers the rest from context. With OpenAI there are no labels.
- The checks catch changed quantities and missing sources, not a wrong clinical decision or something
  the model left out. The doctor's review is part of the process.
- Rate limits are kept in memory, per server instance.
- The QR code proves that the prescription came from this app and was not altered. It doesn't prove who the
  prescriber is, can't be revoked and doesn't show if it was already filled.
- The PDF has a line for a handwritten signature. It is not a certified electronic prescription.
- The clinic name, address and phone in `clinscribe/clinic.py` are fictitious. Replace them with your own.

> Audio, transcripts and notes are sent to Qwen or OpenAI, and prescriptions travel by regular email. This is a demo, **not a
> HIPAA-compliant or certified medical service**. Do not use it with real patient data.

---

<div align="center">
<sub>Built by <a href="https://github.com/carlosegana">Carlos Egana</a></sub>
</div>
