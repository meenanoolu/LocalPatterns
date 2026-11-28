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
  } catch {}
  localStorage.setItem(STORE_KEY, JSON.stringify(SAMPLES));
  return SAMPLES;
}

const SOURCE_LABEL = {
  on_device: 'On-device · Nano',
  in_cloud: 'Cloud · Gemini',
  rules: 'Local rules',
};

export default function App() {
  const [mode, setMode] = useState('finance');
  const [entries, setEntries] = useState(loadEntries);
  const [form, setForm] = useState({ amount: '', category: '', note: '', symptom: '', severity: 5 });
  const [patterns, setPatterns] = useState('');
  const [patternsRun, setPatternsRun] = useState(null);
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
        if (!window.LanguageModel) return setNano('not supported');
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

  const extractPatterns = async () => {
    setBusy('extract'); setError(''); setInsight(''); setInsightRun(null);
    const start = performance.now();
    const prompt = `Below is an anonymized aggregate of a person's private ${mode} log. Write 3-4 short bullet points describing the high-level patterns. Do not invent numbers.\n\n${JSON.stringify(summary)}`;
    try {
      if (!onDeviceModel) throw new Error('Firebase not configured');
      const result = await onDeviceModel.generateContent(prompt);
      setPatterns(result.response.text().trim());
      setPatternsRun({ source: result.response.inferenceSource || 'on_device', ms: Math.round(performance.now() - start) });
    } catch (err) {
      setPatterns(localPatterns(summary));
      setPatternsRun({ source: 'rules', ms: Math.round(performance.now() - start) });
      setError('Nano unavailable. Showing local rules.');
    }
    setBusy('');
  };

  const outbound = redact(patterns);
  const getCloudInsight = async () => {
    setBusy('cloud'); setError('');
    const start = performance.now();
    try {
      if (!cloudModel) throw new Error('Firebase not configured');
      const result = await cloudModel.generateContent(`Using only these anonymized ${mode} patterns, give 3 practical insights as short bullets.\n\n${outbound}`);
      setInsight(result.response.text().trim());
      setInsightRun({ source: result.response.inferenceSource || 'in_cloud', ms: Math.round(performance.now() - start) });
    } catch (err) {
      setError(`Cloud failed: ${err.message || err}`);
    }
    setBusy('');
  };

  const exportData = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(entries, null, 2)], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'localpatterns.json' });
    a.click(); URL.revokeObjectURL(url);
  };

  const clearAll = () => { if (window.confirm('Delete all local data?')) { save([]); setPatterns(''); setInsight(''); } };

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="logo">LocalPatterns</div>
        <nav>
          <button className={mode === 'finance' ? 'active' : ''} onClick={() => switchMode('finance')}>Finance</button>
          <button className={mode === 'health' ? 'active' : ''} onClick={() => switchMode('health')}>Health</button>
        </nav>
        <div className="side-meta">
          <div><span className={`dot ${nano === 'available' ? 'ok' : ''}`} /> Nano {nano}</div>
          <div><span className={`dot ${online ? 'ok' : ''}`} /> {online ? 'Online' : 'Offline'}</div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <h1>{mode === 'finance' ? 'Private Finance' : 'Private Health'}</h1>
            <p>Raw data stays on this device. Only anonymized patterns leave.</p>
          </div>
          <div className="chips">
            <span className="chip">{appCheckMode === 'debug' ? 'App Check · Debug' : 'App Check · ' + appCheckMode}</span>
          </div>
        </header>

        {!firebaseConfigured && <div className="banner">Add your Firebase config in .env to enable AI features.</div>}

        <div className="stats">
          <div className="stat-card">
            <div className="label">Local entries</div>
            <div className="value">{current.length}</div>
            <div className="sub">{mode === 'finance' ? `$${totalSpend.toFixed(0)} total` : 'logged privately'}</div>
          </div>
          <div className="stat-card wide">
            <div className="label">What AI is allowed to see</div>
            <div className="bars">
              {summary.classes.slice(0, 4).map(c => (
                <div key={c.name} className="bar-row">
                  <span>{c.name}</span>
                  <div className="track"><div className="fill" style={{ width: c.share + '%' }} /></div>
                  <span>{c.share}%</span>
                </div>
              ))}
              {summary.classes.length === 0 && <div className="empty">No entries yet</div>}
            </div>
          </div>
        </div>

        <form className="add-card" onSubmit={addEntry}>
          <h3>Add {mode === 'finance' ? 'expense' : 'note'}</h3>
          <div className="form-row">
            {mode === 'finance' ? (
              <>
                <input placeholder="Amount" type="number" value={form.amount} onChange={set('amount')} />
                <input placeholder="Category" value={form.category} onChange={set('category')} />
              </>
            ) : (
              <>
                <input placeholder="Symptom" value={form.symptom} onChange={set('symptom')} />
                <label>Severity {form.severity}<input type="range" min="1" max="10" value={form.severity} onChange={set('severity')} /></label>
              </>
            )}
            <input placeholder="Note (stays local)" value={form.note} onChange={set('note')} />
            <button type="submit" className="btn primary">Save locally</button>
          </div>
        </form>

        <div className="list">
          <div className="section-title">Recent (never leaves device)</div>
          {current.slice(0, 5).map(x => (
            <div key={x.id} className="row-item">
              <span>{x.date}</span>
              <span>{mode === 'finance' ? `$${x.amount} · ${x.category}` : `${x.symptom} · ${x.severity}/10`}</span>
              <button onClick={() => save(entries.filter(y => y.id !== x.id))}>✕</button>
            </div>
          ))}
        </div>

        <div className="ai-section">
          <div className="step-card">
            <div className="step-num">1</div>
            <div>
              <h3>Extract patterns on-device</h3>
              <p>Gemini Nano reads only category shares. No notes or exact amounts leave the browser.</p>
              <button className="btn primary" onClick={extractPatterns} disabled={!!busy || !current.length}>
                {busy === 'extract' ? 'Working…' : 'Extract patterns'}
              </button>
              {error && <div className="banner warn">{error}</div>}
              {patterns && (
                <div className="result">
                  <div className="result-head">
                    <span>Review before sharing</span>
                    {patternsRun && <span className="pill">{SOURCE_LABEL[patternsRun.source] || patternsRun.source} · {patternsRun.ms}ms</span>}
                  </div>
                  <textarea value={patterns} onChange={e => setPatterns(e.target.value)} rows={5} />
                </div>
              )}
            </div>
          </div>

          <div className="step-card">
            <div className="step-num">2</div>
            <div>
              <h3>Cloud insights (anonymized only)</h3>
              {patterns ? (
                <details>
                  <summary>Payload that will be sent ({new Blob([outbound]).size} bytes)</summary>
                  <pre>{outbound}</pre>
                </details>
              ) : <p className="muted">Run step 1 first.</p>}
              <button className="btn primary" onClick={getCloudInsight} disabled={!!busy || !patterns.trim() || !online}>
                {busy === 'cloud' ? 'Working…' : 'Get insights'}
              </button>
              {insight && (
                <div className="result">
                  <div className="result-head">
                    <span>Insights</span>
                    {insightRun && <span className="pill cloud">{SOURCE_LABEL[insightRun.source] || insightRun.source} · {insightRun.ms}ms</span>}
                  </div>
                  <div className="insight-text">{insight}</div>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="actions">
          <button className="btn" onClick={exportData}>Export</button>
          <button className="btn danger" onClick={clearAll}>Clear local data</button>
        </div>
      </main>
    </div>
  );
}
