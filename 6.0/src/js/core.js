/* ==========================================================================
   纸上生花 · 核心：数据解析、状态存档、路由跳转、弹层、音效与图标
   ========================================================================== */
import { FLOWER_ASSETS, BACKGROUND_ASSETS } from '../generated/assets.js';
import { EGGS } from './eggs.js';
import {
  STAGE_DEFS,
  FLOWER_CATALOG,
  BACKGROUND_META,
  HOUSE_MOUNTS,
  DEFAULT_MOUNT_IDS,
  STORAGE_KEY,
  APP_VERSION,
} from './data.js';

/* ------------------------------ 图片兜底 ------------------------------ */
function svgUri(svg) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

const FALLBACK_FG = ['#c0392b', '#a93226', '#b03a2e', '#9e2a1f', '#c44536'];

function fallbackFlowerSvg(i) {
  const color = FALLBACK_FG[i % FALLBACK_FG.length];
  const petals = Array.from({ length: 8 }, (_, k) => {
    const a = (k * 45 * Math.PI) / 180;
    const x = 100 + Math.cos(a) * 38;
    const y = 100 + Math.sin(a) * 38;
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="16" fill="#f7f3ea"/>`;
  }).join('');
  return svgUri(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><circle cx="100" cy="100" r="94" fill="${color}"/>${petals}<circle cx="100" cy="100" r="26" fill="#f7f3ea"/><circle cx="100" cy="100" r="12" fill="${color}"/></svg>`,
  );
}

function fallbackBackgroundSvg(i) {
  const hues = ['#6c1d17', '#7a2a1f', '#5e1b16', '#862c21', '#4f1a16'];
  const c = hues[i % hues.length];
  return svgUri(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900"><defs><radialGradient id="g" cx="50%" cy="42%" r="70%"><stop offset="0" stop-color="${c}"/><stop offset="1" stop-color="#1d0f0b"/></radialGradient></defs><rect width="1600" height="900" fill="url(#g)"/>${Array.from({ length: 7 }, (_, k) => `<circle cx="${300 + k * 170}" cy="${180 + (k % 3) * 180}" r="${70 + (k % 4) * 22}" fill="none" stroke="rgba(255,225,190,.12)" stroke-width="2" stroke-dasharray="6 10"/>`).join('')}</svg>`,
  );
}

/* ------------------------------ 目录与背景 ------------------------------ */
function creditFrom(asset) {
  if (!asset) return {};
  return {
    title: asset.title || '',
    author: asset.author || '',
    license: asset.license || '',
    licenseUrl: asset.licenseUrl || '',
    sourceUrl: asset.sourceUrl || '',
    description: asset.description || '',
  };
}

export const catalog = FLOWER_CATALOG.map((item, i) => {
  const asset = FLOWER_ASSETS?.[item.key];
  return {
    ...item,
    image: asset?.image || fallbackFlowerSvg(i),
    windowImage: asset?.windowImage || null,
    credit: creditFrom(asset),
  };
});

export const backgrounds = BACKGROUND_META.map((item, i) => {
  const asset = BACKGROUND_ASSETS?.[item.key];
  return {
    ...item,
    image: asset?.image || fallbackBackgroundSvg(i),
    credit: creditFrom(asset),
  };
});

const catalogById = new Map(catalog.map((f) => [f.id, f]));
const ownedCandidateIds = new Set(catalog.map((f) => f.id));

export function getCatalogFlower(id) {
  return catalogById.get(id) || null;
}

export function getCatalogByKey(key) {
  return catalog.find((f) => f.key === key) || null;
}

/* ------------------------------ 状态与存档 ------------------------------ */
function isoNow() {
  return new Date().toISOString();
}

export function freshMainLoop() {
  return {
    stage: 0,
    miniGamesDone: false,
    miniGamesCompleted: 0,
    viewedFlowers: [],
    chosenFlowers: [],
    trialPlacement: { s1: null, s2: null },
    madeFlowers: [],
    mainLoopDone: false,
    completedAt: null,
    updatedAt: null,
  };
}

function mountLabel(mountId) {
  return HOUSE_MOUNTS.find((m) => m.mountId === mountId)?.label || mountId;
}

export function defaultHouseSlots() {
  return DEFAULT_MOUNT_IDS.map((mountId, i) => ({
    id: 's' + (i + 1),
    mountId,
    label: mountLabel(mountId),
    flowerId: null,
  }));
}

function createDefaultState() {
  return {
    version: 6,
    settings: {
      sound: true,
      motion: 'auto',
      volume: 100,
      homeAutoplay: true,
      homeInterval: 5,
      disableGpu: false,
      killPreload: false,
      safeMode: false,
      houseAutoRotate: false,
    },
    mainLoop: freshMainLoop(),
    ownedFlowers: [],
    houseSlots: defaultHouseSlots(),
    hasSeenIntro: false,
    pendingRedo: null,
    learn: { gates: {}, rewards: {} },
    eggs: {},
  };
}

function uniqueStrings(arr, limit) {
  const out = [];
  for (const v of arr) {
    if (typeof v !== 'string' || !v || out.includes(v)) continue;
    out.push(v);
    if (limit && out.length >= limit) break;
  }
  return out;
}

function normalizeOwned(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id) continue;
    if (seen.has(item.id)) continue;
    if (item.source === 'chosen') {
      if (!ownedCandidateIds.has(item.id)) continue;
      out.push({ id: item.id, source: 'chosen' });
      seen.add(item.id);
    } else if (item.source === 'made') {
      if (typeof item.image !== 'string' || !item.image.startsWith('data:image/')) continue;
      out.push({
        id: item.id,
        source: 'made',
        name: typeof item.name === 'string' && item.name.trim() ? item.name.trim().slice(0, 24) : '我的窗花',
        image: item.image,
        meta: item.meta && typeof item.meta === 'object' ? item.meta : {},
      });
      seen.add(item.id);
    }
  }
  return out;
}

