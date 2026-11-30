import { useState, useEffect, useMemo, useRef } from 'react';
import { onDeviceModel, cloudModel, hybridModel, plainCloudModel, firebaseConfigured, cloudPromptVersion } from './firebase';
import { summarize, localPatterns, parseQuickLog, coerceEntry, weekSeries, buildWhatIfPrompt, coarseSummary, STORY_ENTRIES } from './patterns';
import { scanSensitive, redactText, collectPrivateTerms, collectLabelTerms, applyPrivacyLevel } from './privacy';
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

// Experiments are kept per tab: { finance: {...}, health: {...} }.
function loadExperiments() {
  try {
    const saved = JSON.parse(localStorage.getItem(EXPERIMENT_KEY) || 'null');
    if (saved && saved.title) return { [saved.mode || 'finance']: saved }; // older single-experiment format
    if (saved && typeof saved === 'object') return saved;
  } catch {}
  return {};
}

const CONSENT_KEY = 'localpatterns-cloud-consent';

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
  const [experiments, setExperiments] = useState(loadExperiments);
  const [cloudConsent, setCloudConsent] = useState(() => localStorage.getItem(CONSENT_KEY) === 'yes');
  const [askConsent, setAskConsent] = useState('');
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
  const [showDiff, setShowDiff] = useState(true);
  const [listening, setListening] = useState(false);
  const [redTeamResult, setRedTeamResult] = useState('');
  const [networkCount, setNetworkCount] = useState(0);
  const [privacyLevel, setPrivacyLevel] = useState(1);
  const [pasteText, setPasteText] = useState('');
  const [showSettings, setShowSettings] = useState(false);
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
        // Same English text options the Firebase AI Logic SDK uses, so Chrome
        // doesn't warn about a missing output language.
        const english = [{ type: 'text', languages: ['en'] }];
        setNano(await window.LanguageModel.availability({ expectedInputs: english, expectedOutputs: english }));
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
    localStorage.setItem(EXPERIMENT_KEY, JSON.stringify(experiments));
  }, [experiments]);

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
    setShowDiff(true);
    setRedTeamResult('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const mode = view === 'health' ? 'health' : 'finance';
  const isMode = view === 'finance' || view === 'health';

  // Words from private notes, and the user's own labels, drive redaction.
  const privacyOpts = useMemo(() => {
    const privateTerms = collectPrivateTerms(entries);
    return { privateTerms, labelTerms: collectLabelTerms(entries, privateTerms) };
  }, [entries]);

  // Same scanner as the redaction, so Scrub always clears what is flagged.
  const leaks = useMemo(() => {
    const seen = new Map();
    scanSensitive(patterns, { ...privacyOpts, hideHealth: true }).found.forEach((f) => {
      const key = f.text.toLowerCase();
      if (!seen.has(key)) seen.set(key, `${f.text} (${f.type})`);
    });
    return [...seen.values()];
  }, [patterns, privacyOpts]);

  const scrub = async () => {
    let extraTerms = [];
    // When Nano is ready, it also looks for names and places the rules miss. Runs on-device.
    if (onDeviceModel && nano === 'available') {
      setBusy('scrub');
      try {
        const r = await onDeviceModel.generateContent(`List every personal name, place, street, organization or merchant in the text. Reply with only a JSON array of strings, or [] if there are none.\n\nText: ${patterns}`);
        const arr = JSON.parse(r.response.text().replace(/```json|```/g, '').trim());
        if (Array.isArray(arr)) {
          extraTerms = arr.filter((t) => typeof t === 'string' && t.length < 40 && !privacyOpts.labelTerms.has(t.toLowerCase()));
        }
        log({ where: 'on_device', what: 'Nano checked for names and places', sent: 0, payload: '' });
      } catch {}
      setBusy('');
    }
    setPatterns(scanSensitive(patterns, { ...privacyOpts, hideHealth: true, extraTerms }).out);
  };

  const experiment = experiments[mode] || null;

  const pinExperiment = () => {
    if (!insight || typeof insight !== 'object') return;
    const exp = {
      mode,
      title: insight.experiment || insight.headline || '7-day experiment',
      actions: (insight.insights || []).slice(0, 3).map(i => i.action || i.title),
      start: new Date().toISOString().slice(0, 10),
      days: 7,
    };
    setExperiments((all) => ({ ...all, [mode]: exp }));
  };

  // Without Nano, PREFER_ON_DEVICE runs in the cloud. Ask once before that happens.
  // "Force cloud" simulates a browser without Nano, so it asks too.
  const needsConsent = () => (allowFallback || nano !== 'available') && !cloudConsent;

  const allowCloud = () => {
    localStorage.setItem(CONSENT_KEY, 'yes');
    setCloudConsent(true);
    const pending = askConsent;
    setAskConsent('');
    if (pending === 'extract') extractPatterns(true);
    if (pending === 'whatif') runWhatIf(true);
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
      const r = await model.generateContent(`You are a red-team attacker. Read this summary and list what personal details you could still infer (names, places, employers, specific conditions). Give a residual risk score from 1-10. Stay brief.\n\nSummary: ${patterns.replace(/\*\*/g, '')}`);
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
    const shape = mode === 'finance' ? '{\"amount\": number, \"category\": string}' : '{\"symptom\": string, \"severity\": integer 1-10}';
    let parsed = null;
    let source = 'rules';
    try {
      if (!onDeviceModel) throw new Error('not configured');
      const r = await onDeviceModel.generateContent(`Extract one ${mode} log entry from the text. Use a short generic ${mode === 'finance' ? 'category such as Coffee, Dining, Groceries, Transport, Bills, Shopping' : 'symptom such as Headache, Migraine, Tired, Back pain, Poor sleep, Stress'}. Never include people's names, places or shop names. Reply with only JSON shaped like ${shape}.\n\nText: ${text}`);
      parsed = coerceEntry(r.response.text(), mode, text);
      if (parsed) source = r.response.inferenceSource || 'on_device';
    } catch {}
    if (!parsed) {
      parsed = parseQuickLog(text, mode);
      source = 'rules';
    }
    if (!parsed) {
      setError('Could not find the details. Try \"42 coffee\" or \"headache 6/10\".');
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
  const weekCutoff = Date.now() - 7 * 864e5;
  const weekFin = fin.filter(x => new Date(x.date).getTime() >= weekCutoff);
  const weekHea = hea.filter(x => new Date(x.date).getTime() >= weekCutoff);
  const totalSpend = weekFin.reduce((s, x) => s + (x.amount || 0), 0);
  const avgSev = weekHea.length ? (weekHea.reduce((s, x) => s + (x.severity || 0), 0) / weekHea.length).toFixed(1) : 0;
  const goal = goals[mode] || 0;
  // Not capped, so going over budget shows as e.g. 143%.
  const progress = Math.round((totalSpend / (goal || 1)) * 100);

  // Category names are cleaned too, so a name typed into a label can't leak.
  const coarse = useMemo(() => coarseSummary(summary, privacyOpts), [summary, privacyOpts]);

  const useLocalRules = () => {
    setAskConsent('');
    setPatterns(localPatterns(summary));
    setPatternsRun({ source: 'rules', ms: 0 });
    log({ where: 'rules', what: 'Extracted patterns with local rules', sent: 0, payload: '' });
  };

  const extractPatterns = async (consented = false) => {
    if (!consented && needsConsent()) {
      setAskConsent('extract');
      return;
    }
    setBusy('extract');
    setError('');
    setInsight(null);
    setInsightRun(null);
    setWhyResult('');
    const start = performance.now();
    const prompt = `You are analyzing private ${mode} data that never left this device. Identify 3 meaningful patterns from these rounded shares and trends only. Do not invent exact amounts. Do not use markdown. Keep it short and concrete.\n\nData: ${JSON.stringify(coarse)}`;
    try {
      const model = allowFallback ? plainCloudModel : hybridModel;
      if (!model) throw new Error('Firebase not configured');
      const result = await model.generateContent(prompt);
      const source = result.response.inferenceSource || 'on_device';
      setPatterns(result.response.text().replace(/\*\*/g, '').trim());
      setPatternsRun({ source, ms: Math.round(performance.now() - start) });
      if (source === 'in_cloud') setNetworkCount(c => c + 1);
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

  // Names, places, merchants, contact details and amounts are always removed.
  // Health terms are removed when the user presses Scrub.
  const outbound = applyPrivacyLevel(redactText(patterns.replace(/\*\*/g, ''), privacyOpts), privacyLevel);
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

  const runWhatIf = async (consented = false) => {
    if (!whatIf.trim()) return;
    if (!consented && needsConsent()) {
      setAskConsent('whatif');
      return;
    }
    setBusy('whatif');
    setWhatIfResult('');
    try {
      const model = allowFallback ? plainCloudModel : hybridModel;
      if (!model) throw new Error('no model');
      // Only coarse shares and a redacted question, because this can run in the cloud.
      const prompt = buildWhatIfPrompt(mode, redactText(whatIf, privacyOpts), coarse);
      const r = await model.generateContent(prompt);
      const source = r.response.inferenceSource || 'on_device';
      setWhatIfResult(r.response.text().replace(/\*\*/g, '').trim());
      if (source === 'in_cloud') setNetworkCount((c) => c + 1);
      log({
        where: source,
        what: 'What-if simulation',
        sent: source === 'in_cloud' ? new Blob([prompt]).size : 0,
        payload: source === 'in_cloud' ? prompt : '',
      });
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
      const r = await model.generateContent(`Explain briefly which local patterns most influenced this summary. Stay high-level. Do not list exact amounts.\n\nSummary: ${patterns.replace(/\*\*/g, '')}`);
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
      const cloud = plainCloudModel ? await plainCloudModel.generateContent(prompt) : null;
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
      setExperiments({});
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
      {showSettings && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 100,
          display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: 80
        }} onClick={() => setShowSettings(false)}>
          <div className="card" style={{maxWidth: 420, width: '90%', position: 'relative'}} onClick={(e) => e.stopPropagation()}>
            <div className="card-label">Settings</div>
            <label style={{display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16}}>
              <input type="checkbox" checked={allowFallback} onChange={(e) => setAllowFallback(e.target.checked)} />
              Force cloud (simulate no Nano)
            </label>
            <div style={{fontSize: '0.85rem', marginBottom: 8}}>Privacy level for cloud send</div>
            <select value={privacyLevel} onChange={(e) => setPrivacyLevel(Number(e.target.value))} style={{marginBottom: 16, width: '100%'}}>
              <option value={1}>Exact shares</option>
              <option value={2}>Bucketed ranges</option>
              <option value={3}>Category names only</option>
            </select>
            <div style={{display: 'flex', gap: 8, justifyContent: 'flex-end'}}>
              <button className="btn" onClick={() => setShowSettings(false)}>Close</button>
            </div>
          </div>
        </div>
      )}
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
            <button type="button" className="status-chip" onClick={() => setShowSettings(!showSettings)} title="Settings">
              ⚙
            </button>
            <span className="status-chip" title="Raw entries never leave this browser">
              🔒 Local · {rawCount} entries
            </span>
            <span className="status-chip">
              <span className={`dot ${nano === 'available' ? 'ok' : ''}`} />
              Nano {nanoText}
            </span>
            <span className="status-chip" title={online ? 'Cloud calls available' : 'On-device only. Cloud send disabled.'}>
              <span className={`dot ${online ? 'ok' : ''}`} />
              {online ? 'Online' : 'Offline'}
            </span>
          </div>
        </header>
      </div>

      <main className="content">
        {view === 'home' && (
          <>
            <section className="hero">
              <div className="eyebrow">Privacy-first hybrid AI</div>
              <h1>Log health and spending. Keep every detail on this device.</h1>
              <p className="lead">Gemini Nano finds the patterns locally. You review them. Only a cleaned summary ever leaves this browser.</p>
              <div className="hero-actions">
                <button className="btn primary" onClick={() => switchView('finance')}>Try Finance</button>
                <button className="btn" onClick={() => switchView('health')}>Try Health</button>
              </div>
            </section>

            <ScrollStory />

            <div className="metric-row">
              <div className="metric-card">
                <div className="metric-value">{rawCount}</div>
                <div className="metric-label">Entries kept local</div>
              </div>
              <div className="metric-card">
                <div className="metric-value">{totalSent}</div>
                <div className="metric-label">Bytes sent to cloud</div>
              </div>
              <div className="metric-card">
                <div className="metric-value">{networkCount}</div>
                <div className="metric-label">Cloud calls this session</div>
              </div>
            </div>

            <section className="how">
              <h2>How it works</h2>
              <div className="how-grid">
                <div>
                  <h3>1. Log privately</h3>
                  <p>Type, speak, or paste. Raw amounts and notes stay in localStorage.</p>
                </div>
                <div>
                  <h3>2. Extract on-device</h3>
                  <p>Gemini Nano (via Firebase AI Logic) finds patterns without a network call.</p>
                </div>
                <div>
                  <h3>3. Review then cloud</h3>
                  <p>You scrub sensitive details. Only the cleaned summary goes to the cloud model.</p>
                </div>
              </div>
            </section>
          </>
        )}

        {isMode && (
          <div className="mode-layout">
              <div className="card" style={{gridColumn: '1 / -1', marginBottom: 8}}>
                <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12}}>
                  <div>
                    <div style={{fontSize: '0.8rem', color: '#6b7280', textTransform: 'uppercase'}}>{mode}</div>
                    <div style={{fontSize: '1.8rem', fontWeight: 700}}>
                      {mode === 'finance' ? `$${totalSpend.toFixed(0)}` : avgSev}
                    </div>
                    <div style={{fontSize: '0.85rem', color: '#6b7280'}}>
                      {mode === 'finance'
                        ? `spent in the last 7 days · ${progress}% of $${goal} budget${progress > 100 ? ' (over)' : ''}`
                        : `avg severity in the last 7 days · goal ${goal} or lower${Number(avgSev) > goal ? ' (above goal)' : ' (on track)'}`}
                    </div>
                  </div>
                  {experiment && (
                    <div style={{background: '#f0fdf4', padding: '10px 14px', borderRadius: 12, fontSize: '0.85rem'}}>
                      <div style={{fontWeight: 600}}>7-day experiment</div>
                      <div>{experiment.title}</div>
                      <div style={{marginTop: 4, color: '#047857'}}>{experiment.actions?.[0] || ''}</div>
                    </div>
                  )}
                </div>
              </div>
              {nano !== 'available' && (
                <div className="card" style={{gridColumn: '1 / -1', background: '#fffbeb', border: '1px solid #fde68a', padding: '12px 20px'}}>
                  <div className="card-label">Nano status</div>
                  <div style={{fontSize: '0.9rem'}}>
                    Gemini Nano is currently <b>{nano}</b>.
                    {allowFallback
                      ? ` Force cloud is on, so patterns will come from the cloud${cloudConsent ? '' : ' after you allow it'}.`
                      : cloudConsent
                        ? ' Patterns will use the cloud automatically (you allowed this).'
                        : ' You will be asked before anything is sent to the cloud.'}
                  </div>
                </div>
              )}

            <div className="stack">
              <div className="card">
                <div className="card-label">Quick log</div>
                <form onSubmit={quickLog} style={{ display: 'flex', gap: 8 }}>
                  <input value={quick} onChange={(e) => setQuick(e.target.value)} placeholder={mode === 'finance' ? '42 coffee' : 'headache 6/10'} />
                  <button type="submit" className="btn primary" disabled={!!busy}>{busy === 'quick' ? '...' : 'Add'}</button>
                  <button type="button" className="btn" onClick={startVoice} disabled={listening}>{listening ? 'Listening...' : 'Mic'}</button>
                </form>
                {quickRun && <div className="hint">{SOURCE_LABEL[quickRun.source]} · {quickRun.ms}ms</div>}
              </div>

              <div className="card">
                <div className="card-label">Manual entry</div>
                <form onSubmit={addEntry}>
                  {mode === 'finance' ? (
                    <>
                      <input type="number" value={form.amount} onChange={set('amount')} placeholder="Amount" />
                      <input value={form.category} onChange={set('category')} placeholder="Category" />
                    </>
                  ) : (
                    <>
                      <input value={form.symptom} onChange={set('symptom')} placeholder="Symptom" />
                      <input type="range" min="1" max="10" value={form.severity} onChange={set('severity')} />
                    </>
                  )}
                  <input value={form.note} onChange={set('note')} placeholder="Note (optional)" />
                  <button type="submit" className="btn">Save</button>
                </form>
              </div>

              <div className="card">
                <div className="card-label">Paste statements</div>
                <textarea value={pasteText} onChange={(e) => setPasteText(e.target.value)} rows={3} placeholder="Paste bank SMS or notes" />
                <button className="btn" onClick={importPaste} disabled={!!busy}>Import</button>
              </div>

              <div className="card">
                <div className="card-label">Recent entries</div>
                {current.slice(0, 8).map((x) => (
                  <div key={x.id} className="entry-row" style={{alignItems: 'center'}}>
                    <span style={{fontSize: '0.8rem', color: '#6b7280'}}>{x.date}</span>
                    <span style={{flex: 1, marginLeft: 12}}>{mode === 'finance' ? `$${x.amount} · ${x.category}` : `${x.symptom} · ${x.severity}/10`}</span>
                    <button type="button" className="btn" style={{padding: '2px 8px', fontSize: '0.75rem'}} onClick={() => save(entries.filter(e => e.id !== x.id))}>✕</button>
                  </div>
                ))}
                {current.length === 0 && <div className="hint">No entries yet. Use Quick log above.</div>}
              </div>

              <div className="card">
                <div className="card-label">What-if</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input value={whatIf} onChange={(e) => setWhatIf(e.target.value)} placeholder="What if I cut coffee?" />
                  <button className="btn" onClick={() => runWhatIf()} disabled={!!busy}>Ask</button>
                </div>
                {askConsent === 'whatif' && (
                  <div className="consent">
                    Gemini Nano isn't available in this browser. To answer, the app would send your question (with names and amounts removed) and rounded category shares to Gemini in the cloud.
                    <div className="consent-actions">
                      <button className="btn primary" onClick={allowCloud}>Allow cloud</button>
                      <button className="btn" onClick={() => setAskConsent('')}>Not now</button>
                    </div>
                  </div>
                )}
                {whatIfResult && <div className="hint" style={{ marginTop: 10 }}>{whatIfResult}</div>}
              </div>
            </div>

            <div className="stack">
              <div className="card">
                <label className="status-chip" style={{cursor: 'pointer'}}>
                  <input type="checkbox" checked={allowFallback} onChange={(e) => setAllowFallback(e.target.checked)} style={{marginRight: 6}} />
                  Force cloud (simulate no Nano)
                </label>
              </div>

              <div className="card">
                <div className="card" style={{marginBottom: 16}}>
                  <div className="card-label">This week</div>
                  <svg viewBox="0 0 280 80" style={{width: '100%', height: 80}}>
                    {week.map((d, i) => {
                      const h = Math.max(4, (d.value / weekMax) * 60);
                      return (
                        <g key={d.key}>
                          <rect x={i * 40 + 8} y={70 - h} width="24" height={h} rx="4" fill="#10b981" opacity="0.85" />
                          <text x={i * 40 + 20} y="78" textAnchor="middle" fontSize="9" fill="#666">{d.label}</text>
                        </g>
                      );
                    })}
                  </svg>
                </div>

                <div className="card" style={{marginBottom: 16, background: '#f8fafc'}}>
                  <div style={{display: 'flex', gap: 12, fontSize: '0.85rem', alignItems: 'center'}}>
                    <span style={{background: '#10b981', color: 'white', padding: '4px 10px', borderRadius: 99}}>1. Find patterns</span>
                    <span>→</span>
                    <span style={{background: patterns ? '#0ea5e9' : '#e5e7eb', color: patterns ? 'white' : '#6b7280', padding: '4px 10px', borderRadius: 99}}>2. Review</span>
                    <span>→</span>
                    <span style={{background: insight ? '#8b5cf6' : '#e5e7eb', color: insight ? 'white' : '#6b7280', padding: '4px 10px', borderRadius: 99}}>3. Cloud insights</span>
                  </div>
                  <div className="hint" style={{marginTop: 8}}>On-device extraction → you review → only cleaned text goes to cloud</div>
                </div>

                <div className="card-label">Extract patterns</div>
                <button className="btn primary" onClick={() => extractPatterns()} disabled={!!busy}>
                  {busy === 'extract' ? 'Extracting...' : nano === 'available' && !allowFallback ? 'Extract on-device' : 'Extract patterns'}
                </button>
                {askConsent === 'extract' && (
                  <div className="consent">
                    <b>Gemini Nano isn't available in this browser.</b> To find patterns, the app can send this to Gemini in the cloud. No amounts, notes or names are included:
                    <pre>{JSON.stringify(coarse, null, 2)}</pre>
                    <div className="consent-actions">
                      <button className="btn primary" onClick={allowCloud}>Allow cloud</button>
                      <button className="btn" onClick={useLocalRules}>Use local rules only</button>
                    </div>
                  </div>
                )}
                {patterns && (
                    <div style={{ marginTop: 12 }}>
                      <div style={{display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8}}>
                        {summary.classes.slice(0, 4).map(c => (
                          <span key={c.name} style={{background: '#f0fdf4', padding: '4px 10px', borderRadius: 99, fontSize: '0.8rem'}}>{c.name} {c.share}%</span>
                        ))}
                      </div>
                      <div style={{ whiteSpace: 'pre-wrap', fontSize: '0.9rem' }}>{patterns.replace(/\*\*/g, '')}</div>
                    </div>
                  )}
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
                {patternsRun && (
                      <div className="hint" style={{display: 'flex', alignItems: 'center', gap: 8, marginTop: 8}}>
                        <span style={{background: patternsRun.source === 'in_cloud' ? '#8b5cf6' : '#10b981', color: 'white', padding: '2px 8px', borderRadius: 99, fontSize: '0.75rem'}}>
                          {patternsRun.source === 'in_cloud' ? 'Cloud' : 'Nano'}
                        </span>
                        <span>{patternsRun.ms}ms</span>
                        {patternsRun.source === 'in_cloud' && (
                          <span style={{color: '#92400e'}}>
                            {allowFallback ? '· forced cloud' : '· Nano unavailable → Cloud'}
                          </span>
                        )}
                      </div>
                    )}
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
                  <textarea value={patterns.replace(/\*\*/g, '')} onChange={(e) => setPatterns(e.target.value)} rows={4} />
                  {leaks.length > 0 && (
                    <div style={{ marginTop: 8, padding: '8px 12px', background: '#fffbeb', borderRadius: 8, fontSize: '0.82rem', color: '#92400e' }}>
                      Possible sensitive items: {leaks.join(', ')}
                      <button type="button" className="btn" style={{ marginLeft: 8, padding: '4px 10px', fontSize: '0.78rem' }} onClick={scrub} disabled={busy === 'scrub'}>{busy === 'scrub' ? 'Checking…' : 'Scrub'}</button>
                      <div style={{ marginTop: 4 }}>Names, places, merchants, contact details and amounts are removed before sending. Scrub also hides health terms.</div>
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
                        <pre style={{ whiteSpace: 'pre-wrap', background: '#f0fdf4', padding: 8, borderRadius: 8 }}>{outbound}</pre>
                      </div>
                    </div>
                  )}
                  {insight && (
                    <div style={{ marginTop: 16 }}>
                      {typeof insight === 'object' && insight.headline && <div style={{ fontWeight: 600, marginBottom: 8 }}>{insight.headline}</div>}
                      {typeof insight === 'object' && Array.isArray(insight.insights) && insight.insights.map((ins, i) => (
                        <div key={i} style={{ marginBottom: 10, padding: 10, background: '#f8f6f3', borderRadius: 8 }}>
                          <div style={{ fontWeight: 600 }}>{ins.title}</div>
                          <div style={{ fontSize: '0.85rem', marginTop: 4 }}>{ins.detail}</div>
                          {ins.action && <div style={{ fontSize: '0.82rem', marginTop: 4, color: '#047857' }}>{ins.action}</div>}
                        </div>
                      ))}
                      {typeof insight === 'string' && <pre style={{ whiteSpace: 'pre-wrap' }}>{insight}</pre>}
                      {typeof insight === 'object' && insight.experiment && (
                        <button className="btn" style={{ marginTop: 8 }} onClick={pinExperiment}>Pin 7-day experiment</button>
                      )}
                    </div>
                  )}
                  {insightRun && <div className="hint">{SOURCE_LABEL[insightRun.source]} · {insightRun.ms}ms</div>}
                </div>
              )}

              <div className="card">
                <div className="card-label">Privacy</div>
                <div className="hint">0 raw entries sent · {networkCount} cloud calls · {totalSent} B</div>
                {ledger.slice(0, 4).map((l, i) => (
                  <div key={i} className="entry-row" onClick={() => setOpenRow(openRow === i ? null : i)} style={{ cursor: 'pointer' }}>
                    <span>{l.t}</span>
                    <span>{l.what} · {l.where}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="footer-actions">
          <button className="btn" onClick={loadStory}>Load story data</button>
          <button className="btn" onClick={resetDemo}>Reset demo</button>
          <button className="btn" onClick={exportData}>Export</button>
          <button className="btn" onClick={exportProof}>Export proof</button>
          <button className="btn" onClick={clearAll}>Clear all</button>
        </div>

        {error && <div className="error">{error}</div>}

        <div className="disclaimer">LocalPatterns · Privacy-first hybrid AI · App Check · Remote Config v{cloudPromptVersion} · #BuildHybridAI</div>
      </main>
    </div>
  );
}
