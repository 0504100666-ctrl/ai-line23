// Helper functions for the phone line, kept apart so they can be tested on their own.

const HEB = 'א-ת';

// Cleans text before Yemot reads it aloud.
// Gershayim and geresh inside or after Hebrew words are joined, not turned into spaces,
// so that רש"י is read "רשי" and not "רש י".
export function sanitize(s) {
  return String(s || '')
    .replace(new RegExp(`([${HEB}])["״“”']+([${HEB}])`, 'g'), '$1$2')
    .replace(new RegExp(`([${HEB}])['׳’](?=\\s|$|[.,:;!?])`, 'g'), '$1')
    .replace(/[\\*#_~\[\]()<>"“”‘’'׳״]/g, ' ')
    .replace(/[-–—&|]/g, ' ')
    .replace(/\.+/g, ',')
    .replace(/\s+/g, ' ')
    .trim();
}

// Brings a phone number to one form: digits only, 972 turned into a leading 0.
export function normPhone(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('972')) d = '0' + d.slice(3);
  return d;
}

// Reads a list of numbers from ALLOWED_PHONES (separated by commas, spaces or new lines).
export function phoneList(s) {
  return new Set(String(s || '').split(/[\s,;]+/).map(normPhone).filter(Boolean));
}

// Reads JSON from a model's answer, even when it is wrapped in ```json fences or text.
export function parseJson(raw) {
  const t = String(raw || '').replace(/```(?:json)?/gi, '').trim();
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(t.slice(a, b + 1)); } catch { return null; }
}

// Spells Hebrew-numeral source references letter by letter, so the TTS reads
// "סימן תקס"ב" as "סימן תיו קוף סמך בית" and "ע"ב" as "עמוד בית".
const LETTER_NAMES = { א: 'אלף', ב: 'בית', ג: 'גימל', ד: 'דלת', ה: 'הא', ו: 'וו', ז: 'זין', ח: 'חית', ט: 'טית', י: 'יוד', כ: 'כף', ל: 'למד', מ: 'מם', נ: 'נון', ס: 'סמך', ע: 'עין', פ: 'פא', צ: 'צדי', ק: 'קוף', ר: 'ריש', ש: 'שין', ת: 'תיו' };
const LETTER_VALUE = { א: 1, ב: 2, ג: 3, ד: 4, ה: 5, ו: 6, ז: 7, ח: 8, ט: 9, י: 10, כ: 20, ל: 30, מ: 40, נ: 50, ס: 60, ע: 70, פ: 80, צ: 90, ק: 100, ר: 200, ש: 300, ת: 400 };
const REF_WORDS = 'סימן|סי\'|סעיף קטן|סעיף|ס"ק|סק|דף|עמוד|עמ\'|פרק|הלכה|משנה|פסוק|אות|שורש|מצוה|מצווה|חלק|שער|מאמר|ענף';
const SPELLED = new Set(Object.values(LETTER_NAMES));
const NOT_NUMBERS = new Set(['זה', 'זו', 'זאת', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שביעי', 'אחד', 'קטן', 'גדול', 'הבא', 'הקודם', 'זה.', 'ראשון', 'אחרון', 'כל', 'בו', 'בה', 'של']);

function isHebrewNumber(letters) {
  if (!letters || letters.length > 4) return false;
  const vals = [...letters].map(c => LETTER_VALUE[c]);
  if (vals.some(v => !v)) return false;
  if (letters === 'טו' || letters === 'טז') return true;
  for (let i = 1; i < vals.length; i++) {
    if (vals[i] > vals[i - 1]) return false;
    if (vals[i] === vals[i - 1] && vals[i] !== 400) return false;
  }
  return true;
}

export function spellReferences(s) {
  let t = String(s || '');
  // ע"א / ע"ב / ע'א standing for a page side.
  // A page number right before ע"א / ע"ב, like "ברכות ב ע"א" or "דף ס"ב ע"ב".
  t = t.replace(/(^|[^א-ת])([א-ת]{1,3})(?:(["״'׳])([א-ת]?)(["״'׳]?))?\s+(?=ע["״'׳][אב](?![א-ת]))/g, (m, pre, a, q1, b, q2, off, all) => {
    const letters = a + (b || '');
    const daf = /דף\s*$/.test(all.slice(Math.max(0, off - 6), off + pre.length)) ? '' : 'דף ';
    return isHebrewNumber(letters) && !NOT_NUMBERS.has(letters) ? pre + daf + [...letters].map(c => LETTER_NAMES[c]).join(' ') + ' ' : m;
  });
  t = t.replace(/(^|[^א-ת])ע["״'׳]([אב])(?![א-ת])/g, (m, pre, side) => pre + 'עמוד ' + LETTER_NAMES[side]);
  const re = new RegExp(`(^|[^א-ת])([ובלהמש]{0,2})(${REF_WORDS})\\s+([א-ת]{1,4})(?:(["״'׳])([א-ת]?)(["״'׳]?))?(?![א-ת"״'׳])`, 'g');
  t = t.replace(re, (m, pre, prefix, word, a, q1, b, q2) => {
    const letters = a + (b || '');
    if (SPELLED.has(letters)) return m;
    const marked = Boolean(q1 || q2);
    // Without gershayim, only a short token that is a valid number and not a common word.
    if (!marked && NOT_NUMBERS.has(letters)) return m;
    if (!isHebrewNumber(letters)) return m;
    const w = word === 'עמ\'' ? 'עמוד' : word === 'ס"ק' || word === 'סק' ? 'סעיף קטן' : word === 'סי\'' ? 'סימן' : word;
    return pre + prefix + w + ' ' + [...letters].map(c => LETTER_NAMES[c]).join(' ');
  });
  return t;
}
