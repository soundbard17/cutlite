// ============================================================================
// CutLite Studio v4 - Complete Engine (Fixed: Full Duration, Video Preview, Auto-Save)
// ============================================================================

const AUTOSAVE_KEY = 'cutlite_studio_autosave_v4';
const PROJECTS_KEY = 'cutlite_studio_projects_v1';
const COLOR_PRESETS_KEY = 'cutlite_studio_color_presets_v4';
const TEXT_PRESETS_KEY = 'cutlite_studio_text_presets_v4';

const canvas = document.getElementById('previewCanvas');
const ctx = canvas.getContext('2d');

const state = {
  currentProjectId: null,
  currentProjectName: 'Untitled Project',
  projects: [],
  ratio: '16:9',
  clips: [],
  mediaMap: {}, // mediaId -> { url, el, name, type, duration }
  selectedClipId: null,
  currentTime: 0,
  isPlaying: false,
  zoom: 80, // pixels per second
  lastFrameTime: 0,
  undoStack: [],
  redoStack: [],
  autoSaveTimer: null,
  activeHslChannel: 'red',
  activeCurveChannel: 'master',
  colorPresets: [],
  textPresets: []
};

const BUILTIN_COLOR_PRESETS = [
  { name: 'Cinematic Dark', brightness: 92, contrast: 118, saturation: 85, temp: -12 },
  { name: 'Warm Facecam', brightness: 105, contrast: 108, saturation: 112, temp: 18 },
  { name: 'Crisp YouTube', brightness: 106, contrast: 115, saturation: 115, temp: 4 },
  { name: 'Moody Teal & Orange', brightness: 95, contrast: 122, saturation: 105, temp: -8 },
  { name: 'Vintage Film', brightness: 98, contrast: 95, saturation: 78, temp: 22 },
  { name: 'B&W Dramatic', brightness: 100, contrast: 135, saturation: 0, temp: 0 },
  { name: 'Vibrant Shorts', brightness: 108, contrast: 118, saturation: 135, temp: 6 }
];

const TRANSITION_LIBRARY = [
  { id: 'fade', name: 'Cross Fade' },
  { id: 'slideLeft', name: 'Slide Left' },
  { id: 'slideRight', name: 'Slide Right' },
  { id: 'zoomIn', name: 'Zoom In' },
  { id: 'zoomOut', name: 'Zoom Out' },
  { id: 'dipBlack', name: 'Dip to Black' },
  { id: 'dipWhite', name: 'Dip to White' },
  { id: 'flash', name: 'Flash' }
];

// ============================================================================
// UTILITIES
// ============================================================================
function uid(prefix = 'id') {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

function formatTime(sec) {
  const s = Math.max(0, sec || 0);
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`;
}

function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('opacity-0');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add('opacity-0'), 2400);
}

function getTotalDuration() {
  if (!state.clips.length) return 10;
  return Math.max(10, ...state.clips.map(c => c.start + c.duration));
}

function getSelectedClip() {
  return state.clips.find(c => c.id === state.selectedClipId) || null;
}

function setCanvasRatio(ratio) {
  state.ratio = ratio;
  const b16 = document.getElementById('btnRatio169');
  const b9 = document.getElementById('btnRatio916');
  if (ratio === '16:9') {
    canvas.width = 1280;
    canvas.height = 720;
    if (b16) { b16.className = 'px-2.5 py-1 rounded-md font-semibold bg-bgElevated text-accent transition-all'; }
    if (b9) { b9.className = 'px-2.5 py-1 rounded-md font-semibold text-gray-400 hover:text-white transition-all'; }
  } else {
    canvas.width = 720;
    canvas.height = 1280;
    if (b9) { b9.className = 'px-2.5 py-1 rounded-md font-semibold bg-bgElevated text-accent transition-all'; }
    if (b16) { b16.className = 'px-2.5 py-1 rounded-md font-semibold text-gray-400 hover:text-white transition-all'; }
  }
  renderFrame();
}

// ============================================================================
// CLIP FACTORIES
// ============================================================================
function createVideoClip(mediaId, name, type, start, duration, brollType = null) {
  return {
    id: uid('clip'),
    mediaId,
    name,
    type, // 'video' | 'demo' | 'image'
    brollType,
    start,
    duration,
    sourceOffset: 0,
    speed: 1,
    volume: 100,
    muted: false,
    fadeIn: 0,
    fadeOut: 0,
    brightness: 100,
    contrast: 100,
    saturation: 100,
    temp: 0,
    tint: 0,
    hue: 0,
    exposure: 0,
    highlights: 0,
    shadows: 0,
    whites: 0,
    blacks: 0,
    gamma: 0,
    sharpen: 0,
    fade: 0,
    vignette: 0,
    grain: 0,
    mask: 'none',
    maskSize: 80,
    kfEnabled: false,
    kfS0: 1, kfX0: 0, kfO0: 100,
    kfS1: 1.15, kfX1: 0, kfO1: 100,
    transIn: 'none',
    transOut: 'none',
    transDur: 0.6
  };
}

function createAudioClip(mediaId, name, start, duration) {
  return {
    id: uid('aud'),
    mediaId,
    name,
    type: 'audio',
    start,
    duration,
    sourceOffset: 0,
    speed: 1,
    volume: 100,
    muted: false,
    fadeIn: 0,
    fadeOut: 0
  };
}

function createTextClip(text, start = state.currentTime, duration = 4, opts = {}) {
  return {
    id: uid('txt'),
    type: 'text',
    name: text.slice(0, 18),
    text,
    start,
    duration,
    fontSize: opts.fontSize || 48,
    color: opts.color || '#ffffff',
    hasBg: opts.hasBg !== undefined ? opts.hasBg : true,
    bgColor: opts.bgColor || '#000000',
    anim: opts.anim || 'fade',
    x: opts.x || 50,
    y: opts.y || 80
  };
}

// ============================================================================
// UNDO / REDO & AUTO-SAVE
// ============================================================================
function pushUndoSnapshot() {
  state.undoStack.push(JSON.stringify(state.clips));
  if (state.undoStack.length > 40) state.undoStack.shift();
  state.redoStack = [];
  updateUndoButtons();
}

function updateUndoButtons() {
  const u = document.getElementById('btnUndo');
  const r = document.getElementById('btnRedo');
  if (u) u.disabled = state.undoStack.length === 0;
  if (r) r.disabled = state.redoStack.length === 0;
}

function undo() {
  if (!state.undoStack.length) return;
  state.redoStack.push(JSON.stringify(state.clips));
  state.clips = JSON.parse(state.undoStack.pop());
  updateUndoButtons();
  renderTimeline();
  renderFrame();
  scheduleAutoSave();
  showToast('Undo');
}

function redo() {
  if (!state.redoStack.length) return;
  state.undoStack.push(JSON.stringify(state.clips));
  state.clips = JSON.parse(state.redoStack.pop());
  updateUndoButtons();
  renderTimeline();
  renderFrame();
  scheduleAutoSave();
  showToast('Redo');
}

function saveAutoSaveNow() {
  try {
    const savedAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const payload = { ratio: state.ratio, clips: state.clips, savedAt };
    localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(payload));

    if (state.currentProjectId) {
      const idx = state.projects.findIndex(p => p.id === state.currentProjectId);
      const projObj = {
        id: state.currentProjectId,
        name: state.currentProjectName,
        ratio: state.ratio,
        clips: state.clips,
        updatedAt: savedAt
      };
      if (idx >= 0) state.projects[idx] = projObj;
      else state.projects.unshift(projObj);
      localStorage.setItem(PROJECTS_KEY, JSON.stringify(state.projects));
    }

    const badge = document.getElementById('autoSaveBadge');
    if (badge) {
      badge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span> Saved • ${savedAt}`;
    }
  } catch (e) {
    console.warn('Auto-save failed:', e);
  }
}

