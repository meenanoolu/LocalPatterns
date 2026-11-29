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
  on_device: 'On-device · Nano',
  in_cloud: 'Cloud · Gemini',
  rules: 'Local rules',
};

const NANO_LABEL = {
  available: 'available',
  downloadable: 'downloadable (click Extract to start)',
  downloading: 'downloading…',
  unavailable: 'unavailable',
  'not supported': 'not supported in this browser',
  'checking…': 'checking…',
};

export default function App() {
  const [mode, setMode] = useState('finance');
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

  const switchMode = (m) => { setMode(m); setPatterns(''); setInsight(null); setPatternsRun(null); setInsightRun(null); setError(''); };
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
    log({ where: source === 'rules' ? 'rules' : 'on_device', what: `Parsed ${text.length} chars of free text`, sent: 0, payload: '' });
    setBusy('');
  };

  const current = useMemo(() => entries.filter((x) => x.type === mode), [entries, mode]);
  const summary = useMemo(() => summarize(entries, mode), [entries, mode]);
  const week = useMemo(() => weekSeries(entries, mode), [entries, mode]);
  const weekMax = Math.max(1, ...week.map((d) => d.value));
  const totalSpend = current.reduce((s, x) => s + (x.amount || 0), 0);
  const avgSev = current.length ? (current.reduce((s, x) => s + (x.severity || 0), 0) / current.length).toFixed(1) : 0;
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
      setError(allowFallback ? 'No model available. Showing local rules.' : 'Nano unavailable. Showing local rules. (Optional: allow cloud fallback for the coarse summary.)');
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
        <nav aria-label="Mode">
          <button className={mode === 'finance' ? 'active' : ''} onClick={() => switchMode('finance')}>Finance</button>
          <button className={mode === 'health' ? 'active' : ''} onClick={() => switchMode('health')}>Health</button>
        </nav>
        <div className="side-meta">
          <div><span className={`dot ${nano === 'available' ? 'ok' : ''}`} /> Nano {nanoText}</div>
          <div><span className={`dot ${online ? 'ok' : ''}`} /> {online ? 'Online' : 'Offline'}</div>
        </div>
      </aside>

      <main className="main">
        <div className="mobile-nav" role="tablist" aria-label="Mode">
          <button className={mode === 'finance' ? 'active' : ''} onClick={() => switchMode('finance')}>Finance</button>
          <button className={mode === 'health' ? 'active' : ''} onClick={() => switchMode('health')}>Health</button>
        </div>

        <header className="topbar">
          <div>
            <h1>{mode === 'finance' ? 'Private Finance' : 'Private Health'}</h1>
            <p>Raw data stays on this device. Only anonymized patterns leave.</p>
          </div>
          <div className="chips">
            <span className="chip">{appCheckMode === 'debug' ? 'App Check · Debug' : 'App Check · ' + appCheckMode}</span>
            <span className="chip">Nano: {nanoText}</span>
          </div>
        </header>

        <div className="diff">
          <b>Different from every other tracker:</b> no bank linking, no account required, raw entries never leave this browser. Firebase AI Logic hybrid inference only sees the coarse patterns you review.
        </div>

        {!firebaseConfigured && <div className="banner" role="alert">Add your Firebase config in .env to enable AI features.</div>}

        <div className="stats">
          <div className="stat-card">
            <div className="label">Local entries</div>
            <div className="value">{current.length}</div>
            <div className="sub">{mode === 'finance' ? `$${totalSpend.toFixed(0)} total` : `avg severity ${avgSev}`}</div>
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

        <div className="add-card">
          <h3>Weekly goal (stays local)</h3>
          <div className="goal">
            <div className="form-row">
              <input type="number" value={goal} onChange={(e) => setGoals((g) => ({ ...g, [mode]: Number(e.target.value) || 0 }))} aria-label="Weekly goal" />
              <span className="muted">{mode === 'finance' ? 'spend target' : 'avg severity target'}</span>
            </div>
            <div className="goal-bar"><div className="goal-fill" style={{ width: progress + '%' }} /></div>
            <div className="hint">{progress}% of local goal · never uploaded</div>
          </div>
        </div>

        <div className="add-card chart">
          <div className="section-title">Last 7 days · {mode === 'finance' ? 'spend' : 'symptom severity'} (local only)</div>
          <div className="spark" role="img" aria-label="7 day chart">
            {week.map((d, i) => (
              <div key={i} className="spark-col" title={`${d.label}: ${d.value}`}>
                <div className="spark-bar" style={{ height: Math.max(3, (d.value / weekMax) * 70) + 'px' }} />
                <span>{d.label}</span>
              </div>
            ))}
          </div>
        </div>

        <form className="add-card quick" onSubmit={quickLog}>
          <h3>Quick log <span className="pill">{nano === 'available' ? 'Parsed by Nano on-device' : 'Parsed locally'}</span></h3>
          <div className="form-row">
            <input aria-label="Quick log text"
              placeholder={mode === 'finance' ? 'e.g. spent 42 on coffee with Sam' : 'e.g. headache 6/10 after a long meeting'}
              value={quick} onChange={(e) => setQuick(e.target.value)} />
            <button type="submit" className="btn primary" disabled={!!busy}>{busy === 'quick' ? 'Parsing…' : 'Log it'}</button>
          </div>
          <div className="hint">Your sentence is parsed on this device and never sent anywhere.
            {quickRun && <span className="pill small">{SOURCE_LABEL[quickRun.source]} · {quickRun.ms}ms</span>}</div>
        </form>

        <form className="add-card" onSubmit={addEntry}>
          <h3>Add {mode === 'finance' ? 'expense' : 'note'}</h3>
          <div className="form-row">
            {mode === 'finance' ? (
              <>
                <input aria-label="Amount" placeholder="Amount" type="number" value={form.amount} onChange={set('amount')} />
                <input aria-label="Category" placeholder="Category" value={form.category} onChange={set('category')} />
              </>
            ) : (
              <>
                <input aria-label="Symptom" placeholder="Symptom" value={form.symptom} onChange={set('symptom')} />
                <label>Severity {form.severity}<input aria-label="Severity" type="range" min="1" max="10" value={form.severity} onChange={set('severity')} /></label>
              </>
            )}
            <input aria-label="Note" placeholder="Note (stays local)" value={form.note} onChange={set('note')} />
            <button type="submit" className="btn primary">Save locally</button>
          </div>
        </form>

        <div className="list">
          <div className="section-title">Recent (never leaves device)</div>
          {current.slice(0, 5).map(x => (
            <div key={x.id} className="row-item">
              <span>{x.date}</span>
              <span>{mode === 'finance' ? `$${x.amount} · ${x.category}` : `${x.symptom} · ${x.severity}/10`}</span>
              <button aria-label="Delete entry" onClick={() => save(entries.filter(y => y.id !== x.id))}>✕</button>
            </div>
          ))}
        </div>

        <div className="ai-section">
          <div className="step-card">
            <div className="step-num">1</div>
            <div>
              <h3>Extract patterns on-device</h3>
              <p>Firebase AI Logic runs with ONLY_ON_DEVICE. No notes or exact amounts leave the browser.</p>
              <label className="toggle">
                <input type="checkbox" checked={allowFallback} onChange={(e) => setAllowFallback(e.target.checked)} />
                <span>If the on-device model isn't available, let the cloud summarize this coarse aggregate (PREFER_ON_DEVICE). Off by default.</span>
              </label>
              <button className="btn primary" onClick={extractPatterns} disabled={!!busy || !current.length}>
                {busy === 'extract' ? 'Working…' : 'Extract patterns'}
              </button>
              {error && <div className="banner warn" role="status">{error}</div>}
              {patterns && (
                <div className="result">
                  <div className="result-head">
                    <span>Review before sharing</span>
                    {patternsRun && <span className="pill">{SOURCE_LABEL[patternsRun.source] || patternsRun.source} · {patternsRun.ms}ms</span>}
                  </div>
                  <textarea aria-label="Patterns to review" value={patterns} onChange={e => setPatterns(e.target.value)} rows={5} />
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
                        <div className="qs"><b>Questions to bring to {mode === 'finance' ? 'an advisor' : 'a doctor'}</b>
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

        <div className="add-card ledger">
          <div className="section-title">Privacy ledger (this session)</div>
          <div className="shield">
            <span>0 raw entries sent</span>
            <span>{reduction}% data stayed local</span>
            <span>{totalSent} B sent to cloud</span>
          </div>
          <div className="ledger-totals">
            <div><b>{entries.length}</b><span>entries stored on this device</span></div>
            <div><b>{ledger.filter((l) => l.where === 'on_device').length}</b><span>on-device Nano calls</span></div>
            <div><b>{ledger.filter((l) => l.where === 'in_cloud').length}</b><span>cloud calls</span></div>
            <div><b>{totalSent} B</b><span>total sent to cloud</span></div>
          </div>
          {ledger.length === 0 ? <div className="muted">No AI calls yet.</div> : ledger.map((l, i) => (
            <div key={i}>
              <div className="row-item" onClick={() => setOpenRow(openRow === i ? null : i)}>
                <span>{l.t}</span><span>{l.what}</span>
                <span className={`pill ${l.where === 'in_cloud' ? 'cloud' : ''}`}>{SOURCE_LABEL[l.where] || l.where} · {l.sent} B sent</span>
              </div>
              {openRow === i && (
                <div className="row-detail">
                  {l.payload ? <pre>{l.payload}</pre> : <span>0 bytes sent — stayed on-device</span>}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="actions">
          <button className="btn" onClick={resetDemo}>Reset demo data</button>
          <button className="btn" onClick={exportData}>Export</button>
          <button className="btn danger" onClick={clearAll}>Clear local data</button>
        </div>

        <p className="disclaimer">Not medical or financial advice. Raw data stays in this browser. Only reviewed, redacted patterns are sent to the cloud via Firebase AI Logic.</p>
      </main>
    </div>
  );
}