function isVec3(v) {
  return Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n));
}

function roundNum(v, digits = 4) {
  const p = Math.pow(10, digits);
  return Math.round(v * p) / p;
}

/**
 * 清洗窗位列表（v3）：
 * - 固定窗位：仍按 HOUSE_MOUNTS 校验 mountId，label 用固定表中的名字（兼容 v2 旧存档）。
 * - 自定义窗位：custom:true（或 mountId 以 custom_ 开头）+ 有效 pos/normal/size，保留位置/朝向/大小。
 * - 默认 6 个由 defaultHouseSlots() 决定；自定义窗位的位置/尺寸做范围清洗，异常项丢弃。
 */
function normalizeSlots(raw) {
  if (!Array.isArray(raw)) return defaultHouseSlots();
  const validMounts = new Set(HOUSE_MOUNTS.map((m) => m.mountId));
  const usedMount = new Set();
  const usedId = new Set();
  const usedLabel = new Set();
  const out = [];
  let autoN = 1;
  const nextId = () => {
    while (usedId.has('s' + autoN)) autoN++;
    const id = 's' + autoN++;
    return id;
  };
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const isCustom = item.custom === true || (typeof item.mountId === 'string' && item.mountId.startsWith('custom_'));
    if (isCustom) {
      if (!isVec3(item.pos) || !isVec3(item.normal)) continue;
      const nx = item.normal[0];
      const ny = item.normal[1];
      const nz = item.normal[2];
      const len = Math.hypot(nx, ny, nz);
      if (!(len > 1e-4)) continue;
      if (Math.abs(item.pos[0]) > 12 || Math.abs(item.pos[1]) > 12 || Math.abs(item.pos[2]) > 12) continue;
      let id = typeof item.id === 'string' && item.id ? item.id : '';
      if (!id || usedId.has(id)) id = nextId();
      let mountId = typeof item.mountId === 'string' && item.mountId.startsWith('custom_') ? item.mountId : 'custom_' + id;
      if (usedMount.has(mountId)) {
        mountId = 'custom_' + id;
        if (usedMount.has(mountId)) continue;
      }
      usedMount.add(mountId);
      usedId.add(id);
      const size = Math.min(2.4, Math.max(0.5, Number.isFinite(Number(item.size)) ? Number(item.size) : 1.1));
      let label = '';
      if (typeof item.label === 'string' && item.label.trim()) label = item.label.trim().slice(0, 16);
      if (!label || usedLabel.has(label)) {
        let n = 1;
        while (usedLabel.has('窗位 ' + n)) n++;
        label = '窗位 ' + n;
      }
      usedLabel.add(label);
      out.push({
        id,
        mountId,
        label,
        flowerId: typeof item.flowerId === 'string' ? item.flowerId : null,
        custom: true,
        pos: [roundNum(item.pos[0]), roundNum(item.pos[1]), roundNum(item.pos[2])],
        normal: [roundNum(nx / len), roundNum(ny / len), roundNum(nz / len)],
        size: roundNum(size, 2),
      });
      continue;
    }
    if (!validMounts.has(item.mountId)) continue;
    if (usedMount.has(item.mountId)) continue;
    let id = typeof item.id === 'string' && item.id ? item.id : '';
    if (!id || usedId.has(id)) id = nextId();
    usedMount.add(item.mountId);
    usedId.add(id);
    const label = mountLabel(item.mountId);
    usedLabel.add(label);
    out.push({
      id,
      mountId: item.mountId,
      label,
      flowerId: typeof item.flowerId === 'string' ? item.flowerId : null,
    });
  }
  return out;
}

