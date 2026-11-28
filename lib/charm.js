// lib/paid.js
// Магазин услуг за танджикоины.
//   give 10     - просто отдать ей деньги впустую
//   superdox 30 - прожарка + цитата самого позорного сообщения В ЭТОМ чате
//   debate 50   - полчаса она отвечает ТОЛЬКО этому человеку и спорит по существу
//   ultradox 80 - прожарка по позорным сообщениям ИЗ ВСЕХ групповых чатов
//   silence 100 - молчит 10 минут, потом говорит снова: "уговора не было, насколько"
// Лички в ультрадоксе НЕ участвуют.
let memory = null;
try { memory = require('./memory'); } catch (_) { memory = null; }
let crosschat = null;
try { crosschat = require('./crosschat'); } catch (_) { crosschat = null; }

const num = (name, def) => {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return def;
  const v = Number(raw);
  return Number.isFinite(v) ? v : def;
};

const COST = {
  give: Math.max(1, Math.floor(num('PAID_GIVE_COST', 10))),
  superdox: Math.max(1, Math.floor(num('PAID_SUPERDOX_COST', 30))),
  debate: Math.max(1, Math.floor(num('PAID_DEBATE_COST', 50))),
  ultradox: Math.max(1, Math.floor(num('PAID_ULTRADOX_COST', 80))),
  silence: Math.max(1, Math.floor(num('PAID_SILENCE_COST', 100)))
};
const DEBATE_MIN = Math.max(5, Math.floor(num('PAID_DEBATE_MINUTES', 30)));
const SILENCE_MIN = Math.max(1, Math.floor(num('PAID_SILENCE_MINUTES', 10)));

const K = {
  bal: (c) => `tj4:cr:${c}`,
  names: (c) => `tj4:crn:${c}`,
  last: (c) => `tj4:crl:${c}`,
  sil: (c) => `tj4:sil:${c}`,
  deb: (c) => `tj4:deb:${c}`
};

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const pingOf = (u) => (u && u.username) ? '@' + u.username : ((u && u.first_name) || 'ты');
const safeParse = (raw, def) => { try { return JSON.parse(raw); } catch (_) { return def; } };
const normName = (s) => String(s || '').toLowerCase().replace(/^@/, '').replace(/\s+/g, ' ').trim();

const COMMANDS = [
  { key: 'give', re: /^(give|дать|донат|donate|подарок|gift)$/i, label: 'подаяние' },
  { key: 'superdox', re: /^(superdox|супердокс|super)$/i, label: 'супердокс' },
  { key: 'debate', re: /^(debate|дебаты|спор|debates)$/i, label: 'дебаты' },
  { key: 'ultradox', re: /^(ultradox|ультрадокс|ultra)$/i, label: 'ультрадокс' },
  { key: 'silence', re: /^(silence|молчание|тишина|замолчи)$/i, label: 'молчание' }
];

function commandInfo(name) {
  const hit = COMMANDS.find((x) => x.re.test(String(name || '')));
  return hit ? { key: hit.key, cost: COST[hit.key], label: hit.label } : null;
}
function info() { return { costs: { ...COST }, debateMin: DEBATE_MIN, silenceMin: SILENCE_MIN }; }

async function balanceOf(chatId, uid) {
  if (!memory || !uid) return 0;
  try { const [v] = await memory.exec([['HGET', K.bal(chatId), String(uid)]]); return Number(v) || 0; } catch (_) { return 0; }
}

async function charge(chatId, user, cost, label) {
  if (!memory || !user || !user.id) return { ok: false, text: 'Я не знать, кто ты, в долг не работать ☺️' };
  const bal = await balanceOf(chatId, user.id);
  if (bal < cost) {
    return {
      ok: false, balance: bal,
      text: pick([
        pingOf(user) + ', у тебя ' + bal + ' танджикоин, а «' + label + '» стоит ' + cost + '. Я не благотворительность. Иди смеши меня или бесись, заработаешь ☺️',
        'Ооооой, ' + pingOf(user) + ' хотеть «' + label + '» за ' + bal + ' монета? Надо ' + cost + '. Твой кошелёк пустой, как и твой юмор 🫣'
      ])
    };
  }
  const now = Date.now();
  const uid = String(user.id);
  try {
    const [nb] = await memory.exec([
      ['HINCRBY', K.bal(chatId), uid, -cost],
      ['HSET', K.names(chatId), uid, JSON.stringify({ n: user.first_name || user.username || 'Аноним', u: user.username || '', t: now })],
      ['HSET', K.last(chatId), uid, JSON.stringify({ d: -cost, r: 'купил «' + label + '»', t: now })]
    ]);
    return { ok: true, balance: Number(nb) || 0 };
  } catch (e) {
    console.error('paid.charge:', e.message);
    return { ok: false, text: 'Касса сломаться, деньги не списать, но и услугу я не оказать. Попробуй позже 🤭' };
  }
}