function scheduleAutoSave() {
  clearTimeout(state.autoSaveTimer);
  state.autoSaveTimer = setTimeout(saveAutoSaveNow, 400);
}

function loadAutoSavedProject() {
  try {
    const rawProjs = localStorage.getItem(PROJECTS_KEY);
    if (rawProjs) state.projects = JSON.parse(rawProjs) || [];
    renderHomeProjects();

    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (data && Array.isArray(data.clips) && data.clips.length > 0 && state.projects.length === 0) {
      state.projects.push({
        id: uid('proj'),
        name: 'Recovered Project',
        ratio: data.ratio || '16:9',
        clips: data.clips,
        updatedAt: data.savedAt || 'Just now'
      });
      localStorage.setItem(PROJECTS_KEY, JSON.stringify(state.projects));
      renderHomeProjects();
    }
  } catch (e) {
    console.warn('Restore failed:', e);
  }
}

function showHomeScreen(show) {
  const el = document.getElementById('homeScreen');
  if (!el) return;
  el.classList.toggle('hidden', !show);
  if (show) {
    togglePlay(false);
    renderHomeProjects();
  }
}

function renderHomeProjects() {
  const grid = document.getElementById('homeProjectsGrid');
  const countEl = document.getElementById('homeProjectCount');
  if (!grid) return;
  if (countEl) countEl.textContent = `${state.projects.length} project${state.projects.length === 1 ? '' : 's'}`;

  if (!state.projects.length) {
    grid.innerHTML = `
      <div class="col-span-full rounded-2xl border border-dashed border-gray-700 bg-bgPanel/60 p-10 text-center">
        <p class="text-sm text-gray-300 font-medium mb-1">No projects yet</p>
        <p class="text-xs text-gray-500">Click <strong class="text-accent">+ Create Project</strong> above to start editing.</p>
      </div>`;
    return;
  }

  grid.innerHTML = state.projects.map(p => `
    <div onclick="openProjectById('${p.id}')" class="group rounded-2xl bg-bgPanel hover:bg-bgElevated border border-borderSubtle hover:border-accent/60 p-4 cursor-pointer transition-all flex flex-col justify-between gap-4">
      <div>
        <div class="h-28 rounded-xl bg-gradient-to-br from-slate-900 to-cyan-950/60 border border-borderSubtle mb-3 flex items-center justify-center relative">
          <span class="text-xs font-mono font-bold text-accent/80">${p.ratio || '16:9'}</span>
          <span class="absolute bottom-2 right-2 text-[10px] bg-black/60 text-gray-300 px-2 py-0.5 rounded-full">${(p.clips || []).length} clips</span>
        </div>
        <div class="font-bold text-sm text-white truncate">${p.name || 'Untitled Project'}</div>
        <div class="text-[11px] text-gray-500 mt-0.5">Saved • ${p.updatedAt || 'Recently'}</div>
      </div>
      <div class="flex justify-end">
        <button onclick="deleteProjectById(event, '${p.id}')" class="text-[11px] text-gray-500 hover:text-red-400 px-2 py-1 rounded hover:bg-red-500/10 transition-colors">Delete</button>
      </div>
    </div>
  `).join('');
}