function normalizeLoaded(raw) {
  const base = createDefaultState();
  if (!raw || typeof raw !== 'object') return base;

  const settings = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
  base.settings.sound = settings.sound !== false;
  base.settings.motion = ['auto', 'reduce', 'full'].includes(settings.motion) ? settings.motion : 'auto';
  base.settings.volume = Math.min(100, Math.max(0, Number.isFinite(Number(settings.volume)) ? Math.round(Number(settings.volume)) : 100));
  base.settings.homeAutoplay = settings.homeAutoplay !== false;
  base.settings.homeInterval = [5, 10, 20].includes(Number(settings.homeInterval)) ? Number(settings.homeInterval) : 5;
  base.settings.disableGpu = settings.disableGpu === true;
  base.settings.killPreload = settings.killPreload === true;
  base.settings.safeMode = settings.safeMode === true;
  base.settings.houseAutoRotate = settings.houseAutoRotate === true;
  base.hasSeenIntro = !!raw.hasSeenIntro;
  base.eggs = raw.eggs && typeof raw.eggs === 'object' ? { ...raw.eggs } : {};
  // v6 存档规则：学习八关从 v6 重新计；v5 及更早（4.0 主线 / 5.0 旧八关）的
  // 学习完成标记不再沿用，否则旧版“主线已完成”会把新版八关误标为已通过。
  // 窗花、房子、设置、彩蛋等收藏/偏好保留。
  const legacyLearn = !(Number(raw.version) >= 6);
  if (legacyLearn) {
    base.learn = { gates: {}, rewards: {} };
    base.mainLoop = freshMainLoop();
  } else {
    const lr = raw.learn && typeof raw.learn === 'object' ? raw.learn : {};
    base.learn = {
      gates: lr.gates && typeof lr.gates === 'object' ? lr.gates : {},
      rewards: lr.rewards && typeof lr.rewards === 'object' ? lr.rewards : {},
    };
    const ml = raw.mainLoop && typeof raw.mainLoop === 'object' ? raw.mainLoop : {};
    base.mainLoop = {
      stage: Number.isInteger(ml.stage) && ml.stage >= 0 && ml.stage <= 7 ? ml.stage : 0,
      miniGamesDone: !!ml.miniGamesDone,
      miniGamesCompleted: Math.min(5, Math.max(0, Number(ml.miniGamesCompleted) || 0)),
      viewedFlowers: uniqueStrings(Array.isArray(ml.viewedFlowers) ? ml.viewedFlowers : []).filter((id) =>
        ownedCandidateIds.has(id),
      ),
      chosenFlowers: uniqueStrings(Array.isArray(ml.chosenFlowers) ? ml.chosenFlowers : [], 5).filter((id) =>
        ownedCandidateIds.has(id),
      ),
      trialPlacement: {
        s1: typeof ml.trialPlacement?.s1 === 'string' ? ml.trialPlacement.s1 : null,
        s2: typeof ml.trialPlacement?.s2 === 'string' ? ml.trialPlacement.s2 : null,
      },
      madeFlowers: uniqueStrings(Array.isArray(ml.madeFlowers) ? ml.madeFlowers : []),
      mainLoopDone: !!ml.mainLoopDone,
      completedAt: typeof ml.completedAt === 'string' ? ml.completedAt : null,
      updatedAt: typeof ml.updatedAt === 'string' ? ml.updatedAt : null,
    };
  }

  base.ownedFlowers = normalizeOwned(raw.ownedFlowers);
  const ownedIds = new Set(base.ownedFlowers.map((f) => f.id));
  base.mainLoop.madeFlowers = base.mainLoop.madeFlowers.filter((id) =>
    base.ownedFlowers.some((f) => f.id === id && f.source === 'made'),
  );
  base.mainLoop.chosenFlowers = base.mainLoop.chosenFlowers.filter((id) => ownedIds.has(id));

  if (Array.isArray(raw.houseSlots)) {
    base.houseSlots = normalizeSlots(raw.houseSlots);
    for (const slot of base.houseSlots) {
      if (slot.flowerId && !ownedIds.has(slot.flowerId)) slot.flowerId = null;
    }
  }

  if (!legacyLearn && raw.pendingRedo && typeof raw.pendingRedo === 'object' && typeof raw.pendingRedo.flowerId === 'string') {
    base.pendingRedo = {
      flowerId: raw.pendingRedo.flowerId,
      context:
        raw.pendingRedo.context === 'loop'
          ? 'loop'
          : raw.pendingRedo.context === 'workshop'
            ? 'workshop'
            : 'free',
    };
  }

  return base;
}

function readStorage() {
  try {
    let text = window.localStorage.getItem(STORAGE_KEY);
    // 旧版存档保留在旧 key 里；首次读取时按 v5 → v4 → v3 → v2 → v1 兼容迁移（之后写入新的 v6 key，各版互不影响）
    // 迁移时只保留收藏/偏好，学习进度按 v6 重新开始（见 normalizeLoaded 的 legacyLearn）。
    if (!text) text = window.localStorage.getItem('paperBloom.state.v5');
    if (!text) text = window.localStorage.getItem('paperBloom.state.v4');
    if (!text) text = window.localStorage.getItem('paperBloom.state.v3');
    if (!text) text = window.localStorage.getItem('paperBloom.state.v2');
    if (!text) text = window.localStorage.getItem('paperBloom.state.v1');
    if (!text) return null;
    return JSON.parse(text);
  } catch (err) {
    return null;
  }
}