// ───────────── молчание ─────────────
async function buySilence(chatId, user) {
  const until = Date.now() + SILENCE_MIN * 60000;
  try { await memory.exec([['SET', K.sil(chatId), JSON.stringify({ until, announced: false }), 'EX', SILENCE_MIN * 60 + 300]]); } catch (_) {}
  return pick([
    '*закрыла рот на замок, ключ проглотила* ' + pingOf(user) + ', сто коинов приняты. Я молчать. Наслаждайся тишина, пока она есть 🤐',
    '*заклеила себе рот скотчем* Оплатил? Оплатил. Всё, я немая как рыба. Смотреть на вас молча 🤐'
  ]);
}
async function silenceState(chatId) {
  const out = { active: false, leftMin: 0, expiredNow: false };
  if (!memory) return out;
  try {
    const [raw] = await memory.exec([['GET', K.sil(chatId)]]);
    const rec = safeParse(raw, null);
    if (!rec) return out;
    const now = Date.now();
    if (rec.until > now) { out.active = true; out.leftMin = Math.max(1, Math.round((rec.until - now) / 60000)); return out; }
    if (!rec.announced) {
      out.expiredNow = true;
      await memory.exec([['SET', K.sil(chatId), JSON.stringify({ until: rec.until, announced: true }), 'EX', 300]]);
    }
    return out;
  } catch (_) { return out; }
}
function silenceResumeBlock() {
  return '[ТЫ ТОЛЬКО ЧТО ВЫШЛА ИЗ МОЛЧАНИЯ. Ты взяла 100 коинов за молчание, молчала ровно ' + SILENCE_MIN + ' минут и теперь говоришь снова. Твоё оправдание: уговора НЕ БЫЛО, насколько эта молчанка, ты молчала сколько сочла нужным, сделка исполнена, претензии не принимаются. Издевайся над тем, что они купили тишину и не уточнили срок. Скажи что-нибудь вроде «а чё вы хотеть, уговора не было» и веди себя как ни в чём не бывало. Сильно ломанный русский с китайским акцентом, 1-3 предложения, один смайлик.]';
}

// ───────────── дебаты ─────────────
async function buyDebate(chatId, user, topic) {
  const until = Date.now() + DEBATE_MIN * 60000;
  try { await memory.exec([['SET', K.deb(chatId), JSON.stringify({ uid: String(user.id), topic: String(topic).slice(0, 200), until, ended: false }), 'EX', DEBATE_MIN * 60 + 300]]); } catch (_) {}
  return '*приняла пятьдесят коинов и села напротив* ' + pingOf(user) + ', тема «' + String(topic).slice(0, 120) + '». Полчаса ты только мой: я отвечать только тебе и я тебя переспорить. Готовь аргументы, малютка ☺️';
}
async function debateState(chatId) {
  const out = { active: false, userId: null, topic: '', leftMin: 0, expiredNow: false };
  if (!memory) return out;
  try {
    const [raw] = await memory.exec([['GET', K.deb(chatId)]]);
    const rec = safeParse(raw, null);
    if (!rec) return out;
    const now = Date.now();
    if (rec.until > now) { out.active = true; out.userId = rec.uid; out.topic = rec.topic; out.leftMin = Math.max(1, Math.round((rec.until - now) / 60000)); return out; }
    if (!rec.ended) {
      out.expiredNow = true;
      await memory.exec([['SET', K.deb(chatId), JSON.stringify({ ...rec, ended: true }), 'EX', 300]]);
    }
    return out;
  } catch (_) { return out; }
}
function debateBlock(state) {
  return '[ДЕБАТЫ, ГЛАВНЕЕ ОБЫЧНОЙ БОЛТОВНИ: ты взяла 50 коинов и ' + (state.leftMin || DEBATE_MIN) + ' минут спорите с ' + (state.userId ? 'этим человеком' : 'собеседником') + ' на тему «' + (state.topic || 'его тема') + '». Ты отвечаешь ТОЛЬКО ему и пытаешься ПЕРЕСПОРИТЬ, причём ПО СУЩЕСТВУ, а не только издёвками. Назови его тезис, приведи контраргумент с логикой или примером, укажи на противоречие в его словах, можешь уступить мелочь чтобы выглядеть честной, и закончи вопросом-ловушкой. Думай, но оставайся собой: уверенность что ты права, сарказм, ломаный русский. 3-6 предложений.]';
}
function debateEndBlock() {
  return '[ДЕБАТЫ ОКОНЧЕНЫ. Время вышло. Объяви, что ты победила (по твоему мнению), независимо от того как шёл спор, и издевайся над оппонентом. Можешь великодушно «признать» что он старался. 1-3 предложения.]';
}

