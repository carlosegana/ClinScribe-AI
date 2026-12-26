import Link from 'next/link';
import Head from 'next/head';
import { SignedIn, SignedOut, SignInButton, UserButton } from '@clerk/nextjs';
import Demo from '@/components/landing/Demo';
import Film from '@/components/landing/Film';
import Shorthand from '@/components/landing/Shorthand';
import Logo from '@/components/Logo';

const TITLE = 'ClinScribe AI: from the conversation to the prescription';
const DESCRIPTION =
  'Record the visit, jot down the treatment, and send your patient a clean prescription as a PDF. You review everything before it goes out.';

const LIMITS = [
  {
    title: 'It doesn’t decide',
    text: 'The diagnosis and the treatment are yours. What nobody said or typed is left blank, and nothing goes out until you approve it.',
  },
  {
    title: 'It doesn’t keep the visit',
    text: 'ClinScribe stores no recordings, notes or prescriptions. An outside AI service, Qwen or OpenAI, processes them under its own terms.',
  },
  {
    title: 'It isn’t for real patients yet',
    text: 'This is a demo. It is not a certified medical service and it is not HIPAA-compliant, so use invented names and visits.',
  },
];

function Start({ className = '' }: { className?: string }) {
  const style = `btn btn-primary btn-lg ${className}`;
  return (
    <>
      <SignedOut>
        <SignInButton mode="modal" forceRedirectUrl="/product">
          <button type="button" className={style}>Start a consultation</button>
        </SignInButton>
      </SignedOut>
      <SignedIn>
        <Link href="/product" className={style}>Start a consultation</Link>
      </SignedIn>
    </>
  );
}

export default function Home() {
  return (
    <div className="cs-app landing">
      <Head>
        <title>{TITLE}</title>
        <meta name="description" content={DESCRIPTION} />
        <meta name="theme-color" content="#F2F9FB" />
        <meta property="og:title" content={TITLE} />
        <meta property="og:description" content={DESCRIPTION} />
        <meta property="og:type" content="website" />
      </Head>

      <header className="landing-nav">
        <div className="wrap flex items-center justify-between h-[72px]">
          <Link href="/"><Logo /></Link>
          <nav className="hidden md:flex gap-8" aria-label="Sections">
            <a href="#prescription">The prescription</a>
            <a href="#checks">Dose checks</a>
            <a href="#patient">For the patient</a>
          </nav>
          <SignedOut>
            <SignInButton mode="modal" forceRedirectUrl="/product">
              <button type="button" className="btn">Sign in</button>
            </SignInButton>
          </SignedOut>
          <SignedIn><UserButton /></SignedIn>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="wrap hero-copy">
            <h1>You talk.<br />It writes the prescription.</h1>
            <div>
              <p className="lede">
                ClinScribe listens to the visit, reads your shorthand and hands you a clean prescription to review and send.
              </p>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3 mt-6">
                <Start className="max-sm:w-full" />
                <a className="link" href="#prescription">See an example</a>
              </div>
            </div>
          </div>
          <div className="hero-stage">
            <div className="wrap"><Demo /></div>
          </div>
        </section>

        <section className="wrap section" aria-labelledby="visit-title">
          <h2 id="visit-title" className="max-w-[17ch]">Look at your patient, not at the keyboard.</h2>
          <div className="grid md:grid-cols-2 gap-10 lg:gap-14 mt-10 lg:mt-14">
            <figure>
              <Film name="visit-desk" className="film-visit" label="A doctor talks with her patient while ClinScribe records on a laptop" />
              <figcaption>
                <h3>At the desk</h3>
                ClinScribe records while you talk. Add a line of shorthand whenever it suits you.
              </figcaption>
            </figure>
            <figure>
              <Film name="visit-tablet" className="film-visit" label="A doctor taps ClinScribe on a tablet while his patient describes her back pain" />
              <figcaption>
                <h3>By the exam table</h3>
                The same screen fits a tablet, so the notes go where you go.
              </figcaption>
            </figure>
          </div>
          <p className="visit-note">Scenes made with AI. These are not real doctors or patients.</p>
        </section>

        <section id="prescription" className="wrap section !pt-0">
          <Shorthand />
        </section>

        <section id="checks" className="band">
          <div className="wrap section grid lg:grid-cols-[2fr_3fr] gap-10 lg:gap-16 items-center">
            <div>
              <h2>If the draft doesn’t match what was said, it waits for you.</h2>
              <p className="lede mt-6">
                Here the doctor typed “q8h” and the draft came back with every 6 hours. ClinScribe compares each dose,
                schedule, duration and drug name with your words, and holds the prescription until you settle it.
              </p>
              <p className="mt-5">
                It also catches a medicine the doctor said to avoid. It can’t tell whether the treatment is the right one.
              </p>
            </div>
            <Film name="dose-check" phone="dose-check-phone" className="film-check"
              label="The app highlights a schedule that doesn't match the notes. The doctor corrects it and confirms." />
          </div>
        </section>

        <section id="patient" className="wrap section">
          <h2 className="max-w-[18ch]">The patient knows what to do. The pharmacy knows it’s real.</h2>
          <div className="grid md:grid-cols-[7fr_4fr] gap-10 lg:gap-16 mt-12 items-start">
            <figure>
              <div className="letter" tabIndex={0} role="region" aria-label="Email the patient receives, scrollable">
                <picture>
                  <img src="/landing/email.webp" width={1280} height={3074} loading="lazy"
                    alt="Email to Maria Lopez with her diagnosis, when and for how long to take acetaminophen, what else to do, her next visit and when to get help" />
                </picture>
              </div>
              <figcaption>
                <h3>An email that explains the treatment</h3>
                What to take, when and for how long, what else to do and when to get help. The PDF comes attached. Scroll to read it.
              </figcaption>
            </figure>
            <figure>
              <div className="phone">
                <picture>
                  <img src="/landing/verify.webp" width={900} height={1846} loading="lazy"
                    alt="Phone showing a valid prescription with its number, dates, prescriber and medicine" />
                </picture>
              </div>
              <figcaption>
                <h3>A code that proves it’s authentic</h3>
                Scanning the QR code shows if the prescription is valid, expired or altered, and the medicines it was issued with. It lasts 7 days unless the doctor changes it.{' '}
                <Link className="link" href="/verify#example">Open the page</Link>
              </figcaption>
            </figure>
          </div>
        </section>
      </main>

      <footer className="closing">
        <div className="wrap">
          <h2>What it won’t do</h2>
          <dl className="grid md:grid-cols-3 gap-x-12 gap-y-8 mt-9">
            {LIMITS.map((limit) => (
              <div key={limit.title}>
                <dt>{limit.title}</dt>
                <dd>{limit.text}</dd>
              </div>
            ))}
          </dl>

          <div className="closing-start">
            <p>Try it with a made-up patient.</p>
            <Start className="max-sm:w-full" />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 text-sm">
            <Logo white />
            <p>
              Built by Carlos Egana. <a href="https://github.com/carlosegana/ClinScribe-AI">See the code on GitHub</a>
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
