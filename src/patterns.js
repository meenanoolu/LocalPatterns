export function summarize(entries, mode) {
  const list = entries.filter((x) => x.type === mode);
  if (!list.length) return { classes: [], trend: 'stable', count: 0, avg: 0 };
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
  return { classes, trend: 'stable', count: list.length, avg: Math.round(avg * 10) / 10 };
}

export function localPatterns(summary) {
  if (!summary.classes.length) return 'No patterns yet.';
  const top = summary.classes[0];
  return `Top category: ${top.name} (${top.share}%). ${summary.count} entries. Average: ${summary.avg}.`;
}

export function redact(text) {
  if (!text) return '';
  return text
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[email]')
    .replace(/\$?\d+(?:\.\d+)?/g, '[amount]')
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
  return `The user is considering a change: "${change}". Based only on these anonymized local patterns, estimate the likely impact in 1-2 short sentences. Do not invent specific dollar amounts or medical advice.\n\nPatterns: ${JSON.stringify(summary)}`;
}