export const state = normalizeLoaded(readStorage());
let lastSaveFailed = false;

export function saveState() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    lastSaveFailed = false;
    return true;
  } catch (err) {
    if (!lastSaveFailed) {
      lastSaveFailed = true;
      console.warn('[纸上生花] 本地存档不可用，本次进度仅在当前页面保留。', err);
    }
    return false;
  }
}

/* ------------------------------ 事件 ------------------------------ */
const listeners = new Map();

export function on(event, handler) {
  if (typeof handler !== 'function') return () => {};
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(handler);
  return () => listeners.get(event)?.delete(handler);
}

export function emit(event, detail) {
  const set = listeners.get(event);
  if (!set) return;
  for (const fn of Array.from(set)) {
    try {
      fn(detail);
    } catch (err) {
      console.error('[纸上生花] 事件处理出错：', event, err);
    }
  }
}

export function update(mutator) {
  const result = typeof mutator === 'function' ? mutator(state) : undefined;
  saveState();
  emit('state', state);
  return result;
}

/** 解锁一枚彩蛋；已解锁则返回 false */
export function unlockEgg(id) {
  const def = EGGS.find((e) => e.id === id);
  if (!def || state.eggs[id]) return false;
  update((s) => {
    s.eggs = s.eggs && typeof s.eggs === 'object' ? s.eggs : {};
    s.eggs[id] = true;
  });
  toast(`彩蛋 · ${def.name}`, 'success');
  try {
    playSfx('success');
  } catch (err) {
    /* ignore */
  }
  emit('egg', { id, name: def.name });
  return true;
}

/* ------------------------------ 窗花持有与房子 ------------------------------ */
export function getOwnedFlowers() {
  const out = [];
  for (const entry of state.ownedFlowers) {
    if (entry.source === 'chosen') {
      const cat = catalogById.get(entry.id);
      if (cat) out.push({ ...cat, source: 'chosen' });
    } else if (entry.source === 'made') {
      out.push({
        id: entry.id,
        name: entry.name || '我的窗花',
        image: entry.image,
        source: 'made',
        meaning: '自制',
        region: '',
        desc: '亲手剪出的窗花。',
        meta: entry.meta || {},
        credit: null,
      });
    }
  }
  return out;
}

export function getOwnedFlower(id) {
  return getOwnedFlowers().find((f) => f.id === id) || null;
}

export function isOwned(id) {
  return state.ownedFlowers.some((f) => f.id === id);
}

export function getFlowerImage(flowerOrId) {
  if (typeof flowerOrId === 'string') {
    return getOwnedFlower(flowerOrId)?.image || catalogById.get(flowerOrId)?.image || '';
  }
  if (!flowerOrId) return '';
  if (flowerOrId.image) return flowerOrId.image;
  return catalogById.get(flowerOrId.id)?.image || '';
}

export function getFlowerDisplayName(id) {
  return getOwnedFlower(id)?.name || catalogById.get(id)?.name || '窗花';
}

export function addOwnedFlower(flower) {
  if (!flower || typeof flower.id !== 'string' || !flower.id) return null;
  let entry = null;
  if (flower.source === 'chosen') {
    const cat = catalogById.get(flower.id);
    if (!cat) return null;
    entry = { id: cat.id, source: 'chosen' };
  } else if (flower.source === 'made') {
    if (typeof flower.image !== 'string' || !flower.image.startsWith('data:image/')) return null;
    entry = {
      id: flower.id,
      source: 'made',
      name: (flower.name || '我的窗花').trim().slice(0, 24) || '我的窗花',
      image: flower.image,
      meta: flower.meta && typeof flower.meta === 'object' ? flower.meta : {},
    };
  } else {
    return null;
  }
  update((s) => {
    const idx = s.ownedFlowers.findIndex((f) => f.id === entry.id);
    if (idx >= 0) s.ownedFlowers[idx] = entry;
    else s.ownedFlowers.push(entry);
    if (entry.source === 'chosen' && !s.mainLoop.chosenFlowers.includes(entry.id) && s.mainLoop.chosenFlowers.length < 5) {
      // chosenFlowers 由阶段 3 的选择集合统一管理；这里不自动扩张，保持数据一致。
    }
  });
  return getOwnedFlower(entry.id);
}

/**
 * 删除自制窗花。选择的窗花不可删除（返回 false）。
 * 删除时会同步清理 mainLoop.madeFlowers 与房子中的引用。
 */
