const topics = [
  {
    subject: "Biology · cells",
    title: "Why do cells need mitochondria?",
    detail: "A quick way to picture the cell’s energy cycle.",
    art: "mitochondria",
    size: "tall",
    mark: "ATP",
  },
  {
    subject: "Maths · algebra",
    title: "Make sense of quadratic equations",
    detail: "What does the curve tell us about the roots?",
    art: "quadratic",
    size: "short",
    mark: "x²",
  },
  {
    subject: "Physics · motion",
    title: "Speed, velocity, and acceleration",
    detail: "Three ideas that sound alike, but describe different things.",
    art: "motion",
    size: "short",
    mark: "→",
  },
  {
    subject: "Chemistry · reactions",
    title: "Balance an equation, step by step",
    detail: "Keep the atoms on both sides in harmony.",
    art: "chemistry",
    size: "tall",
    mark: "H₂O",
  },
];

function ArrowIcon() {
  return (
    <svg
      aria-hidden="true"
      className="arrow-icon"
      fill="none"
      viewBox="0 0 20 20"
    >
      <path
        d="M4.25 10h11.5m-4.5-4.5 4.5 4.5-4.5 4.5"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.7"
      />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg
      aria-hidden="true"
      className="search-icon"
      fill="none"
      viewBox="0 0 24 24"
    >
      <circle cx="10.8" cy="10.8" r="6.8" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="m16 16 4 4"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="1.8"
      />
    </svg>
  );
}

export default function Home() {
  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <header className="site-header">
        <a aria-label="Blade Orion Jam AI home" className="brand" href="#top">
          <span aria-hidden="true" className="brand-mark">
            <span />
            <span />
            <span />
          </span>
          <span className="brand-name">
            blade orion <span>jam ai</span>
          </span>
        </a>
        <nav aria-label="Main navigation" className="main-nav">
          <a href="#topics">Explore topics</a>
          <a href="#about">About the pilot</a>
        </nav>
      </header>

      <main id="main-content">
        <section aria-labelledby="hero-title" className="hero page-width" id="top">
          <div className="hero-copy">
            <p className="eyebrow">
              <span aria-hidden="true" className="status-dot" />
              An early pilot for curious minds
            </p>
            <h1 id="hero-title">Bring one doubt. Leave with a clearer topic.</h1>
            <p className="hero-description">
              A calmer place to explore a tricky study topic, one question at a
              time. Made for students learning together.
            </p>
            <div aria-label="Pilot previews" className="hero-actions">
              <a className="button button-primary" href="#pilot-note">
                Create a Jam <ArrowIcon />
              </a>
              <a className="button button-secondary" href="#pilot-note">
                Join with a code <ArrowIcon />
              </a>
            </div>
            <p className="action-note" id="pilot-note">
              These are previews only — creating rooms and joining with a code
              aren’t available yet.
            </p>
          </div>
          <div aria-hidden="true" className="hero-art">
            <span className="orbit orbit-one" />
            <span className="orbit orbit-two" />
            <span className="orbit orbit-three" />
            <span className="hero-spark spark-one">✳</span>
            <span className="hero-spark spark-two">✦</span>
            <span className="hero-note">
              <span>one topic</span>
              <strong>at a time</strong>
            </span>
            <span className="hero-center">?</span>
          </div>
        </section>

        <section aria-label="Topic search preview" className="search-section page-width">
          <label className="search-bar">
            <SearchIcon />
            <span className="visually-hidden">Search study topics (preview)</span>
            <input
              aria-describedby="search-note"
              placeholder="Explore a topic you’re curious about"
              readOnly
              type="search"
            />
            <span aria-hidden="true" className="search-tag">
              Preview
            </span>
          </label>
          <p className="search-note" id="search-note">
            Topic browsing is a preview and isn’t connected to live search.
          </p>
        </section>

        <section aria-labelledby="topics-title" className="topics-section page-width" id="topics">
          <div className="section-heading">
            <div>
              <p className="eyebrow">A few places to begin</p>
              <h2 id="topics-title">Small questions, big “aha” moments.</h2>
            </div>
            <span className="sample-label">Sample topics</span>
          </div>
          <div className="topic-grid">
            {topics.map((topic) => (
              <article className={`topic-card ${topic.size}`} key={topic.title}>
                <div
                  aria-hidden="true"
                  className={`topic-art art-${topic.art}`}
                >
                  <span className="topic-art-mark">{topic.mark}</span>
                  <span className="topic-art-orbit" />
                </div>
                <div className="topic-copy">
                  <p className="topic-subject">{topic.subject}</p>
                  <h3>{topic.title}</h3>
                  <p className="topic-detail">{topic.detail}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="weak-topics-title" className="weak-section page-width">
          <div aria-hidden="true" className="weak-icon">
            <span>✦</span>
          </div>
          <div className="weak-copy">
            <p className="eyebrow">A gentle reminder for later</p>
            <h2 id="weak-topics-title">Keep the tricky bits in view.</h2>
            <p>
              A preview of how a personal review list could look. There’s no
              tracking or saved study history in this pilot yet.
            </p>
            <div aria-label="Example topics only" className="topic-chips">
              <span>Balancing equations</span>
              <span>Cell division</span>
              <span>Graphing curves</span>
            </div>
          </div>
          <span className="example-stamp">Example only</span>
        </section>

        <section aria-labelledby="about-title" className="about-section page-width" id="about">
          <p className="eyebrow">Built around one good question</p>
          <h2 id="about-title">Study rooms, without the noise.</h2>
          <p>
            Blade Orion Jam AI is exploring focused, low-bandwidth study rooms
            where students can work through one topic together. This early pilot
            is a starting point — not a live study service.
          </p>
        </section>
      </main>

      <footer className="site-footer page-width">
        <a aria-label="Blade Orion Jam AI home" className="brand footer-brand" href="#top">
          <span aria-hidden="true" className="brand-mark">
            <span />
            <span />
            <span />
          </span>
          <span className="brand-name">
            blade orion <span>jam ai</span>
          </span>
        </a>
        <p>Early pilot · Learning starts with a question.</p>
      </footer>
    </>
  );
}
