const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const parseArgs = value => String(value || '')
  .split('\n')
  .map(item => item.trim())
  .filter(item => item !== '')
  .map(item => item === '""' ? '' : item);
const api = (url, body) => fetch(url, body === undefined ? {} : {
  method: 'POST',
  headers: {'Content-Type': 'application/json', 'X-BVB': '1'},
  body: JSON.stringify(body),
}).then(response => response.json());
const esc = value => String(value ?? '').replace(/[&<>"]/g, character => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
}[character]));

let CFG = {};
let DISCO_NPCS = [];
let DISCO_SKIN_FILES = [];
let discoSkinScaleTimer = null;
let saveTimer = null;
let pending = {};
let reconnectTimer = null;

function toast(message) {
  const element = $('#toast');
  element.textContent = message;
  element.classList.add('on');
  clearTimeout(element._hideTimer);
  element._hideTimer = setTimeout(() => element.classList.remove('on'), 2600);
}

const getPath = (object, path) => path.split('.').reduce((value, key) => value?.[key], object);

function setPatch(path, value) {
  const keys = path.split('.');
  const make = index => /^\d+$/.test(keys[index]) ? [] : {};
  const patch = make(0);
  let current = patch;
  keys.forEach((key, index) => {
    const normalizedKey = /^\d+$/.test(key) ? Number(key) : key;
    if (index === keys.length - 1) {
      current[normalizedKey] = value;
    } else {
      current = current[normalizedKey] = make(index + 1);
    }
  });
  return patch;
}

function deepMerge(target, source) {
  for (const key in source) {
    if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
      target[key] = target[key] || {};
      deepMerge(target[key], source[key]);
    } else {
      target[key] = source[key];
    }
  }
  return target;
}

function queueConfigSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    const changes = pending;
    pending = {};
    try {
      const result = await api('/api/config', changes);
      if (!result || result.ok === false) {
        throw new Error(result?.error || '配置保存失败');
      }
      toast('设置已保存');
    } catch (error) {
      toast(`保存失败：${error.message || error}`);
      try {
        CFG = await api('/api/config');
        fillForm();
      } catch (_) {}
    }
  }, 500);
}

async function flushPendingConfig() {
  clearTimeout(saveTimer);
  saveTimer = null;
  if (!Object.keys(pending).length) return;
  const changes = pending;
  pending = {};
  const result = await api('/api/config', changes);
  if (!result || result.ok === false) {
    throw new Error(result?.error || '配置保存失败');
  }
}

async function saveNow(patch, message = '设置已保存') {
  deepMerge(CFG, patch);
  const result = await api('/api/config', patch);
  if (!result || result.ok === false) {
    toast(`保存失败：${result?.error || '配置无效'}`);
    CFG = await api('/api/config');
    fillForm();
    throw new Error(result?.error || '配置无效');
  }
  toast(message);
  return result;
}

