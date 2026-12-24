// ─────────────────────────────────────────────
  // CONFIG
  // ─────────────────────────────────────────────
  const SUPABASE_URL  = 'https://wfrcoyilbjdyavtpwzlx.supabase.co';
  const SUPABASE_KEY  = 'sb_publishable_rNfTnEodI0dJSdhVZOfKJQ_VnTHceJY';
  const CLIENT_ID     = '87556398231-l6uq5b7jlcpm388l5e1sc2ukoiqj2kq3.apps.googleusercontent.com';
  const SCOPES        = 'https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/drive.file';
  const DOC_TITLE     = 'Weekly Planner Sync';
  const DOC_ID_KEY    = 'weekly-planner-sync-doc-id';
  const NUM_COLORS    = 6;
  const DEEP_BUDGET   = 2;
  const BLOCK_DUR     = { deep: 90, medium: 45, light: 25 };
  const WORK_START    = 9 * 60, WORK_END = 18 * 60;
  const STORAGE_KEY    = 'weekly-planner-state';
  const WALLPAPER_KEY  = 'weekly-planner-wallpaper';
  const APPEARANCE_KEY = 'weekly-planner-appearance';

  const EFFORT_LEVELS = ['deep', 'medium', 'light'];
  const EFFORT_META = {
    deep:   { title: 'Deep Work',   pill: 'Deep',  hint: 'High focus · aim for 1–2' },
    medium: { title: 'Medium Work', pill: 'Med',   hint: 'Steady progress' },
    light:  { title: 'Light Work',  pill: 'Light', hint: 'Low energy & quick wins' }
  };

  const THEME_PRESETS = [
    { id: 'sage',     label: 'Sage',     light: { surface: '#eaf7f1', accent: '#285a48' }, dark: { surface: '#111c1a', accent: '#408a71' } },
    { id: 'slate',    label: 'Slate',    light: { surface: '#eef2f7', accent: '#355c8a' }, dark: { surface: '#141c26', accent: '#6896cc' } },
    { id: 'sand',     label: 'Sand',     light: { surface: '#f6f0e7', accent: '#9c5633' }, dark: { surface: '#1f1914', accent: '#d48c60' } },
    { id: 'lavender', label: 'Lavender', light: { surface: '#f2eff7', accent: '#5e4b8b' }, dark: { surface: '#181524', accent: '#9c86d4' } },
    { id: 'mono',     label: 'Mono',     light: { surface: '#f3f3f4', accent: '#1f1f23' }, dark: { surface: '#17171a', accent: '#c9c9d1' } },
  ];
  const VALID_THEME_IDS = new Set(THEME_PRESETS.map(t => t.id));

  // Safe localStorage wrappers to prevent SecurityErrors inside sandboxed iframes
  function safeStorageGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function safeStorageSet(key, value) {
    try { localStorage.setItem(key, value); } catch (e) {}
  }
  function safeStorageRemove(key) {
    try { localStorage.removeItem(key); } catch (e) {}
  }

  let db = null;
  try {
    db = window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY) : null;
  } catch (e) {
    db = null;
  }

  const DAY_NAMES   = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const MONTH_NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

  // ─────────────────────────────────────────────
  // STATE
  // ─────────────────────────────────────────────
  let roles = [];
  let qotw = '';
  let currentTheme = 'light';   // mode: 'light' | 'dark'
  let currentPalette = 'sage';  // theme: 'sage' | 'slate' | 'sand' | 'lavender' | 'mono'
  let currentBgIdx = 0;
  let wallpaperDataUrl = null;
  let wallpaperFilename = null;
  let pendingResolve = null;
  let saveTimer = null;
  let isSaving = false;
  let queuedSave = false;
  let calOpen = false;
  let calWeekOffset = 0;
  let calSelectedDayIdx = new Date().getDay();
  let calNowTimer = null;
  let resizeTimer = null;
  let accessToken = null;
  let calEvents = [];
  const calEventsCache = new Map();
  const calPrefetching = new Set();
  let calFetchSeq = 0;
  let syncDocId = safeStorageGet(DOC_ID_KEY);
  let tokenClient = null;
  let toastTimer = null;
  let weekStart = null;
  let archive = [];
  let retryTimer = null;
  let docTimer = null;
  let docVerified = false;
  let pushAfterLoad = false;
  let tokenTimer = null;
  let hasSupabaseSession = false;
  let docDirty = false;
  let silentRefreshAttempted = false;
  let pendingSilentRefresh = false;
  let googleRefreshInFlight = false;
  let appInitialized = false;
  let cloudLoadedWithSession = false;
  let cloudReloadInFlight = false;
  let isSampleState = false;
  let lastCloudCheckAt = 0;
  let localUpdatedAt = 0;
  let cloudRefreshPromise = null;
  let hasInitialLocalState = false;
  let storageKey = STORAGE_KEY;
  let cloudVersion = 0, unsynced = false, retryDelay = 15000, midnightTimer = null, dismissedWeek = null;
  let blocks = [], baseState = null;
  var planBanner = null;

  // Daily Planner state
  let dailyPlan = { date: null, pickedIds: [], adHoc: [], carryover: [], order: [] };
  let dailyOpen = false;
  let selectTodayMode = false;
  let quickAddEffort = 'light';

  // ─────────────────────────────────────────────
  // DOM REFS
  // ─────────────────────────────────────────────
  const appHeader           = document.getElementById('appHeader');
  const syncBadge           = document.getElementById('syncBadge');
  const syncRefreshBtn      = document.getElementById('syncRefreshBtn');
  const rolesContainer      = document.getElementById('rolesContainer');
  const addRoleButton       = document.getElementById('addRoleButton');
  const modalOverlay        = document.getElementById('roleModalOverlay');
  const roleNameInput       = document.getElementById('roleNameInput');
  const cancelModal         = document.getElementById('cancelRoleModal');
  const confirmModal        = document.getElementById('confirmRoleModal');
  const themeToggle         = document.getElementById('themeToggle');
  const qotwTextarea        = document.getElementById('qotwTextarea');
  const toastEl             = document.getElementById('toast');
  const bgLayer             = document.getElementById('bgLayer');
  const bgFabBtn            = document.getElementById('bgFabBtn');
  const bgFabSwatch         = document.getElementById('bgFabSwatch');
  const bgPickerPopover     = document.getElementById('bgPickerPopover');
  const bgSwatchesEl        = document.getElementById('bgSwatches');
  const wallpaperInput      = document.getElementById('wallpaperInput');
  const wallpaperUploadBtn  = document.getElementById('wallpaperUploadBtn');
  const wallpaperClearBtn   = document.getElementById('wallpaperClearBtn');
  const wallpaperThumb      = document.getElementById('wallpaperThumb');
  const wallpaperThumbIcon  = document.getElementById('wallpaperThumbIcon');
  const wallpaperNameEl     = document.getElementById('wallpaperName');

  // Daily Planner DOM refs
  const dailySelectFab      = document.getElementById('dailySelectFab');
  const dailyOpenFab        = document.getElementById('dailyOpenFab');
  const dailyFabCount       = document.getElementById('dailyFabCount');
  const dailyCarryoverDot   = document.getElementById('dailyCarryoverDot');
  const selectModeCount     = document.getElementById('selectModeCount');
  const selectModeDeepCount = document.getElementById('selectModeDeepCount');
  const selectModeWarning   = document.getElementById('selectModeWarning');
  const selectModeOpenDaily = document.getElementById('selectModeOpenDaily');
  const selectModeDone      = document.getElementById('selectModeDone');
  const dailyBackdrop       = document.getElementById('dailyBackdrop');
  const dailyDrawer         = document.getElementById('dailyDrawer');
  const dailyGrabArea       = document.getElementById('dailyGrabArea');
  const dailyHeader         = document.getElementById('dailyHeader');
  const dailyProgressPill   = document.getElementById('dailyProgressPill');
  const dailyDateSub        = document.getElementById('dailyDateSub');
  const dailyPickWeeklyBtn  = document.getElementById('dailyPickWeeklyBtn');
  const dailyCloseBtn       = document.getElementById('dailyCloseBtn');
  const dailyBody           = document.getElementById('dailyBody');
  const dailyQuickForm      = document.getElementById('dailyQuickForm');
  const dailyQuickInput     = document.getElementById('dailyQuickInput');
  const dailyQuickEffortBtn = document.getElementById('dailyQuickEffortBtn');

  // Calendar DOM refs
  const calToggleBtn        = document.getElementById('calToggleBtn');
  const calBackdrop         = document.getElementById('calBackdrop');
  const calSheet            = document.getElementById('calSheet');
  const calGrabArea         = document.getElementById('calGrabArea');
  const calSheetHeader      = document.getElementById('calSheetHeader');
  const calPrevBtn          = document.getElementById('calPrevBtn');
  const calNextBtn          = document.getElementById('calNextBtn');
  const calTodayBtn         = document.getElementById('calTodayBtn');
  const calCloseBtn         = document.getElementById('calCloseBtn');
  const calMobileStrip      = document.getElementById('calMobileStrip');
  const calColHeaders       = document.getElementById('calColHeaders');
  const calAlldayBar        = document.getElementById('calAlldayBar');
  const calGridScroll       = document.getElementById('calGridScroll');
  const calGridInner        = document.getElementById('calGridInner');
  const calPopover          = document.getElementById('calPopover');
  const calPopTitle         = document.getElementById('calPopTitle');
  const calPopMeta          = document.getElementById('calPopMeta');
  const calPopDesc          = document.getElementById('calPopDesc');
  const calPopLink          = document.getElementById('calPopLink');
  const calPopClose         = document.getElementById('calPopClose');
  const calTitle            = document.getElementById('calTitle');
  const calStatus           = document.getElementById('calStatus');
  const googleSignInBtn     = document.getElementById('googleSignInBtn');
  const calReconnectBtn     = document.getElementById('calReconnectBtn');
  const calSignOutBtn       = document.getElementById('calSignOutBtn');
  const calRefreshBtn       = document.getElementById('calRefreshBtn');

  function syncHeaderHeight() {
    if (!appHeader) return;
    document.documentElement.style.setProperty('--header-h', `${appHeader.offsetHeight}px`);
  }

  function showToast(msg, action) {
    toastEl.textContent = msg;
    toastEl.classList.toggle('has-action', !!action);
    if (action) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = action.label;
      b.onclick = () => { toastEl.classList.remove('show'); action.fn(); };
      toastEl.appendChild(b);
    }
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), action ? 5500 : 1800);
  }

  // ─────────────────────────────────────────────
  // THEME & PERSONAL BACKGROUND
  // ─────────────────────────────────────────────
  function getThemePreset(id) {
    return THEME_PRESETS.find(t => t.id === id) || THEME_PRESETS[0];
  }

  function saveLocalAppearance() {
    safeStorageSet(APPEARANCE_KEY, JSON.stringify({ mode: currentTheme, theme: currentPalette }));
  }

  function loadLocalAppearance() {
    try {
      const parsed = JSON.parse(safeStorageGet(APPEARANCE_KEY));
      if (parsed && typeof parsed === 'object') {
        return {
          mode: parsed.mode === 'dark' ? 'dark' : 'light',
          theme: VALID_THEME_IDS.has(parsed.theme) ? parsed.theme : 'sage'
        };
      }
    } catch (e) {}
    return null;
  }

  function updateSwatchVisuals() {
    const isDark = currentTheme === 'dark';
    document.querySelectorAll('.bg-swatch').forEach(s => {
      const preset = getThemePreset(s.dataset.themeId);
      const colors = isDark ? preset.dark : preset.light;
      s.style.background = `linear-gradient(135deg, ${colors.surface} 50%, ${colors.accent} 50%)`;
      s.classList.toggle('active', preset.id === currentPalette);
    });
  }

  function updateBgFabPreview() {
    if (wallpaperDataUrl) {
      bgFabSwatch.style.backgroundImage = `url(${wallpaperDataUrl})`;
      bgFabSwatch.style.backgroundColor = '';
      bgFabSwatch.innerHTML = '';
    } else {
      const preset = getThemePreset(currentPalette);
      const colors = currentTheme === 'dark' ? preset.dark : preset.light;
      bgFabSwatch.style.backgroundImage = `linear-gradient(135deg, ${colors.surface} 50%, ${colors.accent} 50%)`;
      bgFabSwatch.style.backgroundColor = '';
      bgFabSwatch.innerHTML = '';
    }
  }

  function applyTheme(mode, save = true) {
    currentTheme = mode === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-mode', currentTheme);
    document.documentElement.setAttribute('data-theme', currentPalette);
    themeToggle.textContent = currentTheme === 'dark' ? 'Light' : 'Dark';
    saveLocalAppearance();
    updateSwatchVisuals();
    updateBgFabPreview();
    if (save) saveNow();
  }
  themeToggle.addEventListener('click', () => applyTheme(currentTheme === 'light' ? 'dark' : 'light'));

  function applyColorTheme(themeId, save = true) {
    currentPalette = VALID_THEME_IDS.has(themeId) ? themeId : 'sage';
    currentBgIdx = Math.max(0, THEME_PRESETS.findIndex(t => t.id === currentPalette));
    document.body.style.backgroundColor = '';
    document.documentElement.setAttribute('data-mode', currentTheme);
    document.documentElement.setAttribute('data-theme', currentPalette);
    saveLocalAppearance();
    updateSwatchVisuals();
    updateBgFabPreview();
    if (save) {
      saveNow();
    }
  }

  function clearWallpaper(save = true) {
    wallpaperDataUrl = null;
    wallpaperFilename = null;
    clearWallpaperUI();
    bgLayer.classList.remove('active');
    bgLayer.style.backgroundImage = '';
    document.body.classList.remove('has-wallpaper');
    updateSwatchVisuals();
    updateBgFabPreview();
    if (save) {
      saveLocalWallpaper();
    }
  }

  function saveLocalWallpaper() {
    try {
      if (wallpaperDataUrl) {
        localStorage.setItem(WALLPAPER_KEY, JSON.stringify({ dataUrl: wallpaperDataUrl, filename: wallpaperFilename || 'wallpaper' }));
      } else {
        localStorage.removeItem(WALLPAPER_KEY);
      }
      return true;
    } catch (e) {
      showToast('Wallpaper too large to save locally');
      return false;
    }
  }

  function clearWallpaperUI() {
    const img = wallpaperThumb.querySelector('img');
    if (img) img.remove();
    wallpaperThumbIcon.style.display = 'block';
    wallpaperThumb.classList.remove('has-image');
    wallpaperNameEl.textContent = 'No wallpaper';
    wallpaperClearBtn.classList.remove('visible');
    wallpaperInput.value = '';
  }

  function setWallpaperUI(dataUrl, filename) {
    const existing = wallpaperThumb.querySelector('img');
    if (existing) existing.remove();
    const img = document.createElement('img');
    img.src = dataUrl;
    wallpaperThumb.appendChild(img);
    wallpaperThumbIcon.style.display = 'none';
    wallpaperThumb.classList.add('has-image');
    wallpaperNameEl.textContent = filename || 'wallpaper';
    wallpaperNameEl.title = filename || 'wallpaper';
    wallpaperClearBtn.classList.add('visible');
  }

  function applyBackground(themeOrIdx, save = true) {
    if (typeof themeOrIdx === 'string' && VALID_THEME_IDS.has(themeOrIdx)) {
      applyColorTheme(themeOrIdx, save);
      return;
    }
    const preset = THEME_PRESETS[currentBgIdx] || THEME_PRESETS[0];
    applyColorTheme(preset.id, save);
  }

  function applyWallpaper(dataUrl, filename = 'wallpaper', save = true) {
    wallpaperDataUrl = dataUrl;
    wallpaperFilename = filename;
    bgLayer.style.backgroundImage = `url(${dataUrl})`;
    bgLayer.classList.add('active');
    document.body.classList.add('has-wallpaper');
    updateSwatchVisuals();
    setWallpaperUI(dataUrl, filename);
    updateBgFabPreview();
    if (save) {
      if (saveLocalWallpaper()) showToast('Wallpaper saved locally');
    }
  }

  function compressWallpaperImage(file, maxWidth = 1600, quality = 0.82) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Read failed'));
      reader.onload = ev => {
        const img = new Image();
        img.onerror = () => reject(new Error('Image decode failed'));
        img.onload = () => {
          const scale = img.width > maxWidth ? maxWidth / img.width : 1;
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function buildSwatches() {
    bgSwatchesEl.innerHTML = '';
    THEME_PRESETS.forEach(preset => {
      const s = document.createElement('button');
      s.type = 'button';
      s.className = 'bg-swatch';
      s.dataset.themeId = preset.id;
      s.title = preset.label;
      s.setAttribute('aria-label', `${preset.label} theme`);
      s.addEventListener('click', e => {
        e.stopPropagation();
        applyColorTheme(preset.id, true);
      });
      bgSwatchesEl.appendChild(s);
    });
    updateSwatchVisuals();
  }

  bgFabBtn.addEventListener('click', e => {
    e.stopPropagation();
    const isOpen = bgPickerPopover.classList.contains('open');
    closeAllMenus();
    closeAllSwipeMenus();
    bgPickerPopover.classList.toggle('open', !isOpen);
  });
  bgPickerPopover.addEventListener('click', e => e.stopPropagation());
  wallpaperUploadBtn.addEventListener('click', e => { e.stopPropagation(); wallpaperInput.click(); });
  wallpaperThumb.addEventListener('click', e => { e.stopPropagation(); wallpaperInput.click(); });
  wallpaperClearBtn.addEventListener('click', e => { e.stopPropagation(); clearWallpaper(true); });
  wallpaperInput.addEventListener('change', async () => {
    const file = wallpaperInput.files[0];
    if (!file) return;
    try {
      const compressed = await compressWallpaperImage(file, 1600, 0.82);
      applyWallpaper(compressed, file.name, true);
    } catch (e) {
      showToast('Could not load that image');
    }
  });

  // ─────────────────────────────────────────────
  // UTILS
  // ─────────────────────────────────────────────
  function uid() { return Math.random().toString(36).slice(2) + Date.now().toString(36); }

  function todayKey(d = new Date()) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function formatShortDate(dateKeyStr) {
    if (!dateKeyStr) return '';
    const parts = dateKeyStr.split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return dateKeyStr;
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    return `${DAY_NAMES[d.getDay()]}, ${MONTH_NAMES[d.getMonth()]} ${d.getDate()}`;
  }

  function nextEffort(cur) {
    const idx = EFFORT_LEVELS.indexOf(cur);
    return EFFORT_LEVELS[(idx + 1) % EFFORT_LEVELS.length];
  }

  function closeAllMenus() { document.querySelectorAll('.options-menu.open').forEach(m => m.classList.remove('open')); }
  function closeAllPopovers() { bgPickerPopover.classList.remove('open'); }
  function closeAllSwipeMenus(exceptWrap = null) {
    document.querySelectorAll('.objective-swipe-wrap.menu-open, .daily-swipe-wrap.menu-open').forEach(w => {
      if (w === exceptWrap) return;
      w.classList.remove('menu-open');
      const r = w.querySelector('.objective-row, .daily-item');
      if (r) r.style.transform = 'translateX(0)';
    });
  }
  document.addEventListener('click', () => { closeAllMenus(); closeAllPopovers(); closeAllSwipeMenus(); });
  window.addEventListener('scroll', () => closeAllSwipeMenus(), { passive: true });
  dailyBody.addEventListener('scroll', () => closeAllSwipeMenus(), { passive: true });

  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    closeAllMenus();
    closeAllPopovers();
    closeAllSwipeMenus();
    if (modalOverlay.classList.contains('open')) { closeModal(null); return; }
    if (calPopover.classList.contains('open')) { hideCalPopover(); return; }
    if (dailyOpen) { closeDailyDrawer(); return; }
    if (calOpen) { closeCalSheet(); return; }
    if (selectTodayMode) { setSelectTodayMode(false); }
  });

  // Reusable drag-down-to-close helper for bottom sheets (Calendar + Mobile Daily Plan)
  function attachSheetDragClose({ sheetEl, backdropEl, handles, isOpen, onClose, xOffset = '0px', onlyMobile = false }) {
    let startY = 0, deltaY = 0, startTime = 0, dragging = false;

    function canDrag() {
      return isOpen() && (!onlyMobile || isMobileCal());
    }
    function onStart(clientY, target) {
      if (!canDrag()) return false;
      if (target && target.closest('button, a, input, textarea')) return false;
      dragging = true;
      startY = clientY;
      deltaY = 0;
      startTime = Date.now();
      sheetEl.classList.add('dragging-sheet');
      backdropEl.style.transition = 'none';
      return true;
    }
    function onMove(clientY) {
      if (!dragging) return;
      const dy = Math.max(0, clientY - startY);
      deltaY = dy;
      sheetEl.style.transform = xOffset === '0px'
        ? `translateY(${dy}px)`
        : `translate(${xOffset}, ${dy}px)`;
      const progress = Math.min(1, dy / 340);
      backdropEl.style.opacity = String(1 - progress * 0.85);
    }
    function onEnd() {
      if (!dragging) return;
      dragging = false;
      sheetEl.classList.remove('dragging-sheet');
      backdropEl.style.transition = '';
      const elapsed = Math.max(1, Date.now() - startTime);
      const velocity = deltaY / elapsed;
      if (deltaY > 110 || (deltaY > 40 && velocity > 0.55)) {
        onClose();
      } else {
        sheetEl.style.transform = '';
        backdropEl.style.opacity = '';
      }
      deltaY = 0;
    }

    handles.forEach(handle => {
      if (!handle) return;
      handle.addEventListener('touchstart', e => {
        if (e.touches.length !== 1) return;
        onStart(e.touches[0].clientY, e.target);
      }, { passive: true });
      handle.addEventListener('touchmove', e => {
        if (!dragging || e.touches.length !== 1) return;
        e.preventDefault();
        onMove(e.touches[0].clientY);
      }, { passive: false });
      handle.addEventListener('touchend', onEnd);
      handle.addEventListener('touchcancel', onEnd);

      handle.addEventListener('mousedown', e => {
        if (e.button !== 0) return;
        if (!onStart(e.clientY, e.target)) return;
        const moveHandler = ev => onMove(ev.clientY);
        const upHandler = () => {
          onEnd();
          document.removeEventListener('mousemove', moveHandler);
          document.removeEventListener('mouseup', upHandler);
        };
        document.addEventListener('mousemove', moveHandler);
        document.addEventListener('mouseup', upHandler);
      });
    });
  }

  // ─────────────────────────────────────────────
  // DATA NORMALIZATION
  // ─────────────────────────────────────────────
  function normalizeEffort(val) {
    return EFFORT_LEVELS.includes(val) ? val : 'medium';
  }

  function normalizeObjective(obj) {
    if (obj && typeof obj === 'object' && obj.id && typeof obj.text === 'string' && typeof obj.done === 'boolean' &&
        EFFORT_LEVELS.includes(obj.effort) && typeof obj.carried === 'number') return obj;
    if (typeof obj === 'string') return { id: uid(), text: obj, done: false, effort: 'medium', carried: 0 };
    return {
      id: obj?.id || uid(),
      text: typeof obj?.text === 'string' ? obj.text : '',
      done: Boolean(obj?.done),
      effort: normalizeEffort(obj?.effort),
      carried: Math.max(0, Number(obj?.carried) || 0),
      dailyStep: typeof obj?.dailyStep === 'string' ? obj.dailyStep : ''
    };
  }

  function normalizeRoles(rawRoles) {
    if (!Array.isArray(rawRoles)) return [];
    return rawRoles.map((r, idx) => ({
      id: r.id || uid(),
      name: r.name || 'Role',
      colorIdx: typeof r.colorIdx === 'number' ? r.colorIdx : idx % NUM_COLORS,
      objectives: Array.isArray(r.objectives) ? r.objectives.map(normalizeObjective) : []
    }));
  }

  function normalizeDailyPlan(raw) {
    const base = raw && typeof raw === 'object' ? raw : {};
    const pickedIds = Array.isArray(base.pickedIds) ? Array.from(new Set(base.pickedIds.filter(id => typeof id === 'string'))) : [];
    const adHoc = Array.isArray(base.adHoc)
      ? base.adHoc.map(item => ({
          id: item?.id || uid(),
          text: typeof item?.text === 'string' ? item.text : '',
          done: Boolean(item?.done),
          effort: normalizeEffort(item?.effort || 'light'),
          dailyStep: typeof item?.dailyStep === 'string' ? item.dailyStep : ''
        })).filter(i => i.text.trim())
      : [];
    const rawOrder = Array.isArray(base.order) ? Array.from(new Set(base.order.filter(id => typeof id === 'string'))) : [];
    const validIds = new Set([...pickedIds, ...adHoc.map(a => a.id)]);
    const order = rawOrder.filter(id => validIds.has(id));
    pickedIds.forEach(id => { if (!order.includes(id)) order.push(id); });
    adHoc.forEach(a => { if (!order.includes(a.id)) order.push(a.id); });
    return {
      date: typeof base.date === 'string' ? base.date : todayKey(),
      promptedDate: typeof base.promptedDate === 'string' ? base.promptedDate : '',
      pickedIds,
      adHoc,
      order,
      carryover: Array.isArray(base.carryover)
        ? base.carryover.map(item => ({
            id: item?.id || uid(),
            sourceType: item?.sourceType === 'weekly' ? 'weekly' : 'adhoc',
            objId: typeof item?.objId === 'string' ? item.objId : null,
            roleName: typeof item?.roleName === 'string' ? item.roleName : '',
            text: typeof item?.text === 'string' ? item.text : '',
            effort: normalizeEffort(item?.effort),
            fromDate: typeof item?.fromDate === 'string' ? item.fromDate : ''
          })).filter(i => i.text.trim())
        : []
    };
  }

  function normalizeBlocks(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.filter(b => b && typeof b.objId === 'string' && typeof b.date === 'string' && Number.isFinite(b.start) && Number.isFinite(b.dur))
      .map(b => ({ id: b.id || uid(), objId: b.objId, date: b.date, start: b.start | 0, dur: Math.max(15, b.dur | 0) }));
  }

  function findWeeklyObjective(objId) {
    for (const role of roles) {
      const obj = (role.objectives || []).find(o => o.id === objId);
      if (obj) return { role, obj };
    }
    return null;
  }

  // ─────────────────────────────────────────────
  // DAILY PLANNER LOGIC & MIDNIGHT ROLLOVER
  // ─────────────────────────────────────────────
  function checkDailyRollover(saveIfChanged = true) {
    const today = todayKey();
    if (!dailyPlan.date) {
      dailyPlan.date = today;
      return false;
    }
    if (dailyPlan.date === today) return false;

    const prevDate = dailyPlan.date;
    const nextCarry = [...dailyPlan.carryover];

    // Move unfinished weekly picks into the review list
    dailyPlan.pickedIds.forEach(objId => {
      const found = findWeeklyObjective(objId);
      if (!found) return;
      const { role, obj } = found;
      if (obj.done || !obj.text.trim()) return;
      if (!nextCarry.some(c => c.sourceType === 'weekly' && c.objId === obj.id)) {
        nextCarry.push({
          id: uid(),
          sourceType: 'weekly',
          objId: obj.id,
          roleName: role.name,
          text: obj.text.trim(),
          effort: normalizeEffort(obj.effort),
          fromDate: prevDate
        });
      }
    });

    // Move unfinished one-off errands into the review list
    dailyPlan.adHoc.forEach(item => {
      if (item.done || !item.text.trim()) return;
      nextCarry.push({
        id: uid(),
        sourceType: 'adhoc',
        objId: null,
        roleName: 'Errand',
        text: item.text.trim(),
        effort: normalizeEffort(item.effort),
        fromDate: prevDate
      });
    });

    const CARRY_MAX = 60;
    if (nextCarry.length > CARRY_MAX) {
      const n = nextCarry.length - CARRY_MAX;
      showToast(`${n} oldest carryover item${n > 1 ? 's' : ''} dropped (limit ${CARRY_MAX})`);
    }
    dailyPlan.carryover = nextCarry.slice(-CARRY_MAX);
    blocks = blocks.filter(b => b.date >= today && findWeeklyObjective(b.objId));
    dailyPlan.pickedIds = [];
    dailyPlan.adHoc = [];
    dailyPlan.order = [];
    dailyPlan.date = today;

    if (saveIfChanged) scheduleSave();
    return true;
  }

  function deepActiveCount() { return getTodayItems().filter(i => i.effort === 'deep' && !i.done).length; }
  function warnDeepBudget() {
    const n = deepActiveCount();
    if (n > DEEP_BUDGET) showToast(`${n} deep tasks today — aim for ${DEEP_BUDGET} or fewer`);
  }

  function syncDailyOrder() {
    if (!Array.isArray(dailyPlan.order)) dailyPlan.order = [];
    const validIds = new Set([...dailyPlan.pickedIds, ...dailyPlan.adHoc.map(a => a.id)]);
    dailyPlan.order = Array.from(new Set(dailyPlan.order)).filter(id => validIds.has(id));
    dailyPlan.pickedIds.forEach(id => { if (!dailyPlan.order.includes(id)) dailyPlan.order.push(id); });
    dailyPlan.adHoc.forEach(a => { if (!dailyPlan.order.includes(a.id)) dailyPlan.order.push(a.id); });
    // Keep pickedIds in the same relative order for backwards compatibility
    const posMap = new Map(dailyPlan.order.map((id, i) => [id, i]));
    dailyPlan.pickedIds.sort((a, b) => (posMap.get(a) ?? 9999) - (posMap.get(b) ?? 9999));
  }

  function moveDailyItem(fromId, toId, insertAfter = false) {
    if (!fromId || !toId || fromId === toId) return;
    syncDailyOrder();
    const fromIdx = dailyPlan.order.indexOf(fromId);
    let toIdx = dailyPlan.order.indexOf(toId);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = dailyPlan.order.splice(fromIdx, 1);
    toIdx = dailyPlan.order.indexOf(toId);
    dailyPlan.order.splice(insertAfter ? toIdx + 1 : toIdx, 0, moved);
    syncDailyOrder();
    renderDailyDrawer();
    scheduleSave();
  }

  function getTodayItems() {
    syncDailyOrder();
    const map = new Map();
    dailyPlan.pickedIds.forEach(objId => {
      const found = findWeeklyObjective(objId);
      if (!found) return;
      const { role, obj } = found;
      if (!obj.text.trim()) return;
      map.set(obj.id, {
        sourceType: 'weekly',
        id: obj.id,
        roleId: role.id,
        roleName: role.name,
        text: obj.text.trim(),
        dailyStep: typeof obj.dailyStep === 'string' ? obj.dailyStep : '',
        done: Boolean(obj.done),
        effort: normalizeEffort(obj.effort)
      });
    });
    dailyPlan.adHoc.forEach(item => {
      if (!item.text.trim()) return;
      map.set(item.id, {
        sourceType: 'adhoc',
        id: item.id,
        roleId: null,
        roleName: 'One-off',
        text: item.text.trim(),
        dailyStep: typeof item.dailyStep === 'string' ? item.dailyStep : '',
        done: Boolean(item.done),
        effort: normalizeEffort(item.effort)
      });
    });
    const items = [];
    dailyPlan.order.forEach(id => {
      const item = map.get(id);
      if (item) items.push(item);
    });
    return items;
  }

  function updateDailyBadges() {
    const items = getTodayItems();
    const total = items.length;
    const done = items.filter(i => i.done).length;
    const deepSelected = items.filter(i => i.effort === 'deep' && !i.done).length;
    const overCap = deepSelected > DEEP_BUDGET;
    dailyFabCount.textContent = total > 0 ? `${done}/${total}` : '0';
    dailyProgressPill.textContent = `${done} / ${total} done`;
    dailyCarryoverDot.classList.toggle('visible', dailyPlan.carryover.length > 0);
    if (planBanner) setupPlanPrompt();
    if (selectModeCount) {
      const pickedCount = dailyPlan.pickedIds.filter(id => !!findWeeklyObjective(id)).length;
      selectModeCount.textContent = `${pickedCount} selected`;
    }
    if (selectModeDeepCount) {
      selectModeDeepCount.textContent = `Deep selected: ${deepSelected} / ${DEEP_BUDGET}`;
      selectModeDeepCount.classList.toggle('over-cap', overCap);
    }
    if (selectModeWarning) {
      selectModeWarning.hidden = !overCap;
    }
  }

  function syncWeeklyRowUI(objId) {
    const found = findWeeklyObjective(objId);
    const wrap = rolesContainer.querySelector(`.objective-swipe-wrap[data-obj-id="${objId}"]`);
    if (!wrap || !found) return;
    const { obj } = found;
    const inToday = dailyPlan.pickedIds.includes(objId);
    wrap.classList.toggle('is-done', obj.done);
    wrap.classList.toggle('in-today', inToday);
    const doneBtn = wrap.querySelector('.drawer-btn.done');
    if (doneBtn) {
      doneBtn.classList.toggle('active', obj.done);
      doneBtn.textContent = obj.done ? 'Undo' : 'Done';
    }
    const todayBtn = wrap.querySelector('.drawer-btn.today');
    if (todayBtn) {
      todayBtn.classList.toggle('active', inToday);
      todayBtn.textContent = inToday ? 'In Today' : '+ Today';
    }
    const effortPill = wrap.querySelector('.objective-effort-pill');
    if (effortPill) {
      const eff = normalizeEffort(obj.effort);
      effortPill.className = `effort-pill objective-effort-pill ${eff}`;
      effortPill.textContent = EFFORT_META[eff].pill;
      effortPill.setAttribute('aria-label', `Energy level: ${EFFORT_META[eff].pill}`);
    }
  }

  function toggleObjectiveInToday(objId, silent = false) {
    const found = findWeeklyObjective(objId);
    if (!found) return;
    isSampleState = false;
    const idx = dailyPlan.pickedIds.indexOf(objId);
    if (idx >= 0) {
      dailyPlan.pickedIds.splice(idx, 1);
      dailyPlan.order = (dailyPlan.order || []).filter(id => id !== objId);
      if (!silent) showToast('Removed from Today');
    } else {
      if (!found.obj.text.trim()) {
        if (!silent) showToast('Write an objective first');
        return;
      }
      dailyPlan.pickedIds.push(objId);
      if (!Array.isArray(dailyPlan.order)) dailyPlan.order = [];
      if (!dailyPlan.order.includes(objId)) dailyPlan.order.push(objId);
      if (!silent) { if (deepActiveCount() > DEEP_BUDGET) warnDeepBudget(); else showToast('Added to Today'); }
    }
    syncDailyOrder();
    syncWeeklyRowUI(objId);
    updateDailyBadges();
    if (dailyOpen) renderDailyDrawer();
    saveNow();
  }

  // Single entry point for "state changed": refresh the affected UI, then schedule one save.
  function syncBlockButtons() {
    rolesContainer.querySelectorAll('.objective-swipe-wrap').forEach(w => {
      const b = w.querySelector('.drawer-btn.block'); if (!b) return;
      const has = blocks.some(x => x.objId === w.dataset.objId);
      b.classList.toggle('active', has); b.textContent = has ? 'Blocked' : 'Block time';
    });
  }
  function commit({ weekly = false, calendar = false } = {}) {
    if (weekly) render(true);
    syncBlockButtons();
    updateDailyBadges();
    if (dailyOpen) renderDailyDrawer();
    if (calendar && calOpen) renderCalendar(false);
    scheduleSave();
  }

  function fmtMin(m) { const h = Math.floor(m / 60); return `${((h + 11) % 12) + 1}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; }
  function busyRanges(day, useCal) {
    const r = [];
    if (useCal) calEvents.forEach(ev => {
      if (!ev.start?.dateTime || !ev.end?.dateTime) return;
      const st = new Date(ev.start.dateTime), en = new Date(ev.end.dateTime);
      if (isSameDay(st, day)) r.push([st.getHours() * 60 + st.getMinutes(), isSameDay(st, en) ? en.getHours() * 60 + en.getMinutes() : 1440]);
    });
    const k = todayKey(day);
    blocks.filter(b => b.date === k).forEach(b => r.push([b.start, b.start + b.dur]));
    return r.sort((a, b) => a[0] - b[0]);
  }
  function findFreeSlot(dur, now = new Date()) {
    const useCal = calWeekOffset === 0;
    for (let d = 0; d <= 6 - now.getDay(); d++) {
      const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d);
      let t = d === 0 ? Math.max(WORK_START, Math.ceil((now.getHours() * 60 + now.getMinutes() + 5) / 15) * 15) : WORK_START;
      for (const [bs, be] of busyRanges(day, useCal)) {
        if (be <= t) continue;
        if (bs >= t + dur) break;
        t = Math.ceil(Math.max(t, be) / 15) * 15;
      }
      if (t + dur <= WORK_END) return { date: todayKey(day), start: t };
    }
    return null;
  }
  function removeBlock(id, silent) {
    const i = blocks.findIndex(b => b.id === id); if (i < 0) return;
    const gone = blocks.splice(i, 1)[0];
    commit({ calendar: true });
    if (!silent) showToast('Time block removed', { label: 'Undo', fn: () => { blocks.push(gone); commit({ calendar: true }); } });
  }
  function scheduleObjectiveBlock(objId) {
    const f = findWeeklyObjective(objId);
    if (!f || !f.obj.text.trim()) { showToast('Write an objective first'); return; }
    const existing = blocks.find(b => b.objId === objId);
    if (existing) { removeBlock(existing.id); return; }
    const dur = BLOCK_DUR[normalizeEffort(f.obj.effort)];
    const slot = findFreeSlot(dur);
    if (!slot) { showToast('No free slot left this week'); return; }
    const b = { id: uid(), objId, date: slot.date, start: slot.start, dur };
    blocks.push(b);
    commit({ calendar: true });
    showToast(`Blocked ${formatShortDate(b.date)} ${fmtMin(b.start)}–${fmtMin(b.start + dur)}`, { label: 'Undo', fn: () => removeBlock(b.id, true) });
  }

  function resizeAllObjectiveTextareas() {
    const fit = () => fitLock ? null : rolesContainer.querySelectorAll('.objective-textarea').forEach(ta => { if (ta.clientWidth > 0) autoResize(ta); });
    requestAnimationFrame(fit);
    setTimeout(fit, 260);
  }

  // Smooth enter/exit: measure each textarea's FINAL height with transitions off, rewind to the starting
  // state, then flip the mode with transitions on so padding, fades and heights animate together.
  let fitLock = false, fitLockTimer = null;
  function toggleSelectModeSmooth(active) {
    const body = document.body;
    if (body.classList.contains('select-today-mode') === active) return;
    const tas = Array.from(rolesContainer.querySelectorAll('.objective-textarea')).filter(t => t.clientWidth > 0);
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!tas.length || reduce) { body.classList.toggle('select-today-mode', active); return; }
    const from = tas.map(t => t.offsetHeight);
    body.classList.add('fit-measure');
    body.classList.toggle('select-today-mode', active);
    tas.forEach(t => { t.style.height = 'auto'; });
    const to = tas.map(t => t.scrollHeight);
    body.classList.toggle('select-today-mode', !active);
    tas.forEach((t, i) => { t.style.height = from[i] + 'px'; });
    void body.offsetHeight;
    body.classList.remove('fit-measure');
    void body.offsetHeight;
    fitLock = true;
    body.classList.toggle('select-today-mode', active);
    tas.forEach((t, i) => { t.style.height = to[i] + 'px'; });
    clearTimeout(fitLockTimer);
    fitLockTimer = setTimeout(() => { fitLock = false; resizeAllObjectiveTextareas(); }, 320);
  }

  function setSelectTodayMode(active) {
    selectTodayMode = Boolean(active);
    toggleSelectModeSmooth(selectTodayMode);
    dailySelectFab.classList.toggle('active', selectTodayMode);
    dailySelectFab.setAttribute('aria-pressed', String(selectTodayMode));
    if (selectTodayMode) {
      syncHeaderHeight();
      if (dailyOpen) closeDailyDrawer();
      if (calOpen) closeCalSheet();
      closeAllMenus();
      closeAllPopovers();
      closeAllSwipeMenus();
      if (document.activeElement && document.activeElement.tagName === 'TEXTAREA') {
        document.activeElement.blur();
      }
    } else {
      dailySelectFab.blur();
    }
    updateDailyBadges();
    resizeAllObjectiveTextareas();
  }

  function openDailyDrawer() {
    checkDailyRollover(true);
    if (selectTodayMode) setSelectTodayMode(false);
    if (calOpen) closeCalSheet();
    closeAllMenus();
    closeAllPopovers();
    closeAllSwipeMenus();
    dailyOpen = true;
    dailyDrawer.classList.remove('dragging-sheet');
    dailyDrawer.style.transform = '';
    dailyBackdrop.style.transition = '';
    dailyBackdrop.style.opacity = '';
    dailyDrawer.classList.add('open');
    dailyBackdrop.classList.add('open');
    renderDailyDrawer();
  }

  function closeDailyDrawer() {
    dailyOpen = false;
    dailyDrawer.classList.remove('dragging-sheet');
    dailyDrawer.style.transform = '';
    dailyBackdrop.style.transition = '';
    dailyBackdrop.style.opacity = '';
    dailyDrawer.classList.remove('open');
    dailyBackdrop.classList.remove('open');
    closeAllSwipeMenus();
  }

  function rollCarryoverItemToToday(carryId) {
    const idx = dailyPlan.carryover.findIndex(c => c.id === carryId);
    if (idx < 0) return;
    const item = dailyPlan.carryover.splice(idx, 1)[0];
    if (item.sourceType === 'weekly' && item.objId && findWeeklyObjective(item.objId)) {
      if (!dailyPlan.pickedIds.includes(item.objId)) {
        dailyPlan.pickedIds.push(item.objId);
      }
      if (!Array.isArray(dailyPlan.order)) dailyPlan.order = [];
      if (!dailyPlan.order.includes(item.objId)) dailyPlan.order.push(item.objId);
      syncWeeklyRowUI(item.objId);
    } else {
      const newAdHocId = uid();
      dailyPlan.adHoc.push({
        id: newAdHocId,
        text: item.text,
        done: false,
        effort: normalizeEffort(item.effort),
        dailyStep: ''
      });
      if (!Array.isArray(dailyPlan.order)) dailyPlan.order = [];
      dailyPlan.order.push(newAdHocId);
    }
    syncDailyOrder();
    warnDeepBudget();
    commit();
  }

  function dismissCarryoverItem(carryId) {
    const idx = dailyPlan.carryover.findIndex(c => c.id === carryId);
    if (idx < 0) return;
    const removed = dailyPlan.carryover.splice(idx, 1)[0];
    commit();
    showToast('Dismissed from review', {
      label: 'Undo',
      fn: () => {
        dailyPlan.carryover.splice(Math.min(idx, dailyPlan.carryover.length), 0, removed);
        commit();
      }
    });
  }

  function renderDailyDrawer() {
    const now = new Date();
    dailyDateSub.textContent = `${DAY_NAMES[now.getDay()]}, ${MONTH_NAMES[now.getMonth()]} ${now.getDate()}`;
    updateDailyBadges();
    dailyBody.innerHTML = '';

    // 1. Unfinished review list from previous day(s)
    if (dailyPlan.carryover.length > 0) {
      const card = document.createElement('section');
      card.className = 'carryover-card';

      const hdr = document.createElement('div');
      hdr.className = 'carryover-header';

      const title = document.createElement('div');
      title.className = 'carryover-title';
      title.textContent = `Unfinished from earlier (${dailyPlan.carryover.length})`;

      const acts = document.createElement('div');
      acts.className = 'carryover-actions';

      const rollAllBtn = document.createElement('button');
      rollAllBtn.type = 'button';
      rollAllBtn.className = 'mini-btn accent';
      rollAllBtn.textContent = 'Roll all';
      rollAllBtn.addEventListener('click', () => {
        const ids = dailyPlan.carryover.map(c => c.id);
        ids.forEach(id => rollCarryoverItemToToday(id));
        showToast('Rolled unfinished tasks to Today');
      });

      const clearAllBtn = document.createElement('button');
      clearAllBtn.type = 'button';
      clearAllBtn.className = 'mini-btn';
      clearAllBtn.textContent = 'Clear';
      clearAllBtn.addEventListener('click', () => {
        const snap = dailyPlan.carryover.slice();
        dailyPlan.carryover = [];
        commit();
        showToast('Cleared unfinished list', {
          label: 'Undo',
          fn: () => {
            dailyPlan.carryover = snap;
            commit();
          }
        });
      });

      acts.append(rollAllBtn, clearAllBtn);
      hdr.append(title, acts);
      card.appendChild(hdr);

      const list = document.createElement('div');
      list.className = 'carryover-list';

      dailyPlan.carryover.forEach(item => {
        const row = document.createElement('div');
        row.className = 'carryover-item';

        const info = document.createElement('div');
        info.className = 'carryover-item-info';

        const txt = document.createElement('div');
        txt.className = 'carryover-item-text';
        txt.textContent = item.text;

        const meta = document.createElement('div');
        meta.className = 'carryover-item-meta';
        const fromStr = item.fromDate ? formatShortDate(item.fromDate) : 'Earlier';
        meta.textContent = `${item.roleName || 'Errand'} · ${fromStr}`;

        info.append(txt, meta);

        const btns = document.createElement('div');
        btns.className = 'carryover-item-btns';

        const rollBtn = document.createElement('button');
        rollBtn.type = 'button';
        rollBtn.className = 'mini-btn accent';
        rollBtn.textContent = 'Roll';
        rollBtn.title = 'Roll into Today';
        rollBtn.addEventListener('click', () => rollCarryoverItemToToday(item.id));

        const dismissBtn = document.createElement('button');
        dismissBtn.type = 'button';
        dismissBtn.className = 'daily-remove-btn';
        dismissBtn.textContent = '×';
        dismissBtn.title = 'Dismiss';
        dismissBtn.setAttribute('aria-label', 'Dismiss unfinished task');
        dismissBtn.addEventListener('click', () => dismissCarryoverItem(item.id));

        btns.append(rollBtn, dismissBtn);
        row.append(info, btns);
        list.appendChild(row);
      });

      card.appendChild(list);
      dailyBody.appendChild(card);
    }

    const items = getTodayItems();

    // Empty state if nothing planned for today yet
    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'daily-empty-state';
      empty.innerHTML = `<p>Nothing picked for today yet. Pick objectives from your weekly board or add a quick one-off task below.</p>`;
      const pickBtn = document.createElement('button');
      pickBtn.type = 'button';
      pickBtn.className = 'cal-btn primary';
      pickBtn.textContent = 'Select from Weekly Board';
      pickBtn.addEventListener('click', () => setSelectTodayMode(true));
      empty.appendChild(pickBtn);
      dailyBody.appendChild(empty);
      return;
    }

    // 2. Live deep-work guardrail summary strip
    const deepSelected = items.filter(i => i.effort === 'deep' && !i.done).length;
    const overCap = deepSelected > DEEP_BUDGET;
    const deepSummary = document.createElement('div');
    deepSummary.className = 'daily-deep-summary' + (overCap ? ' over-cap' : '');
    const deepBadge = document.createElement('span');
    deepBadge.className = 'daily-deep-badge';
    deepBadge.textContent = `Deep selected: ${deepSelected} / ${DEEP_BUDGET}`;
    const deepWarn = document.createElement('span');
    deepWarn.className = 'daily-deep-warning';
    deepWarn.textContent = 'Over your 2-deep cap — consider swapping one out for recovery.';
    deepWarn.hidden = !overCap;
    deepSummary.append(deepBadge, deepWarn);
    dailyBody.appendChild(deepSummary);

    // 3. Reorderable sequence of selected cards for Today
    const list = document.createElement('div');
    list.className = 'daily-sequence-list';
    let draggedId = null;

    items.forEach((item, idx) => {
      const swipeWrap = document.createElement('div');
      swipeWrap.className = 'daily-swipe-wrap';
      swipeWrap.dataset.itemId = item.id;
      swipeWrap.draggable = true;

      const row = document.createElement('div');
      row.className = 'daily-item' + (item.done ? ' is-done' : '');

      function toggleItemDone() {
        let nextDone = !item.done;
        if (item.sourceType === 'weekly') {
          const found = findWeeklyObjective(item.id);
          if (!found) return;
          found.obj.done = !found.obj.done;
          nextDone = found.obj.done;
          syncWeeklyRowUI(item.id);
        } else {
          const ad = dailyPlan.adHoc.find(a => a.id === item.id);
          if (ad) {
            ad.done = !ad.done;
            nextDone = ad.done;
          }
        }
        updateDailyBadges();
        renderDailyDrawer();
        showToast(nextDone ? 'Task completed' : 'Marked active');
        saveNow();
      }

      function removeItem() {
        if (item.sourceType === 'weekly') {
          toggleObjectiveInToday(item.id, false);
        } else {
          const i = dailyPlan.adHoc.findIndex(a => a.id === item.id);
          if (i >= 0) {
            const gone = dailyPlan.adHoc.splice(i, 1)[0];
            dailyPlan.order = (dailyPlan.order || []).filter(id => id !== item.id);
            commit();
            showToast('One-off task deleted', {
              label: 'Undo',
              fn: () => {
                dailyPlan.adHoc.splice(Math.min(i, dailyPlan.adHoc.length), 0, gone);
                if (!dailyPlan.order.includes(gone.id)) dailyPlan.order.push(gone.id);
                commit();
              }
            });
          }
        }
      }

      // Drag-and-drop sequence reordering
      swipeWrap.addEventListener('dragstart', e => {
        if (document.activeElement && document.activeElement.classList.contains('daily-step-input')) {
          e.preventDefault();
          return;
        }
        draggedId = item.id;
        swipeWrap.classList.add('is-dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', item.id);
        }
      });
      swipeWrap.addEventListener('dragend', () => {
        draggedId = null;
        list.querySelectorAll('.daily-swipe-wrap').forEach(el => {
          el.classList.remove('is-dragging', 'drag-over-top', 'drag-over-bottom');
        });
      });
      swipeWrap.addEventListener('dragover', e => {
        if (!draggedId || draggedId === item.id) return;
        e.preventDefault();
        const rect = swipeWrap.getBoundingClientRect();
        const isAfter = (e.clientY - rect.top) > rect.height / 2;
        swipeWrap.classList.toggle('drag-over-bottom', isAfter);
        swipeWrap.classList.toggle('drag-over-top', !isAfter);
      });
      swipeWrap.addEventListener('dragleave', () => {
        swipeWrap.classList.remove('drag-over-top', 'drag-over-bottom');
      });
      swipeWrap.addEventListener('drop', e => {
        e.preventDefault();
        const sourceId = draggedId || (e.dataTransfer ? e.dataTransfer.getData('text/plain') : null);
        const rect = swipeWrap.getBoundingClientRect();
        const isAfter = (e.clientY - rect.top) > rect.height / 2;
        swipeWrap.classList.remove('drag-over-top', 'drag-over-bottom');
        if (sourceId && sourceId !== item.id) {
          moveDailyItem(sourceId, item.id, isAfter);
        }
      });

      const dragHandle = document.createElement('button');
      dragHandle.type = 'button';
      dragHandle.className = 'daily-drag-handle';
      dragHandle.textContent = '⋮⋮';
      dragHandle.title = 'Drag to reorder';
      dragHandle.setAttribute('aria-label', 'Drag to reorder');

      const check = document.createElement('button');
      check.type = 'button';
      check.className = 'daily-check';
      check.setAttribute('aria-label', item.done ? 'Mark incomplete' : 'Mark complete');
      check.textContent = item.done ? '✓' : '';
      check.addEventListener('click', e => { e.stopPropagation(); toggleItemDone(); });

      const content = document.createElement('div');
      content.className = 'daily-item-content';

      const topMeta = document.createElement('div');
      topMeta.className = 'daily-item-top';

      const roleLbl = document.createElement('span');
      roleLbl.className = 'daily-item-role-tag';
      roleLbl.textContent = item.roleName;
      topMeta.appendChild(roleLbl);

      const txt = document.createElement('div');
      txt.className = 'daily-item-text';
      txt.textContent = item.text;

      const stepRow = document.createElement('div');
      stepRow.className = 'daily-step-row';
      const stepInput = document.createElement('input');
      stepInput.type = 'text';
      stepInput.className = 'daily-step-input';
      stepInput.placeholder = "Today's step (optional next action)…";
      stepInput.setAttribute('aria-label', `Today's step for ${item.text}`);
      stepInput.value = item.dailyStep || '';
      stepInput.addEventListener('mousedown', e => e.stopPropagation());
      stepInput.addEventListener('click', e => e.stopPropagation());
      stepInput.addEventListener('focus', () => { swipeWrap.draggable = false; });
      stepInput.addEventListener('blur', () => { swipeWrap.draggable = true; });
      stepInput.addEventListener('input', () => {
        isSampleState = false;
        const val = stepInput.value;
        item.dailyStep = val;
        if (item.sourceType === 'weekly') {
          const found = findWeeklyObjective(item.id);
          if (found) found.obj.dailyStep = val;
        } else {
          const ad = dailyPlan.adHoc.find(a => a.id === item.id);
          if (ad) ad.dailyStep = val;
        }
        scheduleSave();
      });
      stepRow.appendChild(stepInput);

      content.append(topMeta, txt, stepRow);

      const controls = document.createElement('div');
      controls.className = 'daily-item-controls';

      const effortBtn = document.createElement('button');
      effortBtn.type = 'button';
      effortBtn.className = `effort-pill ${item.effort}`;
      effortBtn.textContent = EFFORT_META[item.effort].pill;
      effortBtn.title = 'Click to cycle effort: Deep → Med → Light';
      effortBtn.addEventListener('click', e => {
        e.stopPropagation();
        isSampleState = false;
        const next = nextEffort(item.effort);
        if (item.sourceType === 'weekly') {
          const found = findWeeklyObjective(item.id);
          if (found) found.obj.effort = next;
          syncWeeklyRowUI(item.id);
        } else {
          const ad = dailyPlan.adHoc.find(a => a.id === item.id);
          if (ad) ad.effort = next;
        }
        updateDailyBadges();
        renderDailyDrawer();
        saveNow();
      });

      const moveBtns = document.createElement('div');
      moveBtns.className = 'daily-move-btns';
      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'daily-move-btn';
      upBtn.textContent = '▲';
      upBtn.title = 'Move up';
      upBtn.setAttribute('aria-label', 'Move up');
      upBtn.disabled = idx === 0;
      upBtn.addEventListener('click', e => {
        e.stopPropagation();
        if (idx > 0) moveDailyItem(item.id, items[idx - 1].id, false);
      });
      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'daily-move-btn';
      downBtn.textContent = '▼';
      downBtn.title = 'Move down';
      downBtn.setAttribute('aria-label', 'Move down');
      downBtn.disabled = idx === items.length - 1;
      downBtn.addEventListener('click', e => {
        e.stopPropagation();
        if (idx < items.length - 1) moveDailyItem(item.id, items[idx + 1].id, true);
      });
      moveBtns.append(upBtn, downBtn);

      const remBtn = document.createElement('button');
      remBtn.type = 'button';
      remBtn.className = 'daily-remove-btn';
      remBtn.textContent = '×';
      remBtn.title = item.sourceType === 'weekly' ? 'Remove from Today (keeps on Weekly board)' : 'Delete one-off task';
      remBtn.setAttribute('aria-label', 'Remove from Today');
      remBtn.addEventListener('click', e => { e.stopPropagation(); removeItem(); });

      controls.append(effortBtn, moveBtns, remBtn);
      row.append(dragHandle, check, content, controls);

      // Swipe-left action drawer inside Daily Plan
      const swipeActions = document.createElement('div');
      swipeActions.className = 'daily-swipe-actions';

      if (item.done) {
        const undoBtn = document.createElement('button');
        undoBtn.type = 'button';
        undoBtn.className = 'drawer-btn done active';
        undoBtn.textContent = 'Undo';
        undoBtn.addEventListener('click', e => { e.stopPropagation(); toggleItemDone(); });
        swipeActions.appendChild(undoBtn);
      }

      const swipeDelBtn = document.createElement('button');
      swipeDelBtn.type = 'button';
      swipeDelBtn.className = 'drawer-btn delete';
      swipeDelBtn.textContent = item.sourceType === 'weekly' ? 'Remove' : 'Delete';
      swipeDelBtn.addEventListener('click', e => { e.stopPropagation(); removeItem(); });
      swipeActions.appendChild(swipeDelBtn);

      // Tap row to dismiss an open swipe menu
      row.addEventListener('click', e => {
        if (swipeWrap.classList.contains('menu-open')) {
          e.stopPropagation();
          swipeWrap.classList.remove('menu-open');
        }
      });

      // Touch swipe right (complete/undo) & swipe left (remove/delete)
      let dStartX = 0, dStartY = 0, dCurrentX = 0, dAxis = null;
      swipeWrap.addEventListener('touchstart', e => {
        if (e.touches.length !== 1) return;
        closeAllSwipeMenus(swipeWrap);
        dStartX = e.touches[0].clientX;
        dStartY = e.touches[0].clientY;
        dCurrentX = 0;
        dAxis = null;
        swipeWrap.classList.add('dragging');
      }, { passive: true });

      swipeWrap.addEventListener('touchmove', e => {
        if (e.touches.length !== 1) return;
        const dx = e.touches[0].clientX - dStartX;
        const dy = e.touches[0].clientY - dStartY;
        if (!dAxis) {
          if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
          dAxis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
        }
        if (dAxis !== 'x') return;
        e.preventDefault();
        dCurrentX = dx;
        if (dx > 0) {
          row.style.transform = `translateX(${Math.min(96, dx)}px)`;
        } else {
          row.style.transform = 'translateX(0)';
        }
      }, { passive: false });

      swipeWrap.addEventListener('touchend', () => {
        swipeWrap.classList.remove('dragging');
        if (dAxis !== 'x') { dAxis = null; dCurrentX = 0; return; }
        row.style.transform = 'translateX(0)';
        if (dCurrentX >= 64) {
          swipeWrap.classList.remove('menu-open');
          toggleItemDone();
        } else if (dCurrentX <= -42) {
          swipeWrap.classList.add('menu-open');
        } else {
          swipeWrap.classList.remove('menu-open');
        }
        dAxis = null;
        dCurrentX = 0;
      });

      swipeWrap.addEventListener('touchcancel', () => {
        swipeWrap.classList.remove('dragging');
        row.style.transform = 'translateX(0)';
        dAxis = null;
        dCurrentX = 0;
      });

      swipeWrap.append(row, swipeActions);
      list.appendChild(swipeWrap);
    });

    dailyBody.appendChild(list);
  }

  dailySelectFab.addEventListener('click', () => setSelectTodayMode(!selectTodayMode));
  dailyOpenFab.addEventListener('click', () => (dailyOpen ? closeDailyDrawer() : openDailyDrawer()));
  selectModeOpenDaily.addEventListener('click', openDailyDrawer);
  selectModeDone.addEventListener('click', () => setSelectTodayMode(false));
  dailyPickWeeklyBtn.addEventListener('click', () => setSelectTodayMode(true));
  dailyCloseBtn.addEventListener('click', closeDailyDrawer);
  dailyBackdrop.addEventListener('click', closeDailyDrawer);

  // Drag-down-to-close on mobile Daily Plan bottom sheet
  attachSheetDragClose({
    sheetEl: dailyDrawer,
    backdropEl: dailyBackdrop,
    handles: [dailyGrabArea, dailyHeader],
    isOpen: () => dailyOpen,
    onClose: closeDailyDrawer,
    xOffset: '0px',
    onlyMobile: true
  });

  dailyQuickEffortBtn.addEventListener('click', () => {
    quickAddEffort = nextEffort(quickAddEffort);
    dailyQuickEffortBtn.className = `effort-pill ${quickAddEffort}`;
    dailyQuickEffortBtn.textContent = EFFORT_META[quickAddEffort].pill;
  });

  dailyQuickForm.addEventListener('submit', e => {
    e.preventDefault();
    const val = dailyQuickInput.value.trim();
    if (!val) return;
    checkDailyRollover(false);
    const dailyAdHocId = uid();
    dailyPlan.adHoc.push({
      id: dailyAdHocId,
      text: val,
      done: false,
      effort: quickAddEffort,
      dailyStep: ''
    });
    if (!Array.isArray(dailyPlan.order)) dailyPlan.order = [];
    dailyPlan.order.push(dailyAdHocId);
    dailyQuickInput.value = '';
    warnDeepBudget();
    commit();
  });

  // Check for midnight rollover & refresh latest cloud state when returning to tab/PWA
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      if (checkDailyRollover(true)) {
        render(true);
        if (dailyOpen) renderDailyDrawer();
        updateDailyBadges();
      }
      if (hasSupabaseSession && appInitialized) {
        refreshFromCloud({ manual: false });
      }
    }
  });
  window.addEventListener('focus', () => {
    if (hasSupabaseSession && appInitialized) {
      refreshFromCloud({ manual: false });
    }
  });

  // ─────────────────────────────────────────────
  // SUPABASE AUTH & GOOGLE DOC MIRRORING
  // ─────────────────────────────────────────────
  async function signInWithGoogle() {
    if (!db) { showToast('Cloud sync unavailable'); return; }
    try {
      const { error } = await db.auth.signInWithOAuth({
        provider: 'google',
        options: {
          scopes: SCOPES,
          redirectTo: window.location.origin + window.location.pathname
        }
      });
      if (error) showToast('Sign-in failed');
    } catch (e) {
      showToast('Sign-in error');
    }
  }
  googleSignInBtn.addEventListener('click', signInWithGoogle);

  async function ensureSession() {
    if (!db) return null;
    try {
      const { data: { session } } = await db.auth.getSession();
      return session || null;
    } catch {
      return null;
    }
  }

  function formatPlannerPlainText() {
    const now = new Date().toLocaleString();
    const lines = [
      'WEEKLY PLANNER SYNC (v4)',
      '(One-way mirror from the app: edits made here are overwritten)',
      `Last Updated: ${now}`,
      '',
      'Idea of the Week:',
      qotw ? qotw.trim() : '(None set)'
    ];

    const todayItems = getTodayItems();
    if (todayItems.length > 0) {
      lines.push('', `DAILY PLAN (${dailyPlan.date || todayKey()}):`);
      todayItems.forEach((i, idx) => {
        const energy = EFFORT_META[i.effort]?.pill || i.effort;
        lines.push(`  ${idx + 1}. [${i.done ? 'x' : ' '}] [${energy}] ${i.text} (${i.roleName})`);
        if (i.dailyStep && i.dailyStep.trim()) {
          lines.push(`     → Today's step: ${i.dailyStep.trim()}`);
        }
      });
    }

    lines.push('', 'ROLES & OBJECTIVES:');
    if (roles.length === 0) {
      lines.push('(No roles added yet)');
    } else {
      roles.forEach(role => {
        lines.push('', `[${role.name}]`);
        const validObjs = (role.objectives || []).filter(o => o.text.trim());
        if (validObjs.length === 0) {
          lines.push('  - (No objectives)');
        } else {
          validObjs.forEach(obj => {
            const energy = EFFORT_META[normalizeEffort(obj.effort)]?.pill || 'Med';
            lines.push(`  - [${obj.done ? 'x' : ' '}] [${energy}] ${obj.text.trim()}`);
          });
        }
      });
    }
    return lines.join('\n');
  }

  async function ensureSyncDoc() {
    if (!accessToken) return null;
    if (syncDocId && docVerified) return syncDocId;
    if (syncDocId) {
      try {
        const check = await fetch(`https://www.googleapis.com/drive/v3/files/${syncDocId}?fields=id,trashed`, {
          headers: { Authorization: `Bearer ${accessToken}` }
        });
        if (check.ok) {
          const meta = await check.json();
          if (!meta.trashed) { docVerified = true; return syncDocId; }
        }
      } catch (e) {}
      syncDocId = null;
      safeStorageRemove(DOC_ID_KEY);
    }
    try {
      const q = encodeURIComponent(`name = '${DOC_TITLE}' and mimeType = 'application/vnd.google-apps.document' and trashed = false`);
      const searchRes = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=1`, {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      if (searchRes.ok) {
        const searchData = await searchRes.json();
        if (searchData.files && searchData.files.length > 0) {
          syncDocId = searchData.files[0].id;
          safeStorageSet(DOC_ID_KEY, syncDocId);
          docVerified = true;
          return syncDocId;
        }
      }
    } catch (e) {}
    try {
      const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: DOC_TITLE, mimeType: 'application/vnd.google-apps.document' })
      });
      if (createRes.ok) {
        const created = await createRes.json();
        syncDocId = created.id;
        safeStorageSet(DOC_ID_KEY, syncDocId);
        docVerified = true;
        return syncDocId;
      }
    } catch (e) {}
    return null;
  }

  async function syncToGoogleDoc() {
    if (!accessToken) return false;
    const docId = await ensureSyncDoc();
    if (!docId) return false;
    try {
      const uploadRes = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${docId}?uploadType=media`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'text/plain; charset=UTF-8' },
        body: formatPlannerPlainText()
      });
      if (uploadRes.ok) docDirty = false;
      if (uploadRes.status === 404) docVerified = false;
      return uploadRes.ok;
    } catch (e) {
      return false;
    }
  }

  // ─────────────────────────────────────────────
  // PERSISTENCE
  // ─────────────────────────────────────────────
  function setSyncStatus(text) {
    if (syncBadge) syncBadge.textContent = text;
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    setSyncStatus('Saving…');
    saveTimer = setTimeout(saveNow, 600);
  }

  async function saveNow() {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (isSaving) { queuedSave = true; return; }
    isSaving = true;

    const localState = {
      roles,
      qotw,
      theme: currentTheme,
      colorTheme: currentPalette,
      bgIdx: currentBgIdx,
      weekStart,
      archive,
      dailyPlan,
      blocks,
      updatedAt: Date.now()
    };
    safeStorageSet(storageKey, JSON.stringify(localState));
    localUpdatedAt = localState.updatedAt;

    try {
      setSyncStatus('Saving…');
      const session = await ensureSession();
      if (!session) throw new Error('No Supabase session');
      if (isSampleState) {
        setSyncStatus('Synced');
        return;
      }
      const { error } = await db
        .from('planner_data')
        .upsert({ user_id: session.user.id, content: localState, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
      if (error) throw error;
      unsynced = false;
      retryDelay = 15000;
      cloudVersion++;
      setSyncStatus('Saved to cloud');
      if (accessToken) scheduleDocSync();
      else docDirty = true;
    } catch (e) {
      unsynced = true;
      if (!navigator.onLine) setSyncStatus('Offline · saved on device');
      else if (e && e.message === 'No Supabase session') setSyncStatus('Saved on device · sign in to sync');
      else {
        setSyncStatus('Sync failed · retrying');
        clearTimeout(retryTimer);
        retryTimer = setTimeout(saveNow, retryDelay);
        retryDelay = Math.min(120000, retryDelay * 1.5);
      }
    } finally {
      isSaving = false;
      if (queuedSave) { queuedSave = false; saveNow(); }
    }
  }

  function scheduleDocSync() { clearTimeout(docTimer); docTimer = setTimeout(syncToGoogleDoc, 8000); }
  window.addEventListener('online', () => saveNow());

  function withTimeout(promise, ms = 8000) {
    let timer;
    return Promise.race([
      promise,
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Request timed out')), ms); })
    ]).finally(() => clearTimeout(timer));
  }

  async function loadStateFromCloud(existingSession = undefined) {
    let local = null;
    try { local = JSON.parse(safeStorageGet(storageKey)); } catch {}
    if (local && local.isSample) local = null;
    try {
      const session = existingSession !== undefined ? existingSession : await ensureSession();
      if (!session) throw new Error('No Supabase session');
      const query = db.from('planner_data').select('content').eq('user_id', session.user.id).maybeSingle();
      const { data, error } = await withTimeout(query, 8000);
      if (error) throw error;
      const cloud = data && data.content && Object.keys(data.content).length > 0 ? data.content : null;
      cloudLoadedWithSession = true;
      lastCloudCheckAt = Date.now();
      const localTs = Math.max(local?.updatedAt || 0, localUpdatedAt || 0);
      const cloudTs = cloud?.updatedAt || 0;
      if (local && (!cloud || localTs > cloudTs)) {
        pushAfterLoad = true;
        setSyncStatus('Syncing local changes…');
        return { state: local, source: 'local', changed: false };
      }
      setSyncStatus('Synced');
      if (cloud) {
        const changed = !local || cloudTs !== localTs;
        return { state: cloud, source: 'cloud', changed };
      }
      return { state: null, source: 'empty', changed: false };
    } catch (e) {
      if (e && e.message === 'No Supabase session') {
        setSyncStatus(navigator.onLine ? 'Saved on device · sign in to sync' : 'Offline · saved on device');
      } else if (e && e.message === 'Request timed out') {
        setSyncStatus('Slow connection · using saved copy');
      } else {
        console.warn('Cloud load failed:', e);
        setSyncStatus(navigator.onLine ? 'Sync paused · using saved copy' : 'Offline · saved on device');
      }
      return { state: local, source: 'error', changed: false };
    }
  }

  // ─────────────────────────────────────────────
  // AUTO-RESIZE & IDEA OF THE WEEK
  // ─────────────────────────────────────────────
  function autoResize(ta) {
    ta.style.height = 'auto';
    ta.style.height = ta.scrollHeight + 'px';
  }

  qotwTextarea.addEventListener('input', () => {
    autoResize(qotwTextarea);
    qotw = qotwTextarea.value;
    scheduleSave();
  });

  function restoreQotw(text) {
    qotw = text || '';
    qotwTextarea.value = qotw;
    requestAnimationFrame(() => autoResize(qotwTextarea));
  }

  // ─────────────────────────────────────────────
  // CALENDAR (6 AM – 11 PM Bottom Sheet)
  // ─────────────────────────────────────────────
  const CAL_START_HOUR = 6;
  const CAL_END_HOUR   = 23;
  const CAL_HOUR_PX    = 56;

  function isMobileCal() {
    return window.matchMedia('(max-width: 640px)').matches;
  }

  function getWeekBounds(offset = calWeekOffset) {
    const now = new Date();
    const sunday = new Date(now);
    sunday.setHours(0, 0, 0, 0);
    sunday.setDate(now.getDate() - now.getDay() + offset * 7);
    const saturday = new Date(sunday);
    saturday.setDate(sunday.getDate() + 6);
    saturday.setHours(23, 59, 59, 999);
    return { sunday, saturday };
  }
  function isSameDay(a, b) { return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }
  function fmtTime(dateStr) {
    const d = new Date(dateStr); if (isNaN(d)) return '';
    let h = d.getHours(); const m = d.getMinutes(); const ampm = h >= 12 ? 'pm' : 'am';
    h = h % 12 || 12; return `${h}${m ? ':' + String(m).padStart(2, '0') : ''}${ampm}`;
  }
  function fmtHourLabel(h) {
    const ampm = h >= 12 ? 'PM' : 'AM';
    const hr = h % 12 || 12;
    return `${hr} ${ampm}`;
  }

  function hideCalPopover() { calPopover.classList.remove('open'); }
  function showCalPopover(ev, anchorEl) {
    calPopTitle.textContent = ev.summary || 'Untitled';
    if (ev.start?.dateTime) {
      const d = new Date(ev.start.dateTime);
      const endStr = ev.end?.dateTime ? ` – ${fmtTime(ev.end.dateTime)}` : '';
      calPopMeta.textContent = `${DAY_NAMES[d.getDay()]}, ${MONTH_NAMES[d.getMonth()]} ${d.getDate()} · ${fmtTime(ev.start.dateTime)}${endStr}`;
    } else if (ev.start?.date) {
      const d = new Date(ev.start.date + 'T00:00:00');
      calPopMeta.textContent = `${DAY_NAMES[d.getDay()]}, ${MONTH_NAMES[d.getMonth()]} ${d.getDate()} · All day`;
    } else {
      calPopMeta.textContent = '';
    }
    calPopDesc.textContent = ev.description ? ev.description.replace(/<[^>]*>/g, '') : '';
    calPopDesc.style.display = calPopDesc.textContent ? 'block' : 'none';
    if (ev.htmlLink) {
      calPopLink.href = ev.htmlLink;
      calPopLink.style.display = 'inline-block';
    } else {
      calPopLink.style.display = 'none';
    }

    calPopover.classList.add('open');
    const rect = anchorEl.getBoundingClientRect();
    const popW = Math.min(300, window.innerWidth * 0.88);
    const popH = calPopover.offsetHeight || 160;
    let left = rect.left + rect.width / 2 - popW / 2;
    let top = rect.bottom + 8;
    if (left < 12) left = 12;
    if (left + popW > window.innerWidth - 12) left = window.innerWidth - popW - 12;
    if (top + popH > window.innerHeight - 12) top = Math.max(16, rect.top - popH - 8);
    calPopover.style.left = `${left}px`;
    calPopover.style.top = `${top}px`;
  }
  calPopClose.addEventListener('click', hideCalPopover);

  function layoutDayEvents(timedEvents) {
    const items = timedEvents.map(ev => {
      const s = new Date(ev.start.dateTime);
      const e = ev.end?.dateTime ? new Date(ev.end.dateTime) : new Date(s.getTime() + 30 * 60000);
      const startMin = s.getHours() * 60 + s.getMinutes();
      const endMin = isSameDay(s, e) ? Math.max(startMin + 20, e.getHours() * 60 + e.getMinutes()) : 24 * 60;
      return { ev, startMin, endMin, col: 0, totalCols: 1 };
    }).sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);

    let cluster = [];
    let clusterEnd = -1;
    function flushCluster() {
      if (!cluster.length) return;
      const cols = [];
      cluster.forEach(item => {
        let placed = false;
        for (let i = 0; i < cols.length; i++) {
          if (cols[i] <= item.startMin) {
            cols[i] = item.endMin;
            item.col = i;
            placed = true;
            break;
          }
        }
        if (!placed) {
          item.col = cols.length;
          cols.push(item.endMin);
        }
      });
      cluster.forEach(item => { item.totalCols = cols.length; });
      cluster = [];
    }
    items.forEach(item => {
      if (cluster.length && item.startMin >= clusterEnd) {
        flushCluster();
        clusterEnd = -1;
      }
      cluster.push(item);
      if (item.endMin > clusterEnd) clusterEnd = item.endMin;
    });
    flushCluster();
    return items;
  }

  function scrollCalToNow() {
    const now = new Date();
    const minFromStart = (now.getHours() - CAL_START_HOUR) * 60 + now.getMinutes();
    const targetY = (minFromStart / 60) * CAL_HOUR_PX - calGridScroll.clientHeight * 0.35;
    calGridScroll.scrollTop = Math.max(0, targetY);
  }

  function blockToPseudoEvent(b) {
    const f = findWeeklyObjective(b.objId);
    const [y, m, d] = b.date.split('-').map(Number);
    const startDt = new Date(y, m - 1, d, Math.floor(b.start / 60), b.start % 60);
    const endDt = new Date(startDt.getTime() + b.dur * 60000);
    return {
      id: `block-${b.id}`,
      summary: f ? f.obj.text : 'Focus Block',
      description: f ? `Planned focus block (${f.role.name})` : 'Planned focus block',
      start: { dateTime: startDt.toISOString() },
      end: { dateTime: endDt.toISOString() },
      _isPlanBlock: true
    };
  }

  function renderCalendar(shouldScroll = false, slideDir = null) {
    hideCalPopover();
    const { sunday, saturday } = getWeekBounds(calWeekOffset);
    const today = new Date();
    const mobile = isMobileCal();
    const fmt = d => `${MONTH_NAMES[d.getMonth()]} ${d.getDate()}`;
    calTitle.textContent = mobile
      ? `${DAY_NAMES[calSelectedDayIdx]}, ${fmt(new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + calSelectedDayIdx))}`
      : `${fmt(sunday)} – ${fmt(saturday)}`;

    const combinedEvents = calEvents.concat(blocks.map(blockToPseudoEvent));

    // Build mobile 7-day pill strip
    calMobileStrip.innerHTML = '';
    for (let i = 0; i < 7; i++) {
      const day = new Date(sunday); day.setDate(sunday.getDate() + i);
      const hasEv = combinedEvents.some(ev => {
        const s = ev.start?.dateTime ? new Date(ev.start.dateTime) : ev.start?.date ? new Date(ev.start.date + 'T00:00:00') : null;
        return s && isSameDay(s, day);
      });
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = 'cal-day-pill' + (isSameDay(day, today) ? ' is-today' : '') + (i === calSelectedDayIdx ? ' active' : '') + (hasEv ? ' has-events' : '');
      pill.innerHTML = `<span>${DAY_NAMES[i][0]}</span><span class="pill-num">${day.getDate()}</span><span class="pill-dot"></span>`;
      pill.addEventListener('click', () => {
        const dir = i > calSelectedDayIdx ? 'right' : i < calSelectedDayIdx ? 'left' : null;
        calSelectedDayIdx = i;
        renderCalendar(false, dir);
      });
      calMobileStrip.appendChild(pill);
    }

    const visibleIndices = mobile ? [calSelectedDayIdx] : [0,1,2,3,4,5,6];

    // Desktop column headers
    calColHeaders.innerHTML = '<div></div>';
    visibleIndices.forEach(i => {
      const day = new Date(sunday); day.setDate(sunday.getDate() + i);
      const h = document.createElement('div'); h.className = 'cal-col-header';
      h.innerHTML = `<span>${DAY_NAMES[day.getDay()]}</span><span class="cal-col-num${isSameDay(day, today) ? ' today' : ''}">${day.getDate()}</span>`;
      calColHeaders.appendChild(h);
    });

    // All-day strip
    calAlldayBar.innerHTML = '';
    let hasAnyAllDay = false;
    const allDayLabel = document.createElement('div'); allDayLabel.className = 'cal-allday-label'; allDayLabel.textContent = 'All day';
    calAlldayBar.appendChild(allDayLabel);
    visibleIndices.forEach(i => {
      const day = new Date(sunday); day.setDate(sunday.getDate() + i);
      const cell = document.createElement('div'); cell.className = 'cal-allday-cell';
      const allDayEvs = calEvents.filter(ev => !ev.start?.dateTime && ev.start?.date && isSameDay(new Date(ev.start.date + 'T00:00:00'), day));
      allDayEvs.forEach(ev => {
        hasAnyAllDay = true;
        const chip = document.createElement('div'); chip.className = 'cal-allday-chip';
        chip.textContent = ev.summary || 'Untitled';
        chip.addEventListener('click', e => { e.stopPropagation(); showCalPopover(ev, chip); });
        cell.appendChild(chip);
      });
      calAlldayBar.appendChild(cell);
    });
    calAlldayBar.classList.toggle('visible', hasAnyAllDay);

    // 6 AM – 11 PM time grid
    calGridInner.innerHTML = '';
    const timeCol = document.createElement('div'); timeCol.className = 'cal-time-col';
    for (let h = CAL_START_HOUR; h <= CAL_END_HOUR; h++) {
      const lbl = document.createElement('div'); lbl.className = 'cal-hour-label';
      lbl.textContent = fmtHourLabel(h);
      timeCol.appendChild(lbl);
    }
    calGridInner.appendChild(timeCol);

    const gridStartMin = CAL_START_HOUR * 60;
    const gridEndMin = (CAL_END_HOUR + 1) * 60;

    visibleIndices.forEach(i => {
      const day = new Date(sunday); day.setDate(sunday.getDate() + i);
      const col = document.createElement('div'); col.className = 'cal-day-col';
      for (let h = CAL_START_HOUR; h <= CAL_END_HOUR; h++) {
        const line = document.createElement('div'); line.className = 'cal-hour-line';
        col.appendChild(line);
      }

      if (isSameDay(day, today)) {
        const nowMin = today.getHours() * 60 + today.getMinutes();
        if (nowMin >= gridStartMin && nowMin <= gridEndMin) {
          const nowLine = document.createElement('div'); nowLine.className = 'cal-now-line';
          nowLine.style.top = `${((nowMin - gridStartMin) / 60) * CAL_HOUR_PX}px`;
          col.appendChild(nowLine);
        }
      }

      const timedEvs = combinedEvents.filter(ev => ev.start?.dateTime && isSameDay(new Date(ev.start.dateTime), day));
      const laidOut = layoutDayEvents(timedEvs);
      laidOut.forEach(({ ev, startMin, endMin, col: cIdx, totalCols }) => {
        if (endMin <= gridStartMin || startMin >= gridEndMin) return;
        const clampedStart = Math.max(startMin, gridStartMin);
        const clampedEnd = Math.min(endMin, gridEndMin);
        const top = ((clampedStart - gridStartMin) / 60) * CAL_HOUR_PX;
        const height = Math.max(20, ((clampedEnd - clampedStart) / 60) * CAL_HOUR_PX);
        const widthPct = 100 / totalCols;

        const block = document.createElement('div');
        block.className = 'cal-block' + (ev._isPlanBlock ? ' is-plan-block' : '');
        block.style.top = `${top}px`;
        block.style.height = `${height}px`;
        block.style.left = `calc(${cIdx * widthPct}% + 2px)`;
        block.style.width = `calc(${widthPct}% - 4px)`;
        const titleEl = document.createElement('div');
        titleEl.className = 'cal-block-title';
        titleEl.textContent = ev.summary || 'Untitled';
        const timeEl = document.createElement('div');
        timeEl.className = 'cal-block-time';
        timeEl.textContent = fmtTime(ev.start.dateTime);
        block.appendChild(titleEl);
        block.appendChild(timeEl);
        block.addEventListener('click', e => { e.stopPropagation(); showCalPopover(ev, block); });
        col.appendChild(block);
      });
      calGridInner.appendChild(col);
    });
    calGridInner.style.transition = '';
    calGridInner.style.transform = '';
    calGridInner.classList.remove('slide-from-right', 'slide-from-left');
    if (slideDir === 'right' || slideDir === 'left') {
      void calGridInner.offsetWidth;
      calGridInner.classList.add(slideDir === 'right' ? 'slide-from-right' : 'slide-from-left');
    }
    if (shouldScroll) requestAnimationFrame(scrollCalToNow);
  }

  function updateCalNowLine() {
    const line = calGridInner.querySelector('.cal-now-line');
    if (!line) return;
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const gridStartMin = CAL_START_HOUR * 60;
    const gridEndMin = (CAL_END_HOUR + 1) * 60;
    if (nowMin >= gridStartMin && nowMin <= gridEndMin) {
      line.style.display = '';
      line.style.top = `${((nowMin - gridStartMin) / 60) * CAL_HOUR_PX}px`;
    } else {
      line.style.display = 'none';
    }
  }

  function openCalSheet() {
    if (dailyOpen) closeDailyDrawer();
    if (selectTodayMode) setSelectTodayMode(false);
    calOpen = true;
    calSheet.classList.remove('dragging-sheet');
    calSheet.style.transform = '';
    calBackdrop.style.transition = '';
    calBackdrop.style.opacity = '';
    calSheet.classList.add('open');
    calBackdrop.classList.add('open');
    calToggleBtn.classList.add('active');
    renderCalendar(true);
    clearInterval(calNowTimer);
    calNowTimer = setInterval(updateCalNowLine, 60000);
  }
  function closeCalSheet() {
    calOpen = false;
    calSheet.classList.remove('dragging-sheet');
    calSheet.style.transform = '';
    calBackdrop.style.transition = '';
    calBackdrop.style.opacity = '';
    calSheet.classList.remove('open');
    calBackdrop.classList.remove('open');
    calToggleBtn.classList.remove('active');
    hideCalPopover();
    clearInterval(calNowTimer);
    calNowTimer = null;
  }

  // Drag-down-to-close on Calendar grab handle and empty header space
  attachSheetDragClose({
    sheetEl: calSheet,
    backdropEl: calBackdrop,
    handles: [calGrabArea, calSheetHeader],
    isOpen: () => calOpen,
    onClose: closeCalSheet,
    xOffset: '-50%',
    onlyMobile: false
  });

  calToggleBtn.addEventListener('click', () => (calOpen ? closeCalSheet() : openCalSheet()));
  calBackdrop.addEventListener('click', closeCalSheet);
  calCloseBtn.addEventListener('click', closeCalSheet);
  calPrevBtn.addEventListener('click', () => { calWeekOffset--; if (accessToken) fetchEvents(); else renderCalendar(false); });
  calNextBtn.addEventListener('click', () => { calWeekOffset++; if (accessToken) fetchEvents(); else renderCalendar(false); });
  calTodayBtn.addEventListener('click', () => {
    calWeekOffset = 0;
    calSelectedDayIdx = new Date().getDay();
    if (accessToken) fetchEvents(true);
    else renderCalendar(true);
  });
  window.addEventListener('resize', () => {
    syncHeaderHeight();
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      resizeAllObjectiveTextareas();
      if (calOpen) renderCalendar(false);
    }, 120);
  });
  calGridScroll.addEventListener('click', hideCalPopover);

  // Mobile swipe left/right inside grid to switch days with live drag + slide animation
  let cgStartX = 0, cgStartY = 0, cgAxis = null, cgDeltaX = 0;
  function resetCalSwipe() {
    cgAxis = null;
    cgDeltaX = 0;
    calGridInner.style.transition = 'transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)';
    calGridInner.style.transform = '';
    setTimeout(() => { calGridInner.style.transition = ''; }, 220);
  }

  calGridScroll.addEventListener('touchstart', e => {
    if (!isMobileCal() || e.touches.length !== 1) return;
    cgStartX = e.touches[0].clientX;
    cgStartY = e.touches[0].clientY;
    cgAxis = null;
    cgDeltaX = 0;
    calGridInner.style.transition = 'none';
  }, { passive: true });

  calGridScroll.addEventListener('touchmove', e => {
    if (!isMobileCal() || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - cgStartX;
    const dy = e.touches[0].clientY - cgStartY;
    if (!cgAxis) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      cgAxis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    }
    if (cgAxis === 'x') {
      e.preventDefault();
      cgDeltaX = dx;
      calGridInner.style.transform = `translateX(${dx * 0.65}px)`;
    }
  }, { passive: false });

  calGridScroll.addEventListener('touchend', () => {
    if (!isMobileCal()) { cgAxis = null; return; }
    const axis = cgAxis;
    const dx = cgDeltaX;
    cgAxis = null;
    cgDeltaX = 0;
    if (axis !== 'x') { calGridInner.style.transition = ''; return; }

    if (dx <= -48) {
      if (calSelectedDayIdx < 6) {
        calSelectedDayIdx++;
        renderCalendar(false, 'right');
      } else {
        calSelectedDayIdx = 0;
        calWeekOffset++;
        if (accessToken) fetchEvents(false, 'right'); else renderCalendar(false, 'right');
      }
    } else if (dx >= 48) {
      if (calSelectedDayIdx > 0) {
        calSelectedDayIdx--;
        renderCalendar(false, 'left');
      } else {
        calSelectedDayIdx = 6;
        calWeekOffset--;
        if (accessToken) fetchEvents(false, 'left'); else renderCalendar(false, 'left');
      }
    } else {
      resetCalSwipe();
    }
  });

  calGridScroll.addEventListener('touchcancel', () => {
    if (!isMobileCal()) { cgAxis = null; return; }
    resetCalSwipe();
  });

  async function fetchWeekEvents(offset) {
    const { sunday, saturday } = getWeekBounds(offset);
    const h = { headers: { Authorization: `Bearer ${accessToken}` } };
    const base = 'https://www.googleapis.com/calendar/v3/calendars/';
    const qs = `events?timeMin=${encodeURIComponent(sunday.toISOString())}&timeMax=${encodeURIComponent(saturday.toISOString())}&singleEvents=true&orderBy=startTime&maxResults=250`;
    let cals = [{ id: 'primary' }];
    try {
      const r = await fetch('https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=reader', h);
      if (r.status === 401) throw 401;
      const sel = ((await r.json()).items || []).filter(c => c.selected);
      if (sel.length) cals = sel;
    } catch (e) { if (e === 401) throw e; }
    const lists = await Promise.all(cals.map(async c => {
      let items = [], tok = '';
      do {
        const r = await fetch(`${base}${encodeURIComponent(c.id)}/${qs}${tok ? '&pageToken=' + tok : ''}`, h);
        if (r.status === 401) throw 401;
        const d = await r.json(); items = items.concat(d.items || []); tok = d.nextPageToken || '';
      } while (tok);
      return items;
    }));
    const seen = new Set();
    return lists.flat().filter(ev => !seen.has(ev.id) && seen.add(ev.id))
      .sort((a, b) => new Date(a.start?.dateTime || a.start?.date) - new Date(b.start?.dateTime || b.start?.date));
  }

  function prefetchAdjacentWeeks(offset) {
    if (!accessToken) return;
    [offset - 1, offset + 1].forEach(o => {
      if (calEventsCache.has(o) || calPrefetching.has(o)) return;
      calPrefetching.add(o);
      fetchWeekEvents(o)
        .then(items => calEventsCache.set(o, items))
        .catch(() => {})
        .finally(() => calPrefetching.delete(o));
    });
  }

  async function fetchEvents(shouldScroll = false, slideDir = null, force = false) {
    if (!accessToken) return;
    const seq = ++calFetchSeq;
    const offset = calWeekOffset;
    if (!force && calEventsCache.has(offset)) {
      calEvents = calEventsCache.get(offset);
      calStatus.textContent = `${calEvents.length} event${calEvents.length !== 1 ? 's' : ''} this week`;
      renderCalendar(shouldScroll, slideDir);
      prefetchAdjacentWeeks(offset);
      return;
    }
    calStatus.textContent = 'Loading…';
    try {
      const items = await fetchWeekEvents(offset);
      calEventsCache.set(offset, items);
      if (seq !== calFetchSeq) return;
      calEvents = items;
      calStatus.textContent = `${calEvents.length} event${calEvents.length !== 1 ? 's' : ''} this week`;
      renderCalendar(shouldScroll, slideDir);
      prefetchAdjacentWeeks(offset);
    } catch (e) {
      if (e === 401) {
        accessToken = null;
        clearTimeout(tokenTimer);
        updateAuthUI();
        if (!silentRefreshAttempted && tokenClient) requestSilentGoogleToken();
      } else {
        calStatus.textContent = 'Failed to load events';
      }
    }
  }

  function updateAuthUI() {
    if (!hasSupabaseSession && !accessToken) {
      googleSignInBtn.style.display = 'inline-block';
      calReconnectBtn.style.display = 'none';
      calRefreshBtn.style.display = 'none';
      calSignOutBtn.style.display = 'none';
      calStatus.textContent = 'Not connected';
    } else if (accessToken) {
      googleSignInBtn.style.display = 'none';
      calReconnectBtn.style.display = 'none';
      calRefreshBtn.style.display = 'inline-block';
      calSignOutBtn.style.display = 'inline-block';
    } else {
      googleSignInBtn.style.display = 'none';
      calReconnectBtn.style.display = 'inline-block';
      calRefreshBtn.style.display = 'none';
      calSignOutBtn.style.display = 'inline-block';
      if (!googleRefreshInFlight) {
        calStatus.textContent = 'Sync active · Cal paused';
      }
    }
  }

  async function setGoogleToken(token, expiresIn = 3600) {
    if (!token) return;
    accessToken = token;
    googleRefreshInFlight = false;
    pendingSilentRefresh = false;
    safeStorageSet('wp-gcal', '1');
    clearTimeout(tokenTimer);
    tokenTimer = setTimeout(() => requestSilentGoogleToken(), Math.max(60, expiresIn - 300) * 1000);
    updateAuthUI();
    if (appInitialized && cloudLoadedWithSession) {
      await syncToGoogleDoc();
    } else {
      docDirty = true;
    }
    fetchEvents(true, null, true);
  }

  function requestSilentGoogleToken() {
    if (googleRefreshInFlight) return;
    if (!tokenClient) {
      pendingSilentRefresh = true;
      return;
    }
    googleRefreshInFlight = true;
    silentRefreshAttempted = true;
    calStatus.textContent = 'Refreshing session…';
    try {
      tokenClient.requestAccessToken({ prompt: 'none' });
    } catch (e) {
      googleRefreshInFlight = false;
      updateAuthUI();
    }
  }

  function handleReconnectGoogle() {
    if (!tokenClient) { showToast('Google sign-in not ready'); return; }
    googleRefreshInFlight = true;
    tokenClient.requestAccessToken({ prompt: '' });
  }

  function clearGoogleState() {
    accessToken = null;
    googleRefreshInFlight = false;
    pendingSilentRefresh = false;
    silentRefreshAttempted = false;
    calEvents = [];
    calEventsCache.clear();
    safeStorageRemove('wp-gcal');
    clearTimeout(tokenTimer);
    tokenTimer = null;
  }

  function initGoogleAuth() {
    if (typeof google === 'undefined' || !google.accounts) { setTimeout(initGoogleAuth, 250); return; }
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPES,
      error_callback: () => {
        googleRefreshInFlight = false;
        updateAuthUI();
      },
      callback: async (response) => {
        googleRefreshInFlight = false;
        if (response.error) {
          updateAuthUI();
          return;
        }
        await setGoogleToken(response.access_token, response.expires_in || 3600);
      }
    });
    if (pendingSilentRefresh && !accessToken) {
      requestSilentGoogleToken();
    }
  }

  async function handleSignOut() {
    const tokenToRevoke = accessToken;
    clearGoogleState();
    hasSupabaseSession = false;
    if (tokenToRevoke && typeof google !== 'undefined' && google.accounts && google.accounts.oauth2) {
      try { google.accounts.oauth2.revoke(tokenToRevoke, () => {}); } catch (e) {}
    }
    if (db) {
      try { await db.auth.signOut(); } catch (e) {}
    }
    setSyncStatus('Saved on device · sign in to sync');
    updateAuthUI();
    renderCalendar(false);
  }
  calReconnectBtn.addEventListener('click', handleReconnectGoogle);
  calSignOutBtn.addEventListener('click', handleSignOut);
  calRefreshBtn.addEventListener('click', async () => { await syncToGoogleDoc(); fetchEvents(false, null, true); });

  // ─────────────────────────────────────────────
  // RENDER ROLES & OBJECTIVES
  // ─────────────────────────────────────────────
  function render(skipSave = false) {
    rolesContainer.innerHTML = '';

    if (roles.length === 0) {
      const e = document.createElement('div');
      e.className = 'empty-state';
      e.innerHTML = `<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="3"/><line x1="9" y1="9" x2="15" y2="9"/><line x1="9" y1="13" x2="13" y2="13"/></svg><div class="empty-title">No roles yet</div><div class="empty-sub">Add a role to start planning your week</div>`;
      rolesContainer.appendChild(e);
      updateDailyBadges();
      if (dailyOpen) renderDailyDrawer();
      if (!skipSave) saveNow();
      return;
    }

    roles.forEach((role, roleIdx) => {
      role.objectives = (role.objectives || []).map(normalizeObjective);

      const card = document.createElement('div');
      card.className = 'role-card';
      card.setAttribute('data-color', String(role.colorIdx));
      card.style.animationDelay = `${roleIdx * 0.04}s`;

      const header = document.createElement('div');
      header.className = 'card-header';

      const nameEl = document.createElement('div');
      nameEl.className = 'role-name';
      nameEl.textContent = role.name;
      nameEl.contentEditable = 'false';
      nameEl.addEventListener('blur', () => {
        const v = nameEl.textContent.trim();
        role.name = v || role.name;
        if (!v) nameEl.textContent = role.name;
        nameEl.contentEditable = 'false';
        if (dailyOpen) renderDailyDrawer();
        saveNow();
      });
      nameEl.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); nameEl.blur(); } });

      const optionsWrap = document.createElement('div');
      optionsWrap.className = 'card-options';
      const optBtn = document.createElement('button');
      optBtn.type = 'button';
      optBtn.className = 'options-btn';
      optBtn.textContent = '⋯';
      optBtn.setAttribute('aria-label', 'Role options');
      optBtn.setAttribute('aria-haspopup', 'menu');
      const menu = document.createElement('div');
      menu.className = 'options-menu';

      const renameItem = document.createElement('button');
      renameItem.type = 'button';
      renameItem.setAttribute('role', 'menuitem');
      renameItem.className = 'options-menu-item';
      renameItem.textContent = 'Rename role';
      renameItem.addEventListener('click', () => {
        menu.classList.remove('open');
        nameEl.contentEditable = 'true';
        nameEl.focus();
        const range = document.createRange();
        range.selectNodeContents(nameEl);
        window.getSelection().removeAllRanges();
        window.getSelection().addRange(range);
      });

      const removeItem = document.createElement('button');
      removeItem.type = 'button';
      removeItem.setAttribute('role', 'menuitem');
      removeItem.className = 'options-menu-item danger';
      removeItem.textContent = 'Remove role';
      removeItem.addEventListener('click', () => {
        const at = roles.findIndex(r => r.id === role.id);
        const gone = role;
        roles = roles.filter(r => r.id !== role.id);
        render();
        showToast('Role removed', {
          label: 'Undo',
          fn: () => {
            roles.splice(Math.min(Math.max(0, at), roles.length), 0, gone);
            render();
          }
        });
      });

      menu.appendChild(renameItem);
      menu.appendChild(removeItem);
      optBtn.addEventListener('click', e => {
        e.stopPropagation();
        const isOpen = menu.classList.contains('open');
        closeAllMenus();
        if (!isOpen) menu.classList.add('open');
      });
      optionsWrap.appendChild(optBtn);
      optionsWrap.appendChild(menu);
      header.appendChild(nameEl);
      header.appendChild(optionsWrap);

      const objList = document.createElement('div');
      objList.className = 'objectives-list';

      function buildObjectiveRow(objData) {
        const inToday = dailyPlan.pickedIds.includes(objData.id);
        const hasBlock = blocks.some(x => x.objId === objData.id);
        const swipeWrap = document.createElement('div');
        swipeWrap.className = 'objective-swipe-wrap' + (objData.done ? ' is-done' : '') + (inToday ? ' in-today' : '');
        swipeWrap.dataset.objId = objData.id;

        const row = document.createElement('div');
        row.className = 'objective-row';

        const todayDot = document.createElement('span');
        todayDot.className = 'today-dot-indicator';
        todayDot.setAttribute('aria-hidden', 'true');

        row.addEventListener('click', e => {
          if (selectTodayMode) {
            e.preventDefault();
            e.stopPropagation();
            toggleObjectiveInToday(objData.id, true);
            return;
          }
          if (swipeWrap.classList.contains('menu-open')) {
            swipeWrap.classList.remove('menu-open');
          }
        });

        const ta = document.createElement('textarea');
        ta.className = 'objective-textarea';
        ta.placeholder = 'Write an objective…';
        ta.setAttribute('aria-label', 'Objective');
        ta.rows = 1;
        ta.value = objData.text;
        autoResize(ta);

        ta.addEventListener('focus', () => {
          if (swipeWrap.classList.contains('menu-open')) {
            swipeWrap.classList.remove('menu-open');
          }
        });

        ta.addEventListener('input', () => {
          isSampleState = false;
          autoResize(ta);
          objData.text = ta.value;
          updateDailyBadges();
          if (dailyOpen) renderDailyDrawer();
          scheduleSave();
        });

        ta.addEventListener('keydown', e => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); toggleDone(); return; }
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            isSampleState = false;
            const ci = role.objectives.findIndex(o => o.id === objData.id);
            const created = { id: uid(), text: '', done: false, effort: 'medium', carried: 0, dailyStep: '' };
            role.objectives.splice(ci + 1, 0, created);
            const newWrap = buildObjectiveRow(created);
            objList.insertBefore(newWrap, swipeWrap.nextSibling);
            newWrap.querySelector('textarea').focus();
            saveNow();
          }
        });

        const actionsZone = document.createElement('div');
        actionsZone.className = 'objective-actions-zone';

        const moreHint = document.createElement('button');
        moreHint.type = 'button';
        moreHint.className = 'objective-more-hint';
        moreHint.textContent = '⋯';
        moreHint.setAttribute('aria-label', 'Objective actions');
        moreHint.addEventListener('click', e => {
          e.stopPropagation();
          const wasOpen = swipeWrap.classList.contains('menu-open');
          closeAllSwipeMenus();
          if (!wasOpen) swipeWrap.classList.add('menu-open');
        });

        const drawer = document.createElement('div');
        drawer.className = 'objective-drawer';

        const todayBtn = document.createElement('button');
        todayBtn.type = 'button';
        todayBtn.className = 'drawer-btn today' + (inToday ? ' active' : '');
        todayBtn.textContent = inToday ? 'In Today' : '+ Today';

        const blockBtn = document.createElement('button');
        blockBtn.type = 'button';
        blockBtn.className = 'drawer-btn block' + (hasBlock ? ' active' : '');
        blockBtn.textContent = hasBlock ? 'Blocked' : 'Block time';

        const doneBtn = document.createElement('button');
        doneBtn.type = 'button';
        doneBtn.className = 'drawer-btn done' + (objData.done ? ' active' : '');
        doneBtn.textContent = objData.done ? 'Undo' : 'Done';

        const drawerDelBtn = document.createElement('button');
        drawerDelBtn.type = 'button';
        drawerDelBtn.className = 'drawer-btn delete';
        drawerDelBtn.textContent = 'Delete';

        function toggleDone() {
          const nextDone = !objData.done;
          objData.done = nextDone;
          syncWeeklyRowUI(objData.id);
          swipeWrap.classList.remove('menu-open');
          row.style.transform = 'translateX(0)';
          updateDailyBadges();
          if (dailyOpen) renderDailyDrawer();
          showToast(nextDone ? 'Objective completed' : 'Marked active');
          saveNow();
        }

        function deleteObjective() {
          const ci = role.objectives.findIndex(o => o.id === objData.id);
          const removed = ci >= 0 ? role.objectives.splice(ci, 1)[0] : null;
          swipeWrap.remove();
          updateDailyBadges();
          if (dailyOpen) renderDailyDrawer();
          showToast('Objective deleted', removed && {
            label: 'Undo',
            fn: () => {
              const tr = roles.find(x => x.id === role.id);
              if (!tr) return;
              tr.objectives.splice(Math.min(Math.max(0, ci), tr.objectives.length), 0, removed);
              render();
            }
          });
          saveNow();
        }

        todayBtn.addEventListener('click', e => {
          e.stopPropagation();
          toggleObjectiveInToday(objData.id, false);
          swipeWrap.classList.remove('menu-open');
          row.style.transform = 'translateX(0)';
        });
        blockBtn.addEventListener('click', e => {
          e.stopPropagation();
          scheduleObjectiveBlock(objData.id);
          swipeWrap.classList.remove('menu-open');
          row.style.transform = 'translateX(0)';
        });
        doneBtn.addEventListener('click', e => { e.stopPropagation(); toggleDone(); });
        drawerDelBtn.addEventListener('click', e => { e.stopPropagation(); deleteObjective(); });

        drawer.appendChild(todayBtn);
        drawer.appendChild(blockBtn);
        drawer.appendChild(doneBtn);
        drawer.appendChild(drawerDelBtn);
        actionsZone.appendChild(moreHint);
        actionsZone.appendChild(drawer);

        let startX = 0, startY = 0, currentX = 0;
        let axisLocked = null;
        const COMPLETE_THRESHOLD = 68;

        swipeWrap.addEventListener('touchstart', e => {
          if (selectTodayMode || e.touches.length !== 1) return;
          closeAllSwipeMenus(swipeWrap);
          startX = e.touches[0].clientX;
          startY = e.touches[0].clientY;
          currentX = 0;
          axisLocked = null;
          swipeWrap.classList.add('dragging');
        }, { passive: true });

        swipeWrap.addEventListener('touchmove', e => {
          if (selectTodayMode || e.touches.length !== 1) return;
          const dx = e.touches[0].clientX - startX;
          const dy = e.touches[0].clientY - startY;

          if (!axisLocked) {
            if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
            axisLocked = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
          }
          if (axisLocked !== 'x') return;

          e.preventDefault();
          currentX = dx;
          if (dx > 0) {
            row.style.transform = `translateX(${Math.min(104, dx)}px)`;
          } else {
            row.style.transform = 'translateX(0)';
          }
        }, { passive: false });

        swipeWrap.addEventListener('touchend', () => {
          swipeWrap.classList.remove('dragging');
          if (selectTodayMode || axisLocked !== 'x') {
            axisLocked = null;
            currentX = 0;
            return;
          }

          row.style.transform = 'translateX(0)';
          if (currentX >= COMPLETE_THRESHOLD) {
            swipeWrap.classList.remove('menu-open');
            toggleDone();
          } else if (currentX <= -42) {
            swipeWrap.classList.add('menu-open');
          } else {
            swipeWrap.classList.remove('menu-open');
          }
          axisLocked = null;
          currentX = 0;
        });

        swipeWrap.addEventListener('touchcancel', () => {
          swipeWrap.classList.remove('dragging');
          row.style.transform = 'translateX(0)';
          axisLocked = null;
          currentX = 0;
        });

        const effortPill = document.createElement('button');
        effortPill.type = 'button';
        const curEff = normalizeEffort(objData.effort);
        effortPill.className = `effort-pill objective-effort-pill ${curEff}`;
        effortPill.textContent = EFFORT_META[curEff].pill;
        effortPill.title = 'Click to cycle energy: Deep → Med → Light';
        effortPill.setAttribute('aria-label', `Energy level: ${EFFORT_META[curEff].pill}`);
        effortPill.addEventListener('click', e => {
          e.stopPropagation();
          isSampleState = false;
          const next = nextEffort(normalizeEffort(objData.effort));
          objData.effort = next;
          effortPill.className = `effort-pill objective-effort-pill ${next}`;
          effortPill.textContent = EFFORT_META[next].pill;
          effortPill.setAttribute('aria-label', `Energy level: ${EFFORT_META[next].pill}`);
          updateDailyBadges();
          if (dailyOpen) renderDailyDrawer();
          scheduleSave();
        });

        row.appendChild(todayDot);
        row.appendChild(ta);
        row.appendChild(effortPill);
        row.appendChild(actionsZone);
        swipeWrap.appendChild(row);
        return swipeWrap;
      }

      role.objectives.forEach(obj => objList.appendChild(buildObjectiveRow(obj)));

      const addObjBtn = document.createElement('button');
      addObjBtn.className = 'add-objective-btn';
      addObjBtn.type = 'button';
      addObjBtn.textContent = '+ objective';
      addObjBtn.addEventListener('click', () => {
        const created = { id: uid(), text: '', done: false, effort: 'medium', carried: 0 };
        role.objectives.push(created);
        const newWrap = buildObjectiveRow(created);
        objList.appendChild(newWrap);
        newWrap.querySelector('textarea').focus();
        saveNow();
      });

      card.appendChild(header);
      card.appendChild(objList);
      card.appendChild(addObjBtn);
      rolesContainer.appendChild(card);
    });

    resizeAllObjectiveTextareas();
    updateDailyBadges();
    if (dailyOpen) renderDailyDrawer();
    if (!skipSave) saveNow();
  }

  // ─────────────────────────────────────────────
  // MODAL
  // ─────────────────────────────────────────────
  function openModal() {
    roleNameInput.value = '';
    modalOverlay.classList.add('open');
    setTimeout(() => roleNameInput.focus(), 50);
    return new Promise(res => { pendingResolve = res; });
  }
  function closeModal(val = null) {
    modalOverlay.classList.remove('open');
    if (pendingResolve) { pendingResolve(val); pendingResolve = null; }
  }
  cancelModal.addEventListener('click', () => closeModal(null));
  confirmModal.addEventListener('click', () => closeModal(roleNameInput.value.trim() || null));
  modalOverlay.addEventListener('click', e => { if (e.target === modalOverlay) closeModal(null); });
  roleNameInput.addEventListener('keydown', e => { if (e.key === 'Enter') confirmModal.click(); if (e.key === 'Escape') cancelModal.click(); });
  addRoleButton.addEventListener('click', async () => {
    const name = await openModal();
    if (!name) return;
    isSampleState = false;
    roles.push({ id: uid(), name, colorIdx: roles.length % NUM_COLORS, objectives: [] });
    render();
  });

  // ─────────────────────────────────────────────
  // DAILY PLAN PROMPT, WEEK ROLLOVER & HISTORY
  // ─────────────────────────────────────────────
  planBanner = document.createElement('div');
  planBanner.className = 'week-banner plan-banner';
  planBanner.hidden = true;
  rolesContainer.before(planBanner);

  const weekBanner = document.createElement('div');
  weekBanner.className = 'week-banner';
  weekBanner.hidden = true;
  rolesContainer.before(weekBanner);

  const historyEl = document.createElement('details');
  historyEl.className = 'history';
  rolesContainer.after(historyEl);

  function setupPlanPrompt() {
    if (!planBanner) return;
    const today = todayKey();
    const items = getTodayItems();
    const hasCarry = dailyPlan.carryover.length > 0;
    if (items.length > 0 || dailyPlan.promptedDate === today || roles.length === 0) {
      planBanner.hidden = true;
      return;
    }
    planBanner.hidden = false;
    planBanner.innerHTML = '';

    const textWrap = document.createElement('div');
    textWrap.className = 'plan-banner-text';
    const title = document.createElement('div');
    title.className = 'plan-banner-title';
    title.textContent = hasCarry ? `Plan today · ${dailyPlan.carryover.length} unfinished` : 'Plan today';
    const sub = document.createElement('div');
    sub.className = 'plan-banner-sub';
    sub.textContent = hasCarry
      ? 'Review carried-over tasks or pick fresh objectives for today.'
      : 'Pick a few objectives from your weekly roles to focus on today.';
    textWrap.append(title, sub);

    const actions = document.createElement('div');
    actions.className = 'plan-banner-actions';

    const goBtn = document.createElement('button');
    goBtn.type = 'button';
    goBtn.className = 'primary';
    goBtn.textContent = hasCarry ? 'Open Today' : 'Pick objectives';
    goBtn.onclick = () => {
      dailyPlan.promptedDate = today;
      planBanner.hidden = true;
      scheduleSave();
      if (hasCarry) openDailyDrawer();
      else setSelectTodayMode(true);
    };

    const laterBtn = document.createElement('button');
    laterBtn.type = 'button';
    laterBtn.textContent = 'Later';
    laterBtn.onclick = () => {
      dailyPlan.promptedDate = today;
      planBanner.hidden = true;
      scheduleSave();
    };

    actions.append(goBtn, laterBtn);
    planBanner.append(textWrap, actions);
  }

  function weekKey() {
    const d = getWeekBounds(0).sunday;
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function renderHistory() {
    historyEl.hidden = !archive.length;
    historyEl.innerHTML = '';
    const sm = document.createElement('summary');
    sm.textContent = `Past weeks (${archive.length})`;
    historyEl.appendChild(sm);
    archive.slice().reverse().forEach(w => {
      const d = document.createElement('div');
      d.className = 'history-week';
      const t = document.createElement('strong');
      t.textContent = `Week of ${w.week}`;
      d.appendChild(t);
      if (w.idea) {
        const i = document.createElement('em');
        i.textContent = w.idea;
        d.appendChild(i);
      }
      (w.items || []).forEach(it => {
        const p = document.createElement('div');
        p.textContent = `✓ ${it.role}: ${it.text}`;
        d.appendChild(p);
      });
      historyEl.appendChild(d);
    });
  }

  function setupWeek() {
    const cur = weekKey();
    renderHistory();
    if (!weekStart || weekStart === cur || dismissedWeek === cur) {
      if (!weekStart) {
        weekStart = cur;
        if (hasSupabaseSession && !isSampleState) scheduleSave();
      }
      weekBanner.hidden = true;
      return;
    }
    const objs = roles.flatMap(r => r.objectives.filter(o => o.text.trim()).map(o => ({ role: r.name, text: o.text.trim(), done: o.done })));
    const done = objs.filter(o => o.done), open = objs.length - done.length;
    if (!objs.length && !qotw.trim()) {
      weekStart = cur;
      if (hasSupabaseSession && !isSampleState) scheduleSave();
      weekBanner.hidden = true;
      return;
    }
    weekBanner.hidden = false;
    weekBanner.innerHTML = '';
    const msg = document.createElement('span');
    msg.textContent = `New week! Archive ${done.length} completed, carry over ${open} unfinished, and clear the weekly idea?`;
    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'primary';
    go.textContent = 'Start new week';
    const no = document.createElement('button');
    no.type = 'button';
    no.textContent = 'Not now';
    no.onclick = () => { dismissedWeek = cur; weekBanner.hidden = true; };
    go.onclick = () => {
      const snap = JSON.stringify({ roles, qotw, archive, weekStart, dailyPlan, blocks });
      archive = archive.concat({ week: weekStart, idea: qotw.trim(), items: done }).slice(-12);
      roles.forEach(r => {
        r.objectives = r.objectives.filter(o => !o.done);
        r.objectives.forEach(o => { o.carried = (o.carried || 0) + 1; });
      });
      dailyPlan.pickedIds = dailyPlan.pickedIds.filter(id => !!findWeeklyObjective(id));
      blocks = blocks.filter(b => !!findWeeklyObjective(b.objId));
      qotw = '';
      restoreQotw('');
      weekStart = cur;
      weekBanner.hidden = true;
      render();
      renderHistory();
      showToast('New week started', {
        label: 'Undo',
        fn: () => {
          const o = JSON.parse(snap);
          roles = o.roles;
          archive = o.archive;
          weekStart = o.weekStart;
          dailyPlan = normalizeDailyPlan(o.dailyPlan);
          blocks = normalizeBlocks(o.blocks);
          restoreQotw(o.qotw);
          render();
          renderHistory();
          setupWeek();
        }
      });
    };
    weekBanner.append(msg, go, no);
  }

  function applyPlannerState(saved, savedWallpaper = null) {
    if (saved) {
      isSampleState = !!saved.isSample;
      roles = normalizeRoles(saved.roles);
      archive = Array.isArray(saved.archive) ? saved.archive : [];
      weekStart = saved.weekStart || null;
      dailyPlan = normalizeDailyPlan(saved.dailyPlan);
      blocks = normalizeBlocks(saved.blocks);
      baseState = saved;
      const localApp = loadLocalAppearance();
      if (VALID_THEME_IDS.has(saved.colorTheme)) {
        currentPalette = saved.colorTheme;
      } else if (localApp && VALID_THEME_IDS.has(localApp.theme)) {
        currentPalette = localApp.theme;
      } else {
        currentPalette = 'sage';
      }
      currentBgIdx = Math.max(0, THEME_PRESETS.findIndex(t => t.id === currentPalette));
      const mode = saved.theme === 'dark' ? 'dark' : (saved.theme === 'light' ? 'light' : (localApp ? localApp.mode : 'light'));
      applyTheme(mode, false);
      if (savedWallpaper?.dataUrl) {
        applyWallpaper(savedWallpaper.dataUrl, savedWallpaper.filename || 'wallpaper', false);
      } else {
        applyColorTheme(currentPalette, false);
      }
      restoreQotw(saved.qotw || '');
    } else {
      isSampleState = true;
      weekStart = weekKey();
      const sample1 = { id: uid(), text: 'Tap bottom-left check icon to pick tasks for Today', done: false, effort: 'light', carried: 0 };
      const sample2 = { id: uid(), text: 'Open Today to bucket work into Deep / Med / Light', done: false, effort: 'medium', carried: 0 };
      roles = [
        {
          id: uid(),
          name: 'Weekly Planner',
          colorIdx: 0,
          objectives: [sample1, sample2]
        }
      ];
      dailyPlan = normalizeDailyPlan({ date: todayKey(), pickedIds: [sample1.id], adHoc: [], carryover: [] });
      blocks = [];
      applyTheme('light', false);
      if (savedWallpaper?.dataUrl) {
        applyWallpaper(savedWallpaper.dataUrl, savedWallpaper.filename || 'wallpaper', false);
      } else {
        applyBackground(currentBgIdx, false);
      }
      restoreQotw('');
    }
  }

  function isActivelyTyping() {
    const el = document.activeElement;
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable;
  }

  function applyCloudUpdateSmoothly(state, savedWallpaper) {
    const scrollY = window.scrollY;
    rolesContainer.classList.add('cloud-updating');
    applyPlannerState(state, savedWallpaper);
    safeStorageSet(storageKey, JSON.stringify(state));
    localUpdatedAt = state.updatedAt || Date.now();
    const rolled = checkDailyRollover(false);
    render(true);
    setupWeek();
    setupPlanPrompt();
    if (dailyOpen) renderDailyDrawer();
    requestAnimationFrame(() => {
      window.scrollTo(0, scrollY);
      rolesContainer.classList.remove('cloud-updating');
    });
    if (rolled && !isSampleState) scheduleSave();
  }

  function refreshFromCloud({ manual = false, session = undefined } = {}) {
    if (cloudRefreshPromise) return cloudRefreshPromise;
    if (!manual && Date.now() - lastCloudCheckAt < 8000) return Promise.resolve();
    if (syncRefreshBtn) {
      syncRefreshBtn.classList.add('is-spinning');
      syncRefreshBtn.disabled = true;
    }
    let savedWallpaper = null;
    try { savedWallpaper = JSON.parse(safeStorageGet(WALLPAPER_KEY)); } catch {}

    cloudRefreshPromise = (async () => {
      try {
        const result = await loadStateFromCloud(session);
        if (result.source === 'cloud' && result.state) {
          if (result.changed || !hasInitialLocalState) {
            if (!manual && hasInitialLocalState && isActivelyTyping()) {
              showToast('Newer updates available', {
                label: 'Refresh',
                fn: () => applyCloudUpdateSmoothly(result.state, savedWallpaper)
              });
            } else {
              applyCloudUpdateSmoothly(result.state, savedWallpaper);
              hasInitialLocalState = true;
              if (manual) showToast('Synced latest changes');
            }
          } else if (manual) {
            showToast('Up to date');
          }
        } else if (result.source === 'local') {
          if (pushAfterLoad && !isSampleState) {
            pushAfterLoad = false;
            scheduleSave();
          }
          if (manual) showToast('Local changes synced');
        } else if (result.source === 'empty') {
          if (!hasInitialLocalState) {
            applyPlannerState(null, savedWallpaper);
            render(true);
            setupWeek();
            setupPlanPrompt();
          }
          if (manual) showToast('Up to date');
        } else if (result.source === 'error' && manual) {
          showToast(navigator.onLine ? 'Could not reach cloud' : 'Offline · showing saved copy');
        }

        if (manual && accessToken) {
          fetchEvents(false, null, true);
        }
        if (accessToken && docDirty && cloudLoadedWithSession && !isSampleState) {
          syncToGoogleDoc();
        }
      } finally {
        if (syncRefreshBtn) {
          syncRefreshBtn.classList.remove('is-spinning');
          syncRefreshBtn.disabled = false;
        }
        cloudRefreshPromise = null;
      }
    })();

    return cloudRefreshPromise;
  }

  if (syncRefreshBtn) {
    syncRefreshBtn.addEventListener('click', () => {
      if (!hasSupabaseSession) {
        signInWithGoogle();
        return;
      }
      refreshFromCloud({ manual: true });
    });
  }

  async function reloadCloudStateIfNeeded() {
    if (cloudLoadedWithSession || cloudReloadInFlight) return;
    cloudReloadInFlight = true;
    try {
      await refreshFromCloud({ manual: false });
    } finally {
      cloudReloadInFlight = false;
    }
  }

  // ─────────────────────────────────────────────
  // INIT (Instant local-first load)
  // ─────────────────────────────────────────────
  (async function init() {
    syncHeaderHeight();
    buildSwatches();
    const initialAppearance = loadLocalAppearance();
    if (initialAppearance) {
      currentTheme = initialAppearance.mode;
      currentPalette = initialAppearance.theme;
      document.documentElement.setAttribute('data-mode', currentTheme);
      document.documentElement.setAttribute('data-theme', currentPalette);
      themeToggle.textContent = currentTheme === 'dark' ? 'Light' : 'Dark';
      updateSwatchVisuals();
      updateBgFabPreview();
    }

    let savedWallpaper = null;
    try { savedWallpaper = JSON.parse(safeStorageGet(WALLPAPER_KEY)); } catch {}
    let local = null;
    try { local = JSON.parse(safeStorageGet(storageKey)); } catch {}
    if (local && local.isSample) local = null;

    // 1. Paint immediately from localStorage (zero network stall)
    if (local) {
      hasInitialLocalState = true;
      localUpdatedAt = local.updatedAt || 0;
      applyPlannerState(local, savedWallpaper);
      checkDailyRollover(false);
      render(true);
      setupWeek();
      setupPlanPrompt();
    } else {
      applyTheme('light', false);
      if (savedWallpaper?.dataUrl) {
        applyWallpaper(savedWallpaper.dataUrl, savedWallpaper.filename || 'wallpaper', false);
      } else {
        applyBackground(currentBgIdx, false);
      }
      rolesContainer.innerHTML = '<div class="cloud-loading-placeholder">Loading your planner…</div>';
    }

    appInitialized = true;
    initGoogleAuth();

    // 2. Check session once and wire auth state changes
    const session = await ensureSession();
    hasSupabaseSession = !!session;

    if (db) {
      db.auth.onAuthStateChange((event, nextSession) => {
        if (event === 'SIGNED_IN' && nextSession) {
          hasSupabaseSession = true;
          if (!cloudLoadedWithSession) {
            setTimeout(() => refreshFromCloud({ manual: false, session: nextSession }), 0);
          }
          if (nextSession.provider_token) {
            setGoogleToken(nextSession.provider_token, 3600);
          } else {
            updateAuthUI();
          }
        } else if (event === 'SIGNED_OUT') {
          hasSupabaseSession = false;
          cloudLoadedWithSession = false;
          clearGoogleState();
          updateAuthUI();
          renderCalendar(false);
        }
      });
    }

    if (session) {
      if (session.provider_token) {
        setGoogleToken(session.provider_token, 3600);
      } else {
        updateAuthUI();
        requestSilentGoogleToken();
      }
      // 3. Reconcile with Supabase in the background (no-op if unchanged)
      await refreshFromCloud({ manual: false, session });
    } else {
      updateAuthUI();
      setSyncStatus(navigator.onLine ? 'Saved on device · sign in to sync' : 'Offline · saved on device');
      if (!hasInitialLocalState) {
        applyPlannerState(null, savedWallpaper);
        render(true);
        setupWeek();
        setupPlanPrompt();
      }
    }
  })();
