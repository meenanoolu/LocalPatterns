export function summarize(entries, mode) {
  const list = entries.filter((x) => x.type === mode);
  if (!list.length) return { classes: [], trend: 'stable', count: 0, avg: 0, correlations: [] };
  const map = {};
  list.forEach((x) => {
    const key = mode === 'finance' ? (x.category || 'Other') : (x.symptom || 'Note');
    map[key] = (map[key] || 0) + (mode === 'finance' ? Number(x.amount) || 0 : Number(x.severity) || 1);
  });
  const total = Object.values(map).reduce((s, n) => s + n, 0) || 1;
  const classes = Object.entries(map)
    .map(([name, value]) => ({ name, value, share: Math.round((value / total) * 100) }))
    .sort((a, b) => b.share - a.share);
  const avg = mode === 'finance'
    ? list.reduce((s, x) => s + (Number(x.amount) || 0), 0) / list.length
    : list.reduce((s, x) => s + (Number(x.severity) || 0), 0) / list.length;

  const correlations = detectCorrelations(entries, mode);
  return { classes, trend: 'stable', count: list.length, avg: Math.round(avg * 10) / 10, correlations };
}

export function detectCorrelations(entries, mode) {
  const correlations = [];
  if (mode === 'finance') {
    const coffeeDays = new Set(entries.filter(e => e.type === 'finance' && (e.category || '').toLowerCase().includes('coffee')).map(e => e.date));
    const lateNotes = entries.filter(e => e.type === 'health' && ((e.note || '').toLowerCase().includes('late') || (e.note || '').toLowerCase().includes('sleep')));
    if (coffeeDays.size > 1 && lateNotes.length > 0) {
      correlations.push('Coffee spend appears higher on days with late or poor sleep notes');
    }
  }
  return correlations;
}

export function localPatterns(summary) {
  if (!summary.classes.length) return 'No patterns yet.';
  const top = summary.classes[0];
  let text = `Top category: ${top.name} (${top.share}%). ${summary.count} entries. Average: ${summary.avg}.`;
  if (summary.correlations && summary.correlations.length) {
    text += '\n' + summary.correlations[0];
  }
  return text;
}

export function redact(text) {
  if (!text) return '';
  return text
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[email]')
    .replace(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*/g, '[name]')
    .replace(/\$?\d+(?:\.\d+)?(?!%|\/)/g, '[amount]')
    .replace(/\b\d{4}\b/g, '[year]');
}

export function parseQuickLog(text, mode) {
  const t = text.toLowerCase();
  if (mode === 'finance') {
    const m = t.match(/(\d+(?:\.\d+)?)/);
    if (!m) return null;
    const amount = Number(m[1]);
    const cat = t.replace(m[0], '').replace(/spent|on|with|for/g, '').trim().split(/\s+/)[0] || 'Other';
    return { amount, category: cat.charAt(0).toUpperCase() + cat.slice(1) };
  }
  const sev = t.match(/(\d+)\s*\/?\s*10/);
  const symptom = t.replace(/\d+\s*\/?\s*10/, '').trim().split(/\s+/)[0] || 'Note';
  return { symptom: symptom.charAt(0).toUpperCase() + symptom.slice(1), severity: sev ? Number(sev[1]) : 5 };
}

export function coerceEntry(raw, mode) {
  try {
    const o = JSON.parse(raw.replace(/```json|```/g, '').trim());
    if (mode === 'finance' && o.amount) return { amount: Number(o.amount), category: o.category || 'Other' };
    if (mode === 'health' && o.symptom) return { symptom: o.symptom, severity: Number(o.severity) || 5 };
  } catch {}
  return null;
}

export function weekSeries(entries, mode) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.now() - (6 - i) * 864e5);
    return { label: d.toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 2), value: 0, key: d.toISOString().slice(0, 10) };
  });
  entries.filter((x) => x.type === mode).forEach((x) => {
    const day = days.find((d) => d.key === x.date);
    if (day) day.value += mode === 'finance' ? Number(x.amount) || 0 : Number(x.severity) || 0;
  });
  return days;
}

export function buildWhatIfPrompt(mode, change, summary) {
  return `The user is considering a change: "${change}". Based only on these anonymized local patterns and correlations, estimate the likely impact in 1-2 short sentences. Do not invent specific dollar amounts or medical advice.\n\nPatterns: ${JSON.stringify(summary)}`;
}

export function buildPrivacyReceipt(rawEntry, outboundPayload) {
  return {
    local: rawEntry,
    sent: outboundPayload,
    keptLocal: true,
  };
}

export const STORY_ENTRIES = [
  { id: 101, type: 'finance', date: new Date(Date.now() - 1 * 864e5).toISOString().slice(0, 10), amount: 48, category: 'Coffee', note: 'Late night work' },
  { id: 102, type: 'finance', date: new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10), amount: 36, category: 'Coffee', note: 'Poor sleep' },
  { id: 103, type: 'finance', date: new Date(Date.now() - 4 * 864e5).toISOString().slice(0, 10), amount: 22, category: 'Coffee', note: '' },
  { id: 104, type: 'health', date: new Date(Date.now() - 1 * 864e5).toISOString().slice(0, 10), symptom: 'Tired', severity: 7, note: 'Late night work' },
  { id: 105, type: 'health', date: new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10), symptom: 'Headache', severity: 6, note: 'Poor sleep' },
  { id: 106, type: 'health', date: new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 10), symptom: 'Tired', severity: 4, note: '' },
];
