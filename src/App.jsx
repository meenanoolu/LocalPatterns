import { useState, useEffect, useMemo } from 'react';
import { onDeviceModel, cloudModel, firebaseConfigured, appCheckMode } from './firebase';
import { summarize, localPatterns, redact } from './patterns';

const STORE_KEY = 'localpatterns-entries';

const daysAgo = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

const SAMPLES = [
  { id: 1, type: 'finance', date: daysAgo(1), amount: 42, category: 'Coffee', note: 'Office' },
  { id: 2, type: 'finance', date: daysAgo(2), amount: 128, category: 'Groceries', note: 'Weekly' },
  { id: 3, type: 'finance', date: daysAgo(3), amount: 65, category: 'Uber', note: 'Airport' },
  { id: 4, type: 'finance', date: daysAgo(4), amount: 210, category: 'Dining', note: 'Dinner out' },
  { id: 5, type: 'finance', date: daysAgo(6), amount: 18, category: 'Coffee', note: '' },
  { id: 6, type: 'finance', date: daysAgo(8), amount: 95, category: 'Groceries', note: '' },
  { id: 7, type: 'health', date: daysAgo(1), symptom: 'Headache', severity: 6, note: 'After long meeting' },
  { id: 8, type: 'health', date: daysAgo(2), symptom: 'Tired', severity: 4, note: 'Poor sleep' },
  { id: 9, type: 'health', date: daysAgo(3), symptom: 'Back pain', severity: 5, note: 'Desk work' },
  { id: 10, type: 'health', date: daysAgo(5), symptom: 'Headache', severity: 7, note: '' },
  { id: 11, type: 'health', date: daysAgo(7), symptom: 'Poor sleep', severity: 3, note: '' },
];

function loadEntries() {
  try {
    const saved = localStorage.getItem(STORE_KEY);
    if (saved) return JSON.parse(saved);
  } catch { /* corrupted storage: fall through to samples */ }
  localStorage.setItem(STORE_KEY, JSON.stringify(SAMPLES));
  return SAMPLES;
}

const SOURCE_LABEL = {
  on_device: 'On-device · Gemini Nano',
  in_cloud: 'Cloud · Gemini',
  rules: 'On-device · local rules (Nano unavailable)',
};

const buildCloudPrompt = (mode, patterns) =>
  `You are given anonymized, high-level ${mode} patterns. Using only these, give 3 practical, general insights ` +
  `as short bullets. Do not ask for more personal data and do not give medical diagnoses.\n\n${patterns}`;