window.createNewProjectFromHome = function() {
  const num = state.projects.length + 1;
  const proj = {
    id: uid('proj'),
    name: `Project ${num}`,
    ratio: '16:9',
    clips: [],
    updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  };
  state.projects.unshift(proj);
  localStorage.setItem(PROJECTS_KEY, JSON.stringify(state.projects));
  openProjectById(proj.id);
};

window.openProjectById = function(id) {
  const proj = state.projects.find(p => p.id === id);
  if (!proj) return;
  state.currentProjectId = proj.id;
  state.currentProjectName = proj.name;
  state.clips = JSON.parse(JSON.stringify(proj.clips || []));
  state.selectedClipId = null;
  state.currentTime = 0;
  setCanvasRatio(proj.ratio || '16:9');
  const needsRelink = state.clips.some(c => (c.type === 'video' || c.type === 'audio' || c.type === 'image') && !state.mediaMap[c.mediaId]);
  document.getElementById('relinkNotice')?.classList.toggle('hidden', !needsRelink);
  renderTimeline();
  renderFrame();
  showHomeScreen(false);
  showToast(`Opened ${proj.name}`);
};

window.deleteProjectById = function(e, id) {
  e.stopPropagation();
  state.projects = state.projects.filter(p => p.id !== id);
  localStorage.setItem(PROJECTS_KEY, JSON.stringify(state.projects));
  renderHomeProjects();
  showToast('Project deleted');
};
        renderMediaLibrary();

        // Automatically relink if an auto-saved clip with the same filename exists
        const orphan = state.clips.find(c => c.type === 'video' && c.name === file.name && !state.mediaMap[c.mediaId]);
        if (orphan) {
          state.clips.forEach(c => {
            if (c.type === 'video' && c.name === file.name && !state.mediaMap[c.mediaId]) {
              c.mediaId = mediaId;
            }
          });
          document.getElementById('relinkNotice')?.classList.add('hidden');
          renderTimeline();
          renderFrame();
          saveAutoSaveNow();
          showToast(`Relinked ${file.name}!`);
          return;
        }

        pushUndoSnapshot();
        const clip = createVideoClip(mediaId, file.name, 'video', state.currentTime, fullDur);
        state.clips.push(clip);
        selectClip(clip.id);
        renderTimeline();
        renderFrame();
        saveAutoSaveNow();
        showToast(`Imported ${file.name} (${formatTime(fullDur)})`);
      };
    } else if (file.type.startsWith('audio/')) {
      const aud = document.createElement('audio');
      aud.src = url;
      aud.preload = 'auto';
      aud.onloadedmetadata = () => {
        const fullDur = Number.isFinite(aud.duration) && aud.duration > 0 ? aud.duration : 5;
        state.mediaMap[mediaId] = { url, el: aud, name: file.name, type: 'audio', duration: fullDur };
        renderMediaLibrary();

        const orphan = state.clips.find(c => c.type === 'audio' && c.name === file.name && !state.mediaMap[c.mediaId]);
        if (orphan) {
          state.clips.forEach(c => {
            if (c.type === 'audio' && c.name === file.name && !state.mediaMap[c.mediaId]) {
              c.mediaId = mediaId;
            }
          });
          document.getElementById('relinkNotice')?.classList.add('hidden');
          renderTimeline();
          saveAutoSaveNow();
          showToast(`Relinked audio ${file.name}!`);
          return;
        }

        pushUndoSnapshot();
        const clip = createAudioClip(mediaId, file.name, state.currentTime, fullDur);
        state.clips.push(clip);
        selectClip(clip.id);
        renderTimeline();
        saveAutoSaveNow();
        showToast(`Imported audio ${file.name}`);
      };
    } else if (file.type.startsWith('image/') && !audioOnly) {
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
        saveAutoSaveNow();
        showToast(`Imported image ${file.name}`);
      };
    }
  });
}

function renderMediaLibrary() {
  const vList = document.getElementById('mediaLibraryList');
  const aList = document.getElementById('audioLibraryList');
  const items = Object.entries(state.mediaMap);

  if (vList) {
    const vItems = items.filter(([, m]) => m.type === 'video' || m.type === 'image');
    vList.innerHTML = vItems.length
      ? vItems.map(([id, m]) => `
          <div class="flex items-center justify-between p-2 rounded-lg bg-bgBase border border-borderSubtle text-[11px]">
            <span class="truncate pr-2 text-gray-200">${m.name}</span>
            <button onclick="addMediaAgain('${id}')" class="text-accent font-bold px-1.5 hover:underline">+ Add</button>
          </div>`).join('')
      : '<p class="text-[11px] text-gray-500 italic py-2">No media imported yet. Click Demo above or import a local file.</p>';
  }

  if (aList) {
    const aItems = items.filter(([, m]) => m.type === 'audio');
    aList.innerHTML = aItems.map(([id, m]) => `
      <div class="flex items-center justify-between p-2 rounded-lg bg-bgBase border border-borderSubtle text-[11px]">
        <span class="truncate pr-2 text-emerald-200">${m.name}</span>
        <button onclick="addMediaAgain('${id}')" class="text-emerald-400 font-bold px-1.5 hover:underline">+ Add</button>
      </div>`).join('');
  }
}

