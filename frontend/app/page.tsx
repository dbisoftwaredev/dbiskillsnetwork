import { BRAND_NAME, BRAND_NAME_UPPERCASE } from '../lib/brand';
import { HowItWorks } from '../components/home/how-it-works';
import { Hero3d } from '../components/home/hero3d';
import { CountUp } from '../components/home/live';
import { PointerFx } from '../components/home/pointer';
import { ReadinessExplorer } from '../components/home/readiness';

// Photos are Unsplash stand-ins (public/images/people/CREDITS.md); roles and statuses on them are
// illustrative personas, never real members or results.
const img = (name: string) => `/images/people/${name}.webp`;

const SCENES = 7;

const HEADLINE = "Where Africa discovers skills, talent and opportunities.";
const HEADLINE_WORDS = ['skills', 'talent', 'opportunities'] as const;

const TRACKS = [
  { photo: 't-software', title: 'Software engineering', body: 'Frontend, backend and mobile: build the apps and services Africa runs on.' },
  { photo: 't-design', title: 'UI/UX & product design', body: 'Research, interfaces and prototypes people actually enjoy using.' },
  { photo: 't-data', title: 'Data & AI', body: 'Analytics, machine learning and applied AI for real African problems.' },
  { photo: 't-cloud', title: 'Cloud & cybersecurity', body: 'Run, scale and protect the systems behind every digital service.' },
  { photo: 't-network', title: 'Networks & telecom', body: 'IP networking, NOC, fibre and 5G: the backbone of a connected continent.' },
  { photo: 't-content', title: 'Digital content & media', body: 'Video, audio, design and storytelling for a mobile-first audience.' },
];

const ORG_COPY = 'Employers and operators search verified capability, build shortlists and run assessments. Governments, donors and training partners get privacy-safe workforce insight and sponsored cohorts.';

const Arrow = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