function onField(element) {
  let value;
  if (element.type === 'checkbox') {
    value = element.checked;
  } else if (element.type === 'radio') {
    if (!element.checked) return;
    value = element.value;
  } else if (element.type === 'number' || element.type === 'range') {
    value = element.value === '' ? 0 : Number(element.value);
  } else if (element.dataset.list) {
    value = parseArgs(element.value);
  } else {
    value = element.value;
  }

  const pathParts = element.dataset.k.split('.');
  let patch;
  if (pathParts.length > 1 && /^\d+$/.test(pathParts[pathParts.length - 1])) {
    const listPath = pathParts.slice(0, -1).join('.');
    const current = getPath(CFG, listPath);
    const list = Array.isArray(current) ? [...current] : [];
    list[Number(pathParts[pathParts.length - 1])] = value;
    patch = setPatch(listPath, list);
  } else {
    patch = setPatch(element.dataset.k, value);
  }

  const aspectGroup = element.dataset.discoAspectGroup;
  const aspectDimension = element.dataset.discoAspectDim;
  if (aspectGroup && aspectDimension && getPath(CFG, `${aspectGroup}.lock_aspect`)) {
    const widthPath = `${aspectGroup}.width`;
    const heightPath = `${aspectGroup}.height`;
    const width = Number(getPath(CFG, widthPath)) || 1;
    const height = Number(getPath(CFG, heightPath)) || 1;
    const paired = aspectDimension === 'width'
      ? setPatch(heightPath, Math.max(1, Math.round(Number(value) * height / width)))
      : setPatch(widthPath, Math.max(1, Math.round(Number(value) * width / height)));
    deepMerge(patch, paired);
    const pairedPath = aspectDimension === 'width' ? heightPath : widthPath;
    const pairedElement = $(`[data-k="${pairedPath}"]`);
    if (pairedElement) pairedElement.value = getPath(paired, pairedPath);
  }

  deepMerge(CFG, patch);
  deepMerge(pending, patch);
  $$(`[data-show="${element.dataset.k}"]`).forEach(display => {
    display.textContent = value;
  });
  queueConfigSave();
}

const DISCO_DEFAULT_SKIN = '/disco/assets/role/default.png';

function discoSkins() {
  const raw = Array.isArray(CFG.disco?.skins) ? CFG.disco.skins : [];
  const seen = new Set(['default']);
  const defaultItem = raw.find(item => item?.id === 'default' || item?.path === DISCO_DEFAULT_SKIN);
  const defaultScale = Number(defaultItem?.scale);
  const skins = [{
    id: 'default',
    path: DISCO_DEFAULT_SKIN,
    scale: Number.isFinite(defaultScale) && defaultScale > 0 ? defaultScale : 1,
  }];
  for (const item of raw) {
    if (!item || !item.path || item.id === 'default' || item.path === DISCO_DEFAULT_SKIN) continue;
    let id = String(item.id || item.path.split('/').pop().replace(/\.[^.]+$/, '') || 'skin')
      .replace(/[^0-9A-Za-z_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase() || 'skin';
    if (id === 'default') id = 'skin';
    const base = id;
    let suffix = 2;
    while (seen.has(id)) id = `${base}-${suffix++}`;
    seen.add(id);
    const scale = Number(item.scale);
    skins.push({
      id,
      path: String(item.path),
      scale: Number.isFinite(scale) && scale > 0 ? scale : 1,
    });
  }
  return skins;
}

function renderDiscoSkins() {
  const skins = discoSkins();
  $('#discoSkinList').innerHTML = skins.map((skin, index) => `
    <div class="disco-skin-row">
      <img class="disco-skin-thumb" src="${esc(skin.path)}" alt="" onerror="this.style.visibility='hidden'">
      <span class="disco-skin-info">
        <b>${skin.id === 'default' ? '默认皮肤' : esc(skin.id)}</b>
        <code>${esc(skin.path)}</code>
        <span class="hint">${skin.id === 'default' ? '固定入口，不可从列表删除；替换 default.png 即可换图' : '用户创建角色时随机选用'}</span>
      </span>
      <label class="f" style="max-width:110px">基础缩放<input type="number" min="0.1" max="5" step="0.05" value="${skin.scale}" data-skin-scale="${index}"></label>
      ${skin.id === 'default'
        ? '<span class="tag warn">不可删除</span>'
        : `<span class="btn sm r" data-skin-delete="${index}">删除</span>`}
    </div>`).join('');
  const used = new Set(skins.map(skin => skin.path));
  const available = DISCO_SKIN_FILES.filter(file => !used.has(file.path));
  $('#discoSkinPick').innerHTML = available.length
    ? '<option value="">选择 disco-src/public/assets/role 中的图片</option>' +
      available.map(file => `<option value="${esc(file.path)}">${esc(file.name)}</option>`).join('')
    : '<option value="">没有可新增的角色图片</option>';
  $('#discoSkinAdd').setAttribute('aria-disabled', available.length ? 'false' : 'true');
}

async function loadDiscoSkinFiles() {
  try {
    const result = await api('/api/disco/skins');
    DISCO_SKIN_FILES = Array.isArray(result.files) ? result.files : [];
  } catch (_) {
    DISCO_SKIN_FILES = [];
  }
  renderDiscoSkins();
}

async function updateDiscoSkinScale(index, value, rerender = true) {
  const skins = discoSkins();
  if (!skins[index]) return;
  let scale = Number(value);
  if (!Number.isFinite(scale) || scale <= 0) scale = 1;
  scale = Math.min(5, Math.max(0.1, scale));
  skins[index].scale = scale;
  try {
    await saveNow({disco: {skins}}, '皮肤基础缩放已保存');
    if (rerender) renderDiscoSkins();
  } catch (_) {}
}

function renderDiscoPower(running) {
  const button = $('#discoPower');
  const status = $('#discoServiceState');
  button.textContent = running ? '暂停' : '启动';
  button.dataset.running = running ? '1' : '0';
  button.classList.toggle('p', !running);
  button.classList.toggle('r', running);
  status.textContent = running ? 'Disco 服务运行中' : 'Disco 服务已暂停';
  status.style.color = running ? 'var(--green)' : '';
  if (!running) DISCO_NPCS = [];
  renderDiscoNpcStatus(running);
}

function npcSerial(uid) {
  const value = Number(String(uid || '').split(':').pop());
  return Number.isFinite(value) ? value : 0;
}

function setDiscoNpcs(npcs) {
  DISCO_NPCS = (Array.isArray(npcs) ? npcs : [])
    .filter(npc => npc?.roleType === 'npc')
    .sort((left, right) => npcSerial(left.uid) - npcSerial(right.uid));
  const uidInput = $('#discoDanmakuUid');
  if (uidInput && !uidInput.value.trim() && DISCO_NPCS.length) {
    uidInput.value = DISCO_NPCS[DISCO_NPCS.length - 1].uid;
  }
  renderDiscoNpcStatus(Boolean(CFG._disco_running));
}

function renderDiscoNpcStatus(running) {
  const hint = $('#discoNpcHint');
  if (hint) {
    hint.textContent = DISCO_NPCS.length
      ? `共 ${DISCO_NPCS.length} 个手动 NPC，最后：${DISCO_NPCS[DISCO_NPCS.length - 1].name} · ${DISCO_NPCS[DISCO_NPCS.length - 1].uid}`
      : '当前没有手动 NPC';
  }
  renderDiscoNpcControls(running);
}

function renderDiscoNpcControls(running) {
  for (const id of ['discoNpcAdd', 'discoNpcDelete', 'discoDanmakuSend']) {
    const button = $(`#${id}`);
    if (!button) continue;
    const allowed = running && (id !== 'discoNpcDelete' || DISCO_NPCS.length > 0);
    button.style.opacity = allowed ? '' : '0.55';
    button.setAttribute('aria-disabled', allowed ? 'false' : 'true');
  }
}

async function loadDiscoNpcs() {
  try {
    const result = await api('/api/disco/npcs');
    setDiscoNpcs(result.npcs);
  } catch (_) {
    setDiscoNpcs([]);
  }
}

async function addDiscoNpc() {
  if (!CFG._disco_running) return toast('Disco 服务未运行');
  const button = $('#discoNpcAdd');
  button.style.opacity = '0.55';
  try {
    const result = await api('/api/disco/npcs/add', {});
    if (!result.ok) return toast(result.error || '添加 NPC 失败');
    setDiscoNpcs(result.npcs);
    toast(`已添加 ${result.message?.name || 'NPC'}`);
  } catch (error) {
    toast(`添加 NPC 失败：${error.message || error}`);
  } finally {
    renderDiscoNpcControls(Boolean(CFG._disco_running));
  }
}

async function deleteDiscoNpc() {
  if (!CFG._disco_running) return toast('Disco 服务未运行');
  const npc = DISCO_NPCS[DISCO_NPCS.length - 1];
  if (!npc) return toast('当前没有手动 NPC');
  try {
    const result = await api('/api/disco/npcs/delete', {uid: npc.uid});
    if (!result.ok) return toast(result.error || '删除 NPC 失败');
    setDiscoNpcs(result.npcs);
    toast(`已删除 ${npc.name}`);
  } catch (error) {
    toast(`删除 NPC 失败：${error.message || error}`);
  }
}

async function sendDiscoDanmaku() {
  if (!CFG._disco_running) return toast('Disco 服务未运行');
  const uid = $('#discoDanmakuUid').value.trim();
  const text = $('#discoDanmakuText').value.trim();
  if (!uid) return toast('请输入目标 UID');
  if (!text) return toast('请输入模拟弹幕');
  const button = $('#discoDanmakuSend');
  button.style.opacity = '0.55';
  try {
    const result = await api('/api/disco/danmaku', {uid, text});
    if (!result.ok) return toast(result.error || '发送模拟弹幕失败');
    if (result.silent) return;
    $('#discoDanmakuText').value = '';
    toast(`已向 ${uid} 发送模拟弹幕`);
  } catch (error) {
    toast(`发送模拟弹幕失败：${error.message || error}`);
  } finally {
    renderDiscoNpcControls(Boolean(CFG._disco_running));
  }
}

const DISCO_FIXED_RESOURCES = [
  {id: 'ceilingWall', label: '远景墙'},
  {id: 'djBooth', label: '中央 DJ 台'},
];

function normalizeDiscoAssetPath(value) {
  let path = String(value || '').trim().replace(/\\/g, '/');
  if (!path || /^[a-z][a-z0-9+.-]*:/i.test(path) || path.startsWith('//')) return '';
  if (path.startsWith('/disco/assets/')) {}
  else if (path.startsWith('/assets/')) path = '/disco' + path;
  else if (path.startsWith('assets/')) path = '/disco/' + path;
  else if (path.startsWith('/')) return '';
  else if (path.startsWith('scene/')) path = '/disco/assets/' + path;
  else path = '/disco/assets/' + path.replace(/^\.\/+/, '');
  if (path.split('/').some(part => part === '..' || part === '.')) return '';
  return path;
}

function renderDiscoFixedResources() {
  $('#discoFixedResources').innerHTML = DISCO_FIXED_RESOURCES.map(({id, label}) => {
    const base = `disco.resources.${id}`;
    return `
      <div class="card" style="margin:0 0 12px;padding:14px;background:rgba(255,255,255,.025)">
        <h3>${label}</h3>
        <div class="row">
          <label class="f">图片路径<input data-k="${base}.path" data-disco-path-group="${base}" placeholder="assets/scene/item.png"></label>
          <label class="f">X<input type="number" step="1" data-k="${base}.x"></label>
          <label class="f">Y<input type="number" step="1" data-k="${base}.y"></label>
        </div>
        <div class="row">
          <label class="f">宽度(px)<input type="number" min="1" step="1" data-k="${base}.width" data-disco-aspect-group="${base}" data-disco-aspect-dim="width"></label>
          <label class="f">高度(px)<input type="number" min="1" step="1" data-k="${base}.height" data-disco-aspect-group="${base}" data-disco-aspect-dim="height"></label>
          <label class="c" style="margin-top:18px"><input type="checkbox" data-k="${base}.lock_aspect">锁定宽高比例</label>
        </div>
      </div>`;
  }).join('');
}

function renderDiscoItems() {
  const items = Array.isArray(CFG.disco?.items) ? CFG.disco.items : [];
  if (!items.length) {
    $('#discoItems').innerHTML = '<p class="hint">还没有动态物品。新增物品会显示在列表顶部，并获得最高的物品层级。</p>';
    return;
  }
  $('#discoItems').innerHTML = items.map((item, index) => ({item, index})).reverse().map(({item, index}) => `
    <div class="disco-scene-item">
      <div class="disco-scene-item-head">
        <b>${esc(item.id)}</b>
        <span class="hint">列表越靠上，物品层级越高</span>
        <span style="flex:1"></span>
        <span class="btn sm" data-disco-item-up="${index}" ${index === items.length - 1 ? 'style="opacity:.35;pointer-events:none"' : ''}>上移</span>
        <span class="btn sm" data-disco-item-down="${index}" ${index === 0 ? 'style="opacity:.35;pointer-events:none"' : ''}>下移</span>
        <span class="btn sm r" data-disco-item-delete="${index}">删除</span>
      </div>
      <div class="row">
        <label class="f">图片路径<input data-disco-item-index="${index}" data-disco-item-field="path" value="${esc(item.path)}" placeholder="assets/scene/item.png"></label>
        <label class="f">X<input type="number" step="1" data-disco-item-index="${index}" data-disco-item-field="x" value="${Number(item.x)}"></label>
        <label class="f">Y<input type="number" step="1" data-disco-item-index="${index}" data-disco-item-field="y" value="${Number(item.y)}"></label>
        <label class="f">宽度(px)<input type="number" min="1" step="1" data-disco-item-index="${index}" data-disco-item-field="width" value="${Number(item.width)}"></label>
        <label class="f">高度(px)<input type="number" min="1" step="1" data-disco-item-index="${index}" data-disco-item-field="height" value="${Number(item.height)}"></label>
        <label class="c" style="margin-top:18px"><input type="checkbox" data-disco-item-index="${index}" data-disco-item-field="lock_aspect" ${item.lock_aspect !== false ? 'checked' : ''}>锁定比例</label>
        <label class="c" style="margin-top:18px"><input type="checkbox" data-disco-item-index="${index}" data-disco-item-field="flip_x" ${item.flip_x ? 'checked' : ''}>水平翻转</label>
      </div>
    </div>`).join('');
}

function loadImageDimensions(path) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({width: image.naturalWidth, height: image.naturalHeight});
    image.onerror = () => reject(new Error('图片无法加载'));
    image.src = path;
  });
}

async function syncResourceAspectFromPath(input) {
  const group = input.dataset.discoPathGroup;
  if (!group || !getPath(CFG, `${group}.lock_aspect`)) return;
  const path = normalizeDiscoAssetPath(input.value);
  if (!path) return;
  try {
    const size = await loadImageDimensions(path);
    if (!size.width || !size.height) return;
    const width = Math.max(1, Number(getPath(CFG, `${group}.width`)) || 300);
    const height = Math.max(1, Math.round(width * size.height / size.width));
    const patch = {};
    deepMerge(patch, setPatch(`${group}.path`, path));
    deepMerge(patch, setPatch(`${group}.height`, height));
    deepMerge(CFG, patch);
    deepMerge(pending, patch);
    const widthElement = $(`[data-k="${group}.width"]`);
    const heightElement = $(`[data-k="${group}.height"]`);
    const pathElement = $(`[data-k="${group}.path"]`);
    if (widthElement) widthElement.value = width;
    if (heightElement) heightElement.value = height;
    if (pathElement) pathElement.value = path;
    queueConfigSave();
  } catch (_) {
    toast('图片暂时无法加载，已保留路径但宽高比例未更新');
  }
}

function fillForm() {
  if (!CFG?.disco) return;
  renderDiscoFixedResources();
  renderDiscoItems();
  $$('[data-k]').forEach(element => {
    const value = getPath(CFG, element.dataset.k);
    if (element.type === 'checkbox') {
      element.checked = !!value;
    } else if (element.type === 'radio') {
      element.checked = element.value === value;
    } else if (element.dataset.list) {
      element.value = (Array.isArray(value) ? value : []).map(item => item === '' ? '""' : item).join('\n');
    } else if (element.tagName === 'SELECT') {
      if (value !== undefined && ![...element.options].some(option => option.value == value)) {
        element.add(new Option(value || '（系统默认）', value));
      }
      element.value = value ?? '';
    } else {
      element.value = value ?? '';
    }
  });
  $$('[data-show]').forEach(element => {
    element.textContent = getPath(CFG, element.dataset.show);
  });
  renderDiscoPower(Boolean(CFG._disco_running ?? CFG.disco?.enabled));
  renderDiscoSkins();
}