window.addMediaAgain = function(mediaId) {
  const m = state.mediaMap[mediaId];
  if (!m) return;
  pushUndoSnapshot();
  const clip = m.type === 'audio'
    ? createAudioClip(mediaId, m.name, state.currentTime, m.duration)
    : createVideoClip(mediaId, m.name, m.type, state.currentTime, m.duration);
  state.clips.push(clip);
  selectClip(clip.id);
  renderTimeline();
  renderFrame();
  saveAutoSaveNow();
};

// ============================================================================
// PROCEDURAL DEMO FACECAM & B-ROLL RENDERERS
// ============================================================================
function drawDemoFacecam(w, h, t) {
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(1, '#1e293b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle ambient glow
  const glow = ctx.createRadialGradient(w * 0.5, h * 0.4, 20, w * 0.5, h * 0.4, w * 0.5);
  glow.addColorStop(0, 'rgba(0, 229, 255, 0.22)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // Animated silhouette representing speaker
  const bob = Math.sin(t * 2.5) * 6;
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.42 + bob, Math.min(w, h) * 0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(w / 2, h * 0.78 + bob * 0.5, Math.min(w, h) * 0.28, Math.min(w, h) * 0.24, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = `700 ${Math.round(h * 0.04)}px Inter, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('DEMO FACECAM CLIP', w / 2, h * 0.14);
}

function drawBrollClip(type, w, h, t) {
  if (type === 'grid') {
    ctx.fillStyle = '#060a12';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(0,229,255,0.22)';
    ctx.lineWidth = 1.5;
    const step = 48;
    const off = (t * 28) % step;
    for (let x = off; x < w; x += step) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = off; y < h; y += step) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
  } else if (type === 'bokeh') {
    ctx.fillStyle = '#140f0a';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 16; i++) {
      const bx = ((Math.sin(t * 0.5 + i * 2.1) + 1) / 2) * w;
      const by = ((Math.cos(t * 0.4 + i * 1.7) + 1) / 2) * h;
      const r = 30 + (i % 4) * 18;
      ctx.fillStyle = i % 2 ? 'rgba(251,191,36,0.18)' : 'rgba(249,115,22,0.14)';
      ctx.beginPath(); ctx.arc(bx, by, r, 0, Math.PI * 2); ctx.fill();
    }
  } else if (type === 'glitch') {
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(236,72,153,0.45)' : 'rgba(0,229,255,0.35)';
      const y = (Math.sin(t * 18 + i) * 0.5 + 0.5) * h;
      ctx.fillRect(0, y, w, 6 + (i % 5) * 4);
    }
  } else if (type === 'aura') {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, `hsl(${(t * 25) % 360}, 65%, 18%)`);
    g.addColorStop(1, `hsl(${(t * 25 + 120) % 360}, 65%, 14%)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  } else if (type === 'spotlight') {
    const g = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, Math.max(w, h) * 0.55);
    g.addColorStop(0, '#475569');
    g.addColorStop(1, '#09090b');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  } else if (type === 'countdown') {
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, w, h);
    const num = Math.max(1, 3 - Math.floor(t % 3));
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 8;
    ctx.beginPath(); ctx.arc(w / 2, h / 2, Math.min(w, h) * 0.25, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${Math.round(Math.min(w, h) * 0.22)}px Inter, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(num), w / 2, h / 2);
    ctx.textBaseline = 'alphabetic';
  }
}

