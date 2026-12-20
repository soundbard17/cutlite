// =========================================================================
// CUTLITE STUDIO v4 — CORE STATE & PRESETS
// =========================================================================
const AUTOSAVE_KEY = 'cutlite_v4_autosave';
const COLOR_PRESETS_KEY = 'cutlite_v4_color_presets';
const TEXT_PRESETS_KEY = 'cutlite_v4_text_presets';

const canvas = document.getElementById('previewCanvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });

const state = {
  ratio: '16:9',
  clips: [],
  mediaMap: {},
  selectedClipId: null,
  currentTime: 0,
  isPlaying: false,
  zoom: 80,
  undoStack: [],
  redoStack: [],
  customColorPresets: [],
  customTextPresets: []
};

let rafId = null;
let lastTick = 0;
let saveTimer = null;
let toastTimer = null;

const uid = () => 'id_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('opacity-0');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('opacity-0'), 2200);
}

const TRANSITION_LIBRARY = [
  { id: 'fade', name: 'Cross Fade', desc: 'Smooth opacity dissolve' },
  { id: 'slideLeft', name: 'Slide Left', desc: 'Horizontal whip slide left' },
  { id: 'slideRight', name: 'Slide Right', desc: 'Horizontal whip slide right' },
  { id: 'zoomIn', name: 'Zoom In', desc: 'Dynamic punch-in entry' },
  { id: 'zoomOut', name: 'Zoom Out', desc: 'Smooth pull-back exit' },
  { id: 'dipBlack', name: 'Dip to Black', desc: 'Fade through black' },
  { id: 'dipWhite', name: 'Dip to White', desc: 'Fade through white' },
  { id: 'flash', name: 'Flash', desc: 'Quick camera flash' }
];

const DEFAULT_COLOR_PRESETS = [
  { id: 'builtin_cinematic', name: 'Cinematic Dark', builtin: true, brightness: 92, contrast: 122, saturation: 85, temp: -8, vignette: 45 },
  { id: 'builtin_warm', name: 'Warm Facecam', builtin: true, brightness: 108, contrast: 108, saturation: 118, temp: 12, vignette: 18 },
  { id: 'builtin_crisp', name: 'Crisp YouTube', builtin: true, brightness: 106, contrast: 115, saturation: 125, temp: 0, vignette: 10 },
  { id: 'builtin_tealorange', name: 'Moody Teal & Orange', builtin: true, brightness: 96, contrast: 124, saturation: 130, temp: -14, vignette: 35 },
  { id: 'builtin_vintage', name: 'Vintage Film', builtin: true, brightness: 102, contrast: 92, saturation: 72, temp: 16, vignette: 50 },
  { id: 'builtin_bw', name: 'B&W Dramatic', builtin: true, brightness: 104, contrast: 138, saturation: 0, temp: 0, vignette: 40 },
  { id: 'builtin_vibrant', name: 'Vibrant Shorts', builtin: true, brightness: 110, contrast: 116, saturation: 148, temp: 4, vignette: 8 }
];

const HSL_COLORS = [
  { key: 'red', label: 'Red', hex: '#ef4444', center: 0 },
  { key: 'orange', label: 'Orange', hex: '#f97316', center: 30 },
  { key: 'yellow', label: 'Yellow', hex: '#eab308', center: 60 },
  { key: 'green', label: 'Green', hex: '#22c55e', center: 120 },
  { key: 'cyan', label: 'Cyan', hex: '#06b6d4', center: 180 },
  { key: 'blue', label: 'Blue', hex: '#3b82f6', center: 240 },
  { key: 'purple', label: 'Purple', hex: '#a855f7', center: 280 },
  { key: 'magenta', label: 'Magenta', hex: '#ec4899', center: 320 }
];

let activeHslColor = 'red';
let activeCurveChannel = 'master';
let draggingCurvePtIdx = -1;

function createDefaultProColor() {
  const hsl = {};
  HSL_COLORS.forEach(c => { hsl[c.key] = { h: 0, s: 0, l: 0 }; });
  return {
    temp: 0, tint: 0, hue: 0, sat: 0, exposure: 0, bright: 0, contrast: 0,
    highlights: 0, shadows: 0, whites: 0, blacks: 0, gamma: 0, sharpen: 0,
    fade: 0, grain: 0, bw: false,
    hsl,
    curves: {
      master: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
      r: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
      g: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
      b: [{ x: 0, y: 0 }, { x: 1, y: 1 }]
    },
    wheels: {
      sh: { h: 200, i: 0 },
      mid: { h: 35, i: 0 },
      hi: { h: 40, i: 0 }
    }
  };
}

function ensureProColor(clip) {
  if (!clip.proColor) clip.proColor = createDefaultProColor();
  return clip.proColor;
}

function formatTime(s) {
  s = Math.max(0, s || 0);
  const m = Math.floor(s / 60);
  const sec = (s % 60).toFixed(1).padStart(4, '0');
  return `${String(m).padStart(2, '0')}:${sec}`;
}

function getTotalDuration() {
  if (!state.clips.length) return 10;
  return Math.max(10, ...state.clips.map(c => c.start + c.duration));
}

function loadPresets() {
  try {
    const cRaw = localStorage.getItem(COLOR_PRESETS_KEY);
    const tRaw = localStorage.getItem(TEXT_PRESETS_KEY);
    state.customColorPresets = cRaw ? JSON.parse(cRaw) : [];
    state.customTextPresets = tRaw ? JSON.parse(tRaw) : [];
  } catch (e) {
    state.customColorPresets = [];
    state.customTextPresets = [];
  }
  renderPresets();
}

function renderPresets() {
  const colorList = document.getElementById('colorPresetsList');
  const textList = document.getElementById('textPresetsList');
  if (colorList) {
    const allColors = [...DEFAULT_COLOR_PRESETS, ...state.customColorPresets];
    colorList.innerHTML = allColors.map(p => `
      <button onclick="applyColorPreset('${p.id}')" class="w-full p-2 rounded-lg bg-bgBase hover:bg-bgElevated border border-borderSubtle text-left flex items-center justify-between text-xs text-gray-200 transition-colors">
        <span class="truncate">${p.name}</span>
        <span class="text-[9px] text-accent">${p.builtin ? 'Built-in' : 'Custom'}</span>
      </button>
    `).join('');
  }
  if (textList) {
    textList.innerHTML = state.customTextPresets.length
      ? state.customTextPresets.map(p => `
          <button onclick="applyTextPreset('${p.id}')" class="w-full p-2 rounded-lg bg-bgBase hover:bg-bgElevated border border-borderSubtle text-left text-xs text-purple-200 truncate transition-colors">
            ${p.name}
          </button>
        `).join('')
      : '<p class="text-[10px] text-gray-500 italic">No custom text presets saved yet.</p>';
  }
}

window.applyColorPreset = function(id) {
  const clip = state.clips.find(c => c.id === state.selectedClipId);
  if (!clip || clip.type === 'text' || clip.type === 'audio') return showToast('Select a video/B-Roll clip first');
  const all = [...DEFAULT_COLOR_PRESETS, ...state.customColorPresets];
  const p = all.find(x => x.id === id);
  if (!p) return;
  pushUndoSnapshot();
  clip.brightness = p.brightness ?? 100;
  clip.contrast = p.contrast ?? 100;
  clip.saturation = p.saturation ?? 100;
  clip.temp = p.temp ?? 0;
  clip.vignette = p.vignette ?? 0;
  populateInspector(clip);
  renderFrame();
  scheduleAutoSave();
  showToast(`Applied ${p.name}`);
};

// =========================================================================
// CANVAS RATIO
// =========================================================================
function setCanvasRatio(ratio) {
  state.ratio = ratio;
  if (ratio === '16:9') {
    canvas.width = 1280;
    canvas.height = 720;
    document.getElementById('btnRatio169').className = 'px-2.5 py-1 rounded-md font-semibold bg-bgElevated text-accent';
    document.getElementById('btnRatio916').className = 'px-2.5 py-1 rounded-md font-semibold text-gray-400 hover:text-white';
  } else {
    canvas.width = 720;
    canvas.height = 1280;
    document.getElementById('btnRatio916').className = 'px-2.5 py-1 rounded-md font-semibold bg-bgElevated text-accent';
    document.getElementById('btnRatio169').className = 'px-2.5 py-1 rounded-md font-semibold text-gray-400 hover:text-white';
  }
  renderFrame();
  scheduleAutoSave();
}

// =========================================================================
// UNDO / REDO & AUTO-SAVE
// =========================================================================
function pushUndoSnapshot() {
  state.undoStack.push(JSON.stringify(state.clips));
  if (state.undoStack.length > 30) state.undoStack.shift();
  state.redoStack = [];
}

function undo() {
  if (!state.undoStack.length) return;
  state.redoStack.push(JSON.stringify(state.clips));
  state.clips = JSON.parse(state.undoStack.pop());
  renderTimeline();
  renderFrame();
  scheduleAutoSave();
  showToast('Undo');
}

function redo() {
  if (!state.redoStack.length) return;
  state.undoStack.push(JSON.stringify(state.clips));
  state.clips = JSON.parse(state.redoStack.pop());
  renderTimeline();
  renderFrame();
  scheduleAutoSave();
  showToast('Redo');
}

function scheduleAutoSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      const payload = { ratio: state.ratio, clips: state.clips, savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) };
      localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(payload));
      const badge = document.getElementById('autoSaveBadge');
      badge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span> Saved • ${payload.savedAt}`;
    } catch (e) {}
  }, 450);
}

function loadAutoSavedProject() {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (data.ratio) setCanvasRatio(data.ratio);
    if (Array.isArray(data.clips) && data.clips.length) {
      state.clips = data.clips;
      const hasLocal = data.clips.some(c => c.type === 'video' && !c.isDemo && !c.brollType);
      if (hasLocal) document.getElementById('relinkNotice').classList.remove('hidden');
      document.getElementById('autoSaveBadge').innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span> Restored • ${data.savedAt || ''}`;
    }
  } catch (e) {}
}

// =========================================================================
// CLIP FACTORIES
// =========================================================================
function createVideoClip(mediaId, name, type, start, duration) {
  return {
    id: uid(),
    mediaId,
    name,
    type,
    isDemo: type === 'demo',
    brollType: null,
    start,
    duration,
    sourceOffset: 0,
    speed: 1.0,
    volume: 100,
    muted: false,
    fadeIn: 0,
    fadeOut: 0,
    brightness: 100,
    contrast: 100,
    saturation: 100,
    temp: 0,
    vignette: 0,
    proColor: createDefaultProColor(),
    mask: 'none',
    maskSize: 80,
    kfEnabled: false,
    kfS0: 1.0, kfX0: 0, kfO0: 100,
    kfS1: 1.15, kfX1: 0, kfO1: 100,
    transIn: 'none',
    transOut: 'none',
    transDur: 0.6
  };
}

function loadDemoFacecam() {
  pushUndoSnapshot();
  const clip = createVideoClip('demo_facecam', 'Demo Facecam Clip', 'demo', state.clips.length ? getTotalDuration() : 0, 8);
  state.clips.push(clip);
  selectClip(clip.id);
  renderTimeline();
  renderFrame();
  scheduleAutoSave();
  showToast('Demo Facecam clip loaded!');
}

function addBrollClip(brollType) {
  pushUndoSnapshot();
  const labels = {
    grid: 'B-Roll: Dark Grid',
    bokeh: 'B-Roll: Floating Bokeh',
    glitch: 'B-Roll: Glitch Static',
    aura: 'B-Roll: Gradient Aura',
    spotlight: 'B-Roll: Spotlight',
    countdown: 'B-Roll: Countdown 3-2-1'
  };
  const dur = brollType === 'countdown' ? 3 : 5;
  const clip = createVideoClip('broll_' + brollType, labels[brollType] || 'B-Roll', 'demo', state.currentTime, dur);
  clip.brollType = brollType;
  state.clips.push(clip);
  selectClip(clip.id);
  renderTimeline();
  renderFrame();
  scheduleAutoSave();
  showToast(`${labels[brollType]} added!`);
}

function addTextOverlay(preset = 'default') {
  pushUndoSnapshot();
  const templates = {
    default: { name: 'Text Overlay', text: 'Your Text Here', fontSize: 48, color: '#ffffff', bgEnabled: false, bgColor: '#000000', anim: 'slide', posX: 50, posY: 80 },
    lowerThird: { name: 'Lower Third', text: 'YOUR NAME  •  CREATOR', fontSize: 34, color: '#ffffff', bgEnabled: true, bgColor: '#0f172a', anim: 'slide', posX: 30, posY: 84 },
    hook: { name: 'Bold Hook', text: 'WATCH THIS FIRST!', fontSize: 62, color: '#fde047', bgEnabled: true, bgColor: '#000000', anim: 'pop', posX: 50, posY: 22 },
    cinematic: { name: 'Cinematic Title', text: 'CHAPTER ONE', fontSize: 58, color: '#ffffff', bgEnabled: false, bgColor: '#000000', anim: 'fade', posX: 50, posY: 50 },
    cta: { name: 'Subscribe CTA', text: 'SUBSCRIBE', fontSize: 36, color: '#ffffff', bgEnabled: true, bgColor: '#dc2626', anim: 'pop', posX: 50, posY: 86 },
    chapter: { name: 'Chapter Marker', text: '01. INTRO', fontSize: 44, color: '#00e5ff', bgEnabled: true, bgColor: '#09090b', anim: 'slide', posX: 22, posY: 14 },
    quote: { name: 'Quote Box', text: '"Focus beats speed every time."', fontSize: 36, color: '#f1f5f9', bgEnabled: true, bgColor: '#1e293b', anim: 'fade', posX: 50, posY: 78 },
    typewriter: { name: 'Typewriter', text: 'Breaking it down step by step...', fontSize: 34, color: '#6ee7b7', bgEnabled: true, bgColor: '#000000', anim: 'typewriter', posX: 50, posY: 82 }
  };
  const t = templates[preset] || templates.default;
  const clip = {
    id: uid(),
    type: 'text',
    name: t.name,
    start: state.currentTime,
    duration: 4,
    text: t.text,
    fontSize: t.fontSize,
    color: t.color,
    bgEnabled: t.bgEnabled,
    bgColor: t.bgColor,
    anim: t.anim,
    posX: t.posX,
    posY: t.posY
  };
  state.clips.push(clip);
  selectClip(clip.id);
  switchInspectorTab('text');
  renderTimeline();
  renderFrame();
  scheduleAutoSave();
  showToast(`${t.name} added!`);
}

function addStickerOverlay(stickerText) {
  pushUndoSnapshot();
  const isBadge = stickerText.length > 2;
  const clip = {
    id: uid(),
    type: 'text',
    name: 'Sticker',
    start: state.currentTime,
    duration: 3.5,
    text: stickerText,
    fontSize: isBadge ? 34 : 96,
    color: '#ffffff',
    bgEnabled: isBadge,
    bgColor: stickerText.includes('SUB') || stickerText.includes('LIVE') ? '#dc2626' : '#0f172a',
    anim: 'pop',
    posX: 82,
    posY: 18
  };
  state.clips.push(clip);
  selectClip(clip.id);
  switchInspectorTab('text');
  renderTimeline();
  renderFrame();
  scheduleAutoSave();
  showToast('Sticker added!');
}

// =========================================================================
// IMPORT LOCAL MEDIA & SRT
// =========================================================================
function handleFiles(files) {
  Array.from(files).forEach(file => {
    const url = URL.createObjectURL(file);
    const mediaId = uid();
    if (file.type.startsWith('video/')) {
      const vid = document.createElement('video');
      vid.src = url;
      vid.preload = 'metadata';
      vid.playsInline = true;
      vid.onloadedmetadata = () => {
        state.mediaMap[mediaId] = { url, el: vid, name: file.name, type: 'video', duration: vid.duration || 5 };
        renderMediaLibrary();
        pushUndoSnapshot();
        const clip = createVideoClip(mediaId, file.name, 'video', state.currentTime, Math.min(vid.duration || 5, 300));
        state.clips.push(clip);
        selectClip(clip.id);
        renderTimeline();
        renderFrame();
        scheduleAutoSave();
        showToast(`Imported ${file.name}`);
      };
    } else if (file.type.startsWith('audio/')) {
      const aud = new Audio(url);
      aud.onloadedmetadata = () => {
        state.mediaMap[mediaId] = { url, el: aud, name: file.name, type: 'audio', duration: aud.duration || 5 };
        renderMediaLibrary();
        pushUndoSnapshot();
        const clip = {
          id: uid(),
          mediaId,
          type: 'audio',
          name: file.name,
          start: state.currentTime,
          duration: aud.duration || 5,
          sourceOffset: 0,
          volume: 100,
          muted: false,
          fadeIn: 0,
          fadeOut: 0
        };
        state.clips.push(clip);
        selectClip(clip.id);
        renderTimeline();
        scheduleAutoSave();
        showToast(`Audio imported: ${file.name}`);
      };
    } else if (file.type.startsWith('image/')) {
      const img = new Image();
      img.src = url;
      img.onload = () => {
        state.mediaMap[mediaId] = { url, el: img, name: file.name, type: 'image', duration: 5 };
        renderMediaLibrary();
        pushUndoSnapshot();
        const clip = createVideoClip(mediaId, file.name, 'image', state.currentTime, 5);
        state.clips.push(clip);
        selectClip(clip.id);
        renderTimeline();
        renderFrame();
        scheduleAutoSave();
        showToast(`Image imported: ${file.name}`);
      };
    }
  });
}

function renderMediaLibrary() {
  const vidList = document.getElementById('mediaLibraryList');
  const audList = document.getElementById('audioLibraryList');
  const entries = Object.entries(state.mediaMap);
  const vids = entries.filter(([, m]) => m.type === 'video' || m.type === 'image');
  const auds = entries.filter(([, m]) => m.type === 'audio');

  vidList.innerHTML = vids.length ? vids.map(([id, m]) => `
    <div class="p-2 rounded-lg bg-bgBase border border-borderSubtle flex items-center justify-between gap-2">
      <span class="truncate text-[11px] text-gray-200">${m.name}</span>
      <span class="text-[9px] text-accent font-mono">${m.duration.toFixed(1)}s</span>
    </div>
  `).join('') : '<p class="text-[11px] text-gray-500 italic py-2">No media imported yet. Click Demo above.</p>';

  audList.innerHTML = auds.map(([id, m]) => `
    <div class="p-2 rounded-lg bg-bgBase border border-borderSubtle flex items-center justify-between gap-2">
      <span class="truncate text-[11px] text-emerald-300">${m.name}</span>
      <span class="text-[9px] text-gray-400 font-mono">${m.duration.toFixed(1)}s</span>
    </div>
  `).join('');
}

