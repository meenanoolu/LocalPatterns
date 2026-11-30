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

  // Simple trend: compare recent half vs older half
  const sorted = [...list].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const mid = Math.floor(sorted.length / 2);
  const older = sorted.slice(0, mid);
  const recent = sorted.slice(mid);
  const olderAvg = older.length ? older.reduce((s, x) => s + (mode === 'finance' ? Number(x.amount) || 0 : Number(x.severity) || 0), 0) / older.length : 0;
  const recentAvg = recent.length ? recent.reduce((s, x) => s + (mode === 'finance' ? Number(x.amount) || 0 : Number(x.severity) || 0), 0) / recent.length : 0;
  let trend = 'stable';
  if (recentAvg > olderAvg * 1.15) trend = 'rising';
  else if (recentAvg < olderAvg * 0.85) trend = 'falling';

  const correlations = detectCorrelations(entries, mode);
  return { classes, trend, count: list.length, avg: Math.round(avg * 10) / 10, correlations };
}

export function detectCorrelations(entries, mode) {
  const correlations = [];
  if (mode !== 'finance') return correlations;

  const financeByDate = {};
  const healthByDate = {};

  entries.forEach((e) => {
    if (e.type === 'finance' && e.category) {
      financeByDate[e.date] = financeByDate[e.date] || [];
      financeByDate[e.date].push(e.category.toLowerCase());
    }
    if (e.type === 'health' && (e.note || e.symptom)) {
      healthByDate[e.date] = healthByDate[e.date] || [];
      const text = ((e.note || '') + ' ' + (e.symptom || '')).toLowerCase();
      healthByDate[e.date].push(text);
    }
  });

  const dates = Object.keys(financeByDate).filter((d) => healthByDate[d]);
  const coOccur = {};

  dates.forEach((d) => {
    const cats = financeByDate[d];
    const notes = healthByDate[d].join(' ');
    cats.forEach((cat) => {
      if (notes.includes('sleep') || notes.includes('late') || notes.includes('tired') || notes.includes('headache')) {
        const key = cat + ' + sleep/fatigue';
        coOccur[key] = (coOccur[key] || 0) + 1;
      }
    });
  });

  Object.entries(coOccur)
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .forEach(([key, count]) => {
      correlations.push(`${key} appeared together on ${count} days`);
    });

  return correlations;
}

export function localPatterns(summary) {
  if (!summary.classes.length) return 'No patterns yet.';
  const top = summary.classes[0];
  let text = `Top category: ${top.name} (${top.share}%). ${summary.count} entries. Average: ${summary.avg}. Trend: ${summary.trend}.`;
  if (summary.correlations && summary.correlations.length) {
    text += '\n' + summary.correlations.join('\n');
  }
  return text;
}

export function redact(text) {
  if (!text) return '';
  let out = String(text);

  // Emails
  out = out.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[email]');

  // Phone-like numbers
  out = out.replace(/\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b/g, '[phone]');

  // Specific dollar amounts (keep category context)
  out = out.replace(/\$\s*\d+(?:\.\d{2})?/g, '[amount]');
  out = out.replace(/\b\d+(?:\.\d{2})?\s*(?:dollars|usd|rs|\u20b9)/gi, '[amount]');

  // Keep relative percentages and counts
  // Only redact long sequences of digits that look like IDs or exact large amounts
  out = out.replace(/\b\d{5,}\b/g, '[id]');

  // Common merchant / name leaks (conservative)
  out = out.replace(/\b(starbucks|uber|amazon|swiggy|zomato|netflix)\b/gi, '[merchant]');

  // Proper names that are likely personal (two capitalized words in a row)
  out = out.replace(/\b[A-Z][a-z]+\s+[A-Z][a-z]+\b/g, '[name]');

  return out.trim();
}

export function parseQuickLog(text, mode) {
  const t = text.toLowerCase().trim();
  if (!t) return null;

  if (mode === 'finance') {
    const amountMatch = t.match(/(\d+(?:\.\d+)?)/);
    if (!amountMatch) return null;
    const amount = Number(amountMatch[1]);

    let category = 'Other';
    const after = t.slice(amountMatch.index + amountMatch[0].length);
    const words = after.replace(/\b(spent|on|with|for|at|the|a|an)\b/gi, '').trim().split(/\s+/).filter(Boolean);
    if (words.length) {
      category = words.slice(0, 2).join(' ');
      category = category.charAt(0).toUpperCase() + category.slice(1);
    }
    return { amount, category };
  }

  const sevMatch = t.match(/(\d+)\s*\/?\s*10/);
  const severity = sevMatch ? Math.min(10, Math.max(1, Number(sevMatch[1]))) : 5;
  let symptom = t.replace(/\d+\s*\/?\s*10/, '').replace(/severity|level|out of/gi, '').trim();
  if (!symptom) symptom = 'Note';
  symptom = symptom.split(/\s+/).slice(0, 3).join(' ');
  symptom = symptom.charAt(0).toUpperCase() + symptom.slice(1);
  return { symptom, severity };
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
  return `The user is considering a change: \"${change}\". Based only on these anonymized local patterns and correlations, estimate the likely impact in 1-2 short sentences. Do not invent specific dollar amounts or medical advice.\n\nPatterns: ${JSON.stringify(summary)}`;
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