// ============================================================================
// MAIN CANVAS RENDERER (FIXED: VIDEO DRAW & SYNC)
// ============================================================================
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
    let filterStr = `brightness(${videoClip.brightness ?? 100}%) contrast(${videoClip.contrast ?? 100}%) saturate(${videoClip.saturation ?? 100}%)`;
    if ((videoClip.temp || 0) > 0) filterStr += ` sepia(${videoClip.temp}%)`;
    else if ((videoClip.temp || 0) < 0) filterStr += ` hue-rotate(${videoClip.temp * 0.6}deg)`;
    if (videoClip.hue) filterStr += ` hue-rotate(${videoClip.hue}deg)`;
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
      const p = Math.max(0, Math.min(1, elapsed / Math.max(0.01, videoClip.duration)));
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
      if (m.type === 'video') {
        m.el.playbackRate = videoClip.speed || 1;
        m.el.muted = !!videoClip.muted;
        m.el.volume = Math.max(0, Math.min(1, (videoClip.volume ?? 100) / 100));
        if (Math.abs(m.el.currentTime - localTime) > 0.25) {
          m.el.currentTime = localTime;
        }
        if (m.el.readyState >= 2) {
          ctx.drawImage(m.el, 0, 0, w, h);
        }
      } else if (m.type === 'image') {
        ctx.drawImage(m.el, 0, 0, w, h);
      }
    }
    ctx.restore();

    // Vignette overlay
    if ((videoClip.vignette || 0) > 0) {
      const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.72);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, `rgba(0,0,0,${videoClip.vignette / 100})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    }
  }

  // Draw Text Overlays
  state.clips
    .filter(c => c.type === 'text' && t >= c.start && t < c.start + c.duration)
    .forEach(tc => {
      const elapsed = t - tc.start;
      const rem = tc.duration - elapsed;
      let displayStr = tc.text || '';
      let alpha = 1;
      let offsetY = 0;
      let scale = 1;

      if (tc.anim === 'fade') {
        if (elapsed < 0.35) alpha = elapsed / 0.35;
        if (rem < 0.35) alpha = Math.min(alpha, rem / 0.35);
      } else if (tc.anim === 'slide' && elapsed < 0.35) {
        offsetY = (1 - elapsed / 0.35) * 35;
      } else if (tc.anim === 'pop' && elapsed < 0.25) {
        scale = 0.6 + 0.4 * (elapsed / 0.25);
      } else if (tc.anim === 'typewriter') {
        const chars = Math.max(1, Math.floor((elapsed / Math.min(1.8, tc.duration)) * displayStr.length));
        displayStr = displayStr.slice(0, chars);
      }

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      const x = (tc.x / 100) * w;
      const y = (tc.y / 100) * h + offsetY;
      ctx.translate(x, y);
      ctx.scale(scale, scale);

      const fs = Math.round((tc.fontSize || 48) * (w / 1280));
      ctx.font = `700 ${fs}px Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (tc.hasBg) {
        const padX = fs * 0.45;
        const padY = fs * 0.28;
        const tw = ctx.measureText(displayStr).width;
        ctx.fillStyle = tc.bgColor || '#000000';
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha * 0.8));
        ctx.beginPath();
        ctx.roundRect(-tw / 2 - padX, -fs / 2 - padY, tw + padX * 2, fs + padY * 2, 10);
        ctx.fill();
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      }

      ctx.fillStyle = tc.color || '#ffffff';
      ctx.fillText(displayStr, 0, 0);
      ctx.restore();
    });

  // Update playhead & timestamps
  const playhead = document.getElementById('playhead');
  if (playhead) playhead.style.left = `${80 + state.currentTime * state.zoom}px`;
  const curEl = document.getElementById('txtCurrentTime');
  const totEl = document.getElementById('txtTotalDuration');
  if (curEl) curEl.textContent = formatTime(state.currentTime);
  if (totEl) totEl.textContent = formatTime(getTotalDuration());
}

// ============================================================================
// PLAYBACK LOOP
// ============================================================================
function syncMediaPlayback() {
  const t = state.currentTime;
  Object.values(state.mediaMap).forEach(m => {
    if (m.type === 'video' || m.type === 'audio') {
      const active = state.clips.find(c => c.mediaId === getMediaIdByEl(m.el) && t >= c.start && t < c.start + c.duration);
      if (state.isPlaying && active) {
        const elapsed = t - active.start;
        let vol = (active.volume ?? 100) / 100;
        if (active.fadeIn > 0 && elapsed < active.fadeIn) vol *= elapsed / active.fadeIn;
        if (active.fadeOut > 0 && active.duration - elapsed < active.fadeOut) vol *= (active.duration - elapsed) / active.fadeOut;
        m.el.volume = Math.max(0, Math.min(1, vol));
        m.el.muted = !!active.muted;
        m.el.playbackRate = active.speed || 1;
        if (m.el.paused) m.el.play().catch(() => {});
      } else {
        if (!m.el.paused) m.el.pause();
      }
    }
  });
}

function getMediaIdByEl(el) {
  return Object.keys(state.mediaMap).find(id => state.mediaMap[id].el === el);
}

function tick(now) {
  if (!state.isPlaying) return;
  const dt = (now - state.lastFrameTime) / 1000;
  state.lastFrameTime = now;
  state.currentTime += dt;
  const total = getTotalDuration();
  if (state.currentTime >= total) {
    state.currentTime = 0;
    togglePlay(false);
    return;
  }
  syncMediaPlayback();
  renderFrame();
  requestAnimationFrame(tick);
}

function togglePlay(force) {
  state.isPlaying = typeof force === 'boolean' ? force : !state.isPlaying;
  document.getElementById('iconPlay')?.classList.toggle('hidden', state.isPlaying);
  document.getElementById('iconPause')?.classList.toggle('hidden', !state.isPlaying);
  if (state.isPlaying) {
    state.lastFrameTime = performance.now();
    syncMediaPlayback();
    requestAnimationFrame(tick);
  } else {
    syncMediaPlayback();
  }
}

