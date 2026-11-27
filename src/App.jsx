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

  useEffect(() => {
    const saved = localStorage.getItem('localpatterns-entries');
    if (saved) setEntries(JSON.parse(saved));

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
      ...(mode === 'finance' ? { amount: Number(amount), category, note } : { symptom, severity: Number(severity), note })
    };

    const updated = [entry, ...entries];
    saveEntries(updated);
    setAmount(''); setCategory(''); setNote(''); setSymptom(''); setSeverity(5);
  };

  const extractPatterns = async () => {
    if (entries.length === 0) return;
    setLoading(true);

    const relevant = entries.filter(e => e.type === mode);
    const summaryText = relevant.slice(0, 20).map(e => {
      if (e.type === 'finance') return `${e.date}: $${e.amount} on ${e.category || 'misc'} (${e.note || ''})`;
      return `${e.date}: ${e.symptom} severity ${e.severity}/10 (${e.note || ''})`;
    }).join('\n');

    const prompt = mode === 'finance'
      ? `Extract only anonymized spending patterns from this private log. Do not include specific amounts that could identify the person. Return a short list of patterns:\n\n${summaryText}`
      : `Extract only anonymized health patterns from this private log. Do not include specific symptoms that could identify the person. Return a short list of patterns:\n\n${summaryText}`;

    try {
      const result = await onDeviceModel.generateContent(prompt);
      setPatterns(result.response.text());
      setSource(result.response.inferenceSource || 'on-device');
    } catch (err) {
      setPatterns('On-device pattern extraction failed. Enable Gemini Nano.');
      setSource('error');
    }
    setLoading(false);
  };

  const getCloudInsight = async () => {
    if (!patterns) return;
    setLoading(true);

    const prompt = `Based only on these anonymized patterns, give 3 practical insights or suggestions. Do not ask for more personal data.\n\nPatterns:\n${patterns}`;

    try {
      const result = await cloudModel.generateContent(prompt);
      setInsight(result.response.text());
      setSource(result.response.inferenceSource || 'cloud');
    } catch (err) {
      setInsight('Cloud insight failed. Check Firebase AI Logic + App Check.');
    }
    setLoading(false);
  };

  const currentEntries = entries.filter(e => e.type === mode);

  return (
    <div style={{ maxWidth: 900, margin: '0 auto', padding: '28px 18px' }}>
      <header style={{ textAlign: 'center', marginBottom: 28 }}>
        <h1 style={{ fontSize: 32, fontWeight: 700, background: 'linear-gradient(90deg, #34d399, #60a5fa)', WebkitBackgroundClip: 'text', color: 'transparent' }}>
          LocalPatterns
        </h1>
        <p style={{ color: '#9ca3af', marginTop: 6 }}>Raw health & finance data stays on your device. Only anonymized patterns leave.</p>
        <div style={{ marginTop: 10, fontSize: 13, color: nanoStatus === 'available' ? '#34d399' : '#fbbf24' }}>
          Gemini Nano: {nanoStatus}
        </div>
      </header>

      <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginBottom: 20 }}>
        <button onClick={() => setMode('finance')} style={{ ...tab, background: mode === 'finance' ? '#1e40af' : '#1f2937' }}>Finance</button>
        <button onClick={() => setMode('health')} style={{ ...tab, background: mode === 'health' ? '#065f46' : '#1f2937' }}>Health</button>
      </div>

      <div style={{ background: '#161922', borderRadius: 14, padding: 18, marginBottom: 20, border: '1px solid #2d3348' }}>
        <h3 style={{ marginBottom: 12 }}>{mode === 'finance' ? 'Add Expense' : 'Add Health Note'}</h3>
        {mode === 'finance' ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <input placeholder="Amount" type="number" value={amount} onChange={e => setAmount(e.target.value)} style={input} />
            <input placeholder="Category" value={category} onChange={e => setCategory(e.target.value)} style={input} />
            <input placeholder="Note (optional)" value={note} onChange={e => setNote(e.target.value)} style={{ ...input, flex: 1 }} />
          </div>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <input placeholder="Symptom or note" value={symptom} onChange={e => setSymptom(e.target.value)} style={{ ...input, flex: 2 }} />
            <label style={{ fontSize: 14 }}>Severity: {severity}</label>
            <input type="range" min="1" max="10" value={severity} onChange={e => setSeverity(e.target.value)} />
            <input placeholder="Extra note" value={note} onChange={e => setNote(e.target.value)} style={input} />
          </div>
        )}
        <button onClick={addEntry} style={btn}>Add Entry (stays local)</button>
      </div>

      <div style={{ marginBottom: 20 }}>
        <h3 style={{ fontSize: 15, marginBottom: 8, color: '#9ca3af' }}>Your entries ({currentEntries.length}) — local only</h3>
        <div style={{ maxHeight: 200, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
          {currentEntries.slice(0, 8).map(e => (
            <div key={e.id} style={{ background: '#161922', padding: '8px 12px', borderRadius: 8, fontSize: 13, border: '1px solid #2d3348' }}>
              {e.date} · {mode === 'finance' ? `$${e.amount} ${e.category}` : `${e.symptom} (${e.severity}/10)`} {e.note && `· ${e.note}`}
            </div>
          ))}
          {currentEntries.length === 0 && <div style={{ color: '#6b7280', fontSize: 13 }}>No entries yet</div>}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 12, marginBottom: 20 }}>
        <button onClick={extractPatterns} disabled={loading || currentEntries.length === 0} style={btnPrimary}>
          {loading ? 'Extracting...' : 'Extract Patterns On-Device'}
        </button>
        <button onClick={getCloudInsight} disabled={loading || !patterns} style={btnPrimary}>
          Cloud Insights (anonymized only)
        </button>
      </div>

      {patterns && (
        <div style={{ background: '#161922', borderRadius: 12, padding: 16, marginBottom: 16, border: '1px solid #2d3348' }}>
          <h4 style={{ marginBottom: 8 }}>Anonymized Patterns <span style={badge}>{source}</span></h4>
          <div style={{ whiteSpace: 'pre-wrap', fontSize: 14, lineHeight: 1.6 }}>{patterns}</div>
        </div>
      )}

      {insight && (
        <div style={{ background: '#161922', borderRadius: 12, padding: 16, border: '1px solid #2d3348' }}>
          <h4 style={{ marginBottom: 8 }}>Cloud Insights <span style={badge}>{source}</span></h4>
          <div style={{ whiteSpace: 'pre-wrap', fontSize: 14, lineHeight: 1.6 }}>{insight}</div>
        </div>
      )}

      <footer style={{ textAlign: 'center', marginTop: 40, color: '#6b7280', fontSize: 12 }}>
        LocalPatterns · Raw data never leaves the device · Firebase AI Logic Hybrid
      </footer>
    </div>
  );
}

const btn = { marginTop: 12, background: '#374151', color: 'white', border: 'none', padding: '10px 18px', borderRadius: 8, cursor: 'pointer' };
const btnPrimary = { background: 'linear-gradient(90deg, #3b82f6, #8b5cf6)', color: 'white', border: 'none', padding: '11px 18px', borderRadius: 10, fontWeight: 600, cursor: 'pointer' };
const input = { background: '#0c0e14', color: '#e5e7eb', border: '1px solid #374151', borderRadius: 8, padding: '8px 12px', fontSize: 14 };
const tab = { padding: '8px 20px', borderRadius: 20, border: 'none', color: 'white', cursor: 'pointer' };
const badge = { background: '#1e40af', padding: '2px 8px', borderRadius: 10, fontSize: 11, marginLeft: 8 };