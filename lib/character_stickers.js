// lib/character_stickers.js
// Постоянная личная библиотека стикеров Танджи из Telegram sticker set.
// Сопоставление идёт по file_unique_id, поэтому порядок стикеров в наборе не важен.
const { telegram, sendMessage, sendSticker } = require('./telegram');
const memory = require('./memory');

const SET_NAME = String(process.env.TANG_STICKER_SET || 'TANG_JEE_RINA_by_fStikBot').trim();
const CACHE_KEY = 'tj4:character_stickers:v1';
const CACHE_TTL = 86400;

let localCache = null;
let localCacheAt = 0;

// Основная карта встроена в проект: набор Танджи не зависит от ручной настройки Vercel.
// Ключи - смысловые теги для модели, значения - file_unique_id из sticker set.
// Два элемента с 🌟 (17/20 и 18/20) оказались визуальными дублями 🖕 и 🥰,
// поэтому используем исходные элементы 7/20 и 8/20, а дубли не добавляем.
const DEFAULT_MAP = Object.freeze({
  pout: 'AgADxrQAAuVYgUk',
  composed: 'AgADq7wAAoobgUk',
  tease: 'AgAD2a8AAgRIeEk',
  hello: 'AgADELcAAtc6gEk',
  giggle: 'AgAD-rAAArNggUk',
  rich: 'AgADqakAAkcKgEk',
  smug_flip: 'AgADwaQAAgUqgEk',
  fake_blush: 'AgAD4LgAArQMgUk',
  wtf: 'AgADd60AAowGgEk',
  shy_shocked: 'AgADdK4AAldRgEk',
  suppress_laugh: 'AgADQbwAAuQagUk',
  think: 'AgADvbAAAqWXgUk',
  smug: 'AgADGb0AAtAkgUk',
  sleep: 'AgAD57AAAtu9gEk',
  rose_tease: 'AgADGLgAAlKeeUk',
  carrot: 'AgADIbMAAisogEk',
  drunk_dizzy: 'AgADGqkAAqzfgUk',
  drunk_bottle: 'AgADxcYAArnTgEk'
});

function parseMap() {
  const result = { ...DEFAULT_MAP };
  try {
    const raw = String(process.env.TANG_STICKER_MAP || '').trim();
    if (!raw) return result;
    const value = JSON.parse(raw);
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      for (const [tag, uniqueId] of Object.entries(value)) {
        if (/^[a-z0-9_-]{2,40}$/i.test(tag) && typeof uniqueId === 'string' && uniqueId.trim()) {
          result[tag.toLowerCase()] = uniqueId.trim();
        }
      }
    }
    return result;
  } catch (e) {
    console.error('TANG_STICKER_MAP: invalid JSON; using built-in map:', e.message);
    return result;
  }
}

async function getStickerSet(force = false) {
  if (!force && localCache && Date.now() - localCacheAt < CACHE_TTL * 1000) return localCache;

  if (!force) {
    try {
      const [raw] = await memory.exec([['GET', CACHE_KEY]]);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) {
          localCache = parsed;
          localCacheAt = Date.now();
          return parsed;
        }
      }
    } catch (e) {
      console.error('character stickers cache read:', e.message);
    }
  }

  const response = await telegram('getStickerSet', { name: SET_NAME });
  const stickers = response && response.result && response.result.stickers;
  if (!Array.isArray(stickers) || !stickers.length) {
    throw new Error('Telegram вернул пустой sticker set: ' + SET_NAME);
  }

  const safe = stickers
    .filter((s) => s && s.file_id && s.file_unique_id)
    .map((s) => ({
      fileId: s.file_id,
      uniqueId: s.file_unique_id,
      emoji: s.emoji || '',
      type: s.type || 'regular'
    }));

  if (!safe.length) throw new Error('В sticker set нет доступных file_id');
  localCache = safe;
  localCacheAt = Date.now();

  try {
    await memory.exec([['SET', CACHE_KEY, JSON.stringify(safe), 'EX', CACHE_TTL]]);
  } catch (e) {
    console.error('character stickers cache write:', e.message);
  }
  return safe;
}

async function getByTag(tag) {
  const key = String(tag || '').trim().toLowerCase();
  if (!/^[a-z0-9_-]{2,40}$/.test(key)) return null;
  const mapping = parseMap();
  const uniqueId = String(mapping[key] || '').trim();
  if (!uniqueId) return null;

  const stickers = await getStickerSet();
  const sticker = stickers.find((s) => s.uniqueId === uniqueId);
  return sticker ? sticker.fileId : null;
}

async function sendCatalog(chatId) {
  const stickers = await getStickerSet(true);
  await sendMessage(chatId,
    'Каталог личных стикеров Танджи. Для каждого стикера скопируй file_unique_id и внеси его в TANG_STICKER_MAP напротив нужного тега. Порядок набора не имеет значения.'
  );

  for (let i = 0; i < stickers.length; i++) {
    const s = stickers[i];
    await sendMessage(chatId,
      `Стикер ${i + 1}/${stickers.length}\nЭмодзи Telegram: ${s.emoji || 'не задано'}\nfile_unique_id: ${s.uniqueId}`
    );
    await sendSticker(chatId, s.fileId);
  }
  return stickers.length;
}

function info() {
  const map = parseMap();
  return {
    enabled: !['0', 'off', 'false', 'no'].includes(String(process.env.TANG_STICKERS || 'on').toLowerCase()),
    setName: SET_NAME,
    mappedTags: Object.keys(map).length,
    tags: Object.keys(map)
  };
}

module.exports = { getStickerSet, getByTag, sendCatalog, info };