// ============================================================================
// TIMELINE RENDERING
// ============================================================================
function renderTimeline() {
  const total = getTotalDuration();
  const inner = document.getElementById('timelineInner');
  if (inner) inner.style.width = `${Math.max(1200, 160 + total * state.zoom)}px`;

  // Time Ruler
  const ruler = document.getElementById('timeRuler');
  if (ruler) {
    let html = '';
    const step = state.zoom < 50 ? 2 : 1;
    for (let s = 0; s <= Math.ceil(total); s += step) {
      html += `<div class="absolute top-0 bottom-0 border-l border-gray-700/70 pl-1 text-[9px] text-gray-500 font-mono" style="left:${80 + s * state.zoom}px">${s}s</div>`;
    }
    ruler.innerHTML = html;
  }

  const tracks = {
    text: document.getElementById('trackText'),
    video: document.getElementById('trackVideo'),
    audio: document.getElementById('trackAudio')
  };
  Object.values(tracks).forEach(el => { if (el) el.innerHTML = ''; });

  state.clips.forEach(c => {
    const trackEl = c.type === 'text' ? tracks.text : (c.type === 'audio' ? tracks.audio : tracks.video);
    if (!trackEl) return;

    const div = document.createElement('div');
    const isSel = c.id === state.selectedClipId;
    const bg = c.type === 'text'
      ? 'bg-purple-500/25 border-purple-400/50 text-purple-100'
      : c.type === 'audio'
        ? 'bg-emerald-500/25 border-emerald-400/50 text-emerald-100'
        : 'bg-cyan-500/25 border-cyan-400/50 text-cyan-100';

    div.className = `absolute top-1.5 bottom-1.5 rounded-md border px-2 flex items-center text-[10px] font-medium cursor-pointer overflow-hidden ${bg} ${isSel ? 'clip-selected' : ''}`;
    div.style.left = `${c.start * state.zoom}px`;
    div.style.width = `${Math.max(24, c.duration * state.zoom)}px`;
    div.innerHTML = `<span class="truncate">${c.name}</span>${c.speed && c.speed !== 1 ? `<span class="ml-1 text-[9px] opacity-75">${c.speed}x</span>` : ''}`;
    div.onclick = (e) => {
      e.stopPropagation();
      selectClip(c.id);
    };
    trackEl.appendChild(div);
  });

  renderFrame();
}

function selectClip(id) {
  state.selectedClipId = id;
  renderTimeline();
  syncInspector();
}

function syncInspector() {
  const c = getSelectedClip();
  const empty = document.getElementById('inspEmptyState');
  if (empty) empty.classList.toggle('hidden', !!c);
  if (!c) return;

  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  const setTxt = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };

  if (c.type === 'text') {
    setVal('inpTextContent', c.text || '');
    setVal('inpTextSize', c.fontSize || 48);
    setVal('inpTextColor', c.color || '#ffffff');
    const bgCb = document.getElementById('inpTextBg'); if (bgCb) bgCb.checked = !!c.hasBg;
    setVal('inpTextBgColor', c.bgColor || '#000000');
    setVal('inpTextAnim', c.anim || 'fade');
    setVal('inpTextX', c.x || 50); setTxt('valTextX', `${c.x || 50}%`);
    setVal('inpTextY', c.y || 80); setTxt('valTextY', `${c.y || 80}%`);
  } else {
    setVal('inpSpeed', c.speed || 1); setTxt('valSpeed', `${(c.speed || 1).toFixed(1)}x`);
    setVal('inpVol', c.volume ?? 100); setTxt('valVol', `${c.volume ?? 100}%`);
    setVal('inpFadeIn', c.fadeIn || 0); setTxt('valFadeIn', `${(c.fadeIn || 0).toFixed(1)}s`);
    setVal('inpFadeOut', c.fadeOut || 0); setTxt('valFadeOut', `${(c.fadeOut || 0).toFixed(1)}s`);
    const muteCb = document.getElementById('inpMute'); if (muteCb) muteCb.checked = !!c.muted;
    setVal('inpTransIn', c.transIn || 'none');
    setVal('inpTransOut', c.transOut || 'none');
    setVal('inpTransDur', c.transDur || 0.6); setTxt('valTransDur', `${(c.transDur || 0.6).toFixed(1)}s`);
  }
}

// ============================================================================
// PRESETS, TRANSITIONS & HSL HELPERS
// ============================================================================
function loadPresets() {
  try {
    state.colorPresets = JSON.parse(localStorage.getItem(COLOR_PRESETS_KEY) || '[]');
    state.textPresets = JSON.parse(localStorage.getItem(TEXT_PRESETS_KEY) || '[]');
  } catch (e) {}
  renderPresets();
}

function renderPresets() {
  const cList = document.getElementById('colorPresetsList');
  if (cList) {
    const all = [...BUILTIN_COLOR_PRESETS, ...state.colorPresets];
    cList.innerHTML = all.map((p, idx) => `
      <button onclick="applyColorPreset(${idx})" class="w-full p-2 rounded-lg bg-bgBase hover:bg-bgElevated border border-borderSubtle text-left text-[11px] font-medium text-gray-200 flex justify-between items-center">
        <span>${p.name}</span>
        <span class="text-[9px] text-accent">Apply</span>
      </button>`).join('');
  }
}

window.applyColorPreset = function(idx) {
  const c = getSelectedClip();
  if (!c || c.type === 'text' || c.type === 'audio') return showToast('Select a video/B-Roll clip first');
  const all = [...BUILTIN_COLOR_PRESETS, ...state.colorPresets];
  const p = all[idx];
  if (!p) return;
  pushUndoSnapshot();
  c.brightness = p.brightness;
  c.contrast = p.contrast;
  c.saturation = p.saturation;
  c.temp = p.temp;
  renderFrame();
  saveAutoSaveNow();
  showToast(`Applied ${p.name}`);
};