function parseSRT(srtText) {
  const blocks = srtText.trim().split(/\r?\n\r?\n/);
  let count = 0;
  pushUndoSnapshot();
  const toSec = t => {
    const [hms, ms] = t.trim().split(',');
    const [h, m, s] = hms.split(':').map(Number);
    return h * 3600 + m * 60 + s + (parseInt(ms || '0', 10) / 1000);
  };
  blocks.forEach(b => {
    const lines = b.split(/\r?\n/);
    const timeLine = lines.find(l => l.includes('-->'));
    if (!timeLine) return;
    const [startStr, endStr] = timeLine.split('-->');
    const start = toSec(startStr);
    const end = toSec(endStr);
    const text = lines.slice(lines.indexOf(timeLine) + 1).join(' ').trim();
    if (!text) return;
    state.clips.push({
      id: uid(),
      type: 'text',
      name: 'Subtitle',
      start,
      duration: Math.max(0.5, end - start),
      text,
      fontSize: 40,
      color: '#ffffff',
      bgEnabled: true,
      bgColor: '#000000',
      anim: 'fade',
      posX: 50,
      posY: 86
    });
    count++;
  });
  renderTimeline();
  renderFrame();
  scheduleAutoSave();
  showToast(`Imported ${count} SRT subtitles!`);
}

// =========================================================================
// CANVAS RENDERING ENGINE
// =========================================================================
function drawBrollClip(brollType, w, h, localTime) {
  if (brollType === 'grid') {
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.24)';
    ctx.lineWidth = 1.5;
    const step = 48;
    const offset = (localTime * 35) % step;
    for (let x = -step; x < w + step; x += step) {
      ctx.beginPath(); ctx.moveTo(x + offset, 0); ctx.lineTo(x + offset, h); ctx.stroke();
    }
    for (let y = -step; y < h + step; y += step) {
      ctx.beginPath(); ctx.moveTo(0, y + offset); ctx.lineTo(w, y + offset); ctx.stroke();
    }
  } else if (brollType === 'bokeh') {
    ctx.fillStyle = '#140c06';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 14; i++) {
      const bx = ((i * 173 + localTime * (15 + (i % 4) * 8)) % (w + 120)) - 60;
      const by = ((i * 97 + Math.sin(localTime + i) * 35) % h);
      const br = 22 + (i % 5) * 18;
      const g = ctx.createRadialGradient(bx, by, 2, bx, by, br);
      g.addColorStop(0, 'rgba(251, 191, 36, 0.45)');
      g.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill();
    }
  } else if (brollType === 'glitch') {
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 24; i++) {
      const gy = (Math.sin(localTime * 40 + i * 7) * 0.5 + 0.5) * h;
      const gh = 2 + (i % 5) * 6;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(0,229,255,0.45)' : i % 3 === 1 ? 'rgba(244,63,94,0.4)' : 'rgba(255,255,255,0.22)';
      ctx.fillRect((Math.cos(localTime * 35 + i) * 0.5 + 0.5) * w * 0.4, gy, w * 0.55, gh);
    }
  } else if (brollType === 'aura') {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, `hsl(${(localTime * 40) % 360}, 70%, 16%)`);
    g.addColorStop(0.5, `hsl(${(localTime * 40 + 60) % 360}, 65%, 22%)`);
    g.addColorStop(1, `hsl(${(localTime * 40 + 130) % 360}, 70%, 12%)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  } else if (brollType === 'spotlight') {
    ctx.fillStyle = '#050507';
    ctx.fillRect(0, 0, w, h);
    const sx = w * (0.5 + Math.sin(localTime * 0.9) * 0.14);
    const sg = ctx.createRadialGradient(sx, h * 0.48, 20, sx, h * 0.48, Math.min(w, h) * 0.48);
    sg.addColorStop(0, 'rgba(226,232,240,0.45)');
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, w, h);
  } else if (brollType === 'countdown') {
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, w, h);
    const num = Math.max(1, 3 - Math.floor(localTime));
    ctx.strokeStyle = '#00e5ff';
    ctx.lineWidth = 8;
    ctx.beginPath(); ctx.arc(w / 2, h / 2, Math.min(w, h) * 0.22, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${Math.round(Math.min(w, h) * 0.26)}px Inter, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(num), w / 2, h / 2);
  }
}

function drawDemoFacecam(w, h, localTime) {
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(1, '#1e293b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createRadialGradient(w * 0.5, h * 0.42, 40, w * 0.5, h * 0.42, Math.min(w, h) * 0.6);
  g.addColorStop(0, 'rgba(0,229,255,0.18)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const bob = Math.sin(localTime * 2.2) * 5;
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.ellipse(w / 2, h * 0.92 + bob * 0.5, Math.min(w, h) * 0.28, Math.min(w, h) * 0.25, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.46 + bob, Math.min(w, h) * 0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(0, 229, 255, 0.85)';
  ctx.font = '600 18px Inter, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('DEMO FACECAM  •  100% LOCAL CANVAS', 28, 38);
}

function renderFrame() {
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#05070a';
  ctx.fillRect(0, 0, w, h);

  const t = state.currentTime;
  const videoClip = state.clips.find(c => (c.type === 'video' || c.type === 'demo' || c.type === 'image') && t >= c.start && t < c.start + c.duration);
  if (videoClip) {
    const elapsed = t - videoClip.start;
    const rem = videoClip.duration - elapsed;
    const localTime = (videoClip.sourceOffset || 0) + elapsed * (videoClip.speed || 1);

    ctx.save();
    let filterStr = `brightness(${videoClip.brightness}%) contrast(${videoClip.contrast}%) saturate(${videoClip.saturation}%)`;
    if (videoClip.temp > 0) filterStr += ` sepia(${videoClip.temp}%)`;
    else if (videoClip.temp < 0) filterStr += ` hue-rotate(${videoClip.temp * 0.6}deg)`;
    ctx.filter = filterStr;

    if (videoClip.mask && videoClip.mask !== 'none') {
      ctx.beginPath();
      const r = (Math.min(w, h) * 0.5) * ((videoClip.maskSize || 80) / 100);
      if (videoClip.mask === 'circle') ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2);
      else if (videoClip.mask === 'rect') ctx.rect(w / 2 - r, h / 2 - r * 0.75, r * 2, r * 1.5);
      else if (videoClip.mask === 'split') ctx.rect(0, 0, w * ((videoClip.maskSize || 50) / 100), h);
      ctx.clip();
    }

    let scale = 1, tx = 0, alpha = 1;
    if (videoClip.kfEnabled) {
      const p = Math.max(0, Math.min(1, elapsed / videoClip.duration));
      const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      scale = videoClip.kfS0 + (videoClip.kfS1 - videoClip.kfS0) * ease;
      tx = (videoClip.kfX0 + (videoClip.kfX1 - videoClip.kfX0) * ease) * (w / 100);
      alpha = (videoClip.kfO0 + (videoClip.kfO1 - videoClip.kfO0) * ease) / 100;
    }
    const td = videoClip.transDur || 0.6;
    if (videoClip.transIn && videoClip.transIn !== 'none' && elapsed < td) {
      const p = elapsed / td;
      if (videoClip.transIn === 'fade') alpha *= p;
      if (videoClip.transIn === 'slideLeft') tx += (1 - p) * w * 0.6;
      if (videoClip.transIn === 'slideRight') tx -= (1 - p) * w * 0.6;
      if (videoClip.transIn === 'zoomIn') scale *= 0.8 + 0.2 * p;
    }
    if (videoClip.transOut && videoClip.transOut !== 'none' && rem < td) {
      const p = rem / td;
      if (videoClip.transOut === 'fade') alpha *= p;
      if (videoClip.transOut === 'slideLeft') tx -= (1 - p) * w * 0.6;
      if (videoClip.transOut === 'zoomOut') scale *= 0.85 + 0.15 * p;
    }
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.translate(w / 2 + tx, h / 2);
    ctx.scale(scale, scale);
    ctx.translate(-w / 2, -h / 2);

    if (videoClip.type === 'demo') {
      if (videoClip.brollType) drawBrollClip(videoClip.brollType, w, h, localTime);
      else drawDemoFacecam(w, h, localTime);
    } else if (state.mediaMap[videoClip.mediaId]) {
      const m = state.mediaMap[videoClip.mediaId];
      if (m.type === 'video' && Math.abs(m.el.currentTime - localTime) > 0.25) {
        m.el.currentTime = localTime;
      }
      ctx.drawImage(m.el, 0, 0, w, h);
    }
    ctx.restore();

    let overlay = null;
    if (videoClip.transIn && elapsed < td) {
      const p = elapsed / td;
      if (videoClip.transIn === 'dipBlack') overlay = `rgba(0,0,0,${1 - p})`;
      if (videoClip.transIn === 'dipWhite') overlay = `rgba(255,255,255,${1 - p})`;
      if (videoClip.transIn === 'flash') overlay = `rgba(255,255,255,${Math.pow(1 - p, 2)})`;
    }
    if (videoClip.transOut && rem < td) {
      const p = rem / td;
      if (videoClip.transOut === 'dipBlack') overlay = `rgba(0,0,0,${1 - p})`;
      if (videoClip.transOut === 'dipWhite') overlay = `rgba(255,255,255,${1 - p})`;
      if (videoClip.transOut === 'flash') overlay = `rgba(255,255,255,${Math.pow(1 - p, 2)})`;
    }
    if (overlay) {
      ctx.fillStyle = overlay;
      ctx.fillRect(0, 0, w, h);
    }

    if (videoClip.vignette > 0) {
      const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.72);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, `rgba(0,0,0,${videoClip.vignette / 100})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, w, h);
    }

    if (videoClip.proColor) {
      applyProColorGrading(videoClip.proColor, w, h);
    }
  } else {
    ctx.fillStyle = '#475569';
    ctx.font = '500 20px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Click "Load Demo Facecam Clip" or add a B-Roll to start', w / 2, h / 2);
  }

  state.clips.filter(c => c.type === 'text' && t >= c.start && t < c.start + c.duration).forEach(tc => {
    const elapsed = t - tc.start;
    const x = (tc.posX / 100) * w;
    let y = (tc.posY / 100) * h;
    let alpha = 1, s = 1;
    let textStr = tc.text;

    if (tc.anim === 'fade' && elapsed < 0.4) alpha = elapsed / 0.4;
    if (tc.anim === 'slide' && elapsed < 0.45) {
      const p = elapsed / 0.45;
      y += (1 - p) * 40;
      alpha = p;
    }
    if (tc.anim === 'pop' && elapsed < 0.35) {
      const p = elapsed / 0.35;
      s = 0.5 + 0.5 * Math.sin(p * Math.PI * 0.7);
    }
    if (tc.anim === 'typewriter') {
      const chars = Math.max(1, Math.floor((elapsed / Math.min(2, tc.duration * 0.7)) * tc.text.length));
      textStr = tc.text.slice(0, chars);
    }

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.font = `700 ${tc.fontSize}px Inter, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (tc.bgEnabled) {
      const m = ctx.measureText(textStr);
      const padX = 22, padY = 12;
      ctx.fillStyle = tc.bgColor || '#000000';
      ctx.beginPath();
      ctx.roundRect(-m.width / 2 - padX, -tc.fontSize / 2 - padY, m.width + padX * 2, tc.fontSize + padY * 2, 12);
      ctx.fill();
    }
    ctx.fillStyle = tc.color || '#ffffff';
    ctx.fillText(textStr, 0, 0);
    ctx.restore();
  });

  document.getElementById('txtCurrentTime').textContent = formatTime(t);
  document.getElementById('txtTotalDuration').textContent = formatTime(getTotalDuration());
  document.getElementById('playhead').style.left = `${80 + t * state.zoom}px`;
}

// =========================================================================
// PLAYBACK LOOP
// =========================================================================
function togglePlay() {
  state.isPlaying = !state.isPlaying;
  document.getElementById('iconPlay').classList.toggle('hidden', state.isPlaying);
  document.getElementById('iconPause').classList.toggle('hidden', !state.isPlaying);
  if (state.isPlaying) {
    lastTick = performance.now();
    Object.values(state.mediaMap).forEach(m => { if (m.type === 'video' || m.type === 'audio') m.el.play().catch(() => {}); });
    loop(lastTick);
  } else {
    cancelAnimationFrame(rafId);
    Object.values(state.mediaMap).forEach(m => { if (m.type === 'video' || m.type === 'audio') m.el.pause(); });
  }
}

function loop(now) {
  if (!state.isPlaying) return;
  const dt = (now - lastTick) / 1000;
  lastTick = now;
  state.currentTime += dt;
  if (state.currentTime >= getTotalDuration()) {
    state.currentTime = 0;
    togglePlay();
  }
  renderFrame();
  rafId = requestAnimationFrame(loop);
}

// =========================================================================
// TIMELINE RENDERING, SPLIT & DELETE
// =========================================================================
function renderTimeline() {
  const total = getTotalDuration() + 5;
  const width = Math.max(1100, 80 + total * state.zoom);
  document.getElementById('timelineInner').style.width = `${width}px`;

  const ruler = document.getElementById('timeRuler');
  ruler.innerHTML = '';
  for (let s = 0; s <= Math.ceil(total); s++) {
    const tick = document.createElement('div');
    tick.className = 'absolute top-0 bottom-0 border-l border-borderSubtle/80 text-[9px] font-mono text-gray-500 pl-1 pt-0.5 pointer-events-none';
    tick.style.left = `${80 + s * state.zoom}px`;
    tick.textContent = `${s}s`;
    ruler.appendChild(tick);
  }

  const trackText = document.getElementById('trackText');
  const trackVideo = document.getElementById('trackVideo');
  const trackAudio = document.getElementById('trackAudio');
  trackText.innerHTML = '';
  trackVideo.innerHTML = '';
  trackAudio.innerHTML = '';

  state.clips.forEach(c => {
    const el = document.createElement('div');
    el.style.left = `${c.start * state.zoom}px`;
    el.style.width = `${Math.max(24, c.duration * state.zoom)}px`;
    const isSel = c.id === state.selectedClipId;
    let bg = 'bg-cyan-600/35 border-cyan-400/70 text-cyan-100';
    if (c.type === 'text') bg = 'bg-purple-600/35 border-purple-400/70 text-purple-100';
    if (c.type === 'audio') bg = 'bg-emerald-600/35 border-emerald-400/70 text-emerald-100';
    if (c.brollType) bg = 'bg-amber-600/30 border-amber-400/70 text-amber-100';

    el.className = `absolute top-1 bottom-1 rounded-md border px-2 flex items-center text-[10px] font-medium truncate cursor-pointer overflow-hidden ${bg} ${isSel ? 'clip-selected' : ''}`;
    el.innerHTML = `<span class="truncate">${c.type === 'text' ? c.text : c.name}</span>`;
    if (c.fadeIn > 0) el.innerHTML += `<div class="absolute left-0 top-0 bottom-0 w-4 fade-curve-in pointer-events-none"></div>`;
    if (c.fadeOut > 0) el.innerHTML += `<div class="absolute right-0 top-0 bottom-0 w-4 fade-curve-out pointer-events-none"></div>`;
    el.onclick = (e) => { e.stopPropagation(); selectClip(c.id); };

    if (c.type === 'text') trackText.appendChild(el);
    else if (c.type === 'audio') trackAudio.appendChild(el);
    else trackVideo.appendChild(el);
  });
}

function splitSelectedClip() {
  const clip = state.clips.find(c => c.id === state.selectedClipId);
  if (!clip) return showToast('Select a clip to split');
  const t = state.currentTime;
  if (t <= clip.start + 0.1 || t >= clip.start + clip.duration - 0.1) {
    return showToast('Move playhead inside the clip first');
  }
  pushUndoSnapshot();
  const firstDur = t - clip.start;
  const secondDur = clip.duration - firstDur;
  clip.duration = firstDur;
  const clone = JSON.parse(JSON.stringify(clip));
  clone.id = uid();
  clone.start = t;
  clone.duration = secondDur;
  if (clone.sourceOffset !== undefined) clone.sourceOffset += firstDur * (clone.speed || 1);
  state.clips.push(clone);
  selectClip(clone.id);
  renderTimeline();
  renderFrame();
  scheduleAutoSave();
  showToast('Clip split!');
}

function deleteSelectedClip() {
  if (!state.selectedClipId) return;
  pushUndoSnapshot();
  state.clips = state.clips.filter(c => c.id !== state.selectedClipId);
  state.selectedClipId = null;
  populateInspector(null);
  renderTimeline();
  renderFrame();
  scheduleAutoSave();
  showToast('Clip deleted');
}

// =========================================================================
// INSPECTOR SYNC
// =========================================================================
function selectClip(id) {
  state.selectedClipId = id;
  const clip = state.clips.find(c => c.id === id) || null;
  populateInspector(clip);
  renderTimeline();
}

function switchInspectorTab(tab) {
  document.querySelectorAll('.insp-tab-btn').forEach(b => {
    b.className = b.dataset.inspTab === tab
      ? 'insp-tab-btn py-2.5 font-semibold text-accent border-b-2 border-accent'
      : 'insp-tab-btn py-2.5 font-medium text-gray-400 hover:text-white border-b-2 border-transparent';
  });
  document.getElementById('inspTabColor').classList.toggle('hidden', tab !== 'color');
  document.getElementById('inspTabMotion').classList.toggle('hidden', tab !== 'motion');
  document.getElementById('inspTabFx').classList.toggle('hidden', tab !== 'fx');
  document.getElementById('inspTabText').classList.toggle('hidden', tab !== 'text');
}

function populateInspector(clip) {
  document.getElementById('inspEmptyState').classList.toggle('hidden', !!clip);
  if (!clip) {
    ['inspTabColor', 'inspTabMotion', 'inspTabFx', 'inspTabText'].forEach(id => document.getElementById(id).classList.add('hidden'));
    return;
  }
  if (clip.type === 'text') {
    switchInspectorTab('text');
    document.getElementById('inpTextContent').value = clip.text || '';
    document.getElementById('inpTextSize').value = clip.fontSize || 48;
    document.getElementById('inpTextColor').value = clip.color || '#ffffff';
    document.getElementById('inpTextBg').checked = !!clip.bgEnabled;
    document.getElementById('inpTextBgColor').value = clip.bgColor || '#000000';
    document.getElementById('inpTextAnim').value = clip.anim || 'none';
    document.getElementById('inpTextX').value = clip.posX || 50;
    document.getElementById('inpTextY').value = clip.posY || 80;
    document.getElementById('valTextX').textContent = (clip.posX || 50) + '%';
    document.getElementById('valTextY').textContent = (clip.posY || 80) + '%';
  } else {
    switchInspectorTab('color');
    const pc = ensureProColor(clip);
    document.getElementById('inpTemp').value = pc.temp; document.getElementById('valTemp').textContent = pc.temp;
    document.getElementById('inpTint').value = pc.tint; document.getElementById('valTint').textContent = pc.tint;
    document.getElementById('inpHue').value = pc.hue; document.getElementById('valHue').textContent = pc.hue + '°';
    document.getElementById('inpSat').value = pc.sat; document.getElementById('valSat').textContent = pc.sat;
    document.getElementById('inpExposure').value = pc.exposure; document.getElementById('valExposure').textContent = pc.exposure;
    document.getElementById('inpBright').value = pc.bright; document.getElementById('valBright').textContent = pc.bright;
    document.getElementById('inpContrast').value = pc.contrast; document.getElementById('valContrast').textContent = pc.contrast;
    document.getElementById('inpHighlights').value = pc.highlights; document.getElementById('valHighlights').textContent = pc.highlights;
    document.getElementById('inpShadows').value = pc.shadows; document.getElementById('valShadows').textContent = pc.shadows;
    document.getElementById('inpWhites').value = pc.whites; document.getElementById('valWhites').textContent = pc.whites;
    document.getElementById('inpBlacks').value = pc.blacks; document.getElementById('valBlacks').textContent = pc.blacks;
    document.getElementById('inpGamma').value = pc.gamma; document.getElementById('valGamma').textContent = pc.gamma;
    document.getElementById('inpSharpen').value = pc.sharpen; document.getElementById('valSharpen').textContent = pc.sharpen;
    document.getElementById('inpFade').value = pc.fade; document.getElementById('valFade').textContent = pc.fade;
    document.getElementById('inpVignette').value = clip.vignette ?? 0; document.getElementById('valVignette').textContent = (clip.vignette ?? 0) + '%';
    document.getElementById('inpGrain').value = pc.grain; document.getElementById('valGrain').textContent = pc.grain + '%';
    document.getElementById('btnToggleBW').className = pc.bw
      ? 'text-[9px] px-2 py-0.5 rounded bg-white text-black font-bold'
      : 'text-[9px] px-2 py-0.5 rounded bg-bgBase border border-borderSubtle text-gray-300 hover:border-accent';
    syncHslSliders();
    drawCurveGraph();
    document.getElementById('inpWheelShH').value = pc.wheels.sh.h; document.getElementById('inpWheelShI').value = pc.wheels.sh.i; document.getElementById('valWheelSh').textContent = pc.wheels.sh.i + '%';
    document.getElementById('inpWheelMidH').value = pc.wheels.mid.h; document.getElementById('inpWheelMidI').value = pc.wheels.mid.i; document.getElementById('valWheelMid').textContent = pc.wheels.mid.i + '%';
    document.getElementById('inpWheelHiH').value = pc.wheels.hi.h; document.getElementById('inpWheelHiI').value = pc.wheels.hi.i; document.getElementById('valWheelHi').textContent = pc.wheels.hi.i + '%';
    document.getElementById('inpMaskSize').value = clip.maskSize ?? 80;
    document.getElementById('valMaskSize').textContent = (clip.maskSize ?? 80) + '%';
    document.getElementById('inpKfEnabled').checked = !!clip.kfEnabled;
    document.getElementById('inpKfS0').value = clip.kfS0 ?? 1;
    document.getElementById('valKfS0').textContent = (clip.kfS0 ?? 1).toFixed(2) + 'x';
    document.getElementById('inpKfS1').value = clip.kfS1 ?? 1.15;
    document.getElementById('valKfS1').textContent = (clip.kfS1 ?? 1.15).toFixed(2) + 'x';
    document.getElementById('inpKfX0').value = clip.kfX0 ?? 0;
    document.getElementById('valKfX0').textContent = (clip.kfX0 ?? 0) + '%';
    document.getElementById('inpKfX1').value = clip.kfX1 ?? 0;
    document.getElementById('valKfX1').textContent = (clip.kfX1 ?? 0) + '%';
    document.getElementById('inpKfO0').value = clip.kfO0 ?? 100;
    document.getElementById('valKfO0').textContent = (clip.kfO0 ?? 100) + '%';
    document.getElementById('inpKfO1').value = clip.kfO1 ?? 100;
    document.getElementById('valKfO1').textContent = (clip.kfO1 ?? 100) + '%';
    document.getElementById('inpSpeed').value = clip.speed ?? 1;
    document.getElementById('valSpeed').textContent = (clip.speed ?? 1).toFixed(1) + 'x';
    document.getElementById('inpVol').value = clip.volume ?? 100;
    document.getElementById('valVol').textContent = (clip.volume ?? 100) + '%';
    document.getElementById('inpMute').checked = !!clip.muted;
    document.getElementById('inpFadeIn').value = clip.fadeIn ?? 0;
    document.getElementById('valFadeIn').textContent = (clip.fadeIn ?? 0).toFixed(1) + 's';
    document.getElementById('inpFadeOut').value = clip.fadeOut ?? 0;
    document.getElementById('valFadeOut').textContent = (clip.fadeOut ?? 0).toFixed(1) + 's';
    document.getElementById('inpTransIn').value = clip.transIn || 'none';
    document.getElementById('inpTransOut').value = clip.transOut || 'none';
    document.getElementById('inpTransDur').value = clip.transDur ?? 0.6;
    document.getElementById('valTransDur').textContent = (clip.transDur ?? 0.6).toFixed(1) + 's';
  }
}

// =========================================================================
// PRO COLOR GRADING ENGINE (LUT, HSL, CURVES, WHEELS, GRAIN)
// =========================================================================
function buildCurveLUT(points) {
  const sorted = [...points].sort((a, b) => a.x - b.x);
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    let p0 = sorted[0], p1 = sorted[sorted.length - 1];
    for (let j = 0; j < sorted.length - 1; j++) {
      if (x >= sorted[j].x && x <= sorted[j + 1].x) { p0 = sorted[j]; p1 = sorted[j + 1]; break; }
    }
    const t = p1.x === p0.x ? 0 : (x - p0.x) / (p1.x - p0.x);
    const smooth = t * t * (3 - 2 * t);
    const y = p0.y + (p1.y - p0.y) * smooth;
    lut[i] = Math.round(Math.max(0, Math.min(1, y)) * 255);
  }
  return lut;
}

function hslToRgbUnit(h, s, l) {
  h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [r + m, g + m, b + m];
}

function applyProColorGrading(pc, w, h) {
  const hasBasic = pc.temp || pc.tint || pc.hue || pc.sat || pc.exposure || pc.bright || pc.contrast || pc.highlights || pc.shadows || pc.whites || pc.blacks || pc.gamma || pc.fade || pc.grain || pc.bw;
  const hasHsl = HSL_COLORS.some(c => pc.hsl[c.key].h || pc.hsl[c.key].s || pc.hsl[c.key].l);
  const hasCurves = ['master', 'r', 'g', 'b'].some(ch => pc.curves[ch].length > 2 || pc.curves[ch][0].y !== 0 || pc.curves[ch][1].y !== 1);
  const hasWheels = pc.wheels.sh.i > 0 || pc.wheels.mid.i > 0 || pc.wheels.hi.i > 0;
  if (!hasBasic && !hasHsl && !hasCurves && !hasWheels) return;

  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const mLut = buildCurveLUT(pc.curves.master);
  const rLut = buildCurveLUT(pc.curves.r);
  const gLut = buildCurveLUT(pc.curves.g);
  const bLut = buildCurveLUT(pc.curves.b);

  const expMul = Math.pow(2, pc.exposure / 60);
  const conMul = 1 + pc.contrast / 100;
  const brAdd = pc.bright * 1.4;
  const gammaPow = Math.pow(2, -pc.gamma / 100);
  const fadeLift = pc.fade * 0.65;
  const shCol = hslToRgbUnit(pc.wheels.sh.h, 0.8, 0.5);
  const midCol = hslToRgbUnit(pc.wheels.mid.h, 0.8, 0.5);
  const hiCol = hslToRgbUnit(pc.wheels.hi.h, 0.8, 0.5);
  const shI = pc.wheels.sh.i / 250;
  const midI = pc.wheels.mid.i / 250;
  const hiI = pc.wheels.hi.i / 250;
  const grainAmt = pc.grain * 0.8;

  for (let i = 0; i < d.length; i += 4) {
    let r = d[i], g = d[i + 1], b = d[i + 2];

    r = r * expMul + brAdd + pc.temp * 0.55 + pc.tint * 0.35;
    g = g * expMul + brAdd - pc.tint * 0.3;
    b = b * expMul + brAdd - pc.temp * 0.55 + pc.tint * 0.35;

    r = ((r - 128) * conMul) + 128;
    g = ((g - 128) * conMul) + 128;
    b = ((b - 128) * conMul) + 128;

    const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const shMask = Math.max(0, 1 - luma * 2);
    const hiMask = Math.max(0, (luma - 0.5) * 2);
    const toneShift = pc.shadows * shMask * 0.6 + pc.highlights * hiMask * 0.6 + pc.blacks * Math.pow(shMask, 2) * 0.7 + pc.whites * Math.pow(hiMask, 2) * 0.7;
    r += toneShift; g += toneShift; b += toneShift;

    if (pc.gamma) {
      r = 255 * Math.pow(Math.max(0, Math.min(1, r / 255)), gammaPow);
      g = 255 * Math.pow(Math.max(0, Math.min(1, g / 255)), gammaPow);
      b = 255 * Math.pow(Math.max(0, Math.min(1, b / 255)), gammaPow);
    }
    if (fadeLift) {
      r = fadeLift + r * (1 - fadeLift / 255);
      g = fadeLift + g * (1 - fadeLift / 255);
      b = fadeLift + b * (1 - fadeLift / 255);
    }

    if (pc.bw) {
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      r = g = b = gray;
    } else if (pc.sat) {
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      const sm = 1 + pc.sat / 100;
      r = gray + (r - gray) * sm;
      g = gray + (g - gray) * sm;
      b = gray + (b - gray) * sm;
    }

    if (hasWheels) {
      const midMask = Math.max(0, 1 - Math.abs(luma - 0.5) * 2);
      r += (shCol[0] - 0.5) * 255 * shMask * shI + (midCol[0] - 0.5) * 255 * midMask * midI + (hiCol[0] - 0.5) * 255 * hiMask * hiI;
      g += (shCol[1] - 0.5) * 255 * shMask * shI + (midCol[1] - 0.5) * 255 * midMask * midI + (hiCol[1] - 0.5) * 255 * hiMask * hiI;
      b += (shCol[2] - 0.5) * 255 * shMask * shI + (midCol[2] - 0.5) * 255 * midMask * midI + (hiCol[2] - 0.5) * 255 * hiMask * hiI;
    }

    r = mLut[rLut[Math.max(0, Math.min(255, r | 0))]];
    g = mLut[gLut[Math.max(0, Math.min(255, g | 0))]];
    b = mLut[bLut[Math.max(0, Math.min(255, b | 0))]];

    if (grainAmt > 0) {
      const n = (Math.random() - 0.5) * grainAmt;
      r += n; g += n; b += n;
    }

    d[i] = r; d[i + 1] = g; d[i + 2] = b;
  }
  ctx.putImageData(img, 0, 0);
}

function renderHslSwatches() {
  const bar = document.getElementById('hslSwatchBar');
  bar.innerHTML = HSL_COLORS.map(c => `
    <button data-hsl="${c.key}" title="${c.label}" class="h-6 rounded-full border-2 transition-transform ${activeHslColor === c.key ? 'border-white scale-110' : 'border-transparent opacity-80 hover:opacity-100'}" style="background:${c.hex}"></button>
  `).join('');
  bar.querySelectorAll('button').forEach(b => {
    b.onclick = () => {
      activeHslColor = b.dataset.hsl;
      document.getElementById('hslActiveLabel').textContent = HSL_COLORS.find(x => x.key === activeHslColor).label + ' Channel';
      renderHslSwatches();
      syncHslSliders();
    };
  });
}

function syncHslSliders() {
  const clip = state.clips.find(c => c.id === state.selectedClipId);
  if (!clip) return;
  const ch = ensureProColor(clip).hsl[activeHslColor];
  document.getElementById('inpHslH').value = ch.h; document.getElementById('valHslH').textContent = ch.h;
  document.getElementById('inpHslS').value = ch.s; document.getElementById('valHslS').textContent = ch.s;
  document.getElementById('inpHslL').value = ch.l; document.getElementById('valHslL').textContent = ch.l;
}

function drawCurveGraph() {
  const cc = document.getElementById('curveCanvas');
  if (!cc) return;
  const cx = cc.getContext('2d');
  const w = cc.width, h = cc.height;
  cx.clearRect(0, 0, w, h);
  cx.fillStyle = '#090d16';
  cx.fillRect(0, 0, w, h);
  cx.strokeStyle = 'rgba(148,163,184,0.16)';
  cx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    cx.beginPath(); cx.moveTo((w / 4) * i, 0); cx.lineTo((w / 4) * i, h); cx.stroke();
    cx.beginPath(); cx.moveTo(0, (h / 4) * i); cx.lineTo(w, (h / 4) * i); cx.stroke();
  }
  cx.strokeStyle = 'rgba(148,163,184,0.28)';
  cx.setLineDash([4, 4]);
  cx.beginPath(); cx.moveTo(0, h); cx.lineTo(w, 0); cx.stroke();
  cx.setLineDash([]);

  const clip = state.clips.find(c => c.id === state.selectedClipId);
  if (!clip) return;
  const pts = ensureProColor(clip).curves[activeCurveChannel];
  const lut = buildCurveLUT(pts);
  const colors = { master: '#ffffff', r: '#ef4444', g: '#22c55e', b: '#3b82f6' };
  cx.strokeStyle = colors[activeCurveChannel];
  cx.lineWidth = 2;
  cx.beginPath();
  for (let i = 0; i < 256; i++) {
    const px = (i / 255) * w;
    const py = h - (lut[i] / 255) * h;
    if (i === 0) cx.moveTo(px, py); else cx.lineTo(px, py);
  }
  cx.stroke();
  pts.forEach(p => {
    cx.fillStyle = colors[activeCurveChannel];
    cx.beginPath(); cx.arc(p.x * w, (1 - p.y) * h, 5, 0, Math.PI * 2); cx.fill();
    cx.strokeStyle = '#0b0d12'; cx.lineWidth = 1.5; cx.stroke();
  });
}

// Pro Color Grading UI bindings
document.querySelectorAll('.cg-tab-btn').forEach(btn => {
  btn.onclick = () => {
    const t = btn.dataset.cgTab;
    document.querySelectorAll('.cg-tab-btn').forEach(b => {
      b.className = b === btn
        ? 'cg-tab-btn py-1 rounded font-semibold bg-bgElevated text-accent'
        : 'cg-tab-btn py-1 rounded font-medium text-gray-400 hover:text-white';
    });
    document.getElementById('cgTabBasic').classList.toggle('hidden', t !== 'basic');
    document.getElementById('cgTabHsl').classList.toggle('hidden', t !== 'hsl');
    document.getElementById('cgTabCurves').classList.toggle('hidden', t !== 'curves');
    document.getElementById('cgTabWheels').classList.toggle('hidden', t !== 'wheels');
    if (t === 'curves') drawCurveGraph();
  };
});

function bindProRange(id, prop, valId, suffix = '') {
  document.getElementById(id).oninput = e => {
    const c = state.clips.find(x => x.id === state.selectedClipId);
    if (!c) return;
    const v = parseInt(e.target.value, 10);
    ensureProColor(c)[prop] = v;
    document.getElementById(valId).textContent = v + suffix;
    renderFrame(); scheduleAutoSave();
  };
}
bindProRange('inpTemp', 'temp', 'valTemp');
bindProRange('inpTint', 'tint', 'valTint');
bindProRange('inpHue', 'hue', 'valHue', '°');
bindProRange('inpSat', 'sat', 'valSat');
bindProRange('inpExposure', 'exposure', 'valExposure');
bindProRange('inpBright', 'bright', 'valBright');
bindProRange('inpContrast', 'contrast', 'valContrast');
bindProRange('inpHighlights', 'highlights', 'valHighlights');
bindProRange('inpShadows', 'shadows', 'valShadows');
bindProRange('inpWhites', 'whites', 'valWhites');
bindProRange('inpBlacks', 'blacks', 'valBlacks');
bindProRange('inpGamma', 'gamma', 'valGamma');
bindProRange('inpSharpen', 'sharpen', 'valSharpen');
bindProRange('inpFade', 'fade', 'valFade');
bindProRange('inpGrain', 'grain', 'valGrain', '%');

document.getElementById('btnToggleBW').onclick = () => {
  const c = state.clips.find(x => x.id === state.selectedClipId);
  if (!c) return;
  const pc = ensureProColor(c);
  pc.bw = !pc.bw;
  populateInspector(c); renderFrame(); scheduleAutoSave();
};
document.getElementById('btnResetBasic').onclick = () => {
  const c = state.clips.find(x => x.id === state.selectedClipId);
  if (!c) return;
  const pc = ensureProColor(c);
  Object.assign(pc, { temp: 0, tint: 0, hue: 0, sat: 0, exposure: 0, bright: 0, contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0, gamma: 0, sharpen: 0, fade: 0, grain: 0, bw: false });
  populateInspector(c); renderFrame(); scheduleAutoSave();
};

['H', 'S', 'L'].forEach(k => {
  document.getElementById('inpHsl' + k).oninput = e => {
    const c = state.clips.find(x => x.id === state.selectedClipId);
    if (!c) return;
    const v = parseInt(e.target.value, 10);
    ensureProColor(c).hsl[activeHslColor][k.toLowerCase()] = v;
    document.getElementById('valHsl' + k).textContent = v;
    renderFrame(); scheduleAutoSave();
  };
});
document.getElementById('btnResetHslChannel').onclick = () => {
  const c = state.clips.find(x => x.id === state.selectedClipId);
  if (!c) return;
  ensureProColor(c).hsl[activeHslColor] = { h: 0, s: 0, l: 0 };
  syncHslSliders(); renderFrame(); scheduleAutoSave();
};
document.getElementById('btnResetHslAll').onclick = () => {
  const c = state.clips.find(x => x.id === state.selectedClipId);
  if (!c) return;
  HSL_COLORS.forEach(col => { ensureProColor(c).hsl[col.key] = { h: 0, s: 0, l: 0 }; });
  syncHslSliders(); renderFrame(); scheduleAutoSave();
};

document.querySelectorAll('.curve-ch-btn').forEach(btn => {
  btn.onclick = () => {
    activeCurveChannel = btn.dataset.curveCh;
    drawCurveGraph();
  };
});
document.getElementById('btnResetCurve').onclick = () => {
  const c = state.clips.find(x => x.id === state.selectedClipId);
  if (!c) return;
  ensureProColor(c).curves[activeCurveChannel] = [{ x: 0, y: 0 }, { x: 1, y: 1 }];
  drawCurveGraph(); renderFrame(); scheduleAutoSave();
};
document.querySelectorAll('.curve-preset-btn').forEach(btn => {
  btn.onclick = () => {
    const c = state.clips.find(x => x.id === state.selectedClipId);
    if (!c) return;
    const map = {
      sCurve: [{ x: 0, y: 0 }, { x: 0.25, y: 0.18 }, { x: 0.75, y: 0.82 }, { x: 1, y: 1 }],
      fadeMatte: [{ x: 0, y: 0.14 }, { x: 0.5, y: 0.5 }, { x: 1, y: 0.94 }],
      highContrast: [{ x: 0, y: 0 }, { x: 0.2, y: 0.08 }, { x: 0.8, y: 0.92 }, { x: 1, y: 1 }],
      liftShadows: [{ x: 0, y: 0.1 }, { x: 0.3, y: 0.38 }, { x: 1, y: 1 }]
    };
    ensureProColor(c).curves[activeCurveChannel] = map[btn.dataset.curvePreset];
    drawCurveGraph(); renderFrame(); scheduleAutoSave();
  };
});

const curveCanvasEl = document.getElementById('curveCanvas');
curveCanvasEl.onmousedown = e => {
  const c = state.clips.find(x => x.id === state.selectedClipId);
  if (!c) return;
  const rect = curveCanvasEl.getBoundingClientRect();
  const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  const ny = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
  const pts = ensureProColor(c).curves[activeCurveChannel];
  let idx = pts.findIndex(p => Math.hypot(p.x - nx, p.y - ny) < 0.08);
  if (idx === -1) { pts.push({ x: nx, y: ny }); idx = pts.length - 1; }
  draggingCurvePtIdx = idx;
  drawCurveGraph(); renderFrame();
};
window.addEventListener('mousemove', e => {
  if (draggingCurvePtIdx === -1) return;
  const c = state.clips.find(x => x.id === state.selectedClipId);
  if (!c) return;
  const rect = curveCanvasEl.getBoundingClientRect();
  const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  const ny = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
  const pt = ensureProColor(c).curves[activeCurveChannel][draggingCurvePtIdx];
  pt.x = nx; pt.y = ny;
  drawCurveGraph(); renderFrame();
});
window.addEventListener('mouseup', () => { if (draggingCurvePtIdx !== -1) { draggingCurvePtIdx = -1; scheduleAutoSave(); } });
curveCanvasEl.ondblclick = e => {
  const c = state.clips.find(x => x.id === state.selectedClipId);
  if (!c) return;
  const rect = curveCanvasEl.getBoundingClientRect();
  const nx = (e.clientX - rect.left) / rect.width;
  const ny = 1 - (e.clientY - rect.top) / rect.height;
  const pts = ensureProColor(c).curves[activeCurveChannel];
  if (pts.length <= 2) return;
  const idx = pts.findIndex(p => Math.hypot(p.x - nx, p.y - ny) < 0.08);
  if (idx !== -1) { pts.splice(idx, 1); drawCurveGraph(); renderFrame(); scheduleAutoSave(); }
};

[['Sh', 'sh'], ['Mid', 'mid'], ['Hi', 'hi']].forEach(([cap, key]) => {
  document.getElementById(`inpWheel${cap}H`).oninput = e => {
    const c = state.clips.find(x => x.id === state.selectedClipId);
    if (!c) return;
    ensureProColor(c).wheels[key].h = parseInt(e.target.value, 10);
    renderFrame(); scheduleAutoSave();
  };
  document.getElementById(`inpWheel${cap}I`).oninput = e => {
    const c = state.clips.find(x => x.id === state.selectedClipId);
    if (!c) return;
    const v = parseInt(e.target.value, 10);
    ensureProColor(c).wheels[key].i = v;
    document.getElementById(`valWheel${cap}`).textContent = v + '%';
    renderFrame(); scheduleAutoSave();
  };
});

document.getElementById('btnSaveColorPresetFromCG').onclick = () => document.getElementById('btnSaveColorPreset').click();

document.getElementById('btnResetColor').onclick = () => {
  const c = state.clips.find(x => x.id === state.selectedClipId);
  if (!c) return;
  c.brightness = 100; c.contrast = 100; c.saturation = 100; c.temp = 0; c.vignette = 0; c.mask = 'none';
  c.proColor = createDefaultProColor();
  populateInspector(c); renderFrame(); scheduleAutoSave();
  showToast('All color grading reset');
};

window.applyTextPreset = function(id) {
  const clip = state.clips.find(c => c.id === state.selectedClipId);
  if (!clip || clip.type !== 'text') return showToast('Select a text clip first');
  const p = state.customTextPresets.find(x => x.id === id);
  if (!p) return;
  pushUndoSnapshot();
  clip.fontSize = p.fontSize; clip.color = p.color; clip.bgEnabled = p.bgEnabled; clip.bgColor = p.bgColor; clip.anim = p.anim;
  populateInspector(clip);
  renderFrame();
  scheduleAutoSave();
  showToast(`Applied ${p.name}`);
};

function renderTransitionsLibrary() {
  document.getElementById('transitionsGrid').innerHTML = TRANSITION_LIBRARY.map(t => `
    <div class="p-2.5 rounded-xl bg-bgBase border border-borderSubtle flex items-center justify-between gap-2">
      <div>
        <div class="text-xs font-semibold text-gray-200">${t.name}</div>
        <div class="text-[10px] text-gray-500">${t.desc}</div>
      </div>
      <div class="flex gap-1">
        <button onclick="applyLibTransition('${t.id}','in')" class="px-2 py-1 rounded bg-bgElevated hover:bg-amber-400 hover:text-black text-[10px] font-semibold text-amber-300 border border-amber-400/40">In</button>
        <button onclick="applyLibTransition('${t.id}','out')" class="px-2 py-1 rounded bg-bgElevated hover:bg-amber-400 hover:text-black text-[10px] font-semibold text-amber-300 border border-amber-400/40">Out</button>
      </div>
    </div>
  `).join('');
}

window.applyLibTransition = function(transId, edge) {
  const clip = state.clips.find(c => c.id === state.selectedClipId);
  if (!clip || clip.type === 'text' || clip.type === 'audio') return showToast('Select a video/B-Roll clip first');
  pushUndoSnapshot();
  clip.transDur = parseFloat(document.getElementById('inpLibTransDur').value) || 0.6;
  if (edge === 'in') clip.transIn = transId;
  else clip.transOut = transId;
  populateInspector(clip);
  renderTimeline();
  renderFrame();
  scheduleAutoSave();
  showToast(`Applied ${transId} (${edge.toUpperCase()})`);
};

// =========================================================================
// DIRECT .WEBM EXPORT
// =========================================================================
function exportVideo() {
  const btn = document.getElementById('btnExport');
  const txt = document.getElementById('exportBtnText');
  if (btn.dataset.exporting === '1') return;
  btn.dataset.exporting = '1';
  txt.textContent = 'Recording...';

  const stream = canvas.captureStream(30);
  const chunks = [];
  let recorder;
  try {
    recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9' });
  } catch {
    recorder = new MediaRecorder(stream);
  }
  recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
  recorder.onstop = () => {
    const blob = new Blob(chunks, { type: 'video/webm' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `cutlite-export-${Date.now()}.webm`;
    a.click();
    btn.dataset.exporting = '0';
    txt.textContent = 'Export .webm';
    showToast('Export complete! Saved as .webm');
  };

  state.currentTime = 0;
  recorder.start();
  const total = getTotalDuration();
  const startPerf = performance.now();
  function step(now) {
    state.currentTime = (now - startPerf) / 1000;
    renderFrame();
    if (state.currentTime < total) requestAnimationFrame(step);
    else recorder.stop();
  }
  requestAnimationFrame(step);
}

// =========================================================================
// EVENT LISTENERS
// =========================================================================
document.querySelectorAll('.left-tab-btn').forEach(btn => {
  btn.onclick = () => {
    const t = btn.dataset.leftTab;
    document.querySelectorAll('.left-tab-btn').forEach(b => {
      b.className = b === btn
        ? 'left-tab-btn py-2.5 font-semibold text-accent border-b-2 border-accent flex items-center justify-center'
        : 'left-tab-btn py-2.5 font-medium text-gray-400 hover:text-white border-b-2 border-transparent flex items-center justify-center';
    });
    ['Media', 'Broll', 'Text', 'Stickers', 'Transitions', 'Presets'].forEach(name => {
      document.getElementById('leftTab' + name).classList.toggle('hidden', name.toLowerCase() !== t);
    });
  };
});

document.querySelectorAll('.insp-tab-btn').forEach(btn => {
  btn.onclick = () => switchInspectorTab(btn.dataset.inspTab);
});

document.getElementById('btnRatio169').onclick = () => setCanvasRatio('16:9');
document.getElementById('btnRatio916').onclick = () => setCanvasRatio('9:16');
document.getElementById('btnLoadDemo').onclick = loadDemoFacecam;
document.getElementById('btnAddText').onclick = () => addTextOverlay('default');
document.getElementById('btnPlayPause').onclick = togglePlay;
document.getElementById('btnJumpStart').onclick = () => { state.currentTime = 0; renderFrame(); };
document.getElementById('btnSplit').onclick = splitSelectedClip;
document.getElementById('btnDeleteClip').onclick = deleteSelectedClip;
document.getElementById('btnUndo').onclick = undo;
document.getElementById('btnRedo').onclick = redo;
document.getElementById('btnExport').onclick = exportVideo;

document.getElementById('fileInput').onchange = e => handleFiles(e.target.files);
document.getElementById('audioOnlyInput').onchange = e => handleFiles(e.target.files);
document.getElementById('srtFileInput').onchange = e => {
  const f = e.target.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = () => parseSRT(r.result);
  r.readAsText(f);
};

document.querySelectorAll('.broll-btn').forEach(b => b.onclick = () => addBrollClip(b.dataset.broll));
document.querySelectorAll('.text-preset-btn').forEach(b => b.onclick = () => addTextOverlay(b.dataset.textPreset));
document.querySelectorAll('.sticker-btn').forEach(b => b.onclick = () => addStickerOverlay(b.dataset.sticker));

document.getElementById('inpLibTransDur').oninput = e => {
  document.getElementById('valLibTransDur').textContent = parseFloat(e.target.value).toFixed(1) + 's';
};

document.getElementById('inpTimelineZoom').oninput = e => {
  state.zoom = parseInt(e.target.value, 10);
  renderTimeline();
  renderFrame();
};

document.getElementById('timeRuler').onclick = e => {
  const rect = e.currentTarget.getBoundingClientRect();
  const x = e.clientX - rect.left - 80;
  state.currentTime = Math.max(0, x / state.zoom);
  renderFrame();
};

function bindClipRange(id, prop, valId, suffix = '', isFloat = false) {
  document.getElementById(id).oninput = e => {
    const clip = state.clips.find(c => c.id === state.selectedClipId);
    if (!clip) return;
    const v = isFloat ? parseFloat(e.target.value) : parseInt(e.target.value, 10);
    clip[prop] = v;
    if (valId) document.getElementById(valId).textContent = (isFloat ? v.toFixed(1) : v) + suffix;
    renderFrame();
    scheduleAutoSave();
  };
}

bindClipRange('inpVignette', 'vignette', 'valVignette', '%');
bindClipRange('inpMaskSize', 'maskSize', 'valMaskSize', '%');
bindClipRange('inpKfS0', 'kfS0', 'valKfS0', 'x', true);
bindClipRange('inpKfS1', 'kfS1', 'valKfS1', 'x', true);
bindClipRange('inpKfX0', 'kfX0', 'valKfX0', '%');
bindClipRange('inpKfX1', 'kfX1', 'valKfX1', '%');
bindClipRange('inpKfO0', 'kfO0', 'valKfO0', '%');
bindClipRange('inpKfO1', 'kfO1', 'valKfO1', '%');
bindClipRange('inpSpeed', 'speed', 'valSpeed', 'x', true);
bindClipRange('inpVol', 'volume', 'valVol', '%');
bindClipRange('inpFadeIn', 'fadeIn', 'valFadeIn', 's', true);
bindClipRange('inpFadeOut', 'fadeOut', 'valFadeOut', 's', true);
bindClipRange('inpTransDur', 'transDur', 'valTransDur', 's', true);
bindClipRange('inpTextX', 'posX', 'valTextX', '%');
bindClipRange('inpTextY', 'posY', 'valTextY', '%');

document.getElementById('inpKfEnabled').onchange = e => {
  const c = state.clips.find(x => x.id === state.selectedClipId);
  if (c) { c.kfEnabled = e.target.checked; renderFrame(); scheduleAutoSave(); }
};
document.getElementById('inpMute').onchange = e => {
  const c = state.clips.find(x => x.id === state.selectedClipId);
  if (c) { c.muted = e.target.checked; scheduleAutoSave(); }
};
document.getElementById('inpTransIn').onchange = e => {
  const c = state.clips.find(x => x.id === state.selectedClipId);
  if (c) { c.transIn = e.target.value; renderFrame(); scheduleAutoSave(); }
};
document.getElementById('inpTransOut').onchange = e => {
  const c = state.clips.find(x => x.id === state.selectedClipId);
  if (c) { c.transOut = e.target.value; renderFrame(); scheduleAutoSave(); }
};

document.querySelectorAll('.mask-btn').forEach(b => {
  b.onclick = () => {
    const c = state.clips.find(x => x.id === state.selectedClipId);
    if (!c) return;
    c.mask = b.dataset.mask;
    renderFrame();
    scheduleAutoSave();
  };
});

document.querySelectorAll('.kf-preset-btn').forEach(b => {
  b.onclick = () => {
    const c = state.clips.find(x => x.id === state.selectedClipId);
    if (!c) return;
    c.kfEnabled = true;
    if (b.dataset.kfPreset === 'zoomIn') { c.kfS0 = 1.0; c.kfS1 = 1.25; c.kfX0 = 0; c.kfX1 = 0; }
    if (b.dataset.kfPreset === 'zoomOut') { c.kfS0 = 1.25; c.kfS1 = 1.0; c.kfX0 = 0; c.kfX1 = 0; }
    if (b.dataset.kfPreset === 'panRight') { c.kfS0 = 1.15; c.kfS1 = 1.15; c.kfX0 = -12; c.kfX1 = 12; }
    populateInspector(c);
    renderFrame();
    scheduleAutoSave();
  };
});

document.getElementById('inpTextContent').oninput = e => {
  const c = state.clips.find(x => x.id === state.selectedClipId);
  if (c) { c.text = e.target.value; renderTimeline(); renderFrame(); scheduleAutoSave(); }
};
document.getElementById('inpTextSize').oninput = e => {
  const c = state.clips.find(x => x.id === state.selectedClipId);
  if (c) { c.fontSize = parseInt(e.target.value, 10) || 36; renderFrame(); scheduleAutoSave(); }
};
document.getElementById('inpTextColor').oninput = e => {
  const c = state.clips.find(x => x.id === state.selectedClipId);
  if (c) { c.color = e.target.value; renderFrame(); scheduleAutoSave(); }
};
document.getElementById('inpTextBg').onchange = e => {
  const c = state.clips.find(x => x.id === state.selectedClipId);
  if (c) { c.bgEnabled = e.target.checked; renderFrame(); scheduleAutoSave(); }
};
document.getElementById('inpTextBgColor').oninput = e => {
  const c = state.clips.find(x => x.id === state.selectedClipId);
  if (c) { c.bgColor = e.target.value; renderFrame(); scheduleAutoSave(); }
};
document.getElementById('inpTextAnim').onchange = e => {
  const c = state.clips.find(x => x.id === state.selectedClipId);
  if (c) { c.anim = e.target.value; renderFrame(); scheduleAutoSave(); }
};

document.getElementById('btnSaveColorPreset').onclick = () => {
  const c = state.clips.find(x => x.id === state.selectedClipId);
  if (!c || c.type === 'text' || c.type === 'audio') return showToast('Select a video clip first');
  state.customColorPresets.push({ id: uid(), name: `Custom Look ${state.customColorPresets.length + 1}`, builtin: false, brightness: c.brightness, contrast: c.contrast, saturation: c.saturation, temp: c.temp, vignette: c.vignette });
  localStorage.setItem(COLOR_PRESETS_KEY, JSON.stringify(state.customColorPresets));
  renderPresets();
  showToast('Color preset saved!');
};
document.getElementById('btnSaveTextPreset').onclick = () => {
  const c = state.clips.find(x => x.id === state.selectedClipId);
  if (!c || c.type !== 'text') return showToast('Select a text clip first');
  state.customTextPresets.push({ id: uid(), name: `Text Style ${state.customTextPresets.length + 1}`, fontSize: c.fontSize, color: c.color, bgEnabled: c.bgEnabled, bgColor: c.bgColor, anim: c.anim });
  localStorage.setItem(TEXT_PRESETS_KEY, JSON.stringify(state.customTextPresets));
  renderPresets();
  showToast('Text preset saved!');
};

document.getElementById('btnSaveProject').onclick = () => {
  const blob = new Blob([JSON.stringify({ ratio: state.ratio, clips: state.clips }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `project-${Date.now()}.cutlite.json`;
  a.click();
  showToast('Project saved as .cutlite.json');
};
document.getElementById('openProjectInput').onchange = e => {
  const f = e.target.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const data = JSON.parse(r.result);
      if (data.ratio) setCanvasRatio(data.ratio);
      if (Array.isArray(data.clips)) state.clips = data.clips;
      renderTimeline(); renderFrame(); scheduleAutoSave();
      showToast('Project loaded!');
    } catch { showToast('Invalid project file'); }
  };
  r.readAsText(f);
};
document.getElementById('btnNewProject').onclick = () => {
  pushUndoSnapshot();
  state.clips = [];
  state.selectedClipId = null;
  state.currentTime = 0;
  localStorage.removeItem(AUTOSAVE_KEY);
  populateInspector(null);
  renderTimeline();
  renderFrame();
  showToast('New project started');
};

window.addEventListener('keydown', e => {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
  if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') { e.preventDefault(); splitSelectedClip(); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
  if (e.key === 'Delete' || e.key === 'Backspace') deleteSelectedClip();
});

window.onload = () => {
  setCanvasRatio('16:9');
  loadPresets();
  renderTransitionsLibrary();
  renderHslSwatches();
  loadAutoSavedProject();
  renderTimeline();
  renderFrame();
};
