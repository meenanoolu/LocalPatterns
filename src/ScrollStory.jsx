import { useEffect, useMemo, useRef, useState } from 'react';
import { summarize, localPatterns, redact } from './patterns';
import './scrollstory.css';

const FALLBACK = [
  { id: 1, type: 'finance', amount: 42, category: 'Coffee', note: 'Office' },
  { id: 2, type: 'finance', amount: 128, category: 'Groceries', note: 'Weekly' },
  { id: 3, type: 'finance', amount: 65, category: 'Uber', note: 'Airport' },
  { id: 4, type: 'finance', amount: 210, category: 'Dining', note: 'Dinner out' },
];

const SCENES = [
  { tag: 'Step 1 · Log', title: 'Log it. It never leaves.', body: 'Type a quick note. Every entry is stored in this browser. No account, no bank linking.', chip: 'Stored in this browser' },
  { tag: 'Step 2 · Extract', title: 'Your device does the thinking.', body: 'Gemini Nano, running inside Chrome, turns exact entries into coarse patterns. Nothing is uploaded.', chip: 'Gemini Nano · on device' },
  { tag: 'Step 3 · Review', title: 'You review. We redact.', body: 'Edit the summary yourself. Emails, numbers and amounts are stripped before anything is sent.', chip: 'Redacting locally' },
  { tag: 'Step 4 · Insight', title: 'Only the pattern leaves.', body: 'A tiny, cleaned summary reaches the cloud through Firebase AI Logic. Your log never does.', chip: 'Cloud · patterns only' },
];

// Section colour script: light → green → light → dark
const THEME = [
  { bg: [243, 242, 240], fg: [10, 10, 12], card: [255, 255, 255], cardFg: [10, 10, 12] },
  { bg: [23, 162, 101], fg: [255, 255, 255], card: [255, 255, 255], cardFg: [10, 10, 12] },
  { bg: [243, 242, 240], fg: [10, 10, 12], card: [255, 255, 255], cardFg: [10, 10, 12] },
  { bg: [5, 5, 8], fg: [255, 255, 255], card: [20, 22, 28], cardFg: [255, 255, 255] },
];

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
const SEAM = 0.035; // half-width of the cross-fade zone between scenes

function themeAt(p) {
  let t = THEME[0];
  for (let k = 1; k < 4; k++) {
    const w = clamp((p - k * 0.25 + SEAM) / (SEAM * 2));
    t = {
      bg: mix(t.bg, THEME[k].bg, w),
      fg: mix(t.fg, THEME[k].fg, w),
      card: mix(t.card, THEME[k].card, w),
      cardFg: mix(t.cardFg, THEME[k].cardFg, w),
    };
  }
  return t;
}