function renderTransitionsLibrary() {
  const grid = document.getElementById('transitionsGrid');
  if (!grid) return;
  grid.innerHTML = TRANSITION_LIBRARY.map(t => `
    <div class="p-2 rounded-lg bg-bgBase border border-borderSubtle flex items-center justify-between text-[11px]">
      <span class="text-gray-200 font-medium">${t.name}</span>
      <div class="flex gap-1">
        <button onclick="applyTransition('${t.id}', 'in')" class="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] hover:bg-amber-500/35">In</button>
        <button onclick="applyTransition('${t.id}', 'out')" class="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 text-[10px] hover:bg-cyan-500/35">Out</button>
      </div>
    </div>`).join('');
}

window.applyTransition = function(id, dir) {
  const c = getSelectedClip();
  if (!c || c.type === 'text' || c.type === 'audio') return showToast('Select a video/B-Roll clip first');
  pushUndoSnapshot();
  const dur = parseFloat(document.getElementById('inpLibTransDur')?.value || '0.6');
  c.transDur = dur;
  if (dir === 'in') c.transIn = id;
  else c.transOut = id;
  renderFrame();
  saveAutoSaveNow();
  showToast(`Applied ${id} (${dir.toUpperCase()})`);
};

function renderHslSwatches() {
  const bar = document.getElementById('hslSwatchBar');
  if (!bar) return;
  const colors = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#a855f7', '#ec4899'];
  bar.innerHTML = colors.map(col => `<button class="h-5 rounded-full border border-white/20" style="background:${col}"></button>`).join('');
}