export default function App() {
  const [mode, setMode] = useState('finance');
  const [entries, setEntries] = useState(loadEntries);
  const [form, setForm] = useState({ amount: '', category: '', note: '', symptom: '', severity: 5 });
  const [patterns, setPatterns] = useState('');
  const [patternsRun, setPatternsRun] = useState(null); // { source, ms }
  const [insight, setInsight] = useState('');
  const [insightRun, setInsightRun] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [nano, setNano] = useState('checking…');
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    (async () => {
      try {
        if (!window.LanguageModel) return setNano('not supported (Chrome 139+ desktop)');
        setNano(await window.LanguageModel.availability());
      } catch { setNano('unavailable'); }
    })();
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  const save = (list) => {
    setEntries(list);
    localStorage.setItem(STORE_KEY, JSON.stringify(list));
  };

  const switchMode = (m) => { setMode(m); setPatterns(''); setInsight(''); setPatternsRun(null); setInsightRun(null); setError(''); };
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const addEntry = (e) => {
    e.preventDefault();
    if (mode === 'finance' && !(Number(form.amount) > 0)) return;
    if (mode === 'health' && !form.symptom.trim()) return;
    const entry = {
      id: Date.now(), type: mode, date: daysAgo(0), note: form.note,
      ...(mode === 'finance'
        ? { amount: Number(form.amount), category: form.category.trim() || 'Other' }
        : { symptom: form.symptom.trim(), severity: Number(form.severity) }),
    };
    save([entry, ...entries]);
    setForm({ amount: '', category: '', note: '', symptom: '', severity: 5 });
  };

  const current = useMemo(() => entries.filter((x) => x.type === mode), [entries, mode]);
  const summary = useMemo(() => summarize(entries, mode), [entries, mode]);
  const totalSpend = current.reduce((s, x) => s + (x.amount || 0), 0);

  // Step 1: on-device. The model only ever sees the coarse aggregate, never notes or amounts.
  const extractPatterns = async () => {
    setBusy('extract'); setError(''); setInsight(''); setInsightRun(null);
    const start = performance.now();
    const prompt =
      `Below is an anonymized aggregate of a person's private ${mode} log. Write 3-4 short bullet points describing ` +
      `the high-level patterns. Do not invent numbers or details that are not present.\n\n${JSON.stringify(summary)}`;
    try {
      if (!onDeviceModel) throw new Error('Firebase not configured');
      const result = await onDeviceModel.generateContent(prompt);
      setPatterns(result.response.text().trim());
      setPatternsRun({ source: result.response.inferenceSource || 'on_device', ms: Math.round(performance.now() - start) });
    } catch (err) {
      // No cloud fallback by design: raw-derived data must stay local. Use deterministic rules instead.
      setPatterns(localPatterns(summary));
      setPatternsRun({ source: 'rules', ms: Math.round(performance.now() - start) });
      setError(`Gemini Nano could not run (${err.message || 'unavailable'}). Showing rule-based patterns computed locally.`);
    }
    setBusy('');
  };

  // Step 2: cloud. Sends only the reviewed, redacted pattern text.
  const outbound = redact(patterns);
  const getCloudInsight = async () => {
    setBusy('cloud'); setError('');
    const start = performance.now();
    try {
      if (!cloudModel) throw new Error('Firebase not configured');
      const result = await cloudModel.generateContent(buildCloudPrompt(mode, outbound));
      setInsight(result.response.text().trim());
      setInsightRun({ source: result.response.inferenceSource || 'in_cloud', ms: Math.round(performance.now() - start) });
    } catch (err) {
      setError(`Cloud insight failed: ${err.message || err}. Check Firebase AI Logic and App Check.`);
    }
    setBusy('');
  };

  const exportData = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(entries, null, 2)], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'localpatterns-export.json' });
    a.click();
    URL.revokeObjectURL(url);
  };

  const clearAll = () => {
    if (!window.confirm('Delete all local entries from this browser?')) return;
    save([]); setPatterns(''); setInsight('');
  };

  return (
    <div className="wrap">
      <header className="hero">
        <h1>LocalPatterns</h1>
        <p>Your health and money log stays in this browser. Only anonymized patterns you approve can reach the cloud.</p>
        <div className="chips">
          <span className={`chip ${nano === 'available' ? 'ok' : 'warn'}`}>Gemini Nano: {nano}</span>
          <span className={`chip ${online ? 'ok' : 'warn'}`}>{online ? 'Online' : 'Offline: logging still works'}</span>
          <span className={`chip ${appCheckMode === 'off' ? 'warn' : 'ok'}`}>App Check: {appCheckMode}</span>
        </div>
      </header>

      {!firebaseConfigured && (
        <div className="notice" role="alert">
          Firebase is not configured. Copy <code>.env.example</code> to <code>.env</code> and fill in your project values.
          Logging and rule-based patterns work; AI features need Firebase AI Logic.
        </div>
      )}

      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={mode === 'finance'} className={mode === 'finance' ? 'active fin' : ''} onClick={() => switchMode('finance')}>Finance</button>
        <button role="tab" aria-selected={mode === 'health'} className={mode === 'health' ? 'active hea' : ''} onClick={() => switchMode('health')}>Health</button>
      </div>

      <form className="card" onSubmit={addEntry}>
        <h2>{mode === 'finance' ? 'Add expense' : 'Add health note'}</h2>
        <div className="row">
          {mode === 'finance' ? (
            <>
              <input aria-label="Amount" placeholder="Amount" type="number" min="0" step="0.01" value={form.amount} onChange={set('amount')} />
              <input aria-label="Category" placeholder="Category (e.g. Coffee)" value={form.category} onChange={set('category')} />
            </>
          ) : (
            <>
              <input aria-label="Symptom" placeholder="Symptom" value={form.symptom} onChange={set('symptom')} />
              <label className="sev">Severity {form.severity}
                <input type="range" min="1" max="10" value={form.severity} onChange={set('severity')} />
              </label>
            </>
          )}
          <input aria-label="Note" placeholder="Note (stays on device)" value={form.note} onChange={set('note')} />
        </div>
        <button className="btn" type="submit">Save locally</button>
      </form>

      <div className="grid2">
        <div className="card stat">
          <div className="muted">Local entries</div>
          <div className="big">{current.length}</div>
          {mode === 'finance' && <div className="muted">Total ${totalSpend.toFixed(0)}</div>}
        </div>
        <div className="card">
          <div className="muted">What the AI is allowed to see</div>
          {summary.classes.length === 0 && <div className="muted">No entries yet.</div>}
          {summary.classes.slice(0, 5).map((c) => (
            <div key={c.name} className="bar">
              <span>{c.name}</span>
              <div><i style={{ width: `${c.share}%` }} /></div>
              <span>{c.share}%</span>
            </div>
          ))}
        </div>
      </div>

      <section className="recent">
        <div className="muted">Recent entries (never leave this device)</div>
        {current.slice(0, 6).map((x) => (
          <div key={x.id} className="item">
            <span>{x.date} · {mode === 'finance' ? `$${x.amount} ${x.category}` : `${x.symptom} (${x.severity}/10)`}</span>
            <button aria-label="Delete entry" onClick={() => save(entries.filter((y) => y.id !== x.id))}>✕</button>
          </div>
        ))}
      </section>

      <section className="card step">
        <h2><span className="num">1</span> Extract patterns on-device</h2>
        <p className="muted">Gemini Nano (Chrome built-in, <code>ONLY_ON_DEVICE</code>) reads a coarse aggregate: category groups and rounded shares, with no notes or exact amounts.</p>
        <button className="btn primary" onClick={extractPatterns} disabled={!!busy || current.length === 0}>
          {busy === 'extract' ? 'Working…' : 'Extract patterns'}
        </button>
        {error && <div className="notice" role="status">{error}</div>}
        {patterns && (
          <>
            <div className="head">
              <label htmlFor="patterns">Review and edit before anything is shared</label>
              {patternsRun && <span className="badge">{SOURCE_LABEL[patternsRun.source] || patternsRun.source} · {patternsRun.ms}ms</span>}
            </div>
            <textarea id="patterns" rows={6} value={patterns} onChange={(e) => setPatterns(e.target.value)} />
          </>
        )}
      </section>

      <section className="card step">
        <h2><span className="num">2</span> Get cloud insights from anonymized patterns</h2>
        {patterns ? (
          <details open>
            <summary>Exactly what will be sent to the cloud ({new Blob([outbound]).size} bytes)</summary>
            <pre>{outbound}</pre>
          </details>
        ) : (
          <p className="muted">Run step 1 first. Nothing is sent until you press the button below.</p>
        )}
        <button className="btn primary" onClick={getCloudInsight} disabled={!!busy || !patterns.trim() || !online}>
          {busy === 'cloud' ? 'Working…' : 'Send patterns & get insights'}
        </button>
        {insight && (
          <>
            <div className="head">
              <h3>Insights</h3>
              {insightRun && <span className="badge cloud">{SOURCE_LABEL[insightRun.source] || insightRun.source} · {insightRun.ms}ms</span>}
            </div>
            <div className="out">{insight}</div>
          </>
        )}
      </section>

      <div className="row end">
        <button className="btn" onClick={exportData}>Export my data</button>
        <button className="btn danger" onClick={clearAll}>Delete all local data</button>
      </div>

      <footer>LocalPatterns · Raw data stays local · Firebase AI Logic hybrid inference · Not medical or financial advice</footer>
    </div>
  );
}
