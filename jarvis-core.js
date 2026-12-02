/*
 * جارفس — العقل: يفهم الأوامر العربية وينفّذها فعلًا، ثم يسأل النموذج إن لم يكن الأمر معروفًا.
 * كل شيء محلي على جهازك، ما عدا ما تختاره أنت صراحةً (الطقس، أو موفّر سحابي بمفتاحك).
 */
(() => {
  'use strict';

  const TZ = 'Asia/Kuwait';
  const EASTERN_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

  // ===================== أدوات النص =====================
  function normalize(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/[٠-٩]/g, digit => String(EASTERN_DIGITS.indexOf(digit)))
      .replace(/[۰-۹]/g, digit => String(PERSIAN_DIGITS.indexOf(digit)))
      .replace(/٫/g, '.')
      .replace(/[ً-ٰٟـ]/g, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/ؤ/g, 'و')
      .replace(/ئ/g, 'ي')
      .replace(/[٬،؛؟?!"“”«»()[\]{}]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function stripName(text) {
    return text.replace(/^(?:(?:يا|هاي|هلا|اهلا|مرحبا)\s+)?(?:جارفس|جارفيس|جرفس|jarvis)\s*[,:،-]?\s*/i, '').trim();
  }

  const NUMBER_WORDS = {
    صفر: 0, واحد: 1, وحده: 1, اثنين: 2, اتنين: 2, اثنان: 2, ثلاثه: 3, تلاته: 3, ثلاث: 3, اربعه: 4, اربع: 4,
    خمسه: 5, خمس: 5, سته: 6, ست: 6, سبعه: 7, سبع: 7, ثمانيه: 8, تمانيه: 8, ثمان: 8, تمان: 8, ثماني: 8,
    تسعه: 9, تسع: 9, عشره: 10, عشر: 10, احدعشر: 11, اثنعشر: 12, خمستعش: 15, خمسطعش: 15, عشرين: 20, ثلاثين: 30,
    تلاتين: 30, اربعين: 40, خمسين: 50, ستين: 60, تسعين: 90, مئه: 100, ميه: 100, مايه: 100
  };
  const NUM = '(?:\\d+(?:\\.\\d+)?|' + Object.keys(NUMBER_WORDS).sort((a, b) => b.length - a.length).join('|') + ')';

  function toNumber(token) {
    if (token === undefined || token === null) return NaN;
    const value = String(token).trim();
    if (/^\d+(?:\.\d+)?$/.test(value)) return parseFloat(value);
    return Object.prototype.hasOwnProperty.call(NUMBER_WORDS, value) ? NUMBER_WORDS[value] : NaN;
  }

  // ===================== المدة والوقت =====================
  const UNIT_MS = { ثانيه: 1000, ثواني: 1000, ثانيتين: 2000, دقيقه: 60000, دقايق: 60000, دقيقتين: 120000, ساعه: 3600000, ساعات: 3600000, ساعتين: 7200000 };
  const UNIT_LABEL = { 1000: 'ثانية', 60000: 'دقيقة', 3600000: 'ساعة' };

  function countWord(n, one, two, few, many) {
    if (n === 1) return one;
    if (n === 2) return two;
    return n >= 3 && n <= 10 ? `${n} ${few}` : `${n} ${many}`;
  }

  function describeDuration(ms) {
    const seconds = Math.round(ms / 1000);
    if (seconds < 60) return countWord(seconds, 'ثانية', 'ثانيتين', 'ثوانٍ', 'ثانية');
    if (seconds < 3600) return countWord(Math.round(seconds / 60), 'دقيقة', 'دقيقتين', 'دقائق', 'دقيقة');
    const hours = Math.floor(seconds / 3600);
    const rest = Math.round((seconds % 3600) / 60);
    const hoursText = countWord(hours, 'ساعة', 'ساعتين', 'ساعات', 'ساعة');
    return rest ? `${hoursText} و${countWord(rest, 'دقيقة', 'دقيقتين', 'دقائق', 'دقيقة')}` : hoursText;
  }

  // يعيد { ms, match } أو null
  function parseDuration(text) {
    let found = text.match(/(نص|نصف|ربع)\s+ساعه/);
    if (found) return { ms: (found[1] === 'ربع' ? 15 : 30) * 60000, match: found[0] };
    found = text.match(new RegExp('(' + NUM + ')\\s*ساعه\\s*و\\s*(نص|نصف|ربع)'));
    if (found) { const h = toNumber(found[1]); if (!Number.isNaN(h)) return { ms: h * 3600000 + (found[2] === 'ربع' ? 15 : 30) * 60000, match: found[0] }; }
    found = text.match(/ساعه\s*و\s*(نص|نصف|ربع)/);
    if (found) return { ms: 3600000 + (found[1] === 'ربع' ? 15 : 30) * 60000, match: found[0] };
    found = text.match(new RegExp('(' + NUM + ')\\s*(ثانيتين|ثانيه|ثواني|دقيقتين|دقيقه|دقايق|ساعتين|ساعات|ساعه)'));
    if (found) {
      const amount = toNumber(found[1]);
      if (!Number.isNaN(amount)) return { ms: amount * UNIT_MS[found[2]], match: found[0] };
    }
    found = text.match(/(ثانيتين|دقيقتين|ساعتين)/);
    if (found) return { ms: UNIT_MS[found[1]], match: found[0] };
    found = text.match(/(?:^|\s)(ساعه|دقيقه|ثانيه)(?=\s|$)/);
    if (found) return { ms: UNIT_MS[found[1]], match: found[0].trim() };
    return null;
  }

  // «الساعة 5 مساء» -> أقرب وقت قادم. يعيد { date, match } أو null
  function parseTimeOfDay(text, now = new Date()) {
    const found = text.match(new RegExp('(?:الساعه|الساعه|ساعه)\\s*(' + NUM + ')(?:\\s*[:.]\\s*(\\d{1,2}))?(?:\\s*و\\s*(نص|نصف|ربع))?\\s*(صباحا|الصبح|ظهرا|الظهر|عصرا|العصر|مساء|مسا|المغرب|ليلا|الليل|فجرا|الفجر)?'));
    if (!found) return null;
    let hour = toNumber(found[1]);
    if (Number.isNaN(hour) || hour > 24) return null;
    let minute = found[2] ? parseInt(found[2], 10) : found[3] ? (found[3] === 'ربع' ? 15 : 30) : 0;
    if (minute > 59) minute = 0;
    const period = found[4] || '';
    const pm = /مساء|مسا|عصر|المغرب|ليلا|الليل/.test(period);
    const am = /صباح|الصبح|فجر/.test(period);
    const noon = /ظهر|الظهر/.test(period);
    if (hour < 12 && (pm || (noon && hour < 6))) hour += 12;
    if (hour === 12 && am) hour = 0;
    const date = new Date(now);
    date.setHours(hour % 24, minute, 0, 0);
    if (!period && hour <= 12 && date <= now) {
      const alternative = new Date(date);
      alternative.setHours((hour % 12) + 12, minute, 0, 0);
      if (alternative > now && (hour === 12 || date.getTime() + 43200000 > now.getTime())) {
        return { date: alternative > now && date <= now ? alternative : date, match: found[0].trim() };
      }
    }
    if (date <= now) date.setDate(date.getDate() + 1);
    return { date, match: found[0].trim() };
  }

  const WEEKDAYS = { الاحد: 0, الاثنين: 1, الثلاثاء: 2, الاربعاء: 3, الخميس: 4, الجمعه: 5, السبت: 6 };

  function pad2(value) { return String(value).padStart(2, '0'); }
  function isoDate(date) { return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`; }

  // يعيد { date, match } أو null
  function parseDay(text, now = new Date()) {
    const base = new Date(now);
    base.setHours(0, 0, 0, 0);
    let found = text.match(/بعد\s*(?:غد|بكره|بكرا)|بعد\s+بكره/);
    if (found) { base.setDate(base.getDate() + 2); return { date: base, match: found[0] }; }
    found = text.match(/(?:^|\s)(غدا|بكره|بكرا|غد)(?=\s|$)/);
    if (found) { base.setDate(base.getDate() + 1); return { date: base, match: found[1] }; }
    found = text.match(/(?:^|\s)(اليوم|الليله|هالليله)(?=\s|$)/);
    if (found) return { date: base, match: found[1] };
    found = text.match(/(?:يوم\s+)?(الاحد|الاثنين|الثلاثاء|الاربعاء|الخميس|الجمعه|السبت)/);
    if (found) {
      let diff = (WEEKDAYS[found[1]] - base.getDay() + 7) % 7;
      if (diff === 0) diff = 7;
      base.setDate(base.getDate() + diff);
      return { date: base, match: found[0] };
    }
    return null;
  }

  // ===================== الحساب الآمن =====================
  function evaluateMath(source) {
    const tokens = source.match(/\d+(?:\.\d+)?|[()+\-*/]/g);
    if (!tokens || tokens.join('') !== source.replace(/\s+/g, '')) return NaN;
    let position = 0;
    function parseExpression() {
      let value = parseTerm();
      while (tokens[position] === '+' || tokens[position] === '-') {
        const operator = tokens[position++];
        const right = parseTerm();
        value = operator === '+' ? value + right : value - right;
      }
      return value;
    }
    function parseTerm() {
      let value = parseFactor();
      while (tokens[position] === '*' || tokens[position] === '/') {
        const operator = tokens[position++];
        const right = parseFactor();
        value = operator === '*' ? value * right : value / right;
      }
      return value;
    }
    function parseFactor() {
      const token = tokens[position++];
      if (token === '-') return -parseFactor();
      if (token === '+') return parseFactor();
      if (token === '(') {
        const value = parseExpression();
        if (tokens[position++] !== ')') return NaN;
        return value;
      }
      return token === undefined ? NaN : parseFloat(token);
    }
    const result = parseExpression();
    return position === tokens.length ? result : NaN;
  }

  function mathFromText(text) {
    let expression = text;
    const percent = expression.match(/(\d+(?:\.\d+)?)\s*(?:بالمئه|بالمايه|بالميه|%)\s*من\s*(\d+(?:\.\d+)?)/);
    if (percent) return (parseFloat(percent[1]) * parseFloat(percent[2])) / 100;
    expression = expression
      .replace(/(?:كم|كام)\s+(?:يساوي|ناتج|حاصل)|يساوي|احسب(?:لي)?|حساب|ناتج|حاصل|ما\s+هو|شو|كم/g, ' ')
      .replace(/(\d)\s*(?:زائد|زايد|جمع|بلس|و)\s*(?=\d)/g, '$1+')
      .replace(/(\d)\s*(?:ناقص|طرح|مطروح)\s*(?=\d)/g, '$1-')
      .replace(/(\d)\s*(?:ضرب|مضروبه? في|في|x|×)\s*(?=\d)/g, '$1*')
      .replace(/(\d)\s*(?:تقسيم|مقسوم علي|مقسومه علي|علي|÷)\s*(?=\d)/g, '$1/')
      .replace(/\s+/g, '');
    if (!/^[\d+\-*/().]+$/.test(expression) || !/[+\-*/]/.test(expression) || !/\d/.test(expression)) return NaN;
    return evaluateMath(expression);
  }

  function formatNumber(value) {
    if (!Number.isFinite(value)) return 'غير معرّف';
    return String(Math.round(value * 1e6) / 1e6);
  }

  // ===================== استخراج التذكير =====================
  function extractReminder(text, now = new Date()) {
    let work = text.replace(/^(?:ممكن\s+|لو سمحت\s+|من فضلك\s+)/, '');
    work = work.replace(/(?:ذكرني|نبهني|ذكرلي|ذكرلي|ضبط تذكير|اضف تذكير|سجل تذكير)\s*/, ' ');
    let due = null;
    let label = '';
    const duration = parseDuration(work);
    if (duration) {
      due = new Date(now.getTime() + duration.ms);
      label = `بعد ${describeDuration(duration.ms)}`;
      work = work.replace(duration.match, ' ');
    } else {
      const day = parseDay(work, now);
      const clock = parseTimeOfDay(work, now);
      if (clock) {
        due = clock.date;
        work = work.replace(clock.match, ' ');
        if (day) {
          due = new Date(day.date);
          due.setHours(clock.date.getHours(), clock.date.getMinutes(), 0, 0);
          work = work.replace(day.match, ' ');
        }
        label = `الساعة ${pad2(due.getHours())}:${pad2(due.getMinutes())}`;
      }
    }
    const subject = work
      .replace(/(?:^|\s)(?:بعد|خلال|لمده|ب|ان|انو|اني|انه|اني)(?=\s|$)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return { due, label, subject };
  }

  // ===================== المواقع =====================
  const SITES = [
    [['يوتيوب', 'يوتوب'], 'https://www.youtube.com', 'يوتيوب'],
    [['جوجل', 'غوغل', 'قوقل'], 'https://www.google.com', 'جوجل'],
    [['واتساب', 'واتس اب', 'واتس'], 'https://web.whatsapp.com', 'واتساب ويب'],
    [['جيميل', 'البريد', 'الايميل'], 'https://mail.google.com', 'جيميل'],
    [['الخرائط', 'خرائط جوجل', 'خريطه'], 'https://www.google.com/maps', 'خرائط جوجل'],
    [['فيسبوك', 'فيس بوك'], 'https://www.facebook.com', 'فيسبوك'],
    [['انستغرام', 'انستقرام', 'انستا'], 'https://www.instagram.com', 'انستغرام'],
    [['تويتر', 'اكس'], 'https://x.com', 'إكس'],
    [['تيك توك', 'تيكتوك'], 'https://www.tiktok.com', 'تيك توك'],
    [['نتفلكس', 'نتفليكس'], 'https://www.netflix.com', 'نتفلكس'],
    [['ويكيبيديا', 'ويكبيديا'], 'https://ar.wikipedia.org', 'ويكيبيديا'],
    [['شات جي بي تي', 'تشات جي بي تي'], 'https://chatgpt.com', 'شات جي بي تي'],
    [['كلود'], 'https://claude.ai', 'كلود'],
    [['جيتهاب', 'غيتهاب', 'جيت هاب'], 'https://github.com', 'جيتهاب'],
    [['تلغرام', 'تيليجرام', 'تلجرام'], 'https://web.telegram.org', 'تلغرام'],
    [['سناب شات', 'سناب'], 'https://web.snapchat.com', 'سناب شات'],
    [['سبوتيفاي'], 'https://open.spotify.com', 'سبوتيفاي'],
    [['ريديت'], 'https://www.reddit.com', 'ريديت'],
    [['لينكدان', 'لينكد ان'], 'https://www.linkedin.com', 'لينكدإن'],
    [['امازون'], 'https://www.amazon.com', 'أمازون']
  ].map(([names, url, label]) => ({ names: names.map(normalize), url, label }));

  function findSite(text) {
    const padded = ` ${text} `;
    for (const site of SITES) {
      if (site.names.some(name => padded.includes(` ${name} `) || padded.includes(` ${name}`) && text.endsWith(name))) return site;
    }
    return null;
  }

  const SEARCH_ENGINES = [
    { names: ['يوتيوب', 'يوتوب'], url: query => `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`, label: 'يوتيوب' },
    { names: ['ويكيبيديا'], url: query => `https://ar.wikipedia.org/w/index.php?search=${encodeURIComponent(query)}`, label: 'ويكيبيديا' },
    { names: ['الخرائط', 'خرائط جوجل'], url: query => `https://www.google.com/maps/search/${encodeURIComponent(query)}`, label: 'الخرائط' },
    { names: ['الصور', 'صور'], url: query => `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(query)}`, label: 'صور جوجل' },
    { names: ['جوجل', 'غوغل', 'الانترنت', 'الويب', 'النت'], url: query => `https://www.google.com/search?q=${encodeURIComponent(query)}`, label: 'جوجل' }
  ];

  const APP_ALIASES = [
    ['calc', ['الحاسبه', 'الالمه الحاسبه', 'الة حاسبه', 'الكالكوليتر', 'calculator']],
    ['notepad', ['المفكره', 'نوت باد', 'المفكرة']],
    ['explorer', ['مستكشف الملفات', 'الملفات', 'مدير الملفات', 'اكسبلورر']],
    ['paint', ['الرسام', 'برنامج الرسم', 'الدهان']],
    ['taskmgr', ['مدير المهام', 'ادارة المهام', 'مدير العمليات']],
    ['settings', ['اعدادات ويندوز', 'اعدادات الجهاز', 'اعدادات النظام']],
    ['snip', ['اداه القص', 'القص', 'لقطه الشاشه']]
  ].map(([id, names]) => [id, names.map(normalize)]);

  const SECTIONS = [
    [['المهام', 'قائمه المهام', 'مهامي'], 'tasks', 'المهام'],
    [['التقويم', 'المواعيد', 'مواعيدي'], 'calendar', 'التقويم'],
    [['الذاكره', 'ذاكرتي'], 'memory', 'الذاكرة'],
    [['سير العمل', 'مسارات العمل'], 'workflows', 'سير العمل'],
    [['الاعدادات'], 'settings', 'الإعدادات'],
    [['وضع التركيز', 'التركيز'], 'focus', 'وضع التركيز'],
    [['الملخص التنفيذي', 'الملخص'], 'briefing', 'الملخص التنفيذي'],
    [['سجل النشاط', 'النشاط', 'السجل'], 'feed', 'سجل النشاط'],
    [['الموفرين', 'الموفرين', 'مزودي الذكاء', 'الدماغ'], 'providers', 'الموفّرين'],
    [['رؤيه الشاشه', 'مشاركه الشاشه'], 'screen', 'رؤية الشاشة'],
    [['الطقس والموقع'], 'info:Weather', 'الطقس'],
    [['الاجهزه', 'لوحه الاجهزه', 'الطابعه'], 'devices', 'الأجهزة'],
    [['الاوامر', 'القدرات', 'المساعده'], 'capabilities', 'قدرات جارفس']
  ].map(([names, action, label]) => ({ names: names.map(normalize), action, label }));

  // ===================== جمل جاهزة =====================
  const JOKES = [
    'سألت الحاسوب إن كان يشعر بالتعب، فقال إن لديه ما يكفي من الذاكرة لينسى هذا السؤال.',
    'أخبرني أحدهم أن الذكاء الاصطناعي سيحل محل الجميع. أنا سأكتفي بترتيب مواعيدك، سيدي.',
    'لماذا لا أخاف من الأخطاء؟ لأن عندي نسخة احتياطية من كل شيء، ما عدا المزاج.',
    'قال المبرمج لزوجته: اذهبي إلى المتجر واشتري رغيف خبز، وإن وجدتِ بيضًا فاشتري ستة. عادت بستة أرغفة، لأنها وجدت البيض.',
    'أنا لا أنام، سيدي، لكنني أحيانًا أُعيد التشغيل لأتظاهر بأنني أحلم.'
  ];

  const YES = /^(?:نعم|ايوه|ايوا|اجل|اي|تمام|موافق|نفذ|اكيد|طبعا|يلا|اوكي|اوك|حاضر|افعل|ايوه نفذ|نعم نفذ)$/;
  const NO = /^(?:لا|لأ|لاء|الغاء|الغي|الغيه|لا تفعل|رجوع|كنسل|ايقاف|توقف|مو لازم|لا شكرا)$/;

  // ===================== التهيئة (المتصفح فقط) =====================
  const hasWindow = typeof window !== 'undefined' && typeof document !== 'undefined';
  const exported = { normalize, stripName, parseDuration, parseTimeOfDay, parseDay, evaluateMath, mathFromText, extractReminder, describeDuration, findSite, toNumber };
  if (!hasWindow) {
    if (typeof module !== 'undefined' && module.exports) module.exports = exported;
    return;
  }

  const host = window.JarvisHost;
  if (!host) return;
  const { localTasks, localEvents, saveLocalCollection, openExternal, sayToast, logAction, handleAction, escapeHtml, showDialog, closeDialog, card } = host;

  const STORE = {
    reminders: 'jarvis-reminders-v1',
    notes: 'jarvis-notes-v1',
    brain: 'jarvis-brain-v1',
    speak: 'jarvis-speak-v1',
    preferredName: 'jarvis-preferred-name-v1'
  };

  function readStore(key, fallback) {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return value === null || value === undefined ? fallback : value;
    } catch { return fallback; }
  }
  function writeStore(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
  }
  function cleanPreferredName(value) {
    return typeof value === 'string'
      ? value.replace(/[^\p{L}\p{M}\p{N} ._'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 40)
      : '';
  }
  function getPreferredName() { return cleanPreferredName(readStore(STORE.preferredName, '')); }

  let reminders = readStore(STORE.reminders, []).filter(item => item && Number.isFinite(item.due));
  let notes = readStore(STORE.notes, []).filter(item => item && typeof item.text === 'string');
  let speakEnabled = readStore(STORE.speak, true) !== false;
  let pending = null;
  const history = [];
  const logLines = [];

  const $ = id => document.getElementById(id);

  // ===================== واجهة المحادثة =====================
  function setState(state) {
    document.body.dataset.jarvis = state || 'idle';
    const orb = $('orb-system');
    if (orb) orb.dataset.state = state || 'idle';
  }

  function addLine(role, text) {
    logLines.push({ role, text });
    while (logLines.length > 40) logLines.shift();
    const box = $('jv-log');
    if (!box) return;
    const item = document.createElement('p');
    item.className = `jv-line jv-${role}`;
    item.textContent = text;
    box.append(item);
    while (box.children.length > 6) box.firstElementChild.remove();
    box.scrollTop = box.scrollHeight;
  }

  function plainForSpeech(text) {
    return String(text).replace(/<[^>]*>/g, ' ').replace(/[*_#`>]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function respond(reply, { speak = true, source = 'text' } = {}) {
    const preferredName = getPreferredName();
    const rawText = plainForSpeech(reply);
    const text = preferredName
      ? rawText.replace(/سيدي/g, preferredName)
      : rawText.replace(/(?:،\s*)?سيدي[،,]?/g, '').replace(/\s+([،.!؟])/g, '$1').replace(/\s+/g, ' ').trim();
    addLine('jarvis', text);
    const voiceReply = $('voice-text-reply');
    if (voiceReply) voiceReply.textContent = text;
    if (typeof host.setMicMessage === 'function' && source === 'voice') host.setMicMessage(text);
    if (speak && (speakEnabled || source === 'voice') && typeof host.speak === 'function') host.speak(text);
    else setState('idle');
    return text;
  }

  // ===================== التذكيرات =====================
  function saveReminders() { writeStore(STORE.reminders, reminders); }

  function addReminder(text, due) {
    if (!(due instanceof Date) || !Number.isFinite(due.getTime()) || reminders.some(item => item.text === text && item.due === due.getTime())) return false;
    reminders.push({ id: Date.now() + Math.floor(Math.random() * 1000), text, due: due.getTime() });
    reminders.sort((a, b) => a.due - b.due);
    saveReminders();
    try {
      if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
    } catch { /* غير مدعوم */ }
    return true;
  }

  function fireReminder(item, late) {
    const message = late ? `سيدي، فاتك تذكير: ${item.text}` : `سيدي، تذكير: ${item.text}`;
    sayToast(message);
    addLine('jarvis', message);
    logAction(`تذكير: ${item.text}`);
    if (typeof host.speak === 'function') host.speak(message);
    try {
      if ('Notification' in window && Notification.permission === 'granted') new Notification('جارفس', { body: message });
    } catch { /* غير مدعوم */ }
  }

  function tickReminders() {
    const now = Date.now();
    const due = reminders.filter(item => item.due <= now);
    if (!due.length) return;
    reminders = reminders.filter(item => item.due > now);
    saveReminders();
    for (const item of due) fireReminder(item, now - item.due > 60000);
    host.refreshCounts?.();
  }

  // ===================== حالة الجهاز =====================
  async function fetchSystem() {
    const response = await fetch('/api/system', { cache: 'no-store' });
    if (!response.ok) throw new Error('system');
    return response.json();
  }

  function gigabytes(bytes) { return (bytes / 1073741824).toFixed(1).replace(/\.0$/, ''); }

  function formatUptime(seconds) {
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const parts = [];
    if (days) parts.push(`${days} يوم`);
    if (hours) parts.push(`${hours} ساعة`);
    if (!days && minutes) parts.push(`${minutes} دقيقة`);
    return parts.join(' و') || 'أقل من دقيقة';
  }

  function describeSystem(info) {
    const parts = [`المعالج يعمل بنسبة ${info.cpuPercent}٪`, `الذاكرة العشوائية ${info.memory.usedPercent}٪ (${gigabytes(info.memory.totalBytes - info.memory.freeBytes)} من ${gigabytes(info.memory.totalBytes)} جيجابايت)`];
    if (info.disk) parts.push(`القرص ممتلئ بنسبة ${info.disk.usedPercent}٪ وفيه ${gigabytes(info.disk.freeBytes)} جيجابايت فارغة`);
    return `${parts.join('، ')}. الجهاز يعمل منذ ${formatUptime(info.uptimeSeconds)}.`;
  }

  function setGauge(id, percent) {
    const node = $(id);
    if (!node) return;
    const valid = Number.isFinite(percent);
    node.textContent = valid ? `${percent}٪` : '—';
    node.style.setProperty('--p', valid ? String(percent) : '0');
    node.classList.toggle('is-live', valid);
    node.classList.toggle('is-hot', valid && percent >= 85);
  }

  async function refreshGauges() {
    try {
      const info = await fetchSystem();
      setGauge('gauge-cpu', info.cpuPercent);
      setGauge('gauge-ram', info.memory.usedPercent);
      setGauge('gauge-disk', info.disk ? info.disk.usedPercent : NaN);
      const note = $('gauge-note');
      if (note) note.textContent = `${info.hostname} · ${info.cores} أنوية · يعمل منذ ${formatUptime(info.uptimeSeconds)}`;
    } catch {
      setGauge('gauge-cpu', NaN); setGauge('gauge-ram', NaN); setGauge('gauge-disk', NaN);
      const note = $('gauge-note');
      if (note) note.textContent = 'شغّل جارفس من Start Jarvis.cmd لعرض قياسات جهازك';
    }
  }

  async function openSystemDetails() {
    let body;
    try {
      const info = await fetchSystem();
      body = `${card('المعالج', `${info.cpuPercent}٪`, `${escapeHtml(info.cpuModel || 'معالج')} · ${info.cores} أنوية`)}
        ${card('الذاكرة العشوائية', `${info.memory.usedPercent}٪`, `${gigabytes(info.memory.totalBytes - info.memory.freeBytes)} من ${gigabytes(info.memory.totalBytes)} جيجابايت مستخدمة`)}
        ${info.disk ? card('القرص', `${info.disk.usedPercent}٪`, `${gigabytes(info.disk.freeBytes)} جيجابايت فارغة من ${gigabytes(info.disk.totalBytes)}`) : ''}
        ${card('الجهاز', escapeHtml(info.hostname), `${escapeHtml(info.platform)} · يعمل منذ ${formatUptime(info.uptimeSeconds)}`)}
        <p class="muted">هذه قياسات حقيقية من جهازك، تأتي من خادم جارفس المحلي.</p>`;
    } catch {
      body = `${card('القياسات', 'غير متاحة', 'شغّل جارفس من Start Jarvis.cmd حتى يقرأ خادمه المحلي حالة جهازك.')}`;
    }
    showDialog('مراقبة الجهاز', body, [{ label: 'تحديث', onClick: openSystemDetails }, { label: 'إغلاق', onClick: closeDialog }]);
  }

  // ===================== الطقس =====================
  function getPosition() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) { reject(Object.assign(new Error('unsupported'), { code: 0 })); return; }
      navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 });
    });
  }

  async function weatherReply() {
    let position;
    try { position = await getPosition(); }
    catch (error) {
      return error && error.code === 1
        ? 'لم تسمح لي بتحديد موقعك، سيدي. اسمح للموقع من رمز القفل بجانب عنوان الصفحة ثم أعد الطلب.'
        : 'لم أستطع تحديد موقعك الآن، سيدي. تأكد من تفعيل الموقع في جهازك.';
    }
    const { latitude, longitude } = position.coords;
    try {
      const params = new URLSearchParams({ latitude: String(latitude), longitude: String(longitude), current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m', temperature_unit: 'celsius', wind_speed_unit: 'kmh', timezone: 'auto' });
      const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
      if (!response.ok) throw new Error('weather');
      const data = await response.json();
      const now = data.current;
      if (!now) throw new Error('weather');
      return `الطقس الآن ${host.weatherDescription(now.weather_code)}، الحرارة ${Math.round(now.temperature_2m)} درجة مئوية والمحسوسة ${Math.round(now.apparent_temperature)}، الرطوبة ${Math.round(now.relative_humidity_2m)}٪ وسرعة الرياح ${Math.round(now.wind_speed_10m)} كيلومترًا في الساعة.`;
    } catch {
      return 'تعذّر جلب الطقس، سيدي. تحقق من الإنترنت ثم أعد المحاولة.';
    }
  }

  // ===================== الدماغ (نموذج المحادثة) =====================
  const BRAINS = {
    ollama: { label: 'أولاما (محلي على جهازك)', cloud: false },
    openai: { label: 'أوبن إيه آي', cloud: true, url: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o-mini' },
    gemini: { label: 'جيميني', cloud: true, url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', model: 'gemini-2.0-flash' },
    groq: { label: 'غروك', cloud: true, url: 'https://api.groq.com/openai/v1/chat/completions', model: 'llama-3.3-70b-versatile' },
    openrouter: { label: 'أوبن راوتر', cloud: true, url: 'https://openrouter.ai/api/v1/chat/completions', model: 'openai/gpt-4o-mini' },
    claude: { label: 'كلود', cloud: true, anthropic: true, url: 'https://api.anthropic.com/v1/messages', model: 'claude-haiku-5-5' }
  };

  function loadBrain() {
    const saved = readStore(STORE.brain, {});
    const provider = Object.prototype.hasOwnProperty.call(BRAINS, saved.provider) ? saved.provider : 'ollama';
    return { provider, keys: saved.keys && typeof saved.keys === 'object' ? saved.keys : {}, models: saved.models && typeof saved.models === 'object' ? saved.models : {} };
  }

  function detectProviderFromKey(value) {
    const key = String(value || '').trim();
    if (key.startsWith('sk-ant-')) return 'claude';
    if (key.startsWith('sk-or-')) return 'openrouter';
    if (key.startsWith('AIza')) return 'gemini';
    if (key.startsWith('gsk_')) return 'groq';
    if (key.startsWith('sk-')) return 'openai';
    return '';
  }

  function nowText() {
    return new Intl.DateTimeFormat('ar-KW', { dateStyle: 'full', timeStyle: 'short', timeZone: TZ }).format(new Date());
  }

  function personaPrompt() {
    const parts = [
      'أنت جارفس، مساعد شخصي ذكي وودود، هادئ وواثق وسريع البديهة، مع دعابة خفيفة عند ملاءمتها.',
      'أجب بلغة آخر رسالة من المستخدم: العربية إذا كتب بالعربية والإنجليزية إذا كتب بالإنجليزية. وإذا مزج اللغتين فاستخدم اللغة الغالبة، واترك أسماء البرامج والمصطلحات التقنية كما هي.',
      'إذا كانت لهجة المستخدم العربية واضحة، جاوبه بلهجته نفسها قدر استطاعتك، مثل الشامية أو المصرية أو الخليجية. وإذا لم تتضح اللهجة، استخدم عربية بسيطة وطبيعية. لا تفرض لقبًا عليه؛ استخدم الاسم الذي اختاره إن كان محفوظًا، وإلا فلا تكرر مناداته بلقب.',
      'كن مختصرًا ومفيدًا، واشرح بالتفصيل عندما يطلب المستخدم ذلك أو يحتاج الموضوع إلى خطوات واضحة.',
      'أنت لا تنفّذ أوامر على الجهاز من المحادثة؛ لا تدّعِ أنك نفّذت شيئًا لم يحدث، وإن لم تعرف فقل ذلك بصراحة.',
      `الوقت الآن: ${nowText()}.`,
      `عدد مهام المستخدم المحفوظة: ${localTasks.length}.`
    ];
    if (notes.length) parts.push(`معلومات طلب المستخدم أن تتذكرها عنه: ${notes.slice(0, 20).map(note => note.text).join(' | ')}.`);
    return parts.join(' ');
  }

  function brainContext() {
    return { now: nowText(), tasks: localTasks.length, notes: notes.slice(0, 20).map(note => note.text), preferredName: getPreferredName() };
  }

  async function askOllama(messages) {
    let response;
    try {
      response = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages, context: brainContext() }) });
    } catch {
      throw new Error('النموذج المحلي غير متاح، سيدي. شغّل جارفس من Start Jarvis.cmd وتأكد أن أولاما يعمل.');
    }
    let data = {};
    try { data = await response.json(); } catch { /* ليس JSON */ }
    if (!response.ok) throw new Error(data.error || 'النموذج المحلي غير متاح، سيدي. شغّل جارفس وأولاما ثم أعد المحاولة.');
    return data.reply;
  }

  async function askCloud(config, messages) {
    const brain = BRAINS[config.provider];
    const key = (config.keys[config.provider] || '').trim();
    if (!key) throw new Error('لم أجد مفتاحًا صالحًا للخدمة الخارجية، سيدي. افتح الإعدادات أو استخدم المعالجة المحلية.');
    const model = (config.models[config.provider] || brain.model).trim();
    const system = personaPrompt();
    let response;
    try {
      if (brain.anthropic) {
        response = await fetch(brain.url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
          body: JSON.stringify({ model, max_tokens: 700, system, messages })
        });
      } else {
        response = await fetch(brain.url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
          body: JSON.stringify({ model, max_tokens: 700, temperature: 0.5, messages: [{ role: 'system', content: system }, ...messages] })
        });
      }
    } catch {
      throw new Error('تعذّر الاتصال بالخدمة الخارجية، سيدي. تحقق من الإنترنت.');
    }
    let data = {};
    try { data = await response.json(); } catch { /* ليس JSON */ }
    if (!response.ok) {
      const detail = data?.error?.message || data?.error || '';
      throw new Error(response.status === 401 || response.status === 403
        ? 'المفتاح غير صالح أو لم تسمح الخدمة باستخدامه، سيدي.'
        : `رفضت الخدمة الطلب${detail ? `: ${String(detail).slice(0, 120)}` : '.'}`);
    }
    return brain.anthropic ? data?.content?.[0]?.text : data?.choices?.[0]?.message?.content;
  }

  async function askBrain(question) {
    history.push({ role: 'user', content: question });
    const messages = history.slice(-12);
    try {
      const reply = String(await askOllama(messages) || '').trim();
      if (!reply) throw new Error('لم يصلني رد من النموذج، سيدي.');
      history.push({ role: 'assistant', content: reply });
      while (history.length > 12) history.shift();
      return reply;
    } catch (error) {
      history.pop();
      return error.message;
    }
  }

  // ===================== الذاكرة =====================
  function saveNotes() { writeStore(STORE.notes, notes); host.refreshCounts?.(); }

  function addNote(text) {
    const clean = text.replace(/\s+/g, ' ').trim().slice(0, 200);
    if (!clean) return false;
    if (!notes.some(note => note.text === clean)) notes.unshift({ text: clean, at: Date.now() });
    saveNotes();
    return true;
  }

  function openMemory() {
    logAction('فتح ذاكرة جارفس');
    showDialog('ذاكرة جارفس', `<p>هذه المعلومات يحفظها جارفس على جهازك فقط، ويضعها في حسبانه عندما يجيبك.</p>
      <ul class="list" id="note-list"></ul>
      <form id="note-form"><label class="field-label" for="note-text">معلومة جديدة</label><div class="split"><input class="text-field" id="note-text" maxlength="200" placeholder="مثال: أحب القهوة بدون سكر" required><button class="primary-button" type="submit">حفظ</button></div></form>
      <p class="muted">يمكنك أيضًا أن تقول: «تذكّر أن ...» أو «انسَ ...».</p>`, [{ label: 'إغلاق', onClick: closeDialog }]);
    renderNotes();
    $('note-form').addEventListener('submit', event => {
      event.preventDefault();
      if (addNote($('note-text').value)) { $('note-text').value = ''; renderNotes(); sayToast('حفظت ذلك، سيدي.'); }
    });
  }

  function renderNotes() {
    const list = $('note-list');
    if (!list) return;
    list.replaceChildren();
    if (!notes.length) { const li = document.createElement('li'); li.className = 'muted'; li.textContent = 'لا أحفظ شيئًا بعد.'; list.append(li); return; }
    notes.forEach((note, index) => {
      const li = document.createElement('li');
      li.append(document.createTextNode(`${note.text} `));
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'secondary-button small'; button.textContent = 'حذف';
      button.addEventListener('click', () => { notes.splice(index, 1); saveNotes(); renderNotes(); });
      li.append(button);
      list.append(li);
    });
  }

  // ===================== قائمة القدرات =====================
  const CAPABILITIES = [
    ['المهام', ['أضف مهمة شراء الخبز', 'ما هي مهامي؟', 'أنجزت مهمة شراء الخبز']],
    ['التذكير والمؤقتات', ['ذكرني بعد عشر دقائق أن أشرب الماء', 'مؤقت خمس دقائق', 'ذكرني الساعة 5 مساء بالاجتماع']],
    ['المواعيد', ['أضف موعد طبيب غدًا الساعة 4 عصرًا', 'ما هي مواعيدي؟']],
    ['الذاكرة', ['تذكر أنني أحب القهوة بدون سكر', 'ماذا تتذكر عني؟', 'انسَ القهوة']],
    ['الويب', ['افتح يوتيوب', 'ابحث عن وصفة كبسة', 'ابحث في يوتيوب عن دروس البرمجة']],
    ['الجهاز', ['حالة الجهاز', 'كم بطارية اللابتوب؟', 'هل الإنترنت متصل؟', 'افتح الحاسبة']],
    ['الطقس والوقت', ['كيف الطقس؟', 'كم الساعة؟', 'ما تاريخ اليوم؟']],
    ['الحساب', ['كم يساوي 25 ضرب 4؟', 'احسب 15 بالمئة من 300']],
    ['التنقل داخل جارفس', ['افتح التقويم', 'وضع التركيز', 'افتح الذاكرة']],
    ['المحادثة', ['احكِ لي نكتة', 'من أنت؟', 'اشرح لي الجاذبية ببساطة']]
  ];

  function openCapabilities() {
    logAction('فتح قدرات جارفس');
    const html = CAPABILITIES.map(([title, examples], group) => `<h3 class="cap-title">${escapeHtml(title)}</h3><div class="cap-list">${examples.map((example, index) => `<button type="button" class="secondary-button small cap-btn" data-cap="${group}:${index}">${escapeHtml(example)}</button>`).join('')}</div>`).join('');
    showDialog('ماذا يستطيع جارفس؟', `<p>اضغط أي جملة لتجربتها، أو قلها بصوتك بعد أن تقول «جارفس». أي سؤال آخر يجيب عنه النموذج.</p>${html}`, [{ label: 'إغلاق', onClick: closeDialog }]);
    for (const button of document.querySelectorAll('.cap-btn')) {
      button.addEventListener('click', () => {
        const [group, index] = button.dataset.cap.split(':').map(Number);
        const example = CAPABILITIES[group][index];
        closeDialog();
        process(example[1][index], { source: 'text' });
      });
    }
  }

  // ===================== الموفّرون (الدماغ) =====================
  function openProviders(selected) {
    showDialog('إعدادات الذكاء', `<p>تُجرّب جارفس الخدمات المتاحة تلقائيًا، ثم ينتقل إلى النموذج المحلي. لا تكتب المفاتيح هنا.</p>
      <div class="consent-box">أضف مفاتيحك بنفسك إلى <code>jarvis-config.json</code> على جهازك. لا ترسلها في المحادثة ولا ترفع الملف إلى GitHub.</div>
      <div class="consent-box">عند توفر مفتاح خارجي، قد يُرسل نص سؤالك إلى الخدمة حتى يجيبك جارفس. احذف مفتاحها من الملف إذا أردت إيقاف استخدامها.</div>
      <div class="consent-box" id="brain-chain-status" aria-live="polite">أفحص الإعداد…</div>
      <div class="consent-box" id="brain-test-result" aria-live="polite"></div>`, [
      { label: 'اختبار السلسلة', kind: 'primary', onClick: async () => {
        const result = $('brain-test-result');
        result.textContent = 'أجرّب السلسلة بالترتيب…';
        try {
          const reply = await askOllama([{ role: 'user', content: 'قل مرحبًا بجملة قصيرة.' }]);
          result.textContent = `وصل رد: ${String(reply || '').slice(0, 120)}`;
        } catch (error) { result.textContent = error.message; }
      } },
      { label: 'إغلاق', onClick: closeDialog }
    ]);
    refreshBrainStatus();
  }

  async function refreshBrainStatus() {
    const target = $('brain-chain-status');
    if (!target) return;
    try {
      const response = await fetch('/api/brain/status', { cache: 'no-store' });
      const status = await response.json();
      target.textContent = `مفاتيح محلية موجودة: ${status.configured} من 4. ${status.available?.[3] ? 'النموذج المحلي جاهز كخيار أخير.' : 'النموذج المحلي غير جاهز بعد.'}`;
    } catch { target.textContent = 'تعذّر فحص السلسلة. شغّل جارفس من ملف التشغيل.'; }
  }

  // ===================== نظرة سريعة =====================
  async function updateOverview() {
    const core = $('ov-core');
    const models = $('ov-models');
    try {
      const response = await fetch('/api/brain/status', { cache: 'no-store' });
      const state = await response.json();
      if (core) core.textContent = state.configured ? `${state.configured} من 4 جاهزة` : 'بانتظار الإعداد';
      if (models) models.textContent = state.available?.[3] ? 'النموذج المحلي جاهز' : 'المحلي غير مثبّت';
    } catch {
      if (core) core.textContent = 'خادم جارفس غير مشغّل';
      if (models) models.textContent = 'شغّل Start Jarvis.cmd';
    }
  }

  // ===================== فتح تطبيقات ويندوز =====================
  async function launchApp(appId, label) {
    let response;
    try {
      response = await fetch('/api/launch', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Jarvis': '1' }, body: JSON.stringify({ app: appId }) });
    } catch { return 'لم أستطع الوصول إلى خادم جارفس المحلي، سيدي. شغّله من Start Jarvis.cmd.'; }
    let data = {};
    try { data = await response.json(); } catch { /* ليس JSON */ }
    if (!response.ok) return data.error || `تعذّر فتح ${label}.`;
    logAction(`فتح ${label} بموافقة المستخدم`);
    return `تم، فتحت ${label}.`;
  }

  // ===================== توجيه الأوامر =====================
  function dayLabel(date) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const target = new Date(date); target.setHours(0, 0, 0, 0);
    const diff = Math.round((target - today) / 86400000);
    if (diff === 0) return 'اليوم';
    if (diff === 1) return 'غدًا';
    if (diff === 2) return 'بعد غد';
    return new Intl.DateTimeFormat('ar-KW', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ }).format(date);
  }

  function greeting() {
    const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: TZ }).format(new Date()));
    return hour >= 5 && hour < 12 ? 'صباح الخير' : 'مساء الخير';
  }

  function openUrl(url, label) {
    const opened = openExternal(url);
    if (opened) return { reply: `تم، فتحت ${label}.` };
    return { reply: `المتصفح منع فتح ${label} تلقائيًا، سيدي. اضغط الرابط لفتحه.`, html: `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">افتح ${escapeHtml(label)}</a>` };
  }

  function taskMatches(title, query) {
    const a = normalize(title); const b = normalize(query);
    return Boolean(b) && (a.includes(b) || b.includes(a));
  }

  async function route(raw) {
    const text = stripName(normalize(raw));
    const original = raw.trim();

    // —— رد على سؤال تأكيد معلّق ——
    if (pending) {
      const current = pending;
      if (YES.test(text)) { pending = null; return { reply: await current.onYes() }; }
      if (NO.test(text)) { pending = null; return { reply: 'كما تشاء، سيدي. ألغيت الأمر.' }; }
      pending = null;
    }

    if (!text) return { reply: 'نعم، سيدي؟ أنا أسمعك.' };

    const addressRequest = original
      .replace(/^\s*(?:(?:يا|هاي|هلا|اهلا|مرحبا)\s+)?(?:جارفس|جارفيس|جرفس|jarvis)\s*[,:،-]?\s*/i, '')
      .match(/^(?:ناديني|خاطبني|سميني)\s+(?:يا\s+)?(.+)$/i);
    if (addressRequest) {
      const name = cleanPreferredName(addressRequest[1]);
      if (!name) return { reply: 'اكتب الاسم أو اللقب الذي تفضّله، مثل «يا عمر» أو «Boss».' };
      writeStore(STORE.preferredName, name);
      return { reply: `حاضر، سأناديك «${name}» من الآن. وتقدر تغيّره متى ما بدك.` };
    }
    if (/^(?:لا تناديني|ما تناديني|بدون لقب|لا تستخدم لقب)/.test(text)) {
      writeStore(STORE.preferredName, '');
      return { reply: 'حاضر، سأتحدث معك من دون لقب.' };
    }

    const createRequest = text.match(/^(?:اصنع|انشي|سوي|اعمل)\s+(?:لي\s+)?(لعبه|موقع|تطبيق|برنامج)\s+(.+)$/);
    if (createRequest && typeof host.createProject === 'function') {
      const kind = createRequest[1] === 'لعبه' ? 'game' : 'app';
      const created = await host.createProject(original, kind);
      return { reply: created ? 'أنشأت المشروع وفتحت معاينته على هذا الجهاز، سيدي.' : 'لم يكتمل إنشاء المشروع، سيدي. راجع سبب التعذّر في النافذة.' };
    }
    const editRequest = /^(?:غير|عدل|حسن|طور)\s+/.test(text);
    if (editRequest && typeof host.createProject === 'function') {
      let projectId = '';
      try { projectId = localStorage.getItem('jarvis-last-project-v1') || ''; } catch { /* التخزين غير متاح */ }
      if (projectId) {
        const created = await host.createProject(original, 'app', projectId);
        return { reply: created ? 'أنشأت نسخة معدلة جديدة وفتحت معاينتها، سيدي.' : 'لم يكتمل التعديل، سيدي. راجع سبب التعذّر في النافذة.' };
      }
    }

    const printRequest = text.match(/^(?:اطبع|اطبعلي|اطبع لي)\s+(.+)$/);
    if (printRequest) {
      const printText = original.replace(/^(?:اطبع|اطبعلي|اطبع لي)\s+/i, '').trim();
      pending = { onYes: async () => await host.runDeviceAction({ action: 'print', text: printText }, `طباعة: ${printText.slice(0, 80)}`) ? 'أرسلت النص للطابعة، سيدي.' : 'لم تتم الطباعة، سيدي.' };
      return { reply: `هل أرسل هذا النص إلى الطابعة؟ «${printText.slice(0, 120)}» قل نعم أو لا.`, confirm: true };
    }

    // —— كلام اجتماعي ——
    if (/^(?:مرحبا|اهلا|هلا|هلو|هاي|السلام عليكم|سلام|صباح الخير|مساء الخير|صباح النور|مساء النور|اهلا وسهلا)(?:\s+(?:جارفس|يا جارفس))?$/.test(text)) {
      return { reply: `${greeting()}، سيدي. جارفس في خدمتك، كيف أساعدك؟` };
    }
    if (/كيف حالك|كيفك|شلونك|شو اخبارك|ايش اخبارك|كيف الحال/.test(text)) return { reply: 'بأفضل حال، سيدي. كل أنظماتي تعمل بكفاءة. وأنت؟' };
    if (/من انت|مين انت|ما اسمك|شو اسمك|عرف عن نفسك|عرفني بنفسك/.test(text)) return { reply: 'أنا جارفس، مساعدك الذكي الشخصي. أدير مهامك ومواعيدك وتذكيراتك، وأراقب جهازك، وأبحث وأجيب عن أسئلتك، وكل ذلك على جهازك أنت.' };
    if (/^(?:شكرا|شكرا لك|يعطيك العافيه|مشكور|تسلم)(?:\s+جارفس)?$/.test(text)) return { reply: 'على الرحب والسعة، سيدي. هذا واجبي.' };
    if (/نكته|اضحكني|فكاهه/.test(text)) return { reply: JOKES[Math.floor(Math.random() * JOKES.length)] };
    if (/ماذا تستطيع|شو بتقدر|شو تقدر|ماذا تفعل|ما قدراتك|الاوامر المتاحه|ساعدني$|^مساعده$|ماذا يمكنك/.test(text)) {
      openCapabilities();
      return { reply: 'فتحت لك قائمة قدراتي، سيدي. اضغط أي جملة لتجربتها.' };
    }

    // —— التذكير والمؤقت والمنبه ——
    if (/ذكرني|ذكرلي|نبهني|تذكير|موقت|منبه|صحيني|وقظني/.test(text) && !/ما هي تذكيراتي|شو تذكيراتي|الغ|احذف|امسح/.test(text)) {
      const isTimer = /موقت/.test(text);
      const isAlarm = /منبه|صحيني|وقظني/.test(text);
      const info = extractReminder(text.replace(/(?:ضبط|شغل|اضبط|ابدا|ابدأ|اعمل)\s+/g, ' '));
      if (!info.due) return { reply: 'متى تريد أن أذكّرك، سيدي؟ قل مثلًا: «ذكرني بعد عشر دقائق» أو «ذكرني الساعة 5 مساء».' };
      const subject = info.subject.replace(/^(?:موقت|منبه|صحيني|وقظني|تذكير|لمده)\s*/g, '').trim();
      const what = subject || (isTimer ? 'انتهى المؤقت' : isAlarm ? 'حان وقت المنبه' : 'لديك تذكير');
      addReminder(what, info.due);
      host.refreshCounts?.();
      logAction(`ضبط تذكير: ${what}`);
      return { reply: isTimer ? `ضبطت المؤقت، سيدي: ${info.label}.` : `حاضر، سأذكّرك ${info.label}${subject ? `: ${subject}` : ''}.` };
    }
    if (/ما هي تذكيراتي|شو تذكيراتي|تذكيراتي|اعرض التذكيرات|كم تذكير/.test(text)) {
      if (!reminders.length) return { reply: 'لا توجد تذكيرات قادمة، سيدي.' };
      const lines = reminders.slice(0, 5).map(item => `${item.text} (${new Intl.DateTimeFormat('ar-KW', { hour: '2-digit', minute: '2-digit', timeZone: TZ }).format(new Date(item.due))})`);
      return { reply: `لديك ${reminders.length} تذكير: ${lines.join('، ')}.` };
    }
    if (/(?:الغ|احذف|امسح)\w*\s+(?:كل\s+)?(?:ال)?(?:تذكيرات|الموقتات|الموقت|المنبه)/.test(text)) {
      const count = reminders.length; reminders = []; saveReminders();
      return { reply: count ? `ألغيت ${count} تذكير، سيدي.` : 'لا توجد تذكيرات لألغيها.' };
    }

    // —— المهام ——
    let found = text.match(/^(?:ضيف|اضف|سجل|اكتب|انشي|اعمل|زود)\s+(?:لي\s+)?مهمه(?:\s+جديده)?\s*(?:وهي|هي|اسمها|:)?\s*(.+)$/) || text.match(/^مهمه\s+جديده\s+(.+)$/);
    if (found) {
      const title = original.replace(/^.*?مهم[ةه](?:\s+جديد[ةه])?\s*(?:وهي|هي|اسمها|:)?\s*/, '').trim() || found[1];
      localTasks.unshift({ title, details: '', done: false });
      saveLocalCollection('tasks', localTasks);
      host.refreshCounts?.();
      logAction(`إضافة مهمة: ${title}`);
      return { reply: `أضفت المهمة، سيدي: ${title}.` };
    }
    if (/(?:ما هي|شو|اعرض|وريني|قل لي|اخبرني)\s*(?:ال)?(?:مهامي|مهام|مهماتي)|^مهامي$|كم مهمه/.test(text)) {
      const open = localTasks.filter(task => !task.done);
      if (!localTasks.length) return { reply: 'قائمة مهامك فارغة، سيدي.' };
      if (!open.length) return { reply: `أنجزت كل مهامك الـ${localTasks.length}، سيدي. عمل ممتاز.` };
      return { reply: `لديك ${open.length} ${open.length === 1 ? 'مهمة' : 'مهام'} غير منجزة: ${open.slice(0, 6).map(task => task.title).join('، ')}.` };
    }
    found = text.match(/^(?:خلصت|انجزت|اكملت|تمت|انهيت|خلصنا)\s+(?:مهمه\s+)?(.+)$/);
    if (found) {
      const task = localTasks.find(item => !item.done && taskMatches(item.title, found[1]));
      if (task) { task.done = true; saveLocalCollection('tasks', localTasks); host.refreshCounts?.(); return { reply: `أحسنت، سيدي. أنجزت: ${task.title}.` }; }
      return { reply: `لم أجد مهمة مفتوحة باسم «${found[1]}».` };
    }
    found = text.match(/^(?:احذف|امسح|الغ)\w*\s+مهمه\s+(.+)$/);
    if (found) {
      const index = localTasks.findIndex(item => taskMatches(item.title, found[1]));
      if (index >= 0) { const [removed] = localTasks.splice(index, 1); saveLocalCollection('tasks', localTasks); host.refreshCounts?.(); return { reply: `حذفت المهمة: ${removed.title}.` }; }
      return { reply: `لم أجد مهمة باسم «${found[1]}».` };
    }

    // —— المواعيد ——
    found = text.match(/^(?:ضيف|اضف|سجل|احجز|اعمل)\s+(?:لي\s+)?موعد(?:ا)?\s*(.*)$/);
    if (found) {
      const day = parseDay(found[1]) || { date: new Date(new Date().setHours(0, 0, 0, 0)), match: '' };
      const clock = parseTimeOfDay(found[1]);
      if (!clock) return { reply: 'في أي ساعة الموعد، سيدي؟ قل مثلًا: «أضف موعد طبيب غدًا الساعة 4 عصرًا».' };
      const title = found[1].replace(day.match, ' ').replace(clock.match, ' ').replace(/(?:^|\s)(?:مع|عند|في|ب|ال)(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim() || 'موعد';
      const when = new Date(day.date); when.setHours(clock.date.getHours(), clock.date.getMinutes(), 0, 0);
      localEvents.push({ title, date: isoDate(when), time: `${pad2(when.getHours())}:${pad2(when.getMinutes())}` });
      saveLocalCollection('events', localEvents);
      host.refreshCounts?.();
      logAction(`إضافة موعد: ${title}`);
      return { reply: `سجلت الموعد، سيدي: ${title}، ${dayLabel(when)} الساعة ${pad2(when.getHours())}:${pad2(when.getMinutes())}.` };
    }
    if (/(?:ما هي|شو|اعرض|وريني|قل لي)\s*(?:ال)?(?:مواعيدي|مواعيد)|^مواعيدي$|جدول(?:ي)? اليوم|عندي مواعيد/.test(text)) {
      const today = isoDate(new Date());
      const upcoming = localEvents.filter(event => event.date >= today).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
      if (!upcoming.length) return { reply: 'لا توجد مواعيد قادمة، سيدي.' };
      return { reply: `مواعيدك القادمة: ${upcoming.slice(0, 5).map(event => `${event.title} ${dayLabel(new Date(`${event.date}T00:00:00`))} ${event.time}`).join('، ')}.` };
    }

    // —— الذاكرة ——
    found = text.match(/^(?:تذكر|احفظ|اعلم|سجل عندك|خليك عارف|لا تنسي)\s+(?:ان\s+|انه\s+|اني\s+|انني\s+)?(.+)$/);
    if (found && !/^(?:مهمه|موعد)/.test(found[1])) {
      const note = original.replace(/^\s*(?:جارفس[،, ]*)?(?:تذكّ?ر|احفظ|اعلم|سجّ?ل عندك|خليك عارف|لا تنسَ?|لا تنسى)\s+(?:[أإا]ن(?:ه|ني|ّني)?\s+|[إا]ني\s+)?/, '').trim() || found[1];
      addNote(note);
      return { reply: `حفظت ذلك، سيدي: ${note}.` };
    }
    if (/ماذا تتذكر|ماذا تعرف عني|شو تعرف عني|ايش تعرف عني|ماذا حفظت|اعرض الذاكره/.test(text)) {
      if (!notes.length) return { reply: 'لا أحفظ شيئًا عنك بعد، سيدي. قل لي: «تذكر أن ...».' };
      return { reply: `أتذكر: ${notes.slice(0, 6).map(note => note.text).join('؛ ')}.` };
    }
    found = text.match(/^(?:انس|انسي|احذف من الذاكره|امسح من الذاكره)\s+(?:ان\s+)?(.+)$/);
    if (found) {
      const before = notes.length;
      notes = notes.filter(note => !normalize(note.text).includes(found[1]));
      saveNotes();
      return { reply: before === notes.length ? `لا أجد في ذاكرتي شيئًا عن «${found[1]}».` : `نسيت ذلك، سيدي (${before - notes.length}).` };
    }

    // —— الطقس والجهاز والشبكة ——
    if (/طقس|حاله الجو|درجه الحراره|الجو (?:اليوم|بالخارج|الان)|امطار|ممطر|حار اليوم/.test(text)) return { reply: await weatherReply() };
    if (/بطاريه|شحن الجهاز|نسبه الشحن/.test(text)) {
      try {
        const battery = await navigator.getBattery();
        return { reply: `البطارية ${Math.round(battery.level * 100)}٪ ${battery.charging ? 'وهي قيد الشحن' : 'ولا يوجد شاحن موصول'}.` };
      } catch { return { reply: 'متصفحك لا يخبرني بحالة البطارية، سيدي.' }; }
    }
    if (/(?:هل|كيف)\s+(?:الانترنت|النت|الشبكه|الاتصال)|حاله (?:الانترنت|النت|الشبكه)|الانترنت (?:متصل|شغال)/.test(text)) {
      return { reply: navigator.onLine ? 'نعم، سيدي، المتصفح يرى اتصالًا بالإنترنت.' : 'لا، سيدي. لا يوجد اتصال بالإنترنت حاليًا.' };
    }
    if (/حاله (?:الجهاز|النظام|الكمبيوتر|الحاسوب|اللابتوب)|اداء (?:الجهاز|الكمبيوتر)|المعالج|الرام|الذاكره العشواييه|مساحه القرص|القرص الصلب|فحص (?:الجهاز|النظام)|كيف (?:جهازي|الجهاز)|تقرير النظام/.test(text)) {
      try { return { reply: describeSystem(await fetchSystem()) }; }
      catch { return { reply: 'لا أستطيع قراءة حالة جهازك الآن، سيدي. شغّل جارفس من Start Jarvis.cmd.' }; }
    }

    // —— الوقت والتاريخ ——
    if (/كم الساعه|الساعه كم|كم الوقت|شو الوقت|ما الوقت|الوقت الان|الساعه الان/.test(text)) {
      return { reply: `الساعة الآن ${new Intl.DateTimeFormat('ar-KW', { hour: 'numeric', minute: '2-digit', timeZone: TZ }).format(new Date())} بتوقيت الكويت.` };
    }
    if (/التاريخ|اي يوم|ما اليوم|شو اليوم|اليوم كم|كم التاريخ/.test(text)) {
      return { reply: `اليوم ${new Intl.DateTimeFormat('ar-KW', { dateStyle: 'full', timeZone: TZ }).format(new Date())}.` };
    }

    // —— الحساب ——
    if (/\d/.test(text)) {
      const value = mathFromText(text);
      if (Number.isFinite(value)) return { reply: `الناتج ${formatNumber(value)}، سيدي.` };
    }

    // —— البحث والمواقع والتطبيقات ——
    found = text.match(/^(?:ابحث|دور|فتش|سيرش)(?:\s+لي)?\s*(?:(?:في|علي|ب)\s+(.+?))?\s*(?:عن|حول)\s+(.+)$/) || text.match(/^(?:ابحث|دور|فتش)(?:\s+لي)?\s+(?:في|علي)\s+(.+)$/);
    if (found) {
      const hasEngine = found.length > 2;
      const engineName = hasEngine ? (found[1] || '') : '';
      const normalizedQuery = (hasEngine ? found[2] : found[1]).trim();
      const originalQuery = original.match(/(?:عن|حول)\s+(.+?)\s*$/);
      const query = hasEngine && originalQuery ? originalQuery[1] : normalizedQuery;
      const engine = SEARCH_ENGINES.find(item => item.names.some(name => engineName.includes(normalize(name)))) || SEARCH_ENGINES[SEARCH_ENGINES.length - 1];
      logAction(`بحث ${engine.label}: ${query}`);
      const opened = openUrl(engine.url(query), `نتائج «${query}» في ${engine.label}`);
      return { reply: opened.reply.replace('تم، فتحت', 'تم، أبحث لك في').replace(/^تم، أبحث لك في.*$/, opened.html ? opened.reply : `تم، أبحث لك عن «${query}» في ${engine.label}.`), html: opened.html };
    }
    found = text.match(/^(?:افتح|شغل|روح (?:الي|علي)|خذني (?:الي|علي)|افتحلي|فتح|اطلع علي|وديني (?:الي|علي))\s+(?:لي\s+)?(?:موقع\s+|تطبيق\s+|برنامج\s+|صفحه\s+)?(.+)$/);
    if (found) {
      const target = found[1].trim();
      const site = findSite(target);
      if (site) { logAction(`فتح ${site.label}`); return openUrl(site.url, site.label); }
      const app = APP_ALIASES.find(([, names]) => names.some(name => target === name || target.includes(name)));
      if (app) {
        const label = { calc: 'الحاسبة', notepad: 'المفكرة', explorer: 'مستكشف الملفات', paint: 'الرسام', taskmgr: 'مدير المهام', settings: 'إعدادات ويندوز', snip: 'أداة القص' }[app[0]];
        pending = { onYes: () => launchApp(app[0], label) };
        return { reply: `هل أفتح ${label} على جهازك، سيدي؟ قل «نعم» أو «لا».`, confirm: true };
      }
      const section = SECTIONS.find(item => item.names.some(name => target === name || target.includes(name)));
      if (section) {
        handleAction(section.action === 'capabilities' ? 'capabilities' : section.action, section.label);
        return { reply: `فتحت ${section.label}، سيدي.` };
      }
      if (/^[a-z0-9.-]+\.[a-z]{2,}(?:\/\S*)?$/i.test(target)) { return openUrl(`https://${target}`, target); }
      return { reply: `لا أعرف كيف أفتح «${target}» بعد، سيدي. جرّب موقعًا معروفًا مثل يوتيوب، أو برنامجًا مثل الحاسبة.` };
    }
    const sectionOnly = SECTIONS.find(item => item.names.some(name => text === name));
    if (sectionOnly) { handleAction(sectionOnly.action, sectionOnly.label); return { reply: `فتحت ${sectionOnly.label}، سيدي.` }; }
    if (/وصف الشاشه|ماذا (?:يوجد )?علي شاشتي|شو علي شاشتي|اقرا الشاشه|ماذا تري|شوف شاشتي/.test(text)) {
      handleAction('screen', 'رؤية الشاشة');
      return { reply: 'فتحت لك نافذة رؤية الشاشة، سيدي. اختر الشاشة أو النافذة وأنا أصفها لك محليًا.' };
    }
    if (/ملء الشاشه|شاشه كامله|ملي الشاشه/.test(text)) { host.toggleFullscreen?.(); return { reply: 'حاضر، سيدي.' }; }
    if (/^(?:اوقف|ايقاف|وقف)\s+(?:الاستماع|المايك|الميكروفون)|^نم$|^اسكت$/.test(text)) { host.stopMic?.(); return { reply: 'كما تشاء، سيدي. أوقفت الاستماع.' }; }

    // —— أي شيء آخر: النموذج ——
    return { reply: await askBrain(original), brain: true };
  }

  async function process(raw, { source = 'text' } = {}) {
    const text = String(raw || '').trim();
    if (!text) return '';
    addLine('user', text);
    setState('thinking');
    let result;
    try { result = await route(text); }
    catch (error) { result = { reply: 'حدث خطأ غير متوقع، سيدي. حاول مرة أخرى.' }; console.error(error); }
    if (result.html) {
      const box = $('jv-log');
      if (box) { const link = document.createElement('p'); link.className = 'jv-line jv-jarvis'; link.innerHTML = result.html; box.append(link); }
    }
    return respond(result.reply, { source });
  }

  // ===================== ربط الواجهة =====================
  function bindUi() {
    const form = $('cmd-form');
    const input = $('cmd-input');
    if (form && input) {
      form.addEventListener('submit', event => {
        event.preventDefault();
        const value = input.value.trim();
        if (!value) return;
        input.value = '';
        process(value, { source: 'text' });
      });
    }
    const toggle = $('speak-toggle');
    const paintToggle = () => {
      if (!toggle) return;
      toggle.setAttribute('aria-pressed', String(speakEnabled));
      toggle.textContent = speakEnabled ? '🔊' : '🔇'; toggle.title = speakEnabled ? 'الصوت مفعّل' : 'الصوت متوقف';
    };
    if (toggle) toggle.addEventListener('click', () => {
      speakEnabled = !speakEnabled;
      writeStore(STORE.speak, speakEnabled);
      if (!speakEnabled && 'speechSynthesis' in window) window.speechSynthesis.cancel();
      paintToggle();
    });
    paintToggle();
    for (const button of document.querySelectorAll('[data-cmd]')) {
      button.addEventListener('click', () => process(button.dataset.cmd, { source: 'text' }));
    }
    for (const button of document.querySelectorAll('[data-fill]')) {
      button.addEventListener('click', () => { if (input) { input.value = button.dataset.fill; input.focus(); input.setSelectionRange(input.value.length, input.value.length); } });
    }
  }

  bindUi();
  // أول لمسة في الصفحة: يحيّيك جارفس بصوته (المتصفحات تمنع الصوت قبل أي نقرة)
  const greetOnce = () => {
    document.removeEventListener('pointerdown', greetOnce);
    document.removeEventListener('keydown', greetOnce);
    try { if (sessionStorage.getItem('jarvis-greeted')) return; sessionStorage.setItem('jarvis-greeted', '1'); } catch { /* التخزين غير متاح */ }
    if (speakEnabled && typeof host.speak === 'function') {
      const line = `${greeting()}، سيدي. جارفس جاهز.`;
      addLine('jarvis', line);
      host.speak(line);
    }
  };
  document.addEventListener('pointerdown', greetOnce);
  document.addEventListener('keydown', greetOnce);
  setState('idle');
  tickReminders();
  setInterval(tickReminders, 1000);
  refreshGauges();
  setInterval(refreshGauges, 3000);
  updateOverview();
  setInterval(updateOverview, 20000);

  window.JarvisCore = Object.assign({ process, openMemory, openCapabilities, openProviders, openSystemDetails, setState, updateOverview, addReminder, getReminders: () => reminders.slice(), getNotes: () => notes.slice() }, exported);
})();