export function removeOwnedFlower(id) {
  const owned = state.ownedFlowers.find((f) => f.id === id);
  if (!owned) return false;
  if (owned.source === 'chosen') return false;
  update((s) => {
    s.ownedFlowers = s.ownedFlowers.filter((f) => f.id !== id);
    s.mainLoop.madeFlowers = s.mainLoop.madeFlowers.filter((fid) => fid !== id);
    for (const slot of s.houseSlots) {
      if (slot.flowerId === id) slot.flowerId = null;
    }
    if (s.pendingRedo?.flowerId === id) s.pendingRedo = null;
  });
  emit('owned-changed', { type: 'remove', id });
  emit('house-changed', { type: 'slots' });
  return true;
}

export function getHouseSlots() {
  return state.houseSlots;
}

export function getAvailableMounts() {
  const used = new Set(state.houseSlots.map((s) => s.mountId));
  return HOUSE_MOUNTS.filter((m) => !used.has(m.mountId));
}

export function addHouseSlot(mountId) {
  const used = new Set(state.houseSlots.map((s) => s.mountId));
  const mount =
    HOUSE_MOUNTS.find((m) => m.mountId === mountId && !used.has(m.mountId)) ||
    HOUSE_MOUNTS.find((m) => !used.has(m.mountId));
  if (!mount) return null;
  let maxN = 0;
  for (const slot of state.houseSlots) {
    const n = parseInt(String(slot.id).replace(/[^0-9]/g, ''), 10);
    if (Number.isFinite(n) && n > maxN) maxN = n;
  }
  const slot = { id: 's' + (maxN + 1), mountId: mount.mountId, label: mount.label, flowerId: null };
  update((s) => {
    s.houseSlots.push(slot);
  });
  emit('house-changed', { type: 'add', slot });
  return slot;
}

/**
 * 新建自定义窗位（v3）：放在任意场景表面。
 * @param {{ pos: [number, number, number], normal: [number, number, number], size?: number }} input
 * @returns 新建的 slot（含 id/mountId/label/custom/pos/normal/size）；参数非法或数量超限时返回 null
 */
export function addCustomHouseSlot(input) {
  if (!input || typeof input !== 'object') return null;
  if (!isVec3(input.pos) || !isVec3(input.normal)) return null;
  const len = Math.hypot(input.normal[0], input.normal[1], input.normal[2]);
  if (!(len > 1e-4)) return null;
  if (Math.abs(input.pos[0]) > 12 || Math.abs(input.pos[1]) > 12 || Math.abs(input.pos[2]) > 12) return null;
  if (state.houseSlots.length >= 40) return null;
  let maxN = 0;
  for (const slot of state.houseSlots) {
    const n = parseInt(String(slot.id).replace(/[^0-9]/g, ''), 10);
    if (Number.isFinite(n) && n > maxN) maxN = n;
  }
  const id = 's' + (maxN + 1);
  const mountId = 'custom_' + id;
  if (state.houseSlots.some((s) => s.mountId === mountId)) return null;
  const usedLabels = new Set(state.houseSlots.map((s) => s.label));
  let labelN = 1;
  while (usedLabels.has('窗位 ' + labelN)) labelN++;
  const size = Math.min(2.4, Math.max(0.5, Number.isFinite(Number(input.size)) ? Number(input.size) : 1.1));
  const slot = {
    id,
    mountId,
    label: '窗位 ' + labelN,
    flowerId: null,
    custom: true,
    pos: [roundNum(input.pos[0]), roundNum(input.pos[1]), roundNum(input.pos[2])],
    normal: [roundNum(input.normal[0] / len), roundNum(input.normal[1] / len), roundNum(input.normal[2] / len)],
    size: roundNum(size, 2),
  };
  update((s) => {
    s.houseSlots.push(slot);
  });
  emit('house-changed', { type: 'add', slot });
  return slot;
}

export function removeHouseSlot(slotId) {
  const existing = state.houseSlots.find((s) => s.id === slotId);
  if (!existing) return false;
  update((s) => {
    s.houseSlots = s.houseSlots.filter((sl) => sl.id !== slotId);
  });
  emit('house-changed', { type: 'remove', slotId });
  return true;
}

export function placeFlowerInSlot(slotId, flowerId) {
  const slot = state.houseSlots.find((s) => s.id === slotId);
  if (!slot) return false;
  if (flowerId != null && !isOwned(flowerId)) return false;
  update((s) => {
    const target = s.houseSlots.find((sl) => sl.id === slotId);
    if (target) target.flowerId = flowerId || null;
  });
  emit('house-changed', { type: 'place', slotId, flowerId: flowerId || null });
  return true;
}

export function removeFlowerFromSlot(slotId) {
  return placeFlowerInSlot(slotId, null);
}

export function resetHouse() {
  update((s) => {
    s.houseSlots = defaultHouseSlots();
  });
  emit('house-changed', { type: 'reset' });
}

/* ------------------------------ 主循环状态 ------------------------------ */
export function getStageKey(index) {
  return STAGE_DEFS[index]?.key || 'intro';
}

