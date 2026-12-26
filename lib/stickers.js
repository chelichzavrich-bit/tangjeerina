// lib/stickers.js — постоянный набор стикеров Танг
const SET_NAME = 'TANG_JEE_RINA_by_fStikBot';
const TOKEN = process.env.TELEGRAM_BOT_TOKEN;

// emoji-индикатор -> индекс стикера в наборе (порядок как на картинке,
// пропуская коробку с мандаринами и китайский).
const EMOJI_TO_INDEX = {
  '😤': 0,   // надулась, "да ну тебя"
  '😌': 1,    // сложила ручки
  '😋': 3,   // дразнит
  '👋': 4,   // привет
  '🤭': 5,   // xi-xi
  '🤑': 6,   // богатая, пачка денег
  '😵‍💫': 7, // drunk
  '😳': 8,   // смущённый испуг
  '🖕': 9,   // посылает
  '🥰': 10,  // фальшиво смущённая
  '😌': 11,  // пытается не засмеяться
  '🍾': 13,  // drunk 2
  '🤨': 14,  // bro wtf
  '😏': 15,  // лежит самодовольно
  '😴': 16,  // спит
  '🌹': 17,  // соблазняет
  '🥕': 18,  // морковка
  '🤔': 19,  // задумчивый
};

let cache = null;

function norm(e) {
  return String(e || '').replace(/\uFE0F/g, '').trim();
}

async function loadSet() {
  if (cache) return cache;
  const res = await fetch(
    `https://api.telegram.org/bot${TOKEN}/getStickerSet?name=${encodeURIComponent(SET_NAME)}`
  );
  const data = await res.json();
  if (!data.ok || !data.result || !data.result.stickers) {
    console.error('[stickers] getStickerSet failed:', data);
    return [];
  }
  cache = data.result.stickers.map(s => s.file_id);
  return cache;
}

async function getStickerFileId(emoji) {
  const key = norm(emoji);
  let idx = EMOJI_TO_INDEX[key];
  if (idx === undefined) {
    // попробуем с вариативным селектором
    for (const k of Object.keys(EMOJI_TO_INDEX)) {
      if (norm(k) === key) { idx = EMOJI_TO_INDEX[k]; break; }
    }
  }
  if (idx === undefined) return null;
  const ids = await loadSet();
  return ids[idx] || null;
}

module.exports = { getStickerFileId, SET_NAME, loadSet };