const Tick = ({ size = 12 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12l5 5L20 7" />
  </svg>
);

/** Scene marker: position in the running order plus the scene's name, like a slate between shots. */
function Slate({ scene, children }: { scene: number; children: string }) {
  return (
    <p className="slate" data-reveal>
      <span className="slate-no" aria-hidden="true">{String(scene).padStart(2, '0')}/{String(SCENES).padStart(2, '0')}</span>
      {children}
    </p>
  );
}

function Head({ id, scene, kicker, title, sub, wide }: { id: string; scene: number; kicker: string; title: string; sub?: string; wide?: boolean }) {
  return (
    <div className={wide ? 'hd hd-wide' : 'hd'}>
      <Slate scene={scene}>{kicker}</Slate>
      <h2 id={id} aria-label={title}>
        {title.split(' ').map((w, i) => <span key={i} className="w" aria-hidden="true" style={{ ['--w' as string]: i }}>{w} </span>)}
      </h2>
      {sub ? <p className="sub" data-reveal>{sub}</p> : null}
    </div>
  );
}

export default function Home() {
  return (
    <div className="lx">
      <a className="skip" href="#main">Skip to content</a>
      <div className="progress" aria-hidden="true" />
      <PointerFx />

      <header className="nav">
        <div className="wrap nav-in">
          <a className="brand" href="/" aria-label={`${BRAND_NAME} home`}>
            <img src="/images/dbi-logo.png" alt="" width={28} height={28} />
            <span>{BRAND_NAME_UPPERCASE}</span>
          </a>
          <nav className="nav-links" aria-label="Sections">
            <a href="#journey">How it works</a>
            <a href="#readiness">Career readiness</a>
            <a href="#pathways">Pathways</a>
            <a href="#organizations">For organizations</a>
          </nav>
          <div className="nav-cta">
            <a className="nav-signin" href="/auth/login">Sign in</a>
            <a className="btn btn-dark btn-sm" href="/auth/signup">Join free</a>
          </div>
        </div>
      </header>

      <main id="main">
        <section className="hero" aria-labelledby="headline">
          <div className="hero-void" aria-hidden="true">
            <i className="hero-grain" />
          </div>
          <Hero3d />
          <i className="bar bar-t" aria-hidden="true" />
          <i className="bar bar-b" aria-hidden="true" />
          <div className="wrap hero-copy">
            <h1 id="headline" aria-label={HEADLINE}>
              <span className="hero-prefix film-in" aria-hidden="true" style={{ ['--d' as string]: '500ms' }}>Where Africa discovers</span>
              <span className="hero-word-rotator film-in" aria-hidden="true" style={{ ['--d' as string]: '900ms' }}>
                {HEADLINE_WORDS.map((word) => <span key={word}>{word}</span>)}
              </span>
            </h1>
            <p className="lead film-in" style={{ ['--d' as string]: '1200ms' }}>Prove your digital skills once. See exactly what to learn next. Get found by employers who hire on evidence.</p>
            <div className="actions film-in" style={{ ['--d' as string]: '1440ms' }}>
              <a className="btn btn-dark" href="/auth/signup" data-magnet>Check your readiness</a>
              <a className="btn btn-line" href="#journey" data-magnet>See how it works</a>
            </div>
          </div>
        </section>

        <section id="platform" className="sec" aria-labelledby="platform-heading">
          <div className="wrap">
            <Head id="platform-heading" scene={2} wide kicker="One place" title="Everything you need to grow a career in tech."
              sub="Verify your skills, follow a clear path and meet employers who hire on evidence." />
            <div className="bento">
              <figure className="tile tile-photo" data-pop>
                <img src={img('community-together')} alt="A group of young people laughing together outdoors" width={1600} height={900} loading="lazy" decoding="async" />
                <figcaption className="chip"><span className="chip-tick"><Tick /></span><span><strong>Customer support</strong><br /><span className="muted">DBI verified · example</span></span></figcaption>
              </figure>
              <div className="bento-grid">
                <div className="tile" data-pop data-tilt>
                  <p className="tile-label">Career readiness</p>
                  <div className="ring-row">
                    <svg width="88" height="88" viewBox="0 0 88 88" role="img" aria-label="58 percent ready">
                      <circle cx="44" cy="44" r="38" fill="none" stroke="#e8f1fb" strokeWidth="8" />
                      <circle className="ring" cx="44" cy="44" r="38" fill="none" stroke="#1239db" strokeWidth="8" strokeLinecap="round" strokeDasharray="138.5 238.8" transform="rotate(-90 44 44)" />
                    </svg>
                    <div><p className="big"><CountUp to={58} suffix="%" /></p><p className="muted">Cloud Support · example</p></div>
                  </div>
                  <p className="tile-foot">3 gaps left · next: Linux lab</p>
                </div>
                <div className="tile" data-pop data-tilt>
                  <p className="tile-label">Six pathways</p>
                  <ul className="tags">{['Software', 'Data', 'Cloud', 'Networks', 'Design', 'Content'].map((t, i) => <li key={t} style={{ ['--i' as string]: i }}>{t}</li>)}</ul>
                </div>
                <div className="tile" data-pop data-tilt>
                  <p className="tile-label">A match for you</p>
                  <div className="job">
                    <p className="job-title">Junior Network Technician</p>
                    <p className="muted">Lagos · Full-time · example</p>
                    <p className="job-match">Matches 4 of 5 required skills</p>
                  </div>
                  <p className="tile-foot">Applying is always free</p>
                </div>
                <div className="tile tile-dark" data-pop data-tilt>
                  <p className="tile-label">Your data, your call</p>
                  <div className="toggles" aria-hidden="true">
                    <p><span>Show verified skills</span><i className="on" /></p>
                    <p><span>Show contact details</span><i className="flip" /></p>
                  </div>
                  <p className="tile-foot">Employers only see what you choose to share.</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="journey" className="sec sec-navy" aria-labelledby="journey-heading">
          <Hero3d view="side" />
          <div className="wrap">
            <Head id="journey-heading" scene={3} wide kicker="How it works" title="From first step to first job."
              sub="One connected cycle that takes talent to real opportunity." />
            <HowItWorks />
          </div>
        </section>

        <section id="readiness" className="sec" aria-labelledby="readiness-heading">
          <div className="wrap">
            <Head id="readiness-heading" scene={4} wide kicker="Career Readiness Explorer" title="Pick a dream role. See how ready you are."
              sub="No account needed. Choose a role and see your next step." />
            <div data-reveal><ReadinessExplorer /></div>
          </div>
        </section>

        <section id="pathways" className="sec sec-reel" aria-labelledby="pathways-heading">
          <div className="wrap">
            <Head id="pathways-heading" scene={5} wide kicker="Digital skills" title="The skills powering Africa’s digital future."
              sub="Six pathways, each validated with the employers who hire for it." />
            <div className="cards">
              {TRACKS.map((t, i) => (
                <article key={t.title} className="card" data-pop data-tilt style={{ ['--i' as string]: i % 3 }}>
                  <div className="card-photo"><img src={img(t.photo)} alt="" width={1200} height={1500} loading="lazy" decoding="async" /></div>
                  <span className="card-no" aria-hidden="true">Shot {String(i + 1).padStart(2, '0')}</span>
                  <div className="card-copy">
                    <h3>{t.title}</h3>
                    <p>{t.body}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="organizations" className="sec sec-org" aria-labelledby="org-heading">
          <div className="org-plate" aria-hidden="true">
            <img src={img('g-learning')} alt="" width={2000} height={1333} loading="lazy" decoding="async" />
          </div>
          <div className="wrap">
            <div className="org" data-grow>
              <div className="org-copy">
                <Slate scene={6}>For organizations</Slate>
                <h2 id="org-heading">Hire on evidence, not the CV.</h2>
                <p className="scrub" aria-label={ORG_COPY}>{ORG_COPY.split(' ').map((w, i) => <span key={i} aria-hidden="true" style={{ ['--w' as string]: i }}>{w} </span>)}</p>
                <a className="btn btn-dark" href="/auth/signup" data-magnet>Set up your workspace <Arrow /></a>
              </div>
              <ul className="org-points">
                <li data-reveal><strong>Verified skills, not claims</strong><span>See which skills were checked by DBI experts and which are self-declared.</span></li>
                <li data-reveal><strong>Consent first</strong><span>Talent contact details stay private until they agree to share them.</span></li>
                <li data-reveal><strong>One workspace</strong><span>Invite your team, post roles and track the people you develop.</span></li>
              </ul>
            </div>
          </div>
        </section>

        <section className="close" aria-labelledby="cta-heading">
          <Hero3d />
          <div className="wrap close-in">
            <div className="close-faces" aria-hidden="true">
              {['y-ada', 'y-david', 'y-amaka', 'y-kwame', 'y-nia'].map((f, i) => <img key={f} src={img(f)} alt="" width={56} height={56} loading="lazy" decoding="async" style={{ ['--i' as string]: i }} />)}
            </div>
            <Slate scene={7}>Join the network</Slate>
            <h2 id="cta-heading" data-reveal><span>Your skills. </span><span>Your reputation. </span><span>Your next opportunity.</span></h2>
            <p className="lead" data-reveal>Join free. Start with a readiness check, then build your profile and your path.</p>
            <div className="actions" data-reveal>
              <a className="btn btn-dark" href="/auth/signup" data-magnet>Join the network</a>
              <a className="btn btn-line" href="/auth/login">Sign in</a>
            </div>
          </div>
        </section>
      </main>

      <footer className="ft">
        <div className="wrap ft-in">
          <a className="brand" href="/" aria-label={`${BRAND_NAME} home`}>
            <img src="/images/dbi-logo.png" alt="" width={24} height={24} />
            <span>{BRAND_NAME_UPPERCASE}</span>
          </a>
          <nav aria-label="Footer">
            <a href="/legal/privacy">Privacy</a>
            <a href="/legal/terms">Terms</a>
            <a href="/auth/signup">For organizations</a>
          </nav>
          <p className="ft-note">Digital Bridge Institute · {BRAND_NAME}</p>
        </div>
      </footer>
    </div>
  );
}
