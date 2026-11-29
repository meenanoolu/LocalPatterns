import { useState, useEffect, useMemo, useRef } from 'react';
import { onDeviceModel, cloudModel, hybridModel, firebaseConfigured, cloudPromptVersion } from './firebase';
import { summarize, localPatterns, redact, parseQuickLog, coerceEntry, weekSeries, buildWhatIfPrompt, STORY_ENTRIES } from './patterns';
import ScrollStory from './ScrollStory';

const STORE_KEY = 'localpatterns-entries';
const GOAL_KEY = 'localpatterns-goals';
const EXPERIMENT_KEY = 'localpatterns-experiment';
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

function loadExperiment() {
  try {
    const saved = localStorage.getItem(EXPERIMENT_KEY);
    if (saved) return JSON.parse(saved);
  } catch {}
  return null;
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

const LEAK_RE = /\$\d+|\b\d+\.\d{2}\b|\b[A-Z][a-z]+\b|starbucks|uber|headache|anxiety/gi;

export default function App() {
  const [view, setView] = useState('home');
  const [entries, setEntries] = useState(loadEntries);
  const [goals, setGoals] = useState(loadGoals);
  const [experiment, setExperiment] = useState(loadExperiment);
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
  const [whatIf, setWhatIf] = useState('');
  const [whatIfResult, setWhatIfResult] = useState('');
  const [whyResult, setWhyResult] = useState('');
  const [compareResult, setCompareResult] = useState(null);
  const [showDiff, setShowDiff] = useState(false);
  const [listening, setListening] = useState(false);
  const [redTeamResult, setRedTeamResult] = useState('');
  const [networkCount, setNetworkCount] = useState(0);
  const [privacyLevel, setPrivacyLevel] = useState(1);
  const [pasteText, setPasteText] = useState('');
  const recognitionRef = useRef(null);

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
      } catch {
        setNano('unavailable');
      }
    })();
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  useEffect(() => {
    localStorage.setItem(GOAL_KEY, JSON.stringify(goals));
  }, [goals]);

  useEffect(() => {
    if (experiment) localStorage.setItem(EXPERIMENT_KEY, JSON.stringify(experiment));
    else localStorage.removeItem(EXPERIMENT_KEY);
  }, [experiment]);

  const save = (list) => {
    setEntries(list);
    localStorage.setItem(STORE_KEY, JSON.stringify(list));
  };

  const switchView = (v) => {
    setView(v);
    setPatterns('');
    setInsight(null);
    setPatternsRun(null);
    setInsightRun(null);
    setError('');
    setWhyResult('');
    setCompareResult(null);
    setShowDiff(false);
    setRedTeamResult('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const mode = view === 'health' ? 'health' : 'finance';
  const isMode = view === 'finance' || view === 'health';

  const leaks = useMemo(() => {
    const matches = patterns.match(LEAK_RE);
    return matches ? [...new Set(matches.map(m => m.toLowerCase()))] : [];
  }, [patterns]);

  const scrub = () => {
    setPatterns(redact(patterns));
  };

  const pinExperiment = () => {
    if (!insight || typeof insight !== 'object') return;
    const exp = {
      title: insight.experiment || insight.headline || '7-day experiment',
      actions: (insight.insights || []).slice(0, 3).map(i => i.action || i.title),
      start: new Date().toISOString().slice(0, 10),
      days: 7,
    };
    setExperiment(exp);
  };

  const startVoice = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setError('Voice input not supported in this browser.');
      return;
    }
    const rec = new SpeechRecognition();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    rec.onresult = (e) => {
      const text = e.results[0][0].transcript;
      setQuick(text);
    };
    recognitionRef.current = rec;
    rec.start();
  };

  const runRedTeam = async () => {
    if (!patterns) return;
    setBusy('redteam');
    setRedTeamResult('');
    try {
      const model = onDeviceModel;
      if (!model) throw new Error('no model');
      const r = await model.generateContent(`You are a red-team attacker. Read this summary and list what personal details you could still infer (names, places, employers, specific conditions). Give a residual risk score from 1-10. Stay brief.\n\nSummary: ${patterns}`);
      setRedTeamResult(r.response.text().trim());
      log({ where: 'on_device', what: 'Red-team attack', sent: 0, payload: '' });
    } catch {
      setRedTeamResult('Could not run red-team on this device.');
    }
    setBusy('');
  };

  const importPaste = async () => {
    if (!pasteText.trim()) return;
    setBusy('paste');
    const lines = pasteText.split('\n').filter(Boolean);
    for (const line of lines) {
      const parsed = parseQuickLog(line, mode);
      if (parsed) addParsed(parsed, line);
    }
    setPasteText('');
    setBusy('');
  };

  const addEntry = (e) => {
    e.preventDefault();
    if (mode === 'finance' && !(Number(form.amount) > 0)) return;
    if (mode === 'health' && !form.symptom.trim()) return;
    const entry = {
      id: Date.now(),
      type: mode,
      date: daysAgo(0),
      note: form.note,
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
    setBusy('quick');
    setError('');
    const start = performance.now();
    const shape = mode === 'finance' ? '{"amount": number, "category": string}' : '{"symptom": string, "severity": integer 1-10}';
    let parsed = null;
    let source = 'rules';
    try {
      if (!onDeviceModel) throw new Error('not configured');
      const r = await onDeviceModel.generateContent(`Extract one ${mode} log entry from the text. Reply with only JSON shaped like ${shape}.\n\nText: ${text}`);
      parsed = coerceEntry(r.response.text(), mode);
      if (parsed) source = r.response.inferenceSource || 'on_device';
    } catch {}
    if (!parsed) {
      parsed = parseQuickLog(text, mode);
      source = 'rules';
    }
    if (!parsed) {
      setError('Could not find the details. Try "42 coffee" or "headache 6/10".');
      setBusy('');
      return;
    }
    addParsed(parsed, text);
    setQuick('');
    const ms = Math.round(performance.now() - start);
    setQuickRun({ source, ms });
    log({ where: source === 'rules' ? 'rules' : 'on_device', what: 'Parsed free text', sent: 0, payload: '' });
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
  const progress = mode === 'finance'
    ? Math.min(100, Math.round((totalSpend / (goal || 1)) * 100))
    : Math.min(100, Math.round((avgSev / (goal || 1)) * 100));

  const extractPatterns = async () => {
    setBusy('extract');
    setError('');
    setInsight(null);
    setInsightRun(null);
    setWhyResult('');
    const start = performance.now();
    const prompt = `You are analyzing private ${mode} data that never left this device. Identify 3 meaningful patterns (not just percentages). For each, say what it implies for the person's week. Keep it short and concrete.\n\nData: ${JSON.stringify(summary)}`;
    try {
      const model = allowFallback ? hybridModel : onDeviceModel;
      if (!model) throw new Error('Firebase not configured');
      const result = await model.generateContent(prompt);
      const source = result.response.inferenceSource || 'on_device';
      setPatterns(result.response.text().trim());
      setPatternsRun({ source, ms: Math.round(performance.now() - start) });
      log({
        where: source,
        what: 'Extracted meaningful patterns',
        sent: source === 'in_cloud' ? new Blob([prompt]).size : 0,
        payload: source === 'in_cloud' ? prompt : '',
      });
    } catch {
      setPatterns(localPatterns(summary));
      setPatternsRun({ source: 'rules', ms: Math.round(performance.now() - start) });
      setError(allowFallback ? 'No model available. Showing local rules.' : 'On-device model unavailable. Showing local rules.');
      log({ where: 'rules', what: 'Extracted meaningful patterns', sent: 0, payload: '' });
    }
    setBusy('');
  };

  const outbound = redact(patterns);
  const getCloudInsight = async () => {
    if (!online) return;
    setBusy('cloud');
    setError('');
    const start = performance.now();
    try {
      if (!cloudModel) throw new Error('Firebase not configured');
      const prompt = `You are a careful ${mode === 'finance' ? 'personal finance' : 'wellness'} coach with knowledge of behavioral patterns. Using only these anonymized patterns the user already reviewed, return JSON with:\n- headline: one sentence connecting the pattern to a known principle (decision fatigue, sleep debt, impulse triggers, etc.)\n- insights: array of 3 objects with title, detail, and action\n- questions: array of 2 strings\n- experiment: a short 7-day behavioral experiment the user can try (one sentence)\nDo not diagnose or give investment advice.\n\nPatterns: ${outbound}`;
      const result = await cloudModel.generateContent(prompt);
      const raw = result.response.text().trim();
      let data = null;
      try {
        data = JSON.parse(raw);
      } catch {}
      setInsight(data && Array.isArray(data.insights) ? data : raw);
      setInsightRun({ source: result.response.inferenceSource || 'in_cloud', ms: Math.round(performance.now() - start) });
      setNetworkCount((c) => c + 1);
      log({ where: 'in_cloud', what: 'Reviewed patterns, redacted', sent: new Blob([prompt]).size, payload: outbound });
    } catch (err) {
      setError(`Cloud failed: ${err.message || err}`);
    }
    setBusy('');
  };

  const runWhatIf = async () => {
    if (!whatIf.trim()) return;
    setBusy('whatif');
    setWhatIfResult('');
    try {
      const model = onDeviceModel || hybridModel;
      if (!model) throw new Error('no model');
      const r = await model.generateContent(buildWhatIfPrompt(mode, whatIf, summary));
      setWhatIfResult(r.response.text().trim());
      log({ where: 'on_device', what: 'What-if simulation', sent: 0, payload: '' });
    } catch {
      setWhatIfResult('Could not run simulation on this device.');
    }
    setBusy('');
  };

  const runWhy = async () => {
    if (!patterns) return;
    setBusy('why');
    setWhyResult('');
    try {
      const model = onDeviceModel;
      if (!model) throw new Error('no model');
      const r = await model.generateContent(`Explain briefly which local patterns most influenced this summary. Stay high-level. Do not list exact amounts.\n\nSummary: ${patterns}`);
      setWhyResult(r.response.text().trim());
      log({ where: 'on_device', what: 'Why this pattern', sent: 0, payload: '' });
    } catch {
      setWhyResult('Could not explain on this device.');
    }
    setBusy('');
  };

  const runCompare = async () => {
    if (!outbound) return;
    setBusy('compare');
    setCompareResult(null);
    try {
      const prompt = `Summarize these anonymized patterns in one short sentence: ${outbound}`;
      const local = onDeviceModel ? await onDeviceModel.generateContent(prompt) : null;
      const cloud = cloudModel ? await cloudModel.generateContent(prompt) : null;
      setCompareResult({
        local: local ? local.response.text().trim() : 'Unavailable',
        cloud: cloud ? cloud.response.text().trim() : 'Unavailable',
      });
      setNetworkCount((c) => c + 1);
      log({ where: 'hybrid', what: 'Local vs cloud comparison (redacted)', sent: new Blob([prompt]).size, payload: outbound });
    } catch {
      setCompareResult({ local: 'Failed', cloud: 'Failed' });
    }
    setBusy('');
  };

  const exportProof = () => {
    const proof = {
      timestamp: new Date().toISOString(),
      reduction,
      totalSent,
      networkRequests: networkCount,
      lastPatterns: patterns,
      lastOutbound: outbound,
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(proof, null, 2)], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'privacy-proof.json' });
    a.click();
    URL.revokeObjectURL(url);
  };

  const loadStory = () => {
    if (window.confirm('Load story demo data (coffee + late nights)?')) {
      save(STORY_ENTRIES);
      setPatterns('');
      setInsight(null);
    }
  };

  const exportData = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(entries, null, 2)], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'localpatterns.json' });
    a.click();
    URL.revokeObjectURL(url);
  };

  const clearAll = () => {
    if (window.confirm('Delete all local data?')) {
      save([]);
      setPatterns('');
      setInsight(null);
      setExperiment(null);
    }
  };

  const resetDemo = () => {
    if (window.confirm('Reset to sample demo data?')) {
      save(SAMPLES);
      setPatterns('');
      setInsight(null);
    }
  };

  const nanoText = NANO_LABEL[nano] || nano;
  const totalSent = ledger.reduce((s, l) => s + (l.sent || 0), 0);
  const rawBytes = JSON.stringify(entries).length;
  const reduction = rawBytes > 0 ? Math.round((1 - totalSent / rawBytes) * 100) : 100;
  const rawCount = entries.length;
  const sentWords = outbound ? outbound.split(/\s+/).length : 0;

  return (
    <div className="app-shell">
      <div className="nav-wrap">
        <header className="pill-nav">
          <button className="brand" onClick={() => switchView('home')}>
            <span className="brand-mark">LP</span>
            <span>LocalPatterns</span>
          </button>

          <nav className="nav-links">
            <button className={view === 'home' ? 'active' : ''} onClick={() => switchView('home')}>Overview</button>
            <button className={view === 'finance' ? 'active' : ''} onClick={() => switchView('finance')}>Finance</button>
            <button className={view === 'health' ? 'active' : ''} onClick={() => switchView('health')}>Health</button>
          </nav>

          <div className="nav-status">
            <span className="status-chip">
              <span className={`dot ${nano === 'available' ? 'ok' : ''}`} />
              Nano {nanoText}
            </span>
            <span className="status-chip" title={online ? 'Cloud calls available' : 'On-device only. Cloud send disabled.'}>
              <span className={`dot ${online ? 'ok' : ''}`} />
              {online ? 'Online' : 'Offline — Local AI'}
            </span>
          </div>
        </header>
      </div>

      <main className="main-container fade-in" key={view}>
        {view === 'home' && (
          <>
            <section className="hero">
              <div className="eyebrow">Privacy-first hybrid AI</div>
              <h1>Log health and spending. Keep every detail on this device.</h1>
              <p>
                Raw notes never leave your browser. On-device AI finds the patterns. You review and redact before anything reaches the cloud for deeper insight.
              </p>
              <div className="hero-actions">
                <button className="btn primary" onClick={() => switchView('finance')}>Try Finance</button>
                <button className="btn dark" onClick={() => switchView('health')}>Try Health</button>
              </div>
            </section>

            <ScrollStory entries={entries} />

            <section className="bento-grid">
              <div className="card interactive" onClick={() => switchView('finance')}>
                <div className="card-label">Finance this week</div>
                <div className="metric-big">${totalSpend.toFixed(0)}</div>
                <div className="card-sub">{fin.length} entries · {goals.finance ? Math.round((totalSpend / goals.finance) * 100) : 0}% of local goal</div>
              </div>

              <div className="card interactive" onClick={() => switchView('health')}>
                <div className="card-label">Health avg severity</div>
                <div className="metric-big">{avgSev || 0}</div>
                <div className="card-sub">{hea.length} notes logged locally</div>
              </div>

              <div className="card">
                <div className="card-label">Data kept local</div>
                <div className="metric-big emerald">{reduction}%</div>
                <div className="card-sub">{entries.length} total entries · {totalSent} B sent to cloud</div>
              </div>
            </section>

            {experiment && (
              <div className="card" style={{ marginBottom: 24 }}>
                <div className="card-label">Pinned 7-day experiment</div>
                <div style={{ fontWeight: 700, marginBottom: 6 }}>{experiment.title}</div>
                <div className="card-sub">Started {experiment.start} · tracked locally</div>
              </div>
            )}

            <section className="how-it-works">
              <div className="how-card">
                <h3>1. Log privately</h3>
                <p>Type a quick note or add an entry. Everything stays in this browser. No account needed.</p>
              </div>
              <div className="how-card">
                <h3>2. Extract on-device</h3>
                <p>Gemini Nano (via Firebase AI Logic) finds meaningful patterns. Exact amounts and notes stay local.</p>
              </div>
              <div className="how-card">
                <h3>3. Review then cloud</h3>
                <p>You edit the summary. Redaction strips sensitive details. Only the cleaned version goes to the cloud.</p>
              </div>
            </section>

            <section className="obsidian-band">
              <h2>Zero bank linking. Zero accounts.</h2>
              <p className="sub-lead">
                LocalPatterns uses Firebase AI Logic hybrid inference so private notes stay yours.
              </p>
              <div className="pipeline-grid">
                <div className="obsidian-card">
                  <div className="step-badge">1</div>
                  <h3>On-device pattern extraction</h3>
                  <p>Quick logs and deeper pattern analysis run inside Chrome with Gemini Nano (ONLY_ON_DEVICE).</p>
                </div>
                <div className="obsidian-card">
                  <div className="step-badge">2</div>
                  <h3>Reviewed cloud insights</h3>
                  <p>You edit the extracted pattern summary before sending. Sensitive details are redacted before the cloud call.</p>
                </div>
              </div>
            </section>
          </>
        )}

        {isMode && (
          <>
            <div className="workspace-head">
              <div>
                <h1>{mode === 'finance' ? 'Finance' : 'Health'}</h1>
                <p>
                  {mode === 'finance'
                    ? `$${totalSpend.toFixed(0)} spent this week · ${progress}% of goal`
                    : `Avg severity ${avgSev} · ${hea.length} notes this week`}
                </p>
              </div>
              <button className="btn" onClick={loadStory}>Load story demo</button>
            </div>

            {nano !== 'available' && (
              <div className="banner">
                On-device model is {nanoText}. Pattern extraction will use local rules or the optional cloud fallback.
              </div>
            )}
            {!firebaseConfigured && (
              <div className="banner">Add your Firebase config in .env to enable AI features.</div>
            )}

            <div className="card" style={{ marginBottom: 18 }}>
              <label className="toggle">
                <input type="checkbox" checked={allowFallback} onChange={(e) => setAllowFallback(e.target.checked)} />
                <span>Allow cloud fallback when Nano is unavailable (PREFER_ON_DEVICE)</span>
              </label>
            </div>

            <div className="workspace-grid">
              <div className="stack">
                <form className="card" onSubmit={quickLog}>
                  <div className="card-label">Quick log (on-device)</div>
                  <div className="form-row">
                    <input
                      placeholder={mode === 'finance' ? 'e.g. spent 42 on coffee' : 'e.g. headache 6/10'}
                      value={quick}
                      onChange={(e) => setQuick(e.target.value)}
                    />
                    <button type="button" className={`btn mic ${listening ? 'listening' : ''}`} onClick={startVoice}>
                      {listening ? 'Listening...' : 'Mic'}
                    </button>
                    <button type="submit" className="btn primary" disabled={!!busy}>
                      {busy === 'quick' ? 'Parsing...' : 'Log it'}
                    </button>
                  </div>
                  <div className="hint">
                    Parsed on this device. {quickRun && `${SOURCE_LABEL[quickRun.source]} · ${quickRun.ms}ms`}
                  </div>
                </form>

                <form className="card" onSubmit={addEntry}>
                  <div className="card-label">Add entry manually</div>
                  <div className="form-row">
                    {mode === 'finance' ? (
                      <>
                        <input placeholder="Amount" type="number" value={form.amount} onChange={set('amount')} />
                        <input placeholder="Category" value={form.category} onChange={set('category')} />
                      </>
                    ) : (
                      <>
                        <input placeholder="Symptom" value={form.symptom} onChange={set('symptom')} />
                        <label className="range-label">
                          Severity {form.severity}
                          <input type="range" min="1" max="10" value={form.severity} onChange={set('severity')} />
                        </label>
                      </>
                    )}
                    <input placeholder="Note (stays local)" value={form.note} onChange={set('note')} />
                    <button type="submit" className="btn dark">Save</button>
                  </div>
                </form>

                <div className="card">
                  <div className="card-label">Paste statements (on-device)</div>
                  <textarea value={pasteText} onChange={(e) => setPasteText(e.target.value)} rows={3} placeholder="Paste bank SMS or notes, one per line" />
                  <button type="button" className="btn" style={{ marginTop: 8 }} onClick={importPaste} disabled={!!busy}>
                    {busy === 'paste' ? 'Importing...' : 'Import'}
                  </button>
                </div>

                <div className="card">
                  <div className="card-label">Recent entries</div>
                  {current.length === 0 && (
                    <div className="empty-state">
                      <div className="big">No entries yet</div>
                      <div>Log your first one above. Everything stays on this device.</div>
                    </div>
                  )}
                  {current.slice(0, 5).map((x) => (
                    <div key={x.id} className="row-item">
                      <span className="row-date">{x.date}</span>
                      <span>
                        {mode === 'finance' ? `$${x.amount} · ${x.category}` : `${x.symptom} · ${x.severity}`}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="card">
                  <div className="card-label">What-if (on-device)</div>
                  <div className="form-row">
                    <input
                      placeholder={mode === 'finance' ? 'e.g. cut coffee to twice a week' : 'e.g. sleep 30 min earlier'}
                      value={whatIf}
                      onChange={(e) => setWhatIf(e.target.value)}
                    />
                    <button type="button" className="btn" onClick={runWhatIf} disabled={!!busy}>
                      {busy === 'whatif' ? 'Thinking...' : 'Simulate'}
                    </button>
                  </div>
                  {whatIfResult && <div className="hint" style={{ marginTop: 10 }}>{whatIfResult}</div>}
                </div>
              </div>

              <div className="stack">
                <div className="card">
                  <div className="card-label">Extract patterns</div>
                  <button className="btn primary" onClick={extractPatterns} disabled={!!busy}>
                    {busy === 'extract' ? 'Extracting...' : 'Extract on-device'}
                  </button>
                  {patterns && <div style={{ marginTop: 12, whiteSpace: 'pre-wrap', fontSize: '0.9rem' }}>{patterns}</div>}
                  {patterns && (
                    <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button className="btn" onClick={runWhy} disabled={!!busy}>Why this pattern</button>
                      <button className="btn" onClick={runCompare} disabled={!!busy}>Compare local vs cloud</button>
                      <button className="btn" onClick={runRedTeam} disabled={!!busy}>Red-team attack</button>
                    </div>
                  )}
                  {whyResult && <div className="hint" style={{ marginTop: 10 }}>{whyResult}</div>}
                  {redTeamResult && <div className="hint" style={{ marginTop: 10, color: '#92400e' }}>{redTeamResult}</div>}
                  {compareResult && (
                    <div style={{ marginTop: 12, fontSize: '0.85rem' }}>
                      <div><b>On-device:</b> {compareResult.local}</div>
                      <div style={{ marginTop: 6 }}><b>Cloud:</b> {compareResult.cloud}</div>
                    </div>
                  )}
                  {patternsRun && <div className="hint">{SOURCE_LABEL[patternsRun.source]} · {patternsRun.ms}ms</div>}
                </div>

                {patterns && (
                  <div className="card">
                    <div className="card-label">Send reviewed patterns to cloud</div>
                    <div style={{ marginBottom: 8, fontSize: '0.82rem' }}>
                      Privacy level: <select value={privacyLevel} onChange={(e) => setPrivacyLevel(Number(e.target.value))}>
                        <option value={1}>Exact shares</option>
                        <option value={2}>Bucketed ranges</option>
                        <option value={3}>Category names only</option>
                      </select>
                    </div>
                    <textarea value={patterns} onChange={(e) => setPatterns(e.target.value)} rows={4} />
                    {leaks.length > 0 && (
                      <div style={{ marginTop: 8, padding: '8px 12px', background: '#fffbeb', borderRadius: 8, fontSize: '0.82rem', color: '#92400e' }}>
                        Possible sensitive items: {leaks.join(', ')}
                        <button type="button" className="btn" style={{ marginLeft: 8, padding: '4px 10px', fontSize: '0.78rem' }} onClick={scrub}>Scrub</button>
                      </div>
                    )}
                    <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
                      <button className="btn primary" onClick={getCloudInsight} disabled={!!busy || !online} title={!online ? 'Reconnect to send to cloud' : ''}>
                        {busy === 'cloud' ? 'Sending...' : online ? 'Get insights' : 'Offline'}
                      </button>
                      <button className="btn" onClick={() => setShowDiff(!showDiff)}>Privacy diff</button>
                    </div>
                    {showDiff && (
                      <div style={{ marginTop: 12, fontSize: '0.82rem', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                        <div>
                          <div style={{ fontWeight: 600, marginBottom: 4 }}>Stays local</div>
                          <pre style={{ whiteSpace: 'pre-wrap', background: '#f8f6f3', padding: 8, borderRadius: 8 }}>{patterns}</pre>
                        </div>
                        <div>
                          <div style={{ fontWeight: 600, marginBottom: 4 }}>Sent to cloud</div>
                          <pre style={{ whiteSpace: 'pre-wrap', background: '#f8f6f3', padding: 8, borderRadius: 8 }}>{outbound}</pre>
                        </div>
                      </div>
                    )}
                    {insight && (
                      <div style={{ marginTop: 12 }}>
                        {typeof insight === 'string' ? (
                          <div style={{ fontSize: '0.9rem', whiteSpace: 'pre-wrap' }}>{insight}</div>
                        ) : (
                          <div>
                            {insight.headline && <div style={{ fontWeight: 700, marginBottom: 10 }}>{insight.headline}</div>}
                            {(insight.insights || []).map((item, i) => (
                              <div key={i} style={{ marginBottom: 12, padding: 12, background: 'rgba(255,255,255,0.5)', borderRadius: 10 }}>
                                <div style={{ fontWeight: 600 }}>{item.title}</div>
                                <div style={{ fontSize: '0.88rem', color: 'var(--ink-muted)', margin: '4px 0' }}>{item.detail}</div>
                                {item.action && <div style={{ fontSize: '0.85rem', color: 'var(--teal)', fontWeight: 600 }}>{item.action}</div>}
                              </div>
                            ))}
                            {insight.experiment && <div style={{ marginTop: 8, fontSize: '0.88rem' }}><b>Experiment:</b> {insight.experiment}</div>}
                          </div>
                        )}
                        {typeof insight === 'object' && (
                          <button className="btn" style={{ marginTop: 10 }} onClick={pinExperiment}>Pin 7-day experiment</button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div className="card">
                  <div className="card-label">Privacy</div>
                  <div className="card-sub">{reduction}% of data kept local · {totalSent} B sent</div>
                  <div style={{ marginTop: 6, fontSize: '0.85rem' }}>Network requests this session: {networkCount}</div>
                  <div style={{ marginTop: 10, fontSize: '0.85rem', color: 'var(--ink-muted)' }}>
                    A standard cloud app would have uploaded {rawCount} raw logs.<br />
                    LocalPatterns sent {sentWords} words (0 raw amounts).
                  </div>
                  <button className="btn" style={{ marginTop: 10 }} onClick={exportProof}>Export proof</button>
                </div>
              </div>
            </div>

            <div className="actions-footer">
              <button className="btn" onClick={exportData}>Export</button>
              <button className="btn" onClick={resetDemo}>Reset demo</button>
              <button className="btn" onClick={clearAll}>Clear all</button>
            </div>
          </>
        )}

        <div className="disclaimer">LocalPatterns · Privacy-first hybrid AI · App Check · Remote Config v{cloudPromptVersion} · #BuildHybridAI</div>
      </main>
    </div>
  );
}