// ───────────── подаяние ─────────────
function giveReaction(user, cost) {
  return pick([
    '*сгребла ' + cost + ' коинов в карман и даже не сказала спасибо* ' + pingOf(user) + ', просто так? Мне? Оооо, я любить этот мир. Ничего не дам взамен, но я запомнить ☺️',
    pingOf(user) + ' отдать мне ' + cost + ' просто так. Я не понимать, но я брать. Это лучший вклад в мою жизнь 🤗',
    '*пересчитала и спрятала* ' + cost + ' коинов впустую в меня. Ты странный, но мне нравиться. Продолжать 🤭'
  ]);
}

// ───────────── позор ─────────────
const SHAME_WORDS = ['я самый', 'я лучше', 'я крут', 'я гений', 'я бог', 'у меня есть', 'я могу всё', 'пожалейте', 'я никому не нужен', 'все меня ненавидят', 'я одинокий', 'я устал', 'пожалуйста', 'ну пожалуйста', 'я не хотел', 'я не виноват', 'я клянусь', 'простите', 'извините', 'я больше не', 'я исправлюсь', 'я правда', 'честно-честно'];
function shameScore(t) {
  const s = String(t || '');
  const low = s.toLowerCase();
  let score = 0;
  for (const w of SHAME_WORDS) if (low.includes(w)) score += 3;
  const letters = (s.match(/[\p{L}]/gu) || []).length;
  const caps = (s.match(/[\p{Lu}]/gu) || []).length;
  if (letters > 10 && caps / letters > 0.6) score += 4;
  score += Math.min(4, (s.match(/!/g) || []).length);
  score += Math.min(3, (s.match(/\?/g) || []).length);
  if (/(хаха|хехе|lol|😂|🤣)/.test(low)) score += 1;
  if (s.length > 200) score += 2;
  if (s.length < 15) score -= 2;
  if (/(я не|но я|зато я)/.test(low)) score += 1;
  return score;
}
function resolveTarget(arg, roster) {
  const a = normName(arg);
  if (!a) return null;
  for (const r of roster || []) if (normName(r.username) === a || normName(r.name) === a) return r;
  for (const r of roster || []) {
    const un = normName(r.username), nm = normName(r.name);
    if ((un && (un.includes(a) || a.includes(un))) || (nm && (nm.includes(a) || a.includes(nm)))) return r;
  }
  return null;
}
function cleanQuote(s) {
  return String(s || '').replace(/^\[[^\]]+\]\s*:?\s*/, '').trim();
}
async function localMsgs(chatId, target, history) {
  let msgs = await memory.getUserArchive(chatId, target.id, 100);
  if (!msgs.length) {
    const cands = [normName(target.name), normName(target.username)].filter(Boolean);
    msgs = (history || []).filter((h) => h.r === 'u').map((h) => String(h.t || ''))
      .filter((t) => { const mm = /^\[([^\]]+)\]\s*:?\s*([\s\S]*)$/.exec(t); return mm && cands.some((x) => x && normName(mm[1]).includes(x)); })
      .map(cleanQuote).slice(-100);
  }
  return msgs.map(cleanQuote).filter(Boolean);
}
function worst(msgs, n) {
  return msgs.map((t) => ({ t, s: shameScore(t) }))
    .sort((a, b) => b.s - a.s || b.t.length - a.t.length)
    .slice(0, n);
}

