import { redactText, cleanLabel } from './privacy.js';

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

// Kept for existing callers. See privacy.js for the full scanner.
export function redact(text, opts) {
  return redactText(text, opts);
}

// Free text is mapped to a generic label so names, places and merchants
// typed into a quick log never become a category or symptom name.
// Order matters: the first rule that matches wins.
const FINANCE_RULES = [
  ['Coffee', /\b(coffee|latte|cappuccino|espresso|americano|mocha|cafe|café|starbucks|tea|chai)\b/],
  ['Dining', /\b(mcdonald'?s?|kfc|burger|pizza|domino'?s?|subway|restaurant|dinner|lunch|breakfast|brunch|ate|eat|food|meal|takeout|zomato|swiggy|doordash)\b/],
  ['Groceries', /\b(grocer(y|ies)|supermarket|vegetables|fruit|bigbasket|blinkit|zepto|instacart|walmart|costco)\b/],
  ['Transport', /\b(uber|ola|lyft|taxi|cab|bus|metro|train|fuel|petrol|diesel|gas|parking|toll|auto)\b/],
  ['Bills', /\b(rent|electricity|water bill|bill|bills|internet|wifi|broadband|recharge|insurance)\b/],
  ['Entertainment', /\b(netflix|spotify|movie|movies|cinema|concert|game|games|subscription)\b/],
  ['Shopping', /\b(amazon|flipkart|myntra|shopping|clothes|shoes|zara|ikea|gift)\b/],
  ['Health', /\b(pharmacy|medicine|medicines|doctor|hospital|clinic|gym|dentist)\b/],
  ['Travel', /\b(flight|hotel|airbnb|travel|trip)\b/],
];

const SYMPTOM_RULES = [
  ['Migraine', /\bmigraines?\b/],
  ['Headache', /\b(headaches?|head ?ache)\b/],
  ['Back pain', /\b(back ?pain|backache|lower back)\b/],
  ['Neck pain', /\bneck( pain)?\b/],
  ['Joint pain', /\b(joint pain|knee pain|joints?)\b/],
  ['Poor sleep', /\b(poor sleep|insomnia|couldn'?t sleep|can'?t sleep|slept badly|no sleep|bad sleep)\b/],
  ['Tired', /\b(tired|fatigue|fatigued|exhausted|drained|low energy)\b/],
  ['Nausea', /\b(nausea|nauseous|vomit\w*)\b/],
  ['Stomach ache', /\b(stomach|bloat\w*|indigestion|acidity|cramps?)\b/],
  ['Anxiety', /\b(anxiety|anxious|panic)\b/],
  ['Stress', /\b(stress|stressed|overwhelmed)\b/],
  ['Low mood', /\b(low mood|sad|down|depressed)\b/],
  ['Dizziness', /\b(dizzy|dizziness|lightheaded)\b/],
  ['Sore throat', /\bsore throat\b/],
  ['Cold', /\b(cold|runny nose|sneez\w*|cough\w*)\b/],
  ['Fever', /\bfever\b/],
  ['Allergy', /\ballerg\w*\b/],
];

const pick = (rules, t) => (rules.find(([, re]) => re.test(t)) || [])[0];

export function parseQuickLog(text, mode) {
  const t = text.toLowerCase().trim();
  if (!t) return null;

  if (mode === 'finance') {
    const amountMatch = t.match(/(\d+(?:\.\d+)?)/);
    if (!amountMatch) return null;
    const amount = Number(amountMatch[1]);
    return { amount, category: pick(FINANCE_RULES, t) || 'Other' };
  }

  const sevMatch = t.match(/(\d+)\s*\/\s*10\b|\b(\d+)\s*(?:out of|of)\s*10\b/);
  const sev = sevMatch ? Number(sevMatch[1] || sevMatch[2]) : 5;
  const severity = Math.min(10, Math.max(1, sev));
  return { symptom: pick(SYMPTOM_RULES, t) || 'Other', severity };
}

export function coerceEntry(raw, mode, sourceText = '') {
  try {
    const o = JSON.parse(raw.replace(/```json|```/g, '').trim());
    // Re-map the model's label to a generic one so a name can't slip through.
    const known = (label, rules) => pick(rules, String(label || '').toLowerCase()) || pick(rules, sourceText.toLowerCase());
    if (mode === 'finance' && Number(o.amount) > 0) {
      return { amount: Number(o.amount), category: known(o.category, FINANCE_RULES) || 'Other' };
    }
    if (mode === 'health' && o.symptom) {
      return { symptom: known(o.symptom, SYMPTOM_RULES) || 'Other', severity: Math.min(10, Math.max(1, Number(o.severity) || 5)) };
    }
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

// Only shares, trend and count. Never exact totals or averages, because this
// prompt can reach the cloud when Nano is unavailable.
export function coarseSummary(summary, labelOpts) {
  return {
    categories: summary.classes.map((c) => ({ name: cleanLabel(c.name, labelOpts), share: c.share })),
    trend: summary.trend,
    count: summary.count,
    correlations: (summary.correlations || []).map((c) => redactText(c, labelOpts)),
  };
}

export function buildWhatIfPrompt(mode, change, coarse) {
  return `The user is considering a change: "${change}". Based only on these anonymized ${mode} patterns, estimate the likely impact in 1-2 short sentences. Do not invent specific amounts or give medical advice.\n\nPatterns: ${JSON.stringify(coarse)}`;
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