// ============================================================================
// UI EVENT BINDINGS
// ============================================================================
function bindEvents() {
  // Left Panel Tabs
  document.querySelectorAll('.left-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.leftTab;
      document.querySelectorAll('.left-tab-btn').forEach(b => {
        b.classList.remove('text-accent', 'border-accent');
        b.classList.add('text-gray-400', 'border-transparent');
      });
      btn.classList.add('text-accent', 'border-accent');
      btn.classList.remove('text-gray-400', 'border-transparent');
      ['Media', 'Broll', 'Text', 'Stickers', 'Transitions', 'Presets'].forEach(name => {
        const el = document.getElementById(`leftTab${name}`);
        if (el) el.classList.toggle('hidden', name.toLowerCase() !== tab);
      });
    });
  });

  // Inspector Tabs
  document.querySelectorAll('.insp-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.inspTab;
      document.querySelectorAll('.insp-tab-btn').forEach(b => {
        b.classList.remove('text-accent', 'border-accent');
        b.classList.add('text-gray-400', 'border-transparent');
      });
      btn.classList.add('text-accent', 'border-accent');
      btn.classList.remove('text-gray-400', 'border-transparent');
      ['Color', 'Motion', 'Fx', 'Text'].forEach(name => {
        const el = document.getElementById(`inspTab${name}`);
        if (el) el.classList.toggle('hidden', name.toLowerCase() !== tab);
      });
    });
  });

  // Color Grading Sub-Tabs
  document.querySelectorAll('.cg-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.cgTab;
      document.querySelectorAll('.cg-tab-btn').forEach(b => {
        b.classList.remove('bg-bgElevated', 'text-accent');
        b.classList.add('text-gray-400');
      });
      btn.classList.add('bg-bgElevated', 'text-accent');
      btn.classList.remove('text-gray-400');
      ['Basic', 'Hsl', 'Curves', 'Wheels'].forEach(name => {
        const el = document.getElementById(`cgTab${name}`);
        if (el) el.classList.toggle('hidden', name.toLowerCase() !== tab);
      });
    });
  });

  // Imports
  document.getElementById('fileInput')?.addEventListener('change', e => handleFiles(e.target.files, false));
  document.getElementById('audioOnlyInput')?.addEventListener('change', e => handleFiles(e.target.files, true));

  // Demo Clip
  document.getElementById('btnLoadDemo')?.addEventListener('click', () => {
    pushUndoSnapshot();
    const clip = createVideoClip(null, 'Demo Facecam Clip', 'demo', state.currentTime, 8);
    state.clips.push(clip);
    selectClip(clip.id);
    renderTimeline();
    saveAutoSaveNow();
    showToast('Loaded Demo Facecam Clip');
  });

  // B-Roll Buttons
  document.querySelectorAll('.broll-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const brollType = btn.dataset.broll;
      pushUndoSnapshot();
      const clip = createVideoClip(null, `B-Roll: ${brollType}`, 'demo', state.currentTime, 4, brollType);
      state.clips.push(clip);
      selectClip(clip.id);
      renderTimeline();
      saveAutoSaveNow();
      showToast(`Added B-Roll (${brollType})`);
    });
  });

  // Text & Stickers
  document.getElementById('btnAddText')?.addEventListener('click', () => {
    pushUndoSnapshot();
    const tc = createTextClip('Your Caption Here', state.currentTime, 4);
    state.clips.push(tc);
    selectClip(tc.id);
    saveAutoSaveNow();
  });

  document.querySelectorAll('.sticker-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      pushUndoSnapshot();
      const tc = createTextClip(btn.dataset.sticker, state.currentTime, 3, { hasBg: false, fontSize: 64, anim: 'pop', y: 25 });
      state.clips.push(tc);
      selectClip(tc.id);
      saveAutoSaveNow();
    });
  });

  // Header & Playback Buttons
  document.getElementById('btnCreateProjectHome')?.addEventListener('click', () => window.createNewProjectFromHome());
  document.getElementById('btnGoHome')?.addEventListener('click', () => {
    saveAutoSaveNow();
    showHomeScreen(true);
  });
  document.getElementById('btnRatio169')?.addEventListener('click', () => { setCanvasRatio('16:9'); saveAutoSaveNow(); });
  document.getElementById('btnRatio916')?.addEventListener('click', () => { setCanvasRatio('9:16'); saveAutoSaveNow(); });
  document.getElementById('btnUndo')?.addEventListener('click', undo);
  document.getElementById('btnRedo')?.addEventListener('click', redo);
  document.getElementById('btnPlayPause')?.addEventListener('click', () => togglePlay());
  document.getElementById('btnJumpStart')?.addEventListener('click', () => { state.currentTime = 0; renderFrame(); });

  document.getElementById('btnNewProject')?.addEventListener('click', () => {
    pushUndoSnapshot();
    state.clips = [];
    state.selectedClipId = null;
    state.currentTime = 0;
    localStorage.removeItem(AUTOSAVE_KEY);
    renderTimeline();
    showToast('Started new project');
  });

  document.getElementById('btnSaveProject')?.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ ratio: state.ratio, clips: state.clips }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'project.cutlite.json';
    a.click();
    showToast('Saved project.cutlite.json');
  });

  document.getElementById('openProjectInput')?.addEventListener('change', e => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        state.clips = data.clips || [];
        if (data.ratio) setCanvasRatio(data.ratio);
        renderTimeline();
        saveAutoSaveNow();
        showToast('Project loaded!');
      } catch (err) {
        showToast('Invalid project file');
      }
    };
    reader.readAsText(f);
  });

  // Timeline Scrubbing & Zoom
  document.getElementById('timeRuler')?.addEventListener('click', e => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left - 80;
    state.currentTime = Math.max(0, x / state.zoom);
    syncMediaPlayback();
    renderFrame();
  });

  document.getElementById('inpTimelineZoom')?.addEventListener('input', e => {
    state.zoom = parseInt(e.target.value, 10) || 80;
    renderTimeline();
  });

  // Split & Delete
  document.getElementById('btnSplit')?.addEventListener('click', () => {
    const c = getSelectedClip();
    if (!c) return showToast('Select a clip to split');
    if (state.currentTime <= c.start || state.currentTime >= c.start + c.duration) return showToast('Move playhead inside the clip');
    pushUndoSnapshot();
    const cutPoint = state.currentTime - c.start;
    const right = JSON.parse(JSON.stringify(c));
    right.id = uid('clip');
    right.start = state.currentTime;
    right.duration = c.duration - cutPoint;
    if (right.type !== 'text') right.sourceOffset = (c.sourceOffset || 0) + cutPoint * (c.speed || 1);
    c.duration = cutPoint;
    state.clips.push(right);
    selectClip(right.id);
    saveAutoSaveNow();
    showToast('Clip split');
  });

  document.getElementById('btnDeleteClip')?.addEventListener('click', () => {
    if (!state.selectedClipId) return;
    pushUndoSnapshot();
    state.clips = state.clips.filter(c => c.id !== state.selectedClipId);
    state.selectedClipId = null;
    renderTimeline();
    saveAutoSaveNow();
    showToast('Clip deleted');
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', e => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
    if (e.ctrlKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
    if (e.ctrlKey && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    if (e.ctrlKey && e.key.toLowerCase() === 'b') { e.preventDefault(); document.getElementById('btnSplit')?.click(); }
    if (e.key === 'Delete') { document.getElementById('btnDeleteClip')?.click(); }
  });

  // Inspector Basic Controls
  document.getElementById('inpSpeed')?.addEventListener('input', e => {
    const c = getSelectedClip(); if (!c) return;
    c.speed = parseFloat(e.target.value);
    document.getElementById('valSpeed').textContent = `${c.speed.toFixed(1)}x`;
    renderTimeline(); scheduleAutoSave();
  });
  document.getElementById('inpVol')?.addEventListener('input', e => {
    const c = getSelectedClip(); if (!c) return;
    c.volume = parseInt(e.target.value, 10);
    document.getElementById('valVol').textContent = `${c.volume}%`;
    scheduleAutoSave();
  });
  document.getElementById('inpTextContent')?.addEventListener('input', e => {
    const c = getSelectedClip(); if (!c || c.type !== 'text') return;
    c.text = e.target.value; c.name = c.text.slice(0, 18);
    renderTimeline(); scheduleAutoSave();
  });
}

// ============================================================================
// INIT & IMMEDIATE SAVE ON RELOAD
// ============================================================================
window.addEventListener('beforeunload', () => {
  saveAutoSaveNow();
});

window.onload = () => {
  setCanvasRatio('16:9');
  bindEvents();
  loadPresets();
  renderTransitionsLibrary();
  renderHslSwatches();
  loadAutoSavedProject();
  renderTimeline();
  renderFrame();
};