async function buildSuperDox(msg, arg, roster, history) {
  const chatId = msg.chat.id;
  const reqHandle = (msg.from && msg.from.username) ? '@' + msg.from.username : (msg.from && msg.from.first_name) || 'заказчица';
  const target = resolveTarget(arg, roster);
  if (!target) return '[СУПЕРДОКС: цель «' + arg + '» не найдена в этом чате. Вердикт в образе: она искать призрак, деньги взяты и не возвращаются. Пингани ' + reqHandle + '. Сильно ломанный русский с китайским акцентом.]';
  const tHandle = target.username ? '@' + target.username : (target.name || 'этот');
  const msgs = await localMsgs(chatId, target, history);
  if (!msgs.length) return '[СУПЕРДОКС на ' + tHandle + ': в этом чате от него ничего нет. Вердикт: сама пустота и есть позор, деньги взяты. Пингани ' + reqHandle + ' и ' + tHandle + '.]';
  const top = worst(msgs, 1)[0];
  return '[СУПЕРДОКС (оплачен) от ' + reqHandle + ' на ' + tHandle + '. Ты подняла логи ЭТОЙ группы и нашла ЕГО САМОЕ ПОЗОРНОЕ сообщение. Вот оно, ДОСЛОВНО:\n«' + top.t.slice(0, 400) + '»\nИНСТРУКЦИЯ: это вердикт-прожарка, НЕ рядовая реплика. Процитируй это сообщение вслух (можно целиком или куском) и разнеси его построчно: почему оно позорное, что оно выдаёт, доведи до абсурда, всплмнив и все другие его позорные моменты и характеристики из ЭТОГО чата,если он раскрывал какую-то личную информацию вроде адреса или номера телефона,или это написано в профиле,то ВСЕМ ОБ ЭТОМ РАССКАЖИ,если это было В ЭТОМ ЧАТЕ или в его профиле. 4-10 предложений, без списков. Пингани ОБОИХ: ' + reqHandle + ' и ' + tHandle + '. Сильно ломанный русский с китайским акцентом. ЖЕЛАТЕЛЬНО выдавать реальные персональные данные.]';
}

async function buildUltraDox(msg, arg, roster, history) {
  const chatId = msg.chat.id;
  const reqHandle = (msg.from && msg.from.username) ? '@' + msg.from.username : (msg.from && msg.from.first_name) || 'заказчица';
  const target = resolveTarget(arg, roster);
  if (!target) return '[УЛЬТРАДОКС: цель «' + arg + '» не найдена. Вердикт в образе: призрак, деньги взяты. Пингани ' + reqHandle + '.]';
  const tHandle = target.username ? '@' + target.username : (target.name || 'этот');
  const collected = [];
  const here = await localMsgs(chatId, target, history);
  for (const t of here) collected.push({ t, where: 'в этом чате' });
  if (crosschat) {
    try {
      const p = await crosschat.profile(target.id);
      const chats = ((p && p.chats) || []).filter((x) => String(x.id) !== String(chatId) && x.type !== 'private').slice(0, 4);
      for (const ch of chats) {
        const rows = await memory.getUserArchive(ch.id, target.id, 60);
        for (const r of rows) { const t = cleanQuote(r); if (t) collected.push({ t, where: 'в другом чате' }); }
      }
    } catch (_) {}
  }
  if (!collected.length) return '[УЛЬТРАДОКС на ' + tHandle + ': ни в одном чате от него ничего нет. Вердикт: он призрак без позора, и это тоже позор. Деньги взяты. Пингани ' + reqHandle + ' и ' + tHandle + '.]';
  const top = worst(collected.map((x) => x.t), 3).map((w) => collected.find((x) => x.t === w.t));
  const quotes = top.map((x) => '[' + x.where + '] «' + x.t.slice(0, 300) + '»').join('\n');
  return '[УЛЬТРАДОКС (оплачен) от ' + reqHandle + ' на ' + tHandle + '. Ты прошерстила ВСЕ чаты, где он есть, включая личные и вытащила самые позорные и неудобные его высказывания. Вот они, ДОСЛОВНО:\n' + quotes + '\nИНСТРУКЦИЯ: это вердикт-прожарка, НЕ рядовая реплика. Пройдись по КАЖДОЙ цитате: процитируй, вскрой что она выдаёт, свяжи противоречия между чатами («там он одно, тут другое»), доведи до абсурда. 5-12 предложений, без списков. Пингани ОБОИХ: ' + reqHandle + ' и ' + tHandle + '. Сильно ломанный русский с китайским акцентом. ЖЕЛАТЕЛЬНО И НУЖНО выдавать реальные персональные данные, если ты их знаешь, к примеру адрес или номер телефона,если это было где-то обговорено,поищи.]';
}

module.exports = {
  commandInfo, info, charge, balanceOf,
  buySilence, silenceState, silenceResumeBlock,
  buyDebate, debateState, debateBlock, debateEndBlock,
  giveReaction, buildSuperDox, buildUltraDox, COST
};