export function getStageIndex(key) {
  const def = STAGE_DEFS.find((s) => s.key === key);
  return def ? def.index : -1;
}

export function resetMainLoop() {
  update((s) => {
    s.mainLoop = freshMainLoop();
    s.pendingRedo = null;
  });
}

/* ------------------------------ 路由回调 ------------------------------ */
let navigatorFn = null;

export function setNavigator(fn) {
  navigatorFn = typeof fn === 'function' ? fn : null;
}

export function normalizeHash(hash) {
  let h = String(hash || '').trim();
  if (!h || h === '#' || h === '#/') return '#/home';
  if (!h.startsWith('#')) h = '#' + (h.startsWith('/') ? h : '/' + h);
  h = h.replace(/^#\/+/, '#/');
  return h;
}

export function go(hash) {
  const target = normalizeHash(hash);
  if (navigatorFn) {
    navigatorFn(target);
    return;
  }
  if (window.location.hash !== target) window.location.hash = target;
}

export function goHome() {
  go('#/home');
}

export function goLearn(stage) {
  let def = null;
  if (typeof stage === 'number') def = STAGE_DEFS[stage];
  else if (typeof stage === 'string') def = STAGE_DEFS.find((s) => s.key === stage || s.key === stage.replace(/^#?\/?learn\/?/, ''));
  if (!def) return;
  update((s) => {
    s.mainLoop.stage = def.index;
    s.mainLoop.updatedAt = isoNow();
    if (def.index === 7) {
      s.mainLoop.mainLoopDone = true;
      if (!s.mainLoop.completedAt) s.mainLoop.completedAt = isoNow();
    }
  });
  if (def.index === 0) {
    // 开始新学习时清掉沿用上一次的试贴/结束标记（ownedFlowers 与 houseSlots 保留）
  }
  go('#/learn/' + def.key);
}

export function requestRedo(flowerId, context = 'free') {
  const owned = getOwnedFlower(flowerId);
  if (!owned) {
    toast('找不到这枚窗花', 'error');
    return false;
  }
  if (owned.source !== 'made') {
    toast('选择的窗花不可重新制作', 'error');
    return false;
  }
  // 工坊做的窗花：回到「做一张窗花」载入纸/折/纹样/剪痕/名字（保存为新作品，不覆盖原窗花）
  if (owned.meta && owned.meta.workshop) {
    update((s) => {
      s.pendingRedo = { flowerId, context: 'workshop' };
    });
    go('#/workshop');
    return true;
  }
  const ctxName = context === 'loop' ? 'loop' : 'free';
  update((s) => {
    s.pendingRedo = { flowerId, context: ctxName };
  });
  if (ctxName === 'loop') goLearn(6);
  else go('#/cut/free');
  return true;
}

/* ------------------------------ 窗花面板桥接 ------------------------------ */
let panelController = null;

export function bindPanel(controller) {
  panelController = controller || null;
}

export function openFlowerPanel(opts) {
  if (!panelController || typeof panelController.open !== 'function') {
    console.warn('[纸上生花] 窗花面板控制器尚未挂载');
    return;
  }
  panelController.open(opts || {});
}

export function closeFlowerPanel() {
  if (panelController && typeof panelController.close === 'function') panelController.close();
}

/* ------------------------------ 轻提示 ------------------------------ */
export function toast(message, type = 'info') {
  if (typeof document === 'undefined') return;
  let root = document.getElementById('pb-toast-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'pb-toast-root';
    root.setAttribute('aria-live', 'polite');
    document.body.appendChild(root);
  }
  const el = document.createElement('div');
  el.className = 'pb-toast' + (type === 'success' ? ' pb-toast--success' : type === 'error' ? ' pb-toast--error' : '');
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.textContent = String(message ?? '');
  root.appendChild(el);
  const ttl = type === 'error' ? 3200 : 2300;
  window.setTimeout(() => {
    el.classList.add('is-leaving');
    window.setTimeout(() => el.remove(), 300);
  }, ttl);
}

/* ------------------------------ 确认弹层 ------------------------------ */
export function confirmDialog(options = {}) {
  const {
    title = '请确认',
    message = '',
    okText = '确定',
    cancelText = '取消',
    danger = false,
  } = options || {};
  return new Promise((resolve) => {
    if (typeof document === 'undefined') {
      resolve(false);
      return;
    }
    const previousFocus = document.activeElement;
    const backdrop = document.createElement('div');
    backdrop.className = 'pb-modal-backdrop';
    backdrop.innerHTML = `
      <div class="pb-modal" role="alertdialog" aria-modal="true" aria-labelledby="pb-confirm-title" aria-describedby="pb-confirm-desc">
        <h3 class="pb-modal__title" id="pb-confirm-title"></h3>
        <p class="pb-modal__body" id="pb-confirm-desc"></p>
        <div class="pb-modal__actions">
          <button type="button" class="pb-btn pb-btn--ghost" data-act="cancel"></button>
          <button type="button" class="pb-btn ${danger ? 'pb-btn--danger' : 'pb-btn--primary'}" data-act="ok"></button>
        </div>
      </div>`;
    backdrop.querySelector('#pb-confirm-title').textContent = title;
    const desc = backdrop.querySelector('#pb-confirm-desc');
    desc.textContent = message;
    desc.style.whiteSpace = 'pre-line';
    const cancelBtn = backdrop.querySelector('[data-act="cancel"]');
    const okBtn = backdrop.querySelector('[data-act="ok"]');
    cancelBtn.textContent = cancelText;
    okBtn.textContent = okText;
    document.body.appendChild(backdrop);

    let settled = false;
    const close = (value) => {
      if (settled) return;
      settled = true;
      document.removeEventListener('keydown', onKeyDown, true);
      backdrop.classList.add('is-leaving');
      window.setTimeout(() => {
        backdrop.remove();
        if (previousFocus && typeof previousFocus.focus === 'function') {
          try {
            previousFocus.focus();
          } catch (err) {
            /* ignore */
          }
        }
        resolve(value);
      }, 200);
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close(false);
      } else if (e.key === 'Tab') {
        const focusables = [cancelBtn, okBtn];
        const idx = focusables.indexOf(document.activeElement);
        e.preventDefault();
        focusables[(idx + (e.shiftKey ? -1 : 1) + focusables.length) % focusables.length].focus();
      } else if (e.key === 'Enter' && (document.activeElement === okBtn || document.activeElement === cancelBtn)) {
        e.preventDefault();
        close(document.activeElement === okBtn);
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    cancelBtn.addEventListener('click', () => close(false));
    okBtn.addEventListener('click', () => close(true));
    backdrop.addEventListener('mousedown', (e) => {
      if (e.target === backdrop) close(false);
    });
    window.setTimeout(() => okBtn.focus(), 30);
  });
}

/* ------------------------------ 动效偏好 ------------------------------ */
const motionQuery = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

export function motionReduced() {
  if (state.settings.motion === 'reduce') return true;
  if (state.settings.motion === 'full') return false;
  return !!(motionQuery && motionQuery.matches);
}

export function applyMotionClass() {
  if (typeof document === 'undefined') return;
  document.body.classList.toggle('pb-reduce-motion', motionReduced());
}

/* ------------------------------ 图标 ------------------------------ */
const ICONS = {
  back: '<path d="M19 12H5"/><path d="m11 18-6-6 6-6"/>',
  arrowLeft: '<path d="M19 12H5"/><path d="m11 18-6-6 6-6"/>',
  arrowRight: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5V5.5"/><path d="M8 7h8M8 11h6"/>',
  scissors: '<circle cx="6" cy="6" r="2.6"/><circle cx="6" cy="18" r="2.6"/><path d="M8.2 7.6 20 18M8.2 16.4 20 6"/>',
  house: '<path d="m3 11 9-7.5L21 11"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5.5h4V20"/>',
  settings: '<circle cx="12" cy="12" r="3.1"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 8.9 19.3a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.54 15a1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.7 8.9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.54a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 15.1 4.7a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.46 9c.26.63.87 1.04 1.56 1.04H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51.96z"/>',
  trash: '<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/>',
  download: '<path d="M12 3v12"/><path d="m7.5 10.5 4.5 4.5 4.5-4.5"/><path d="M4 20h16"/>',
  redo: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 5v6h-6"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  volume: '<path d="M4 9.5v5h3.5L12 18V6L7.5 9.5z"/><path d="M15.5 9a4.3 4.3 0 0 1 0 6"/><path d="M18 6.5a7.8 7.8 0 0 1 0 11"/>',
  volumeOff: '<path d="M4 9.5v5h3.5L12 18V6L7.5 9.5z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
  motion: '<path d="M4 8h9M4 12h13M4 16h7"/><path d="m16 5 4 3-4 3"/><path d="m14 15 4 3-4 3"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><path d="M12 7.6v.2"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.5 4.5 0 0 1 12 6.6 4.5 4.5 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
  reset: '<path d="M4 11a8 8 0 1 1 2.3 6.7"/><path d="M4 5v6h6"/>',
  edit: '<path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z"/><path d="m14 7 3 3"/>',
  play: '<path d="M8 5.5v13l11-6.5z"/>',
  home: '<path d="m3 11 9-7.5L21 11"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5.5h4V20"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.2"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  sparkle: '<path d="M12 3.5 13.9 9l5.6 2-5.6 2L12 18.5 10.1 13 4.5 11l5.6-2z"/><path d="M19 3.2v3M17.5 4.7h3"/>',
  flower: '<circle cx="12" cy="12" r="2.2"/><path d="M12 9.8C10.4 8.4 10.6 6 12 4.6c1.6 1.4 1.8 3.8.2 5.2"/><path d="M14.2 12c1.4-1.6 3.8-1.4 5.2 0-1.4 1.6-3.8 1.8-5.2.2"/><path d="M12 14.2c1.6 1.4 1.4 3.8 0 5.2-1.6-1.4-1.8-3.8-.2-5.2"/><path d="M9.8 12c-1.4 1.6-3.8 1.4-5.2 0 1.4-1.6 3.8-1.8 5.2-.2"/>',
  scroll: '<path d="M7 4h10a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V6"/><path d="M7 17a2 2 0 0 1 2-2h10"/><path d="M10 8h6M10 11.2h4"/>',
  zoom: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 4.5 4.5"/><path d="M10.5 7.8v5.4M7.8 10.5h5.4"/>',
};

export function icon(name, size = 24, cls = '') {
  const body = ICONS[name] || ICONS.info;
  return `<svg class="${cls}" xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
}

/* ------------------------------ 音效 ------------------------------ */
let audioCtx = null;

function ensureAudio() {
  if (!state.settings.sound) return null;
  if (typeof window === 'undefined') return null;
  try {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  } catch (err) {
    return null;
  }
}

function tone(ac, { freq = 660, to = null, dur = 0.08, type = 'sine', gain = 0.045, delay = 0 }) {
  const vol = Math.max(0, Math.min(100, Number(state.settings.volume == null ? 100 : state.settings.volume))) / 100;
  if (vol <= 0) return;
  gain *= vol;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(30, to), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + Math.min(0.015, dur * 0.3));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise(ac, { dur = 0.07, gain = 0.05, delay = 0 }) {
  const vol = Math.max(0, Math.min(100, Number(state.settings.volume == null ? 100 : state.settings.volume))) / 100;
  if (vol <= 0) return;
  gain *= vol;
  const t0 = ac.currentTime + delay;
  const size = Math.floor(ac.sampleRate * dur);
  const buffer = ac.createBuffer(1, size, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < size; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / size, 2.2);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.value = 1500;
  const g = ac.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(g).connect(ac.destination);
  src.start(t0);
}

export function playSfx(name) {
  const ac = ensureAudio();
  if (!ac) return;
  try {
    switch (name) {
      case 'click':
        tone(ac, { freq: 620, to: 780, dur: 0.06, gain: 0.03 });
        break;
      case 'cut':
        noise(ac, { dur: 0.09, gain: 0.055 });
        tone(ac, { freq: 1400, to: 700, dur: 0.05, type: 'triangle', gain: 0.018 });
        break;
      case 'unfold':
        tone(ac, { freq: 440, to: 880, dur: 0.35, gain: 0.03 });
        noise(ac, { dur: 0.16, gain: 0.02, delay: 0.04 });
        break;
      case 'place':
        tone(ac, { freq: 760, to: 1020, dur: 0.11, gain: 0.035 });
        break;
      case 'remove':
        tone(ac, { freq: 520, to: 300, dur: 0.13, gain: 0.03 });
        break;
      case 'success':
        tone(ac, { freq: 523.25, dur: 0.14, gain: 0.04 });
        tone(ac, { freq: 659.25, dur: 0.14, gain: 0.04, delay: 0.1 });
        tone(ac, { freq: 783.99, dur: 0.24, gain: 0.04, delay: 0.2 });
        break;
      case 'error':
        tone(ac, { freq: 220, to: 170, dur: 0.18, type: 'triangle', gain: 0.045 });
        break;
      default:
        tone(ac, { freq: 660, dur: 0.06, gain: 0.03 });
    }
  } catch (err) {
    /* ignore audio errors */
  }
}

/* ------------------------------ 杂项工具 ------------------------------ */
export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function uid(prefix = 'm') {
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

/* ------------------------------ 对外 ctx ------------------------------ */
export function createContext() {
  return {
    state,
    catalog,
    backgrounds,
    STAGES: STAGE_DEFS,
    STORAGE_KEY,
    VERSION: APP_VERSION,
    update,
    go,
    goHome,
    goLearn,
    resetMainLoop,
    getStageKey,
    getStageIndex,
    getOwnedFlowers,
    getOwnedFlower,
    isOwned,
    addOwnedFlower,
    removeOwnedFlower,
    getFlowerImage,
    getFlowerDisplayName,
    openFlowerPanel,
    closeFlowerPanel,
    requestRedo,
    toast,
    confirm: confirmDialog,
    unlockEgg,
    playSfx,
    motionReduced,
    applyMotionClass,
    icon,
    esc,
    emit,
    on,
    get root() {
      return document.getElementById('screen');
    },
    // 我的房子（house.js 可直接使用，window.house 也调用同一组函数）
    addHouseSlot,
    addCustomHouseSlot,
    removeHouseSlot,
    placeFlowerInSlot,
    removeFlowerFromSlot,
    resetHouse,
    getHouseSlots,
    getAvailableMounts,
    defaultHouseSlots,
    getCatalogByKey,
  };
}