function discoItems() {
  return Array.isArray(CFG.disco?.items) ? CFG.disco.items.map(item => ({...item})) : [];
}

function nextDiscoItemId(path, items) {
  const stem = path.split('/').pop().replace(/\.[^.]+$/, '');
  const base = stem
    .replace(/[^0-9A-Za-z_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'item';
  const used = new Set(items.map(item => item.id));
  let id = base;
  let suffix = 2;
  while (used.has(id)) id = `${base}-${suffix++}`;
  return id;
}

async function updateDiscoItemField(input) {
  const index = Number(input.dataset.discoItemIndex);
  const field = input.dataset.discoItemField;
  const items = discoItems();
  const item = items[index];
  if (!item || !field) return;
  let value;
  if (input.type === 'checkbox') value = input.checked;
  else if (['x', 'y', 'width', 'height'].includes(field)) value = Number(input.value);
  else value = input.value;

  if (field === 'path') {
    value = normalizeDiscoAssetPath(value);
    if (!value) {
      input.value = item.path;
      return toast('请输入有效的本地图片路径');
    }
    input.value = value;
  }
  if (['width', 'height'].includes(field) && item.lock_aspect !== false) {
    const width = Number(item.width) || 1;
    const height = Number(item.height) || 1;
    if (field === 'width') {
      item.height = Math.max(1, Math.round(value * height / width));
      const paired = $(`[data-disco-item-index="${index}"][data-disco-item-field="height"]`);
      if (paired) paired.value = item.height;
    } else {
      item.width = Math.max(1, Math.round(value * width / height));
      const paired = $(`[data-disco-item-index="${index}"][data-disco-item-field="width"]`);
      if (paired) paired.value = item.width;
    }
  }
  item[field] = value;
  if (field === 'path' && item.lock_aspect !== false) {
    try {
      const size = await loadImageDimensions(value);
      if (size.width > 0 && size.height > 0) {
        item.height = Math.max(1, Math.round(Number(item.width || 300) * size.height / size.width));
        const paired = $(`[data-disco-item-index="${index}"][data-disco-item-field="height"]`);
        if (paired) paired.value = item.height;
      }
    } catch (_) {
      toast('物品图片暂时无法加载，已保留路径');
    }
  }
  items[index] = item;
  await saveNow({disco: {items}}, '物品配置已保存');
}

async function addDiscoItem() {
  const input = $('#discoItemPath');
  const path = normalizeDiscoAssetPath(input.value);
  if (!path) return toast('请输入有效的本地图片路径');
  const items = discoItems();
  if (items.length >= 50) return toast('动态物品最多 50 个');
  let width = 300;
  let height = 300;
  try {
    const size = await loadImageDimensions(path);
    if (size.width > 0 && size.height > 0) {
      const scale = Math.min(1, 320 / size.width, 320 / size.height);
      width = Math.max(1, Math.round(size.width * scale));
      height = Math.max(1, Math.round(size.height * scale));
    }
  } catch (_) {
    toast('图片暂时无法加载，已使用默认 300×300，构建后可重新调整');
  }
  const id = nextDiscoItemId(path, items);
  items.push({
    id,
    path,
    x: 1920,
    y: 540,
    width,
    height,
    lock_aspect: true,
    flip_x: false,
    scale_x: 1,
    scale_y: 1,
    origin_x: 0.5,
    origin_y: 0.5,
    opacity: 1,
    tint: '#ffffff',
    visible: true,
  });
  try {
    await saveNow({disco: {items}}, '动态物品已新增');
    input.value = '';
    renderDiscoItems();
  } catch (_) {}
}

async function moveDiscoItem(index, direction) {
  const items = discoItems();
  const target = index + direction;
  if (!items[index] || target < 0 || target >= items.length) return;
  [items[index], items[target]] = [items[target], items[index]];
  await saveNow({disco: {items}}, direction > 0 ? '物品层级已上移' : '物品层级已下移');
  renderDiscoItems();
}

async function deleteDiscoItem(index) {
  const items = discoItems();
  if (!items[index]) return;
  items.splice(index, 1);
  await saveNow({disco: {items}}, '动态物品已删除');
  renderDiscoItems();
}

function updateConnectionState(connected) {
  const state = $('#discoConnectionState');
  state.textContent = connected ? '实时连接正常' : '连接中断，正在重连…';
  state.style.color = connected ? 'var(--green)' : 'var(--red)';
}

function applyDiscoMessage(message) {
  if (message.kind !== 'disco') return;
  if (message.action === 'snapshot' || message.action === 'config') {
    const running = Boolean(message.enabled);
    if (message.config) CFG.disco = message.config;
    CFG._disco_running = running;
    fillForm();
    if (message.action === 'snapshot') {
      setDiscoNpcs(message.characters);
    } else if (running) {
      void loadDiscoNpcs();
    }
    return;
  }
  if (message.action === 'create' && message.roleType === 'npc') {
    const index = DISCO_NPCS.findIndex(npc => npc.uid === message.uid);
    const npc = {
      uid: message.uid,
      platform: message.platform,
      sourceUid: message.sourceUid,
      name: message.name,
      roleType: 'npc',
      x: message.x,
      y: message.y,
      skinId: message.skinId,
      bubble: null,
    };
    if (index >= 0) DISCO_NPCS[index] = npc;
    else DISCO_NPCS.push(npc);
    setDiscoNpcs(DISCO_NPCS);
    return;
  }
  if (message.action === 'despawn' && message.uid) {
    setDiscoNpcs(DISCO_NPCS.filter(npc => npc.uid !== message.uid));
  }
}

function connectWs() {
  clearTimeout(reconnectTimer);
  updateConnectionState(false);
  const ws = new WebSocket(`ws://${location.host}/ws`);
  ws.onopen = () => updateConnectionState(true);
  ws.onmessage = event => {
    try {
      applyDiscoMessage(JSON.parse(event.data));
    } catch (_) {}
  };
  ws.onclose = () => {
    updateConnectionState(false);
    reconnectTimer = setTimeout(connectWs, 3000);
  };
}

async function loadConfig() {
  CFG = await api('/api/config');
  fillForm();
}

document.addEventListener('change', event => {
  const element = event.target;
  if (element.dataset?.skinScale !== undefined) {
    clearTimeout(discoSkinScaleTimer);
    discoSkinScaleTimer = null;
    void updateDiscoSkinScale(Number(element.dataset.skinScale), element.value);
    return;
  }
  if (element.dataset?.discoItemField) {
    void updateDiscoItemField(element).catch(() => {});
    return;
  }
  if (element.dataset?.k) {
    onField(element);
    if (element.dataset.discoPathGroup) void syncResourceAspectFromPath(element);
  }
});

document.addEventListener('input', event => {
  if (event.target.dataset?.k && event.target.type === 'range') onField(event.target);
  if (event.target.dataset?.skinScale !== undefined) {
    clearTimeout(discoSkinScaleTimer);
    const index = Number(event.target.dataset.skinScale);
    const value = event.target.value;
    discoSkinScaleTimer = setTimeout(() => {
      discoSkinScaleTimer = null;
      void updateDiscoSkinScale(index, value, false);
    }, 400);
  }
});

document.addEventListener('click', event => {
  const target = event.target;
  const data = target.dataset || {};
  if (data.copy) {
    navigator.clipboard.writeText($(data.copy).value);
    toast('已复制');
  }
});

$('#discoNpcAdd').onclick = () => void addDiscoNpc();
$('#discoNpcDelete').onclick = () => void deleteDiscoNpc();
$('#discoDanmakuSend').onclick = () => void sendDiscoDanmaku();
$('#discoItemAdd').onclick = () => addDiscoItem();
$('#discoItems').onclick = event => {
  const data = event.target.dataset || {};
  if (data.discoItemUp !== undefined) {
    void moveDiscoItem(Number(data.discoItemUp), 1).catch(() => {});
    return;
  }
  if (data.discoItemDown !== undefined) {
    void moveDiscoItem(Number(data.discoItemDown), -1).catch(() => {});
    return;
  }
  if (data.discoItemDelete !== undefined) {
    void deleteDiscoItem(Number(data.discoItemDelete)).catch(() => {});
  }
};
$('#discoSkinAdd').onclick = async () => {
  const path = $('#discoSkinPick').value;
  if (!path) return toast('请先选择一张角色图片');
  const skins = discoSkins();
  if (skins.some(skin => skin.path === path)) return toast('这张角色图片已经在列表中');
  const stem = path.split('/').pop().replace(/\.[^.]+$/, '');
  let id = stem
    .replace(/[^0-9A-Za-z_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'skin';
  if (id === 'default') id = 'skin';
  const ids = new Set(skins.map(skin => skin.id));
  const base = id;
  let suffix = 2;
  while (ids.has(id)) id = `${base}-${suffix++}`;
  try {
    await saveNow({disco: {skins: [...skins, {id, path, scale: 1}]}}, '角色皮肤已新增');
    renderDiscoSkins();
  } catch (_) {}
};
$('#discoSkinList').onclick = async event => {
  const index = event.target.dataset?.skinDelete;
  if (index === undefined) return;
  const skins = discoSkins();
  if (!skins[Number(index)] || skins[Number(index)].id === 'default') return;
  skins.splice(Number(index), 1);
  try {
    await saveNow({disco: {skins}}, '角色皮肤已删除');
    renderDiscoSkins();
  } catch (_) {}
};
$('#discoSkinRefresh').onclick = () => loadDiscoSkinFiles();
$('#discoUrl').value = `${location.origin}/disco`;
$('#discoOpen').onclick = () => window.open('/disco', 'discoprev', 'width=1280,height=720');
$('#discoPower').onclick = async () => {
  const button = $('#discoPower');
  if (button.dataset.busy === '1') return;
  button.dataset.busy = '1';
  const running = button.dataset.running === '1';
  button.textContent = '处理中…';
  try {
    await flushPendingConfig();
    const result = await api('/api/config', {disco: {enabled: !running}});
    if (!result.ok) throw new Error(result.error || '切换 Disco 服务失败');
    CFG.disco.enabled = Boolean(result.disco_running);
    CFG._disco_running = Boolean(result.disco_running);
    renderDiscoPower(result.disco_running);
    toast(result.disco_running ? 'Disco 服务已启动' : 'Disco 服务已暂停');
  } catch (error) {
    button.textContent = running ? '暂停' : '启动';
    toast(`切换失败：${error.message || error}`);
  } finally {
    delete button.dataset.busy;
  }
};

async function initialize() {
  try {
    await loadConfig();
    await Promise.allSettled([loadDiscoSkinFiles(), loadDiscoNpcs()]);
    connectWs();
  } catch (error) {
    toast(`Disco 控制台加载失败：${error.message || error}`);
  }
}

void initialize();
