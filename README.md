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
[![Qwen](https://img.shields.io/badge/Qwen-615CED?style=flat-square)](https://www.alibabacloud.com/help/en/model-studio/)
[![Clerk](https://img.shields.io/badge/Clerk-6C47FF?style=flat-square&logo=clerk&logoColor=white)](https://clerk.com)
[![Vercel](https://img.shields.io/badge/Vercel-000000?style=flat-square&logo=vercel&logoColor=white)](https://vercel.com)

</div>

<div align="center">
  <img src="img/demo.webp" width="880" alt="A full visit: recording, shorthand notes, review, email and the resulting PDF" />
  <br/>
  <sub>Recorded in the app with a made-up patient. The visit and the waiting are sped up.</sub>
</div>

## What it does

**Listens.** Record the visit in the browser or upload an audio file. ClinScribe transcribes it and
pulls out what the patient mentioned: symptoms, allergies, current medicines, worries.

**Reads shorthand.** The doctor types the diagnosis and treatment the way they would on paper, while the
visit is still being recorded:

```
mechanical low back pain
acetaminophen 500 q8h x5d
rest, local heat
lumbar x-ray, back in 5 days
```

One button then stops the recording, waits for the transcript and writes the prescription. Three letters of
a medicine and `Tab` complete its name, and treatments prescribed before are one click away. Visits and notes
can be in Spanish or English. The prescription is always in English.

<div align="center">
  <img src="img/capture.png" width="880" alt="Patient, recording and quick notes on one screen" />
</div>

**Checks itself.** Anything that doesn't match the recording or the notes, such as a different dose or a drug
the doctor said to avoid, is highlighted. The prescription can't leave the app until the doctor settles it.
Every field can be edited.

<div align="center">
  <img src="img/review.png" width="880" alt="What the patient reported, next to the editable prescription" />
</div>

**Sends it.** Download the PDF or email it. The email explains the diagnosis, each medicine and the next steps in
plain language, with the PDF attached.

**Can be verified.** Every prescription is valid for 7 days unless the doctor changes it, and carries a signed QR
code. Scanning it shows if it is authentic, if it is still valid and which medicines it was issued with, so a dose
changed on paper is easy to spot.

<div align="center">
  <a href="public/landing/example-prescription.pdf"><img src="img/prescription.png" width="620" alt="Prescription PDF with the QR code" /></a>
  <br/>
  <sub><a href="public/landing/example-prescription.pdf">Open the example PDF</a></sub>
</div>

## Run it

You need Node.js 20+, Python 3.10+, a [Clerk](https://clerk.com) application with a plan called
`premium_subscription`, and a key from
[Alibaba Model Studio](https://modelstudio.console.alibabacloud.com/ap-southeast-1/model/settings/api-key) (Qwen)
or [OpenAI](https://platform.openai.com/api-keys).

```bash
git clone https://github.com/carlosegana/ClinScribe-AI.git
cd ClinScribe-AI
npm run setup        # installs everything and creates .env.local
npm run dev          # http://localhost:3000
```

Fill in `.env.local` before starting.

| Needed | |
|:--|:--|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Clerk API keys |
| `CLERK_JWKS_URL` | `https://<your-clerk-domain>/.well-known/jwks.json` |
| `DASHSCOPE_API_KEY`, `QWEN_API_HOST` | Qwen transcribes, telling speakers apart, and writes the prescription |
| `OPENAI_API_KEY` | Does both jobs instead when there is no Qwen key |

| To send email | |
|:--|:--|
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` | Outgoing mail. With Gmail, use an [app password](https://myaccount.google.com/apppasswords) |
| `MAIL_FROM` | Sender address. Defaults to `SMTP_USER` |

| Optional | |
|:--|:--|
| `PUBLIC_URL` | Where the QR codes point to. On Vercel it defaults to the production domain |
| `PRESCRIPTION_SECRET` | Signs the QR codes. Defaults to `CLERK_SECRET_KEY`. Changing it invalidates the codes already issued |
| `TRANSCRIBE_PROVIDER`, `STRUCTURE_PROVIDER` | `qwen` or `openai`, to force one for the transcript or for the prescription |
| `QWEN_ASR_MODEL`, `QWEN_MODEL` | Default to `qwen-audio-3.1-asr-flash` and `qwen-flash` |
| `TRANSCRIBE_MODEL`, `OPENAI_MODEL` | Default to `gpt-transcribe` and `gpt-6-luna` |
| `REQUIRED_PLAN` | Clerk plan the API asks for. Defaults to `premium_subscription` |

```bash
npm test             # API, dosage checks, signatures and email
npm run lint
```

**Deploy.** Import the repository in Vercel and add the same variables. A code printed while `PUBLIC_URL` is
`localhost` only opens on that computer.

**Make it yours.** The clinic name, address and phone in `clinscribe/clinic.py` are fictitious, and every PDF and
email says so until you replace them. `clinscribe/drugs.txt` holds the medicines that Qwen listens for and the
notes suggest, one per line with its Spanish and English names.

## How it works

```mermaid
flowchart LR
    A["Audio"] -->|"/api/transcribe"| B["Transcript"]
    N["Quick notes"] --> C
    B -->|"/api/consultation"| C["Structured draft<br/>+ source quotes"]
    C --> D["Dose, name and<br/>negation checks"]
    D --> E["Doctor reviews"]
    E -->|"/api/prescription"| F["Signed PDF"]
    E -->|"/api/send"| G["Email + PDF"]
    F -->|"QR code"| H["/verify"]
```

- `pages/`, `components/` and `lib/` hold the Next.js app. `clinscribe/` is the FastAPI app, and the files in
  `api/` expose it as Vercel functions.
- Long recordings are split into four-minute files, and large uploads into two-minute pieces, to stay
  under Vercel's 4.5 MB and Qwen's five-minute limits.
- For each medicine the model must quote the words it came from. `clinscribe/checks.py` then compares
  numbers, units, drug name and negations against that quote in plain Python, across both languages.
- The QR code carries the signed data itself, after the `#` of the link, so nothing is stored and browsers
  don't include it in the page request.
- Every endpoint except the public `/api/verify` checks the Clerk session and the plan. Transcribing, writing,
  downloading and sending are also rate limited per user.
- There is no database. The doctor's details and frequent treatments stay in their browser.

## Limits

- Qwen labels speakers, but not which one is the doctor, and the numbers start over in each piece of a
  long recording. The model infers the rest from context. With OpenAI there are no labels.
- The checks catch changed quantities and missing sources, not a wrong clinical decision or something
  the model left out. The doctor's review is part of the process.
- The QR code proves that the prescription came from this app and was not altered. It doesn't prove who the
  prescriber is, can't be revoked and doesn't show if it was already filled.
- The PDF has a line for a handwritten signature. It is not a certified electronic prescription.
- Rate limits are kept in memory, per server instance.

> Audio, transcripts and notes are sent to Qwen or OpenAI, and prescriptions travel by regular email. This is a
> demo, **not a HIPAA-compliant or certified medical service**. Do not use it with real patient data.

---

<div align="center">
<sub>Built by <a href="https://github.com/carlosegana">Carlos Egana</a>. The doctors and patients on the landing page were made with AI.</sub>
</div>
