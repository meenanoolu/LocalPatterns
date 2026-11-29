import { useState, useEffect, useMemo } from 'react';
import { onDeviceModel, cloudModel, hybridModel, firebaseConfigured, appCheckMode } from './firebase';
import { summarize, localPatterns, redact, parseQuickLog, coerceEntry, weekSeries } from './patterns';

const STORE_KEY = 'localpatterns-entries';
const GOAL_KEY = 'localpatterns-goals';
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

function loadGoals() {
  try {
    const saved = localStorage.getItem(GOAL_KEY);
    if (saved) return JSON.parse(saved);
  } catch {}
  return { finance: 400, health: 5 };
}

const SOURCE_LABEL = {
  on_device: 'On-device',
  in_cloud: 'Cloud',
  rules: 'Local rules',
};

const NANO_LABEL = {
  available: 'ready',
  downloadable: 'downloadable',
  downloading: 'downloading',
  unavailable: 'unavailable',
  'not supported': 'not supported',
  'checking…': 'checking',
};

export default function App() {
  const [view, setView] = useState('home');
  const [entries, setEntries] = useState(loadEntries);
  const [goals, setGoals] = useState(loadGoals);
  const [form, setForm] = useState({ amount: '', category: '', note: '', symptom: '', severity: 5 });
  const [patterns, setPatterns] = useState('');
  const [patternsRun, setPatternsRun] = useState(null);
  const [insight, setInsight] = useState(null);
  const [insightRun, setInsightRun] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [nano, setNano] = useState('checking…');
  const [online, setOnline] = useState(navigator.onLine);
  const [quick, setQuick] = useState('');
  const [quickRun, setQuickRun] = useState(null);
  const [allowFallback, setAllowFallback] = useState(false);
  const [ledger, setLedger] = useState([]);
  const [openRow, setOpenRow] = useState(null);
  const log = (e) => setLedger((l) => [{ t: new Date().toLocaleTimeString(), ...e }, ...l].slice(0, 20));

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

  useEffect(() => {
    localStorage.setItem(GOAL_KEY, JSON.stringify(goals));
  }, [goals]);

  const save = (list) => {
    setEntries(list);
    localStorage.setItem(STORE_KEY, JSON.stringify(list));
  };

  const switchView = (v) => { setView(v); setPatterns(''); setInsight(null); setPatternsRun(null); setInsightRun(null); setError(''); };
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const mode = view === 'health' ? 'health' : 'finance';
  const isMode = view === 'finance' || view === 'health';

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

  const addParsed = (parsed, note) => {
    save([{ id: Date.now(), type: mode, date: daysAgo(0), note, ...parsed }, ...entries]);
  };

  const quickLog = async (e) => {
    e.preventDefault();
    const text = quick.trim();
    if (!text) return;
    setBusy('quick'); setError('');
    const start = performance.now();
    const shape = mode === 'finance' ? '{"amount": number, "category": string}' : '{"symptom": string, "severity": integer 1-10}';
    let parsed = null, source = 'rules';
    try {
      if (!onDeviceModel) throw new Error('not configured');
      const r = await onDeviceModel.generateContent(`Extract one ${mode} log entry from the text. Reply with only JSON shaped like ${shape}.\n\nText: ${text}`);
      parsed = coerceEntry(r.response.text(), mode);
      if (parsed) source = r.response.inferenceSource || 'on_device';
    } catch {}
    if (!parsed) { parsed = parseQuickLog(text, mode); source = 'rules'; }
    if (!parsed) { setError('Could not find the details. Try "42 coffee" or "headache 6/10".'); setBusy(''); return; }
    addParsed(parsed, text);
    setQuick('');
    const ms = Math.round(performance.now() - start);
    setQuickRun({ source, ms });
    log({ where: source === 'rules' ? 'rules' : 'on_device', what: `Parsed free text`, sent: 0, payload: '' });
    setBusy('');
  };

  const fin = useMemo(() => entries.filter((x) => x.type === 'finance'), [entries]);
  const hea = useMemo(() => entries.filter((x) => x.type === 'health'), [entries]);
  const current = useMemo(() => entries.filter((x) => x.type === mode), [entries, mode]);
  const summary = useMemo(() => summarize(entries, mode), [entries, mode]);
  const week = useMemo(() => weekSeries(entries, mode), [entries, mode]);
  const weekMax = Math.max(1, ...week.map((d) => d.value));
  const totalSpend = fin.reduce((s, x) => s + (x.amount || 0), 0);
  const avgSev = hea.length ? (hea.reduce((s, x) => s + (x.severity || 0), 0) / hea.length).toFixed(1) : 0;
  const goal = goals[mode] || 0;
  const progress = mode === 'finance' ? Math.min(100, Math.round((totalSpend / (goal || 1)) * 100)) : Math.min(100, Math.round((avgSev / (goal || 1)) * 100));

  const extractPatterns = async () => {
    setBusy('extract'); setError(''); setInsight(null); setInsightRun(null);
    const start = performance.now();
    const prompt = `Below is an anonymized aggregate of a person's private ${mode} log. Write 3-4 short bullet points describing the high-level patterns. Do not invent numbers.\n\n${JSON.stringify(summary)}`;
    try {
      const model = allowFallback ? hybridModel : onDeviceModel;
      if (!model) throw new Error('Firebase not configured');
      const result = await model.generateContent(prompt);
      const source = result.response.inferenceSource || 'on_device';
      setPatterns(result.response.text().trim());
      setPatternsRun({ source, ms: Math.round(performance.now() - start) });
      log({ where: source, what: 'Summarized category shares', sent: source === 'in_cloud' ? new Blob([prompt]).size : 0, payload: source === 'in_cloud' ? prompt : '' });
    } catch (err) {
      setPatterns(localPatterns(summary));
      setPatternsRun({ source: 'rules', ms: Math.round(performance.now() - start) });
      setError(allowFallback ? 'No model available. Showing local rules.' : 'On-device model unavailable. Showing local rules.');
      log({ where: 'rules', what: 'Summarized category shares', sent: 0, payload: '' });
    }
    setBusy('');
  };

  const outbound = redact(patterns);
  const getCloudInsight = async () => {
    setBusy('cloud'); setError('');
    const start = performance.now();
    try {
      if (!cloudModel) throw new Error('Firebase not configured');
      const prompt = `You are a careful ${mode === 'finance' ? 'personal finance' : 'wellness'} coach. Using only these anonymized ${mode} patterns, return a one-line headline, exactly 3 insights (title, detail, one concrete action for this week) and 2 questions the user could ask ${mode === 'finance' ? 'a financial advisor' : 'a doctor'}. Do not diagnose or give medical or investment advice.\n\n${outbound}`;
      const result = await cloudModel.generateContent(prompt);
      const raw = result.response.text().trim();
      let data = null;
      try { data = JSON.parse(raw); } catch {}
      setInsight(data && Array.isArray(data.insights) ? data : raw);
      setInsightRun({ source: result.response.inferenceSource || 'in_cloud', ms: Math.round(performance.now() - start) });
      log({ where: 'in_cloud', what: 'Reviewed patterns, redacted', sent: new Blob([prompt]).size, payload: outbound });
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

  const clearAll = () => { if (window.confirm('Delete all local data?')) { save([]); setPatterns(''); setInsight(null); } };
  const resetDemo = () => { if (window.confirm('Reset to sample demo data?')) { save(SAMPLES); setPatterns(''); setInsight(null); } };

  const nanoText = NANO_LABEL[nano] || nano;
  const totalSent = ledger.reduce((s, l) => s + (l.sent || 0), 0);
  const rawBytes = JSON.stringify(entries).length;
  const reduction = rawBytes > 0 ? Math.round((1 - totalSent / rawBytes) * 100) : 100;

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="logo">LocalPatterns</div>
        <nav>
          <button className={view === 'home' ? 'active' : ''} onClick={() => switchView('home')}>Home</button>
          <button className={view === 'finance' ? 'active' : ''} onClick={() => switchView('finance')}>Finance</button>
          <button className={view === 'health' ? 'active' : ''} onClick={() => switchView('health')}>Health</button>
        </nav>
        <div className="side-meta">
          <div><span className={`dot ${nano === 'available' ? 'ok' : ''}`} /> On-device {nanoText}</div>
          <div><span className={`dot ${online ? 'ok' : ''}`} /> {online ? 'Online' : 'Offline'}</div>
        </div>
      </aside>

      <main className="main">
        <div className="mobile-nav">
          <button className={view === 'home' ? 'active' : ''} onClick={() => switchView('home')}>Home</button>
          <button className={view === 'finance' ? 'active' : ''} onClick={() => switchView('finance')}>Finance</button>
          <button className={view === 'health' ? 'active' : ''} onClick={() => switchView('health')}>Health</button>
        </div>

        {view === 'home' && (
          <>
            <header className="topbar">
              <h1>Your private log</h1>
              <p>Raw entries stay on this device. Only reviewed patterns leave.</p>
            </header>
            <div className="summary">
              <div>
                <div className="big">${totalSpend.toFixed(0)}</div>
                <div className="label">spent this week</div>
              </div>
              <div>
                <div className="big">{avgSev || 0}</div>
                <div className="label">avg severity</div>
              </div>
              <div>
                <div className="big">{entries.length}</div>
                <div className="label">local entries</div>
              </div>
            </div>
            <div className="cards">
              <div className="card">
                <h3>Finance</h3>
                <div className="num">${totalSpend.toFixed(0)}</div>
                <div className="sub">{fin.length} entries · {goals.finance ? Math.round((totalSpend / goals.finance) * 100) : 0}% of goal</div>
              </div>
              <div className="card">
                <h3>Health</h3>
                <div className="num">{avgSev || 0}</div>
                <div className="sub">{hea.length} notes · avg severity</div>
              </div>
              <div className="card">
                <h3>Privacy</h3>
                <div className="num">{reduction}%</div>
                <div className="sub">data stayed local this session</div>
              </div>
            </div>
            <div className="diff">No bank linking. No account. Firebase AI Logic hybrid inference only sees the patterns you review.</div>
          </>
        )}

        {isMode && (
          <>
            <header className="topbar">
              <h1>{mode === 'finance' ? 'Finance' : 'Health'}</h1>
              <p>{mode === 'finance' ? `$${totalSpend.toFixed(0)} spent this week · ${progress}% of goal` : `Avg severity ${avgSev} · ${hea.length} notes this week`}</p>
            </header>

            {nano !== 'available' && <div className="banner">On-device model is {nanoText}. Pattern extraction will use local rules or the optional cloud fallback.</div>}
            {!firebaseConfigured && <div className="banner">Add your Firebase config in .env to enable AI features.</div>}

            <div className="add-card">
              <h3>Weekly goal (stays local)</h3>
              <div className="goal">
                <div className="form-row">
                  <input type="number" value={goal} onChange={(e) => setGoals((g) => ({ ...g, [mode]: Number(e.target.value) || 0 }))} />
                  <span className="muted">{mode === 'finance' ? 'spend target' : 'avg severity target'}</span>
                </div>
                <div className="goal-bar"><div className="goal-fill" style={{ width: progress + '%' }} /></div>
                <div className="hint">{progress}% of local goal</div>
              </div>
            </div>

            <div className="add-card">
              <div className="section-title">Last 7 days</div>
              <div className="spark">
                {week.map((d, i) => (
                  <div key={i} className="spark-col">
                    <div className="spark-bar" style={{ height: Math.max(3, (d.value / weekMax) * 60) + 'px' }} />
                    <span>{d.label}</span>
                  </div>
                ))}
              </div>
            </div>

            <form className="add-card" onSubmit={quickLog}>
              <h3>Quick log</h3>
              <div className="form-row">
                <input placeholder={mode === 'finance' ? 'spent 42 on coffee' : 'headache 6/10'} value={quick} onChange={(e) => setQuick(e.target.value)} />
                <button type="submit" className="btn primary" disabled={!!busy}>{busy === 'quick' ? 'Parsing' : 'Log it'}</button>
              </div>
              <div className="hint">Parsed on this device. {quickRun && `${SOURCE_LABEL[quickRun.source]} · ${quickRun.ms}ms`}</div>
            </form>

            <form className="add-card" onSubmit={addEntry}>
              <h3>Add entry</h3>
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
                <button type="submit" className="btn primary">Save</button>
              </div>
            </form>

            <div className="list">
              <div className="section-title">Recent</div>
              {current.length === 0 && <div className="empty">No entries yet. Log something above.</div>}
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
                  <p>Firebase AI Logic uses ONLY_ON_DEVICE. Notes and exact amounts stay here.</p>
                  <label className="toggle">
                    <input type="checkbox" checked={allowFallback} onChange={(e) => setAllowFallback(e.target.checked)} />
                    <span>Allow cloud fallback for the coarse summary (PREFER_ON_DEVICE). Off by default.</span>
                  </label>
                  <button className="btn primary" onClick={extractPatterns} disabled={!!busy || !current.length}>
                    {busy === 'extract' ? 'Working' : 'Extract patterns'}
                  </button>
                  {error && <div className="banner">{error}</div>}
                  {patterns && (
                    <div className="result">
                      <div className="result-head">
                        <span>Review before sharing</span>
                        {patternsRun && <span className="pill">{SOURCE_LABEL[patternsRun.source] || patternsRun.source}</span>}
                      </div>
                      <textarea value={patterns} onChange={e => setPatterns(e.target.value)} rows={4} />
                    </div>
                  )}
                </div>
              </div>

              <div className="step-card">
                <div className="step-num">2</div>
                <div>
                  <h3>Cloud insights</h3>
                  {patterns ? (
                    <details>
                      <summary>Payload ({new Blob([outbound]).size} bytes)</summary>
                      <pre>{outbound}</pre>
                    </details>
                  ) : <p className="muted">Run step 1 first.</p>}
                  <button className="btn primary" onClick={getCloudInsight} disabled={!!busy || !patterns.trim() || !online}>
                    {busy === 'cloud' ? 'Working' : 'Get insights'}
                  </button>
                  {insight && (
                    <div className="result">
                      <div className="result-head">
                        <span>Insights</span>
                        {insightRun && <span className="pill cloud">{SOURCE_LABEL[insightRun.source] || insightRun.source}</span>}
                      </div>
                      {typeof insight === 'string' ? <div className="insight-text">{insight}</div> : (
                        <div>
                          {insight.headline && <div className="headline">{insight.headline}</div>}
                          <div className="cards">
                            {insight.insights.map((it, i) => (
                              <div key={i} className="icard">
                                <b>{it.title}</b>
                                <p>{it.detail}</p>
                                <div className="action">This week: {it.action}</div>
                              </div>
                            ))}
                          </div>
                          {insight.questions?.length > 0 && (
                            <div className="qs"><b>Questions</b>
                              <ul>{insight.questions.map((q, i) => <li key={i}>{q}</li>)}</ul>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="add-card">
              <div className="section-title">Privacy ledger</div>
              <div className="shield">
                <span>0 raw entries sent</span>
                <span>{reduction}% stayed local</span>
                <span>{totalSent} B sent</span>
              </div>
              {ledger.length === 0 ? <div className="empty">No AI calls yet.</div> : ledger.map((l, i) => (
                <div key={i}>
                  <div className="row-item" onClick={() => setOpenRow(openRow === i ? null : i)}>
                    <span>{l.t}</span><span>{l.what}</span>
                    <span className={`pill ${l.where === 'in_cloud' ? 'cloud' : ''}`}>{SOURCE_LABEL[l.where] || l.where} · {l.sent} B</span>
                  </div>
                  {openRow === i && <div className="row-detail">{l.payload ? <pre>{l.payload}</pre> : '0 bytes sent. Stayed on-device.'}</div>}
                </div>
              ))}
            </div>

            <div className="actions">
              <button className="btn" onClick={resetDemo}>Reset demo data</button>
              <button className="btn" onClick={exportData}>Export</button>
              <button className="btn danger" onClick={clearAll}>Clear local data</button>
            </div>
          </>
        )}

        <p className="disclaimer">Not medical or financial advice. Raw data stays in this browser. Only reviewed patterns are sent via Firebase AI Logic.</p>
      </main>
    </div>
  );
}
