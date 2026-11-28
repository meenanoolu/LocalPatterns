// Deterministic, local-only helpers. Nothing here touches the network.
// Raw notes, exact amounts and free-text category/symptom names are reduced to coarse
// classes before any model (even the on-device one) sees them.

const FINANCE_CLASSES = [
  ['Food & drink', /coffee|cafe|tea|grocer|food|dining|restaurant|lunch|dinner|breakfast|snack|takeout|bar\b/i],
  ['Transport', /uber|lyft|taxi|bus|train|metro|fuel|gas\b|parking|transport|flight|commute/i],
  ['Housing & bills', /rent|mortgage|utilit|electric|water|internet|phone|insurance|bill/i],
  ['Shopping', /shop|cloth|amazon|gift|electronics|furniture|store/i],
  ['Leisure', /movie|game|stream|subscription|concert|hobby|travel|entertain|gym/i],
  ['Health spend', /pharmacy|doctor|dental|medic|clinic|therapy/i],
];

const HEALTH_CLASSES = [
  ['Pain', /ache|pain|migraine|cramp|sore|sprain|back|joint/i],
  ['Fatigue & sleep', /tired|fatigue|sleep|exhaust|insomnia|drows/i],
  ['Digestive', /nausea|stomach|bloat|diarr|constipat|heartburn|digest/i],
  ['Respiratory', /cough|cold|breath|throat|congest|sneez|allerg/i],
  ['Mood & stress', /anxi|stress|sad|mood|panic|overwhelm|irritab/i],
];

export function classify(entry) {
  const table = entry.type === 'finance' ? FINANCE_CLASSES : HEALTH_CLASSES;
  const text = entry.type === 'finance' ? entry.category || '' : entry.symptom || '';
  const hit = table.find(([, re]) => re.test(text));
  return hit ? hit[0] : 'Other';
}

const round10 = (n) => Math.round(n / 10) * 10;

function trend(values) {
  if (values.length < 4) return 'not enough data';
  const half = Math.floor(values.length / 2);
  // entries are newest-first
  const recent = values.slice(0, half);
  const older = values.slice(half);
  const avg = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const ratio = avg(recent) / (avg(older) || 1);
  if (ratio > 1.2) return 'rising';
  if (ratio < 0.8) return 'falling';
  return 'steady';
}

/** Aggregate entries into an anonymized summary (no notes, no exact amounts, no free text). */
export function summarize(entries, mode) {
  const rows = entries.filter((e) => e.type === mode).slice(0, 30);
  const counts = {};
  rows.forEach((e) => {
    const c = classify(e);
    counts[c] = (counts[c] || 0) + 1;
  });
  const classes = Object.entries(counts)
    .map(([name, count]) => ({ name, count, share: round10((count / rows.length) * 100) }))
    .sort((a, b) => b.count - a.count);

  const measure = rows.map((e) => (mode === 'finance' ? e.amount || 0 : e.severity || 0));
  const out = { mode, entries: rows.length, classes, trend: trend(measure) };

  if (mode === 'finance') {
    const total = measure.reduce((s, v) => s + v, 0) || 1;
    const top = Math.max(0, ...measure);
    out.largestPurchaseShare = round10((top / total) * 100);
  } else {
    const avg = measure.reduce((s, v) => s + v, 0) / (measure.length || 1);
    out.severityBand = avg >= 7 ? 'high' : avg >= 4 ? 'moderate' : 'mild';
  }
  return out;
}

/** Rule-based bullets: used when Gemini Nano is unavailable so the app still works offline. */
export function localPatterns(s) {
  if (!s.entries) return '';
  const top = s.classes[0];
  const lines = [`• ${top.name} makes up about ${top.share}% of recent entries.`];
  if (s.classes[1]) lines.push(`• ${s.classes[1].name} is the second most frequent group (~${s.classes[1].share}%).`);
  lines.push(
    s.mode === 'finance'
      ? `• Spending level looks ${s.trend}; the single largest purchase is roughly ${s.largestPurchaseShare}% of the total.`
      : `• Severity looks ${s.trend}, with an overall ${s.severityBand} level across ${s.entries} notes.`,
  );
  return lines.join('\n');
}

/** Strip anything that looks like an identifier or exact figure before text leaves the device. */
export function redact(text) {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
    .replace(/\+?\d[\d\s().-]{7,}\d/g, '[number]')
    .replace(/[$€£]\s?\d[\d,.]*/g, '[amount]')
    .replace(/\b\d{4,}\b/g, '[number]');
}

/** Rule-based parser for the quick-log box. Used when Nano is unavailable. Never uses the network. */
export function parseQuickLog(text, mode) {
  const t = text.trim();
  if (!t) return null;
  if (mode === 'finance') {
    const m = t.match(/[$€£]?\s?(\d+(?:[.,]\d{1,2})?)/);
    if (!m) return null;
    const amount = Number(m[1].replace(',', '.'));
    const words = t.replace(m[0], ' ').split(/\b(?:with|and|after|before|because|from)\b/i)[0].replace(/\b(spent|paid|on|for|at|the|a|an|bought|got)\b/gi, ' ').trim().split(/\s+/).filter(Boolean);
    return amount > 0 ? { amount, category: words.slice(0, 2).join(' ') || 'Other' } : null;
  }
  const sev = t.match(/(\d{1,2})\s*\/\s*10/) || t.match(/severity\s*:?\s*(\d{1,2})/i);
  const symptom = t.split(/\b(?:with|and|after|before|because|from)\b/i)[0].replace(/(\d{1,2})\s*\/\s*10/, ' ').replace(/severity\s*:?\s*\d{1,2}/i, ' ').replace(/[.,;]+/g, ' ').trim().split(/\s+/).slice(0, 4).join(' ');
  return symptom ? { symptom, severity: Math.min(10, Math.max(1, Number(sev?.[1]) || 5)) } : null;
}

/** Pull the first JSON object out of a model reply and validate it for the given mode. */
export function coerceEntry(reply, mode) {
  const m = reply.match(/\{[\s\S]*?\}/);
  if (!m) return null;
  try {
    const o = JSON.parse(m[0]);
    if (mode === 'finance') {
      const amount = Number(o.amount);
      return amount > 0 ? { amount, category: String(o.category || 'Other').slice(0, 40) } : null;
    }
    const symptom = String(o.symptom || '').trim().slice(0, 40);
    return symptom ? { symptom, severity: Math.min(10, Math.max(1, Math.round(Number(o.severity) || 5))) } : null;
  } catch {
    return null;
  }
}

/** Last 7 days as [{label, value}] for the activity chart (amount for finance, count for health). */
export function weekSeries(entries, mode) {
  const out = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 864e5);
    const key = d.toISOString().slice(0, 10);
    const rows = entries.filter((e) => e.type === mode && e.date === key);
    out.push({
      label: d.toLocaleDateString(undefined, { weekday: 'short' }),
      value: mode === 'finance' ? rows.reduce((s, e) => s + (e.amount || 0), 0) : rows.reduce((s, e) => s + (e.severity || 0), 0),
    });
  }
  return out;
}