export default function ScrollStory({ entries }) {
  const root = useRef(null);
  const [scene, setScene] = useState(0);
  const [reduced, setReduced] = useState(false);

  const rows = useMemo(() => {
    const f = (entries || []).filter((x) => x.type === 'finance' && x.amount);
    return (f.length ? f : FALLBACK).slice(0, 4);
  }, [entries]);

  const stats = useMemo(() => {
    const src = (entries || []).some((x) => x.type === 'finance') ? entries : FALLBACK;
    const summary = summarize(src, 'finance');
    const pattern = localPatterns(summary);
    const safe = redact(pattern);
    return {
      classes: summary.classes.slice(0, 4),
      pattern,
      safe,
      raw: JSON.stringify(src).length,
      sent: new Blob([safe]).size,
    };
  }, [entries]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => setReduced(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  useEffect(() => {
    const el = root.current;
    if (!el || reduced) return undefined;
    let target = 0;
    let cur = 0;
    let raf = 0;
    let lastScene = 0;

    const measure = () => {
      const r = el.getBoundingClientRect();
      const span = Math.max(1, r.height - window.innerHeight);
      target = clamp(-r.top / span);
    };

    const paint = (p) => {
      const th = themeAt(p);
      const s = el.style;
      s.setProperty('--bg', rgb(th.bg));
      s.setProperty('--fg', rgb(th.fg));
      s.setProperty('--muted', rgb(mix(th.fg, th.bg, 0.4)));
      s.setProperty('--card', rgb(th.card));
      s.setProperty('--cardfg', rgb(th.cardFg));
      s.setProperty('--cardmuted', rgb(mix(th.cardFg, th.card, 0.55)));
      s.setProperty('--line', rgb(mix(th.cardFg, th.card, 0.9)));
      s.setProperty('--p', p.toFixed(4));
      for (let k = 0; k < 4; k++) {
        const b = k * 0.25;
        const tin = k === 0 ? 1 : clamp((p - b + SEAM) / (SEAM * 2));
        const tout = k === 3 ? 1 : clamp((b + 0.25 + SEAM - p) / (SEAM * 2));
        s.setProperty(`--o${k + 1}`, Math.min(tin, tout).toFixed(3));
        s.setProperty(`--y${k + 1}`, `${((1 - tin) * 28 - (1 - tout) * 28).toFixed(1)}px`);
        s.setProperty(`--t${k + 1}`, clamp((p - b) / 0.25).toFixed(4));
      }
      const idx = Math.min(3, Math.floor(p * 4 + 0.0001));
      if (idx !== lastScene) {
        lastScene = idx;
        setScene(idx);
      }
    };

    const tick = () => {
      cur += (target - cur) * 0.14;
      if (Math.abs(target - cur) < 0.0004) cur = target;
      paint(cur);
      raf = cur === target ? 0 : requestAnimationFrame(tick);
    };
    const kick = () => {
      measure();
      if (!raf) raf = requestAnimationFrame(tick);
    };

    measure();
    cur = target;
    paint(cur);
    window.addEventListener('scroll', kick, { passive: true });
    window.addEventListener('resize', kick);
    return () => {
      window.removeEventListener('scroll', kick);
      window.removeEventListener('resize', kick);
      cancelAnimationFrame(raf);
    };
  }, [reduced]);

  const jump = (k) => {
    const el = root.current;
    if (!el) return;
    const span = el.offsetHeight - window.innerHeight;
    const top = el.getBoundingClientRect().top + window.scrollY + span * (k * 0.25 + 0.125);
    window.scrollTo({ top, behavior: reduced ? 'auto' : 'smooth' });
  };

  const patternLines = stats.pattern.split('\n');

  return (
    <section className={`ss ${reduced ? 'ss-static' : ''}`} ref={root} aria-label="How LocalPatterns keeps your data private">
      <div className="ss-stage">
        <div className="ss-inner">
          {/* ---------- copy ---------- */}
          <div className="ss-copy">
            {SCENES.map((s, i) => (
              <div className="ss-text" key={s.title} style={{ '--k': i + 1 }} data-n={i + 1}>
                <span className="ss-tag">{s.tag}</span>
                <h2>{s.title}</h2>
                <p>{s.body}</p>
              </div>
            ))}
          </div>

          {/* ---------- device ---------- */}
          <div className="ss-device" aria-hidden="true">
            <div className="ss-bar">
              <span className="ss-dots"><i /><i /><i /></span>
              <b>LocalPatterns</b>
              <span className="ss-chip"><span className="ss-pulse" />{SCENES[scene].chip}</span>
            </div>

            <div className="ss-body">
              {/* 1 — log */}
              <div className="ss-panel" data-n="1">
                <div className="ss-label">Recent entries</div>
                {rows.map((r, i) => (
                  <div className="ss-row ss-in" style={{ '--i': i }} key={r.id}>
                    <span className="ss-ico">{(r.category || '?')[0]}</span>
                    <span className="ss-grow"><b>{r.category}</b><small>{r.note || 'Quick log'}</small></span>
                    <span className="ss-amt">${r.amount}</span>
                  </div>
                ))}
                <div className="ss-foot">
                  <span><Lock /> Saved in localStorage</span>
                  <span className="ss-ok">0 B sent</span>
                </div>
              </div>

              {/* 2 — extract */}
              <div className="ss-panel" data-n="2">
                <div className="ss-label">Raw entries · private</div>
                {rows.slice(0, 3).map((r, i) => (
                  <div className={`ss-row ss-mini ss-blur ${i === 2 ? 'ss-opt' : ''}`} key={r.id}>
                    <span className="ss-grow"><b>{r.category}</b></span>
                    <span className="ss-amt">${r.amount}</span>
                  </div>
                ))}
                <div className="ss-nano"><span className="ss-spark" />Gemini Nano reads this on your device</div>
                <div className="ss-label">Coarse patterns</div>
                {stats.classes.map((c, i) => (
                  <div className="ss-share" key={c.name} style={{ '--w': c.share, '--i': i }}>
                    <span>{c.name}</span>
                    <i><u /></i>
                    <em>{c.share}%</em>
                  </div>
                ))}
              </div>

              {/* 3 — redact */}
              <div className="ss-panel" data-n="3">
                <div className="ss-label">Pattern summary · editable</div>
                <pre className="ss-code">
                  {patternLines.map((line, i) => (
                    <span key={i} className="ss-line">
                      {line.split(/(\$?\d+(?:\.\d+)?)/).map((part, j) =>
                        /^\$?\d/.test(part) ? <span className="ss-num" key={j}>{part}</span> : part
                      )}
                      {'\n'}
                    </span>
                  ))}
                </pre>
                <div className="ss-label">Ready to send</div>
                <pre className="ss-code ss-safe">{stats.safe}</pre>
                <div className="ss-foot"><span><Lock /> Redaction runs in the browser</span></div>
              </div>

              {/* 4 — cloud */}
              <div className="ss-panel" data-n="4">
                <div className="ss-route">
                  <div className="ss-node"><Lock /><b>This device</b><small>full log stays</small></div>
                  <div className="ss-track">
                    <span className="ss-packet">{stats.sent} B</span>
                  </div>
                  <div className="ss-node ss-cloud"><Cloud /><b>Cloud</b><small>Gemini</small></div>
                </div>
                <div className="ss-meters">
                  <div><small>Stays local</small><b className="ss-count" style={{ '--max': stats.raw }} data-k="raw" /></div>
                  <div><small>Sent</small><b className="ss-count ss-sent" style={{ '--max': stats.sent }} data-k="sent" /></div>
                </div>
                <div className="ss-label">Comes back</div>
                <div className="ss-cards">
                  <span style={{ '--i': 0 }}>Headline</span>
                  <span style={{ '--i': 1 }}>3 insights</span>
                  <span style={{ '--i': 2 }}>2 questions</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="ss-progress" role="tablist" aria-label="Story steps">
          {SCENES.map((s, i) => (
            <button key={s.tag} className={i === scene ? 'on' : ''} onClick={() => jump(i)} aria-label={s.title} />
          ))}
        </div>
        <div className="ss-hint">Scroll</div>
      </div>
    </section>
  );
}

function Lock() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="11" width="16" height="10" rx="2.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

function Cloud() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 18a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 18 10a4 4 0 0 1-.5 8Z" />
    </svg>
  );
}
