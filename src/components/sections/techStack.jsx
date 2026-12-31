import React from 'react';

// Each item is used in a project or role shown on this page (see projects.mjs
// and the experience section); nothing is listed from coursework alone.
const groups = [
  { title: 'Web', note: 'Product & browser engineering', items: ['React', 'Next.js', 'Vite', 'WebGL', 'WebAssembly', 'Web Workers', 'IndexedDB'] },
  { title: 'Backend', note: 'APIs, services, persistence', items: ['FastAPI', 'SQLAlchemy', 'Alembic', 'REST APIs', 'Webhooks', 'Transactional outbox'] },
  { title: 'Native', note: 'Apple platforms, mobile & desktop', items: ['SwiftUI', 'SwiftData', 'AppKit', 'ScreenCaptureKit', 'Flutter', '.NET / WPF'] },
  { title: 'On-device ML & media', note: 'Speech, images, video & 3D', items: ['ONNX Runtime Web', 'Transformers.js', 'WebGPU', 'WebCodecs', 'FFmpeg', 'Three.js', 'Blender'] },
  { title: 'Data', note: 'Storage & analysis', items: ['PostgreSQL', 'SQL Server', 'SQLite', 'Supabase', 'pandas'] },
  { title: 'Infrastructure & tooling', note: 'Delivery, testing & integration', items: ['Git', 'Docker', 'GitHub Actions', 'GitLab', 'Cloudflare Workers', 'Vercel', 'pytest', 'Vitest', 'Playwright', 'Swift Testing', 'Boomi'] },
  { title: 'Languages', note: 'What the work above is written in', items: ['Python', 'TypeScript', 'JavaScript', 'Swift', 'C#', 'SQL', 'Dart'] },
];

/**
 * renders the curated engineering skill groups
 * :returns: skills section markup
 */
function TechStack() {
  return (
    <section className="page-section section-skills" id="skills" aria-labelledby="skills-title">
      <div className="section-inner">
        <div className="section-heading" data-reveal>
          <div><p className="eyebrow">Engineering toolkit</p><h2 id="skills-title">Skills</h2></div>
          <p>
            Everything here is used in the experience and projects above.
          </p>
        </div>
        <dl className="skills-grid spec-sheet">
          {groups.map(({ title, note, items }, index) => (
            <div className="skill-group" key={title} data-reveal style={{ '--reveal-delay': `${(index % 3) * 60}ms` }}>
              <dt>
                <span className="skill-group__index mono" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                <span className="skill-group__title">{title}</span>
                <span className="skill-group__note">{note}</span>
              </dt>
              <dd>
                <ul aria-label={`${title} skills`}>
                  {items.map((item) => <li key={item}>{item}</li>)}
                </ul>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

export default TechStack;
