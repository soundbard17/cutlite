// ============================================================================
// CutLite Studio v5 - Complete Fixed Engine + Free Local AI Prompt Editor
// ============================================================================
​const AUTOSAVE_KEY = 'cutlite_studio_autosave_v4';
const PROJECTS_KEY = 'cutlite_studio_projects_v1';
const COLOR_PRESETS_KEY = 'cutlite_studio_color_presets_v4';
​const canvas = document.getElementById('previewCanvas');
const ctx = canvas.getContext('2d');
​const state = {
currentProjectId: null,
currentProjectName: 'Untitled Project',
projects: [],
ratio: '16:9',
clips: [],
mediaMap: {},
selectedClipId: null,
currentTime: 0,
isPlaying: false,
zoom: 80,
lastFrameTime: 0,
undoStack: [],
redoStack: [],
autoSaveTimer: null,
colorPresets: []
};
​const BUILTIN_COLOR_PRESETS = [
{ name: 'Cinematic Dark', brightness: 92, contrast: 118, saturation: 85, temp: -12 },
{ name: 'Warm Facecam', brightness: 105, contrast: 108, saturation: 112, temp: 18 },
{ name: 'Crisp YouTube', brightness: 106, contrast: 115, saturation: 115, temp: 4 },
{ name: 'Moody Teal & Orange', brightness: 95, contrast: 122, saturation: 105, temp: -8 },
{ name: 'Vintage Film', brightness: 98, contrast: 95, saturation: 78, temp: 22 },
{ name: 'B&W Dramatic', brightness: 100, contrast: 135, saturation: 0, temp: 0 },
{ name: 'Vibrant Shorts', brightness: 108, contrast: 118, saturation: 135, temp: 6 }
];
​const TRANSITION_LIBRARY = [
{ id: 'fade', name: 'Cross Fade' },
{ id: 'slideLeft', name: 'Slide Left' },
{ id: 'slideRight', name: 'Slide Right' },
{ id: 'zoomIn', name: 'Zoom In' },
{ id: 'zoomOut', name: 'Zoom Out' }
];
​// ============================================================================
// UTILITIES
// ============================================================================
function uid(prefix = 'id') {
return ${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)};
}
​function formatTime(sec) {
const s = Math.max(0, sec || 0);
const mins = Math.floor(s / 60);
const rem = s % 60;
return ${String(mins).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')};
}
​function showToast(msg) {
const el = document.getElementById('toast');
if (!el) return;
el.textContent = msg;
el.classList.remove('opacity-0');
clearTimeout(el._t);
el._t = setTimeout(() => el.classList.add('opacity-0'), 2400);
}
​function getTotalDuration() {
if (!state.clips.length) return 10;
return Math.max(10, ...state.clips.map(c => c.start + c.duration));
}
​function getSelectedClip() {
return state.clips.find(c => c.id === state.selectedClipId) || null;
}
​function setCanvasRatio(ratio) {
state.ratio = ratio;
const b16 = document.getElementById('btnRatio169');
const b9 = document.getElementById('btnRatio916');
if (ratio === '16:9') {
canvas.width = 1280;
canvas.height = 720;
if (b16) b16.className = 'px-2.5 py-1 rounded-md font-semibold bg-bgElevated text-accent transition-all';
if (b9) b9.className = 'px-2.5 py-1 rounded-md font-semibold text-gray-400 hover:text-white transition-all';
} else {
canvas.width = 720;
canvas.height = 1280;
if (b9) b9.className = 'px-2.5 py-1 rounded-md font-semibold bg-bgElevated text-accent transition-all';
if (b16) b16.className = 'px-2.5 py-1 rounded-md font-semibold text-gray-400 hover:text-white transition-all';
}
renderFrame();
}
​// ============================================================================
// CLIP FACTORIES
// ============================================================================
function createVideoClip(mediaId, name, type, start, duration, brollType = null) {
return {
id: uid('clip'),
mediaId,
name,
type,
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
hue: 0,
vignette: 0,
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
​function createAudioClip(mediaId, name, start, duration) {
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
​function createTextClip(text, start = state.currentTime, duration = 4, opts = {}) {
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
​// ============================================================================
// UNDO / REDO & AUTO-SAVE
// ============================================================================
function pushUndoSnapshot() {
state.undoStack.push(JSON.stringify(state.clips));
if (state.undoStack.length > 40) state.undoStack.shift();
state.redoStack = [];
updateUndoButtons();
}
​function updateUndoButtons() {
const u = document.getElementById('btnUndo');
const r = document.getElementById('btnRedo');
if (u) u.disabled = state.undoStack.length === 0;
if (r) r.disabled = state.redoStack.length === 0;
}
​function undo() {
if (!state.undoStack.length) return;
state.redoStack.push(JSON.stringify(state.clips));
state.clips = JSON.parse(state.undoStack.pop());
updateUndoButtons();
renderTimeline();
syncInspector();
renderFrame();
scheduleAutoSave();
showToast('Undo');
}
​function redo() {
if (!state.redoStack.length) return;
state.undoStack.push(JSON.stringify(state.clips));
state.clips = JSON.parse(state.redoStack.pop());
updateUndoButtons();
renderTimeline();
syncInspector();
renderFrame();
scheduleAutoSave();
showToast('Redo');
}
​function saveAutoSaveNow() {
try {
const savedAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const payload = { ratio: state.ratio, clips: state.clips, savedAt };
localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(payload));
​if (state.currentProjectId) {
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
​const badge = document.getElementById('autoSaveBadge');
if (badge) {
badge.innerHTML = <span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span> Saved • ${savedAt};
}
} catch (e) {
console.warn('Auto-save failed:', e);
}
}
​function scheduleAutoSave() {
clearTimeout(state.autoSaveTimer);
state.autoSaveTimer = setTimeout(saveAutoSaveNow, 300);
}
​// ============================================================================
// HOMEPAGE / PROJECTS DASHBOARD
// ============================================================================
function loadAutoSavedProject() {
try {
const rawProjs = localStorage.getItem(PROJECTS_KEY);
if (rawProjs) state.projects = JSON.parse(rawProjs) || [];
renderHomeProjects();
} catch (e) {
console.warn('Restore failed:', e);
}
}
​function showHomeScreen(show) {
const el = document.getElementById('homeScreen');
if (!el) return;
el.classList.toggle('hidden', !show);
if (show) {
togglePlay(false);
renderHomeProjects();
}
}
​function renderHomeProjects() {
const grid = document.getElementById('homeProjectsGrid');
const countEl = document.getElementById('homeProjectCount');
if (!grid) return;
if (countEl) countEl.textContent = ${state.projects.length} project${state.projects.length === 1 ? '' : 's'};
​if (!state.projects.length) {
grid.innerHTML =  <div class="col-span-full rounded-2xl border border-dashed border-gray-700 bg-bgPanel/60 p-10 text-center"> <p class="text-sm text-gray-300 font-medium mb-1">No projects yet</p> <p class="text-xs text-gray-500">Click <strong class="text-accent">+ Create Project</strong> above to start editing.</p> </div>;
return;
}
​grid.innerHTML = state.projects.map(p => <div onclick="openProjectById('${p.id}')" class="group rounded-2xl bg-bgPanel hover:bg-bgElevated border border-borderSubtle hover:border-accent/60 p-4 cursor-pointer transition-all flex flex-col justify-between gap-4"> <div> <div class="h-28 rounded-xl bg-gradient-to-br from-slate-900 to-cyan-950/60 border border-borderSubtle mb-3 flex items-center justify-center relative"> <span class="text-xs font-mono font-bold text-accent/80">${p.ratio || '16:9'}</span> <span class="absolute bottom-2 right-2 text-[10px] bg-black/60 text-gray-300 px-2 py-0.5 rounded-full">${(p.clips || []).length} clips</span> </div> <div class="font-bold text-sm text-white truncate">${p.name || 'Untitled Project'}</div> <div class="text-[11px] text-gray-500 mt-0.5">Saved • ${p.updatedAt || 'Recently'}</div> </div> <div class="flex justify-end"> <button onclick="deleteProjectById(event, '${p.id}')" class="text-[11px] text-gray-500 hover:text-red-400 px-2 py-1 rounded hover:bg-red-500/10 transition-colors">Delete</button> </div> </div>).join('');
}
​// ... existing code ...
window.createNewProjectFromHome = function() {
  try {
    const num = (state.projects ? state.projects.length : 0) + 1;
    const proj = {
      id: uid('proj'),
      name: `Project ${num}`,
      ratio: '16:9',
      clips: [],
      updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };
    if (!Array.isArray(state.projects)) state.projects = [];
    state.projects.unshift(proj);
    try {
      localStorage.setItem(PROJECTS_KEY, JSON.stringify(state.projects));
    } catch (storageErr) {
      console.warn('localStorage save skipped:', storageErr);
    }
    window.openProjectById(proj.id);
  } catch (err) {
    console.error('Create Project Error:', err);
    showToast('Error: ' + err.message);
  }
};
// ... existing code ...
const num = state.projects.length + 1;
const proj = {
id: uid('proj'),
name: Project ${num},
ratio: '16:9',
clips: [],
updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
};
state.projects.unshift(proj);
localStorage.setItem(PROJECTS_KEY, JSON.stringify(state.projects));
openProjectById(proj.id);
};
​window.openProjectById = function(id) {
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
syncInspector();
renderFrame();
showHomeScreen(false);
showToast(Opened ${proj.name});
};
​window.deleteProjectById = function(e, id) {
e.stopPropagation();
state.projects = state.projects.filter(p => p.id !== id);
localStorage.setItem(PROJECTS_KEY, JSON.stringify(state.projects));
renderHomeProjects();
showToast('Project deleted');
};
​// ============================================================================
// MEDIA IMPORT (FIXED: FULL FUNCTION DEFINITION)
// ============================================================================
function handleFiles(fileList, audioOnly = false) {
const files = Array.from(fileList || []);
files.forEach(file => {
const url = URL.createObjectURL(file);
const mediaId = uid('med');
​if (file.type.startsWith('video/') && !audioOnly) {
const vid = document.createElement('video');
vid.src = url;
vid.preload = 'auto';
vid.playsInline = true;
vid.onloadedmetadata = () => {
const fullDur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 5;
state.mediaMap[mediaId] = { url, el: vid, name: file.name, type: 'video', duration: fullDur };
renderMediaLibrary();
​const orphan = state.clips.find(c => c.type === 'video' && c.name === file.name && !state.mediaMap[c.mediaId]);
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
showToast(Relinked ${file.name}!);
return;
}
​pushUndoSnapshot();
const clip = createVideoClip(mediaId, file.name, 'video', state.currentTime, fullDur);
state.clips.push(clip);
selectClip(clip.id);
renderTimeline();
renderFrame();
saveAutoSaveNow();
showToast(Imported ${file.name} (${formatTime(fullDur)}));
};
} else if (file.type.startsWith('audio/')) {
const aud = document.createElement('audio');
aud.src = url;
aud.preload = 'auto';
aud.onloadedmetadata = () => {
const fullDur = Number.isFinite(aud.duration) && aud.duration > 0 ? aud.duration : 5;
state.mediaMap[mediaId] = { url, el: aud, name: file.name, type: 'audio', duration: fullDur };
renderMediaLibrary();
​const orphan = state.clips.find(c => c.type === 'audio' && c.name === file.name && !state.mediaMap[c.mediaId]);
if (orphan) {
state.clips.forEach(c => {
if (c.type === 'audio' && c.name === file.name && !state.mediaMap[c.mediaId]) {
c.mediaId = mediaId;
}
});
document.getElementById('relinkNotice')?.classList.add('hidden');
renderTimeline();
saveAutoSaveNow();
showToast(Relinked audio ${file.name}!);
return;
}
​pushUndoSnapshot();
const clip = createAudioClip(mediaId, file.name, state.currentTime, fullDur);
state.clips.push(clip);
selectClip(clip.id);
renderTimeline();
saveAutoSaveNow();
showToast(Imported audio ${file.name});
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
showToast(Imported image ${file.name});
};
}
});
}
​function renderMediaLibrary() {
const vList = document.getElementById('mediaLibraryList');
const aList = document.getElementById('audioLibraryList');
const items = Object.entries(state.mediaMap);
​if (vList) {
const vItems = items.filter(([, m]) => m.type === 'video' || m.type === 'image');
vList.innerHTML = vItems.length
? vItems.map(([id, m]) =>  <div class="flex items-center justify-between p-2 rounded-lg bg-bgBase border border-borderSubtle text-[11px]"> <span class="truncate pr-2 text-gray-200">${m.name}</span> <button onclick="addMediaAgain('${id}')" class="text-accent font-bold px-1.5 hover:underline">+ Add</button> </div>).join('')
: '<p class="text-[11px] text-gray-500 italic py-2">No media imported yet. Click Demo above or import a local file.</p>';
}
​if (aList) {
const aItems = items.filter(([, m]) => m.type === 'audio');
aList.innerHTML = aItems.map(([id, m]) =>  <div class="flex items-center justify-between p-2 rounded-lg bg-bgBase border border-borderSubtle text-[11px]"> <span class="truncate pr-2 text-emerald-200">${m.name}</span> <button onclick="addMediaAgain('${id}')" class="text-emerald-400 font-bold px-1.5 hover:underline">+ Add</button> </div>).join('');
}
}
​window.addMediaAgain = function(mediaId) {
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
​// ============================================================================
// FREE LOCAL AI PROMPT COMMAND ENGINE
// ============================================================================
function runAiPrompt(rawPrompt) {
const prompt = (rawPrompt || '').trim();
if (!prompt) return;
const lower = prompt.toLowerCase();
const sel = getSelectedClip();
​// 1. Add Text via AI prompt (e.g., "text lagao Subscribe Now", "add text Hello")
const textMatch = prompt.match(/(?:text\slagao|add\stext|write|likho)\s+(.+)/i);
if (textMatch && textMatch[1]) {
pushUndoSnapshot();
const tc = createTextClip(textMatch[1].trim(), state.currentTime, 4, { anim: 'pop', hasBg: true });
state.clips.push(tc);
selectClip(tc.id);
saveAutoSaveNow();
showToast(AI: Added text "${tc.text}");
return;
}
​// 2. B-Roll via AI
if (lower.includes('broll') || lower.includes('b-roll')) {
const type = lower.includes('glitch') ? 'glitch'
: lower.includes('bokeh') ? 'bokeh'
: lower.includes('aura') ? 'aura'
: lower.includes('spotlight') ? 'spotlight'
: lower.includes('countdown') ? 'countdown'
: 'grid';
pushUndoSnapshot();
const clip = createVideoClip(null, B-Roll: ${type}, 'demo', state.currentTime, 4, type);
state.clips.push(clip);
selectClip(clip.id);
saveAutoSaveNow();
showToast(AI: Added ${type} B-Roll);
return;
}
​// Need a selected video/B-Roll clip for edits below
const target = (sel && sel.type !== 'text' && sel.type !== 'audio')
? sel
: state.clips.find(c => c.type === 'video' || c.type === 'demo' || c.type === 'image');
​if (!target) {
showToast('AI: Pehle ek video ya demo clip load karein!');
return;
}
​pushUndoSnapshot();
state.selectedClipId = target.id;
​if (lower.includes('zoom in')) {
target.kfEnabled = true; target.kfS0 = 1.0; target.kfS1 = 1.25; target.kfX0 = 0; target.kfX1 = 0; target.kfO0 = 100; target.kfO1 = 100;
showToast('AI: Applied Smooth Zoom In');
} else if (lower.includes('zoom out')) {
target.kfEnabled = true; target.kfS0 = 1.25; target.kfS1 = 1.0; target.kfX0 = 0; target.kfX1 = 0; target.kfO0 = 100; target.kfO1 = 100;
showToast('AI: Applied Smooth Zoom Out');
} else if (lower.includes('cinematic')) {
target.brightness = 92; target.contrast = 120; target.saturation = 85; target.temp = -12; target.vignette = 35;
showToast('AI: Applied Cinematic Look');
} else if (lower.includes('black and white') || lower.includes('b&w') || lower.includes('bw')) {
target.saturation = 0; target.contrast = 130;
showToast('AI: Applied Black & White');
} else if (lower.includes('warm')) {
target.temp = 24; target.brightness = 105; target.saturation = 112;
showToast('AI: Applied Warm Look');
} else if (lower.includes('circle')) {
target.mask = 'circle'; target.maskSize = 80;
showToast('AI: Applied Circle Mask');
} else if (lower.includes('split')) {
target.mask = 'split'; target.maskSize = 50;
showToast('AI: Applied Split Mask');
} else if (lower.includes('speed')) {
const m = lower.match(/(\d+(?:.\d+)?)/);
target.speed = m ? Math.max(0.5, Math.min(2, parseFloat(m[1]))) : 1.5;
showToast(AI: Speed set to ${target.speed}x);
} else if (lower.includes('reset')) {
target.brightness = 100; target.contrast = 100; target.saturation = 100; target.temp = 0; target.hue = 0; target.vignette = 0; target.mask = 'none'; target.kfEnabled = false;
showToast('AI: Reset Clip Effects');
} else {
showToast('AI: Try "text lagao Hi", "zoom in", "cinematic", "b&w", "circle mask", or "speed 1.5x"');
return;
}
​renderTimeline();
syncInspector();
renderFrame();
saveAutoSaveNow();
}
​// ============================================================================
// PROCEDURAL DEMO FACECAM & B-ROLL RENDERERS
// ============================================================================
function drawDemoFacecam(w, h, t) {
const grad = ctx.createLinearGradient(0, 0, w, h);
grad.addColorStop(0, '#0f172a');
grad.addColorStop(1, '#1e293b');
ctx.fillStyle = grad;
ctx.fillRect(0, 0, w, h);
​const glow = ctx.createRadialGradient(w * 0.5, h * 0.4, 20, w * 0.5, h * 0.4, w * 0.5);
glow.addColorStop(0, 'rgba(0, 229, 255, 0.22)');
glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
ctx.fillStyle = glow;
ctx.fillRect(0, 0, w, h);
​const bob = Math.sin(t * 2.5) * 6;
ctx.fillStyle = '#334155';
ctx.beginPath();
ctx.arc(w / 2, h * 0.42 + bob, Math.min(w, h) * 0.14, 0, Math.PI * 2);
ctx.fill();
ctx.beginPath();
ctx.ellipse(w / 2, h * 0.78 + bob * 0.5, Math.min(w, h) * 0.28, Math.min(w, h) * 0.24, 0, 0, Math.PI * 2);
ctx.fill();
​ctx.fillStyle = 'rgba(255,255,255,0.75)';
ctx.font = 700 ${Math.round(h * 0.04)}px Inter, sans-serif;
ctx.textAlign = 'center';
ctx.fillText('DEMO FACECAM CLIP', w / 2, h * 0.14);
}
​function drawBrollClip(type, w, h, t) {
if (type === 'grid') {
ctx.fillStyle = '#060a12'; ctx.fillRect(0, 0, w, h);
ctx.strokeStyle = 'rgba(0,229,255,0.22)'; ctx.lineWidth = 1.5;
const step = 48, off = (t * 28) % step;
for (let x = off; x < w; x += step) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
for (let y = off; y < h; y += step) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
} else if (type === 'bokeh') {
ctx.fillStyle = '#140f0a'
