import { useState, useEffect } from 'react';
import { onDeviceModel, cloudModel } from './firebase';

export default function App() {
  const [mode, setMode] = useState('finance');
  const [entries, setEntries] = useState([]);
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('');
  const [note, setNote] = useState('');
  const [symptom, setSymptom] = useState('');
  const [severity, setSeverity] = useState(5);
  const [patterns, setPatterns] = useState('');
  const [insight, setInsight] = useState('');
  const [source, setSource] = useState('');
  const [loading, setLoading] = useState(false);
  const [nanoStatus, setNanoStatus] = useState('checking...');
  const [latency, setLatency] = useState(null);

  useEffect(() => {
    const saved = localStorage.getItem('localpatterns-entries');
    if (saved) {
      setEntries(JSON.parse(saved));
    } else {
      const samples = [
        { id: 1, type: 'finance', date: '2026-11-25', amount: 42, category: 'Coffee', note: 'Office' },
        { id: 2, type: 'finance', date: '2026-11-24', amount: 128, category: 'Groceries', note: 'Weekly' },
        { id: 3, type: 'finance', date: '2026-11-23', amount: 65, category: 'Transport', note: 'Uber' },
        { id: 4, type: 'finance', date: '2026-11-22', amount: 210, category: 'Dining', note: 'Dinner out' },
        { id: 5, type: 'health', date: '2026-11-25', symptom: 'Headache', severity: 6, note: 'After long meeting' },
        { id: 6, type: 'health', date: '2026-11-24', symptom: 'Tired', severity: 4, note: 'Poor sleep' },
        { id: 7, type: 'health', date: '2026-11-23', symptom: 'Back pain', severity: 5, note: 'Desk work' },
      ];
      setEntries(samples);
      localStorage.setItem('localpatterns-entries', JSON.stringify(samples));
    }

    async function checkNano() {
      try {
        if (window.LanguageModel) {
          const avail = await window.LanguageModel.availability();
          setNanoStatus(avail === 'available' ? 'available' : avail || 'unavailable');
        } else {
          setNanoStatus('Chrome 139+ required');
        }
      } catch {
        setNanoStatus('unavailable');
      }
    }
    checkNano();
  }, []);

  const saveEntries = (list) => {
    setEntries(list);
    localStorage.setItem('localpatterns-entries', JSON.stringify(list));
  };

  const addEntry = () => {
    if (mode === 'finance' && !amount) return;
    if (mode === 'health' && !symptom) return;

    const entry = {
      id: Date.now(),
      type: mode,
      date: new Date().toISOString().slice(0, 10),
      ...(mode === 'finance'
        ? { amount: Number(amount), category: category || 'Other', note }
        : { symptom, severity: Number(severity), note })
    };

    saveEntries([entry, ...entries]);
    setAmount(''); setCategory(''); setNote(''); setSymptom(''); setSeverity(5);
  };

  const extractPatterns = async () => {
    const relevant = entries.filter(e => e.type === mode);
    if (relevant.length === 0) return;
    setLoading(true);
    const start = performance.now();

    const summaryText = relevant.slice(0, 15).map(e => {
      if (e.type === 'finance') return `${e.date}: spent on ${e.category || 'misc'}`;
      return `${e.date}: noted symptom severity ${e.severity}/10`;
    }).join('\n');

    const prompt = mode === 'finance'
      ? `From these private spending notes, extract only high-level anonymized patterns (no exact amounts or personal details). Return 3-4 short bullet points:\n\n${summaryText}`
      : `From these private health notes, extract only high-level anonymized patterns (no specific symptoms that could identify someone). Return 3-4 short bullet points:\n\n${summaryText}`;

    try {
      const result = await onDeviceModel.generateContent(prompt);
      setPatterns(result.response.text());
      setSource(result.response.inferenceSource || 'on-device');
      setLatency(Math.round(performance.now() - start));
    } catch (err) {
      setPatterns('On-device extraction failed. Enable Gemini Nano in Chrome flags and retry.');
      setSource('error');
    }
    setLoading(false);
  };

  const getCloudInsight = async () => {
    if (!patterns) return;
    setLoading(true);
    const start = performance.now();

    const prompt = `Using only these anonymized patterns, give 3 practical, general insights. Do not ask for more personal data.\n\n${patterns}`;

    try {
      const result = await cloudModel.generateContent(prompt);
      setInsight(result.response.text());
      setSource(result.response.inferenceSource || 'cloud');
      setLatency(Math.round(performance.now() - start));
    } catch (err) {
      setInsight('Cloud insight failed. Check Firebase AI Logic and App Check.');
    }
    setLoading(false);
  };

  const current = entries.filter(e => e.type === mode);
  const totalSpend = current.filter(e => e.amount).reduce((s, e) => s + e.amount, 0);

  return (
    <div style={{ maxWidth: 920, margin: '0 auto', padding: '24px 16px' }}>
      <header style={{ textAlign: 'center', marginBottom: 24 }}>
        <h1 style={{ fontSize: 30, fontWeight: 700, background: 'linear-gradient(90deg, #34d399, #60a5fa)', WebkitBackgroundClip: 'text', color: 'transparent' }}>
          LocalPatterns
        </h1>
        <p style={{ color: '#9ca3af', marginTop: 4, fontSize: 15 }}>
          Your health & money stay local. Only anonymized patterns leave the device.
        </p>
        <div style={{ marginTop: 8, fontSize: 13, color: nanoStatus === 'available' ? '#34d399' : '#fbbf24' }}>
          Gemini Nano: {nanoStatus}
        </div>
      </header>

      <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginBottom: 18 }}>
        <button onClick={() => { setMode('finance'); setPatterns(''); setInsight(''); }} style={{ ...tab, background: mode === 'finance' ? '#1e40af' : '#1f2937' }}>Finance</button>
        <button onClick={() => { setMode('health'); setPatterns(''); setInsight(''); }} style={{ ...tab, background: mode === 'health' ? '#065f46' : '#1f2937' }}>Health</button>
      </div>

      <div style={{ background: '#161922', borderRadius: 14, padding: 16, marginBottom: 16, border: '1px solid #2d3348' }}>
        <h3 style={{ marginBottom: 10, fontSize: 16 }}>{mode === 'finance' ? 'Add expense' : 'Add health note'}</h3>
        {mode === 'finance' ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <input placeholder="Amount" type="number" value={amount} onChange={e => setAmount(e.target.value)} style={input} />
            <input placeholder="Category" value={category} onChange={e => setCategory(e.target.value)} style={input} />
            <input placeholder="Note" value={note} onChange={e => setNote(e.target.value)} style={{ ...input, minWidth: 140 }} />
          </div>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <input placeholder="Symptom" value={symptom} onChange={e => setSymptom(e.target.value)} style={{ ...input, flex: 1 }} />
            <span style={{ fontSize: 14 }}>Severity {severity}</span>
            <input type="range" min="1" max="10" value={severity} onChange={e => setSeverity(e.target.value)} />
            <input placeholder="Note" value={note} onChange={e => setNote(e.target.value)} style={input} />
          </div>
        )}
        <button onClick={addEntry} style={btn}>Save locally</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
        <div style={{ background: '#161922', borderRadius: 12, padding: 14, border: '1px solid #2d3348' }}>
          <div style={{ fontSize: 13, color: '#9ca3af' }}>Local entries</div>
          <div style={{ fontSize: 22, fontWeight: 600 }}>{current.length}</div>
          {mode === 'finance' && <div style={{ fontSize: 13, color: '#9ca3af' }}>Total ${totalSpend.toFixed(0)}</div>}
        </div>
        <div style={{ background: '#161922', borderRadius: 12, padding: 14, border: '1px solid #2d3348' }}>
          <div style={{ fontSize: 13, color: '#9ca3af' }}>Last action</div>
          <div style={{ fontSize: 14, marginTop: 4 }}>{source || '—'} {latency ? `· ${latency}ms` : ''}</div>
        </div>
      </div>

      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 13, color: '#9ca3af', marginBottom: 6 }}>Recent (never leaves device)</div>
        <div style={{ maxHeight: 160, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
          {current.slice(0, 6).map(e => (
            <div key={e.id} style={{ background: '#161922', padding: '7px 11px', borderRadius: 8, fontSize: 13, border: '1px solid #2d3348' }}>
              {e.date} · {mode === 'finance' ? `$${e.amount} ${e.category}` : `${e.symptom} (${e.severity}/10)`}
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
        <button onClick={extractPatterns} disabled={loading || current.length === 0} style={btnPrimary}>
          {loading ? 'Working...' : 'Extract Patterns (On-Device)'}
        </button>
        <button onClick={getCloudInsight} disabled={loading || !patterns} style={btnPrimary}>
          Get Insights (Cloud, Anonymized)
        </button>
      </div>

      {patterns && (
        <div style={{ background: '#161922', borderRadius: 12, padding: 14, marginBottom: 12, border: '1px solid #2d3348' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <h4>Anonymized Patterns</h4>
            <span style={badge}>{source}</span>
          </div>
          <div style={{ whiteSpace: 'pre-wrap', fontSize: 14, lineHeight: 1.55 }}>{patterns}</div>
        </div>
      )}

      {insight && (
        <div style={{ background: '#161922', borderRadius: 12, padding: 14, border: '1px solid #2d3348' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <h4>Cloud Insights</h4>
            <span style={badge}>{source}</span>
          </div>
          <div style={{ whiteSpace: 'pre-wrap', fontSize: 14, lineHeight: 1.55 }}>{insight}</div>
        </div>
      )}

      <footer style={{ textAlign: 'center', marginTop: 36, color: '#6b7280', fontSize: 12 }}>
        LocalPatterns · Raw data stays local · Firebase AI Logic Hybrid Inference
      </footer>
    </div>
  );
}

const btn = { marginTop: 10, background: '#374151', color: 'white', border: 'none', padding: '9px 16px', borderRadius: 8, cursor: 'pointer', fontSize: 14 };
const btnPrimary = { background: 'linear-gradient(90deg, #3b82f6, #8b5cf6)', color: 'white', border: 'none', padding: '10px 16px', borderRadius: 10, fontWeight: 600, cursor: 'pointer', fontSize: 14 };
const input = { background: '#0c0e14', color: '#e5e7eb', border: '1px solid #374151', borderRadius: 8, padding: '8px 10px', fontSize: 14 };
const tab = { padding: '8px 18px', borderRadius: 20, border: 'none', color: 'white', cursor: 'pointer', fontSize: 14 };
const badge = { background: '#1e40af', padding: '3px 9px', borderRadius: 10, fontSize: 11 };