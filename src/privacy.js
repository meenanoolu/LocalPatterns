// Privacy scanner. One function finds sensitive items and replaces them, so the
// leak warning and the redaction can never disagree.
//
// Layers, applied in order:
//   1. Pattern rules: emails, URLs, phone numbers, money amounts, long IDs.
//   2. Merchants from a known list.
//   3. Private terms: words that appear only in the user's private notes.
//      Notes never leave the device, so if one of their words shows up in
//      outbound text, it is blocked.
//   4. Name heuristics: a capitalized word mid-sentence that is not a known
//      word, or an unknown word right before a verb like "ate" or "called".
//   5. Health terms (optional): only when the user asks to hide them.

const COMMON = `a about above after again against all also always am among an and any are around as at away
back bad based be because been before being below best better between big both but by can cannot could
daily day days did do does doing done down during each early else even every few first for from full
get got had has have having he her here high him his how however i if in into is it its just keep last
late least less like little long low made make many may me more most much must my near need never new
next night no not now of off often on once one only or other our out over own per poor quite rather
really recent recently same she should since so some still such than that the their them then there
these they this those through time to today too top total toward under until up us very was we week
weekly weeks well went were what when where which while who why will with within without would year
yes yet you your
average category categories share shares percent pattern patterns trend trends rising falling stable
entries entry count logged log logs spend spending spent cost costs money budget overall primary
secondary concern concerns cluster dominance dominant habit habits routine routines frequency severity
increase increasing decrease decreasing higher lower highest lowest week's month months morning evening
afternoon weekend weekday weekdays office airport meeting meetings desk work working home commute
dinner lunch breakfast meal meals snack food drink drinks nearly roughly about combined together
summary insight insights data based provided concrete meaningful implies suggests suggesting indicates
indicating shows showing appears appeared largest smallest single several remaining followed account
accounts total share physical mental discomfort strain rest deficits deficit related factors factor
experience experiencing feeling feel felt bit lot lots several
ate eat eating got get went go going came come took take bought buy paid pay called emailed texted met
said told visited sent messaged invited owes lent having started stopped skipped missed slept woke
good great okay fine weird random thing things gift extra again quick small large usual unusual
family friends friend colleagues colleague team kids kid children partner wife husband mom dad mother
father parents brother sister boss coworkers coworker people someone everyone myself others
monday tuesday wednesday thursday friday saturday sunday january february march april may june july
august september october november december gemini nano cloud ai`;

const KNOWN_LABELS = `coffee latte tea cafe dining restaurant groceries grocery transport travel bills rent shopping
entertainment health fitness gym utilities subscription subscriptions fuel taxi other note
headache headaches migraine migraines tired tiredness fatigue back pain neck joint sleep insomnia
nausea anxiety stress cramps fever cough cold dizziness sore throat stomach ache bloating low mood
allergy allergies energy`;

const NAME_VERBS = new Set(['ate', 'emailed', 'called', 'texted', 'met', 'said', 'told', 'visited', 'paid', 'sent', 'messaged', 'invited', 'owes', 'lent']);
// Words that usually come right before a person: "met rahul", "with Priya".
const NAME_PRECEDERS = new Set(['with', 'met', 'told', 'asked', 'called', 'texted', 'emailed', 'messaged', 'visited', 'invited', 'friend', 'dr', 'mr', 'mrs', 'ms']);
// Words that often follow a name at the start of a sentence: "Priya and I", "Priya went".
const NAME_FOLLOWERS = new Set(['and', 'with', 'who', 'is', 'was', 'has', 'had', 'went', 'came', 'bought', 'gave', 'asked', 'wants', 'likes', 'loves', 'thinks', 'says']);

export const MERCHANTS = new Set([
  'starbucks', 'uber', 'ola', 'lyft', 'amazon', 'flipkart', 'swiggy', 'zomato', 'netflix', 'spotify',
  'mcdonalds', "mcdonald's", 'mcdonald', 'kfc', 'dominos', "domino's", 'subway', 'walmart', 'target',
  'costco', 'ikea', 'zara', 'paytm', 'phonepe', 'gpay', 'paypal', 'venmo', 'doordash', 'instacart',
  'blinkit', 'zepto', 'bigbasket', 'myntra', 'airbnb',
]);

export const HEALTH_TERMS = new Set([
  'headache', 'headaches', 'migraine', 'migraines', 'anxiety', 'anxious', 'depression', 'depressed',
  'panic', 'insomnia', 'diabetes', 'asthma', 'pregnant', 'pregnancy', 'adhd', 'ibs', 'hiv',
]);

const SAFE = new Set([...COMMON.split(/\s+/), ...KNOWN_LABELS.split(/\s+/)].filter(Boolean));

const WORD_RE = /[A-Za-z][A-Za-z']*/g;

const words = (text) => (String(text || '').toLowerCase().match(/[a-z][a-z']*/g) || []).map((w) => w.replace(/'s$/, ''));

// Words from private notes that are not common words. These must never leave.
export function collectPrivateTerms(entries) {
  const terms = new Set();
  (entries || []).forEach((e) => {
    words(e.note).forEach((w) => {
      if (w.length >= 3 && !SAFE.has(w) && !MERCHANTS.has(w)) terms.add(w);
    });
  });
  return terms;
}

// Words from the user's own category and symptom labels, minus private terms.
export function collectLabelTerms(entries, privateTerms) {
  const terms = new Set();
  (entries || []).forEach((e) => {
    words(`${e.category || ''} ${e.symptom || ''}`).forEach((w) => {
      if (!privateTerms?.has(w)) terms.add(w);
    });
  });
  return terms;
}

function isSentenceStart(str, offset) {
  const before = str.slice(Math.max(0, offset - 6), offset);
  return offset === 0 || /(^|[.!?:;\n"“(]\s*|[-•*]\s+|\d[.)]\s*)$/.test(before);
}

// True for words in a Title Case heading such as "2. Discretionary Routine Costs:".
// Models write these often, and the capitals there don't mean a name.
function isInHeading(str, offset) {
  const lineStart = str.lastIndexOf('\n', offset - 1) + 1;
  const colon = str.indexOf(':', offset);
  if (colon === -1 || colon - lineStart > 80 || str.slice(lineStart, colon).includes('\n')) return false;
  const segment = str.slice(lineStart, colon).replace(/^\s*(\d+[.)]|[-•*])\s*/, '');
  const ws = segment.match(/[A-Za-z][A-Za-z'-]*/g) || [];
  return ws.length > 0 && ws.length <= 8 && ws.every((w) => w.length <= 3 || /^[A-Z]/.test(w));
}

const ESC = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Returns { out, found } where found is a list of { text, type }.
// opts: { privateTerms, labelTerms, hideHealth, extraTerms }
export function scanSensitive(text, opts = {}) {
  if (!text) return { out: '', found: [] };
  const found = [];
  const note = (t, type) => found.push({ text: t, type });
  const privateTerms = opts.privateTerms || new Set();
  const labelTerms = opts.labelTerms || new Set();

  let out = String(text);

  out = out.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, (m) => (note(m, 'email'), '[email]'));
  out = out.replace(/\bhttps?:\/\/\S+/gi, (m) => (note(m, 'link'), '[link]'));
  out = out.replace(/(?:\+\d{1,3}[\s-]?)?\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b/g, (m) => (note(m, 'phone'), '[phone]'));
  out = out.replace(/\b\d{5,}\b/g, (m) => (note(m, 'id'), '[id]'));
  out = out.replace(/[$₹€£]\s*\d[\d,]*(?:\.\d+)?/g, (m) => (note(m, 'amount'), '[amount]'));
  out = out.replace(/\b\d[\d,]*(?:\.\d+)?\s*(?:dollars|usd|rs\.?|rupees|inr|eur|gbp)\b/gi, (m) => (note(m, 'amount'), '[amount]'));
  out = out.replace(/\b\d+\.\d{2}\b/g, (m) => (note(m, 'amount'), '[amount]'));

  // User-confirmed or Nano-detected terms (may be multi-word).
  (opts.extraTerms || [])
    .filter((t) => t && t.trim().length >= 2)
    .sort((a, b) => b.length - a.length)
    .forEach((t) => {
      out = out.replace(new RegExp(`\\b${ESC(t.trim())}\\b`, 'gi'), (m) => (note(m, 'private'), '[private]'));
    });

  const source = out;
  out = source.replace(WORD_RE, (m, offset) => {
    // Skip our own placeholders like [name].
    if (source[offset - 1] === '[') return m;
    const lw = m.toLowerCase().replace(/'s$/, '');
    if (MERCHANTS.has(lw)) return note(m, 'merchant'), '[merchant]';
    if (privateTerms.has(lw)) return note(m, 'name or private note'), '[private]';
    if (opts.hideHealth && HEALTH_TERMS.has(lw)) return note(m, 'health term'), '[condition]';
    const known = SAFE.has(lw) || labelTerms.has(lw) || HEALTH_TERMS.has(lw);
    if (known || lw.length < 3) return m;
    const capitalized = /^[A-Z][a-z]/.test(m);
    if (capitalized && !isSentenceStart(source, offset) && !isInHeading(source, offset)) return note(m, 'name or place'), '[name]';
    // Context around the word, e.g. "Priya and I", "Priya's", "met rahul".
    const after = source.slice(offset + m.length, offset + m.length + 12);
    const next = after.match(/^\s+([a-z]+)/i)?.[1]?.toLowerCase();
    const prev = source.slice(Math.max(0, offset - 12), offset).match(/([a-z]+)\s+$/i)?.[1]?.toLowerCase();
    const personContext =
      (capitalized && /'s$/i.test(m)) ||
      /^\s+and\s+(i|me)\b/i.test(after) ||
      (next && NAME_VERBS.has(next)) ||
      (prev && NAME_PRECEDERS.has(prev)) ||
      (capitalized && next && NAME_FOLLOWERS.has(next));
    if (personContext) return note(m, 'name'), '[name]';
    return m;
  });

  return { out: out.trim(), found };
}

export const redactText = (text, opts) => scanSensitive(text, opts).out;

// Category and symptom labels go into prompts. Strip anything personal from them.
export function cleanLabel(label, opts) {
  const out = redactText(label, opts).replace(/\s+/g, ' ').trim();
  return out || 'Other';
}

const bucket = (n) => (n < 10 ? 'under 10%' : n < 25 ? '10-25%' : n < 50 ? '25-50%' : 'over 50%');

// Privacy levels from the UI.
//   1 Exact shares:        "Coffee (41%)"
//   2 Bucketed ranges:     "Coffee (25-50%)"
//   3 Category names only: "Coffee" (no numbers at all)
export function applyPrivacyLevel(text, level) {
  let out = String(text || '');
  if (level === 2) out = out.replace(/\b(\d+(?:\.\d+)?)\s?%/g, (_, n) => bucket(Number(n)));
  if (level >= 3) {
    out = out
      .replace(/\s*\(\s*\d+(?:\.\d+)?\s?%\s*\)/g, '')
      .replace(/\b\d+(?:\.\d+)?\s?%/g, '')
      .replace(/(^|[^\n\d])\b\d+(?:\.\d+)?\b(?![.)]\s)/g, '$1')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/[ \t]+([,.;:])/g, '$1');
  }
  return out;
}
