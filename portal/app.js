
(() => {
  'use strict';

  const MODE_KEY = 'home_portal_net_mode';
  const LOGOUT_SIGNAL_KEY = 'home_portal_logout_ts';
  const LAST_USERNAME_KEY = 'home_portal_last_username';
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const lockView = document.getElementById('lock-view');
  const portalView = document.getElementById('portal-view');
  const unlockForm = document.getElementById('unlock-form');
  const redirectNotice = document.getElementById('redirect-notice');
  const passwordInput = document.getElementById('portal-password');
  const usernameInput = document.getElementById('portal-username');
  const adminUsersBtn = document.getElementById('admin-users-btn');
  const adminUsersDialog = document.getElementById('admin-users-dialog');
  const adminUsersList = document.getElementById('admin-users-list');
  const adminCreateForm = document.getElementById('admin-create-form');
  const newUserApps = document.getElementById('new-user-apps');
  const adminCreateError = document.getElementById('admin-create-error');
  const togglePwdBtn = document.getElementById('toggle-password-btn');
  const rememberCheckbox = document.getElementById('remember-device');
  const unlockSubmit = document.getElementById('unlock-submit');
  const unlockError = document.getElementById('unlock-error');

  const greetingText = document.getElementById('greeting-text');
  const dateText = document.getElementById('date-text');
  const categoryTabs = document.getElementById('category-tabs');
  const modeButtons = Array.from(document.querySelectorAll('.seg-btn[data-mode]'));
  const themeToggleBtn = document.getElementById('theme-toggle');
  const lockBtn = document.getElementById('lock-btn');
  const searchInput = document.getElementById('service-search');
  const searchClearBtn = document.getElementById('search-clear');
  const groupsContainer = document.getElementById('groups-container');
  const emptyState = document.getElementById('empty-state');

  const THEME_KEY = 'home_portal_theme';
  const FX_ENABLED_KEY = 'home_portal_fx_enabled';
  const FX_INTENSITY_KEY = 'home_portal_fx_intensity';
  // [year, startMonth, startDay, endMonth, endDay] — 除夕至元宵，2025-2035
  const SPRING_FESTIVAL_WINDOWS = [
    [2025, 1, 28, 2, 12], [2026, 2, 16, 3, 3], [2027, 2, 5, 2, 20],
    [2028, 1, 25, 2, 9], [2029, 2, 12, 2, 27], [2030, 2, 2, 2, 17],
    [2031, 1, 22, 2, 6], [2032, 2, 10, 2, 25], [2033, 1, 30, 2, 14],
    [2034, 2, 18, 3, 5], [2035, 2, 7, 2, 22],
  ];

  const themeGarland = document.getElementById('theme-garland');
  const lockGarland = document.getElementById('lock-garland');
  const brandOrnaments = Array.from(document.querySelectorAll('.brand-ornament'));
  const themeMascot = document.getElementById('theme-mascot');
  const mascotCanvas = document.getElementById('theme-mascot-canvas');
  const fxCanvas = document.getElementById('theme-fx-canvas');
  const fxFallbackCanvas = document.getElementById('theme-fx-fallback-canvas');
  const settingsBtn = document.getElementById('settings-btn');
  const lockSettingsBtn = document.getElementById('lock-settings-btn');
  const settingsDialog = document.getElementById('theme-settings-dialog');
  const themeCards = Array.from(document.querySelectorAll('.theme-card[data-theme-value]'));
  const autoHint = document.getElementById('auto-hint');
  const fxEnabledButtons = Array.from(document.querySelectorAll('[data-fx-enabled]'));
  const fxIntensityButtons = Array.from(document.querySelectorAll('[data-fx-intensity]'));
  const schemeButtons = Array.from(document.querySelectorAll('.settings-dialog [data-scheme]'));

  let portalData = null;
  let currentUsername = '';
  let currentIsAdmin = false;
  let availableApps = [];
  let currentMode = detectInitialMode();
  let activeGroupId = 'all';
  let clockTimer = null;

  function detectInitialMode() {
    try {
      const saved = localStorage.getItem(MODE_KEY);
      if (saved === 'external' || saved === 'internal') return saved;
    } catch {}
    const h = location.hostname;
    if (h.startsWith('192.168.') || h.startsWith('10.') || h === 'localhost' || h === '127.0.0.1') {
      return 'internal';
    }
    return 'external';
  }

  function getSafeRedirectTarget() {
    try {
      const raw = new URLSearchParams(window.location.search).get('redirect');
      if (!raw) return null;
      const u = new URL(raw);
      if (u.protocol !== 'https:') return null;
      const curHost = window.location.hostname.toLowerCase();
      const targetHost = u.hostname.toLowerCase();
      if (targetHost !== curHost && !targetHost.endsWith('.' + curHost)) return null;
      if (u.port && u.port !== '18443') return null;
      return u.toString();
    } catch {
      return null;
    }
  }

  function showRedirectNotice(target) {
    if (!redirectNotice) return;
    if (!target) {
      redirectNotice.hidden = true;
      redirectNotice.textContent = '';
      return;
    }
    try {
      redirectNotice.textContent = `登录后将自动返回 ${new URL(target).host}`;
      redirectNotice.hidden = false;
    } catch {
      redirectNotice.hidden = true;
    }
  }

  async function initSession() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('logout') === '1') {
      await fetch('./auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
      try {
        localStorage.setItem(LOGOUT_SIGNAL_KEY, String(Date.now()));
      } catch {}
      window.history.replaceState({}, '', '/');
      showRedirectNotice(null);
      passwordInput.focus();
      return;
    }

    const target = getSafeRedirectTarget();
    try {
      const res = await fetch('./auth/session', {
        cache: 'no-store',
        credentials: 'same-origin',
      });
      if (res.ok) {
        const body = await res.json();
        if (body && body.authenticated) {
          if (target) {
            window.location.replace(target);
            return;
          }
          showPortal(body.services, body.username, body.isAdmin);
          return;
        }
      }
    } catch {}

    showRedirectNotice(target);
    (usernameInput.value ? passwordInput : usernameInput).focus();
  }

  function updateGreeting() {
    const now = new Date();
    const title = portalData?.title || '家庭服务';
    const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const pad2 = (n) => String(n).padStart(2, '0');
    const timeStr = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
    const dateStr = `${now.getMonth() + 1}月${now.getDate()}日 ${weekdays[now.getDay()]}`;

    greetingText.textContent = title;
    dateText.textContent = `${currentUsername ? `${currentUsername} · ` : ''}${dateStr} · ${timeStr}`;
    maybeRecheckAutoTheme();
  }

  function startClock() {
    stopClock();
    updateGreeting();
    clockTimer = window.setInterval(updateGreeting, 30000);
  }

  function stopClock() {
    if (clockTimer !== null) {
      window.clearInterval(clockTimer);
      clockTimer = null;
    }
  }

  // ===== Festival theme system =====
  const VALID_THEMES = new Set(['auto', 'default', 'christmas', 'newyear', 'halloween', 'spring']);
  const THEME_LABELS = {
    default: '经典默认',
    christmas: '圣诞节',
    newyear: '元旦',
    halloween: '万圣节',
    spring: '春节',
  };
  const FX_INTENSITY = { subtle: 0.55, normal: 1, rich: 1.65 };

  let themePref = 'auto';
  try {
    const savedTheme = localStorage.getItem(THEME_KEY);
    if (savedTheme && VALID_THEMES.has(savedTheme)) themePref = savedTheme;
  } catch {}

  function detectDateTheme(date) {
    const m = date.getMonth() + 1;
    const day = date.getDate();
    if ((m === 10 && day >= 25) || (m === 11 && day <= 2)) return 'halloween';
    if (m === 12 && day >= 10 && day <= 28) return 'christmas';
    if ((m === 12 && day >= 29) || (m === 1 && day <= 5)) return 'newyear';
    for (const [y, sm, sd, em, ed] of SPRING_FESTIVAL_WINDOWS) {
      const start = new Date(y, sm - 1, sd);
      const end = new Date(y, em - 1, ed);
      if (date >= start && date <= end) return 'spring';
    }
    return 'default';
  }

  function resolveEffectiveTheme(pref = themePref, date = new Date()) {
    return pref === 'auto' ? detectDateTheme(date) : pref;
  }

  function getFxEnabledPref() {
    try {
      const v = localStorage.getItem(FX_ENABLED_KEY);
      if (v === '1') return true;
      if (v === '0') return false;
    } catch {}
    // Respect reduced motion when the user never chose explicitly
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function getFxIntensityPref() {
    try {
      const v = localStorage.getItem(FX_INTENSITY_KEY);
      if (v && FX_INTENSITY[v]) return v;
    } catch {}
    return 'normal';
  }

  class ThemeFxEngine {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.theme = 'default';
      this.intensity = 1;
      this.enabled = true;
      this.lightMode = false;
      this.rafId = 0;
      this.particles = [];
      this.bursts = [];
      this.bats = [];
      this.lastTs = 0;
      this.nextBurstAt = 0;
      this.nextBatAt = 0;
      this.dpr = 1;
      this.width = 0;
      this.height = 0;
      this.resizeTimer = 0;

      this.handleResize = this.handleResize.bind(this);
      this.tick = this.tick.bind(this);

      window.addEventListener('resize', () => {
        window.clearTimeout(this.resizeTimer);
        this.resizeTimer = window.setTimeout(this.handleResize, 120);
      });
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          this.stopLoop();
        } else {
          this.startLoop();
        }
      });

      this.refreshColors();
      this.handleResize();
    }

    refreshColors() {
      this.lightMode = getRenderedScheme() === 'light';
    }

    handleResize() {
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.canvas.style.width = `${this.width}px`;
      this.canvas.style.height = `${this.height}px`;
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.reseed();
    }

    setTheme(theme) {
      if (theme === this.theme) return;
      this.theme = theme;
      this.reseed();
      this.startLoop();
    }

    setEnabled(enabled) {
      if (enabled === this.enabled) return;
      this.enabled = enabled;
      if (enabled) {
        this.reseed();
        this.startLoop();
      } else {
        this.stopLoop();
        this.clear();
      }
    }

    setIntensity(name) {
      const v = FX_INTENSITY[name] || 1;
      if (v === this.intensity) return;
      this.intensity = v;
      this.reseed();
    }

    clear() {
      this.ctx.clearRect(0, 0, this.width, this.height);
      this.particles = [];
      this.bursts = [];
      this.bats = [];
    }

    stopLoop() {
      if (this.rafId) cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }

    startLoop() {
      if (this.rafId || !this.enabled || this.theme === 'default' || document.hidden) return;
      this.lastTs = 0;
      this.rafId = requestAnimationFrame(this.tick);
    }

    reseed() {
      this.particles = [];
      this.bursts = [];
      this.bats = [];
      this.nextBurstAt = 0;
      this.nextBatAt = 0;
      if (!this.enabled || this.theme === 'default') {
        this.ctx.clearRect(0, 0, this.width, this.height);
        return;
      }
      const k = this.intensity;
      const w = this.width;
      const h = this.height;
      const rand = (a, b) => a + Math.random() * (b - a);

      if (this.theme === 'christmas') {
        const layers = [
          { n: Math.round((w * h) / 16500 * k), rMin: 1.0, rMax: 1.9, speed: 15, alpha: 0.62, depth: 0 },
          { n: Math.round((w * h) / 11000 * k), rMin: 2.0, rMax: 3.4, speed: 28, alpha: 0.85, depth: 1 },
          { n: Math.round((w * h) / 32000 * k), rMin: 4.5, rMax: 8.5, speed: 40, alpha: 0.92, depth: 2 },
        ];
        for (const L of layers) {
          for (let i = 0; i < L.n; i++) {
            this.particles.push({
              type: 'snow',
              x: rand(0, w),
              y: rand(-h * 0.3, h),
              r: rand(L.rMin, L.rMax),
              vy: rand(L.speed * 0.75, L.speed * 1.35),
              sway: rand(10, 34),
              phase: rand(0, Math.PI * 2),
              phaseSpeed: rand(0.15, 0.5),
              alpha: rand(L.alpha * 0.68, L.alpha),
              depth: L.depth,
              pixel: L.depth === 1 && Math.random() < 0.28,
            });
          }
        }
      } else if (this.theme === 'newyear') {
        const n = Math.round((w * h) / 26000 * k);
        for (let i = 0; i < n; i++) {
          this.particles.push({
            type: 'stardust',
            x: rand(0, w),
            y: rand(0, h),
            r: rand(0.8, 2.4),
            vy: rand(6, 18),
            sway: rand(6, 20),
            phase: rand(0, Math.PI * 2),
            phaseSpeed: rand(0.2, 0.6),
            alpha: rand(0.25, 0.75),
            hue: rand(38, 52),
          });
        }
      } else if (this.theme === 'halloween') {
        const n = Math.round((w * h) / 26000 * k);
        for (let i = 0; i < n; i++) {
          const orange = Math.random() < 0.55;
          this.particles.push({
            type: 'wisp',
            x: rand(0, w),
            y: rand(0, h),
            r: rand(1.2, 3.4),
            vy: rand(-10, -3),
            sway: rand(12, 30),
            phase: rand(0, Math.PI * 2),
            phaseSpeed: rand(0.25, 0.7),
            alpha: rand(0.2, 0.55),
            hue: orange ? rand(20, 36) : rand(265, 285),
          });
        }
      } else if (this.theme === 'spring') {
        const n = Math.round((w * h) / 20000 * k);
        for (let i = 0; i < n; i++) {
          const gold = Math.random() < 0.55;
          this.particles.push({
            type: 'confetti',
            x: rand(0, w),
            y: rand(-h * 0.2, h),
            r: rand(1.6, 3.8),
            vy: rand(14, 32),
            sway: rand(14, 40),
            phase: rand(0, Math.PI * 2),
            phaseSpeed: rand(0.4, 1.1),
            alpha: rand(0.35, 0.8),
            rot: rand(0, Math.PI * 2),
            rotSpeed: rand(-1.2, 1.2),
            gold,
          });
        }
      }
    }

    spawnBurst() {
      const x = this.width * (0.12 + Math.random() * 0.76);
      const y = this.height * (0.12 + Math.random() * 0.4);
      const n = Math.round(26 * this.intensity);
      const hue = Math.random() < 0.5 ? 43 : 320; // 香槟金或庆典玫紫
      for (let i = 0; i < n; i++) {
        const a = (Math.PI * 2 * i) / n + Math.random() * 0.2;
        const speed = 40 + Math.random() * 70;
        this.bursts.push({
          x, y,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed,
          life: 1.8 + Math.random() * 0.8,
          age: 0,
          r: 1 + Math.random() * 1.8,
          hue,
        });
      }
    }

    spawnBat() {
      this.bats.push({
        x: -40,
        y: this.height * (0.06 + Math.random() * 0.16),
        speed: 26 + Math.random() * 22,
        phase: Math.random() * Math.PI * 2,
        size: 10 + Math.random() * 8,
      });
    }

    tick(ts) {
      this.rafId = requestAnimationFrame(this.tick);
      if (!this.lastTs) {
        this.lastTs = ts;
        return;
      }
      let dt = (ts - this.lastTs) / 1000;
      this.lastTs = ts;
      if (dt > 0.1) dt = 0.1;

      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;
      const light = this.lightMode;
      ctx.clearRect(0, 0, w, h);

      if (this.theme === 'christmas') {
        for (const p of this.particles) {
          p.y += p.vy * dt;
          p.phase += p.phaseSpeed * dt;
          const x = p.x + Math.sin(p.phase) * p.sway;
          if (p.y - p.r > h) {
            p.y = -p.r * 2;
            p.x = Math.random() * w;
          }
          const a = p.alpha * (0.82 + 0.18 * Math.sin(p.phase * 1.7));
          if (p.depth === 2) {
            // 近景大雪片：柔和散景光晕 + 清晰六瓣晶体（自适配明暗对比度）
            const g = ctx.createRadialGradient(x, p.y, 0, x, p.y, p.r * 2.1);
            g.addColorStop(0, `rgba(255, 255, 255, ${a})`);
            if (light) {
              g.addColorStop(0.55, `rgba(176, 206, 236, ${a * 0.78})`);
              g.addColorStop(1, 'rgba(148, 184, 224, 0)');
            } else {
              g.addColorStop(1, 'rgba(255, 255, 255, 0)');
            }
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(x, p.y, p.r * 2.1, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = light
              ? `rgba(88, 134, 188, ${a * 0.72})`
              : `rgba(255, 255, 255, ${a * 0.78})`;
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            for (let i = 0; i < 6; i++) {
              const ang = (Math.PI / 3) * i + p.phase * 0.15;
              ctx.moveTo(x, p.y);
              ctx.lineTo(x + Math.cos(ang) * p.r, p.y + Math.sin(ang) * p.r);
            }
            ctx.stroke();
          } else if (p.pixel) {
            // 像素十字雪花，呼应右下角像素风舞台
            const s = Math.max(2, Math.round(p.r * 0.85));
            const px0 = Math.round(x);
            const py0 = Math.round(p.y);
            ctx.fillStyle = light
              ? `rgba(96, 144, 198, ${a * 0.72})`
              : `rgba(255, 255, 255, ${a * 0.9})`;
            ctx.fillRect(px0 - s, py0, s * 2 + 1, 1);
            ctx.fillRect(px0, py0 - s, 1, s * 2 + 1);
            if (light) {
              ctx.fillStyle = `rgba(255, 255, 255, ${a})`;
              ctx.fillRect(px0, py0, 1, 1);
            }
          } else {
            // 远/中景雪花：浅色模式用高辨识度冰蓝白，深色模式用纯白
            ctx.fillStyle = light
              ? `rgba(116, 158, 204, ${a * 0.82})`
              : `rgba(255, 255, 255, ${a})`;
            ctx.beginPath();
            ctx.arc(x, p.y, p.r, 0, Math.PI * 2);
            ctx.fill();
            if (light && p.depth === 1) {
              ctx.fillStyle = `rgba(255, 255, 255, ${a * 0.95})`;
              ctx.beginPath();
              ctx.arc(x - p.r * 0.2, p.y - p.r * 0.2, p.r * 0.58, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      } else if (this.theme === 'newyear') {
        for (const p of this.particles) {
          p.y -= p.vy * dt;
          p.phase += p.phaseSpeed * dt;
          const x = p.x + Math.sin(p.phase) * p.sway;
          if (p.y + p.r < 0) {
            p.y = h + p.r;
            p.x = Math.random() * w;
          }
          const a = p.alpha * (0.7 + 0.3 * Math.sin(p.phase * 2));
          const g = ctx.createRadialGradient(x, p.y, 0, x, p.y, p.r * 3);
          g.addColorStop(0, `hsla(${p.hue}, 85%, ${light ? 55 : 68}%, ${a})`);
          g.addColorStop(1, `hsla(${p.hue}, 85%, 60%, 0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(x, p.y, p.r * 3, 0, Math.PI * 2);
          ctx.fill();
        }
        if (!this.nextBurstAt || ts > this.nextBurstAt) {
          // 低频柔和慢速礼花（约 4.5-9 秒一次，远低于闪烁频率限制）
          this.nextBurstAt = ts + (4500 + Math.random() * 4500) / this.intensity;
          this.spawnBurst();
        }
        for (let i = this.bursts.length - 1; i >= 0; i--) {
          const b = this.bursts[i];
          b.age += dt;
          if (b.age > b.life) {
            this.bursts.splice(i, 1);
            continue;
          }
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.vy += 26 * dt;
          const a = (1 - b.age / b.life) * 0.85;
          ctx.fillStyle = `hsla(${b.hue}, 90%, ${light ? 52 : 68}%, ${a})`;
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (this.theme === 'halloween') {
        for (const p of this.particles) {
          p.y += p.vy * dt;
          p.phase += p.phaseSpeed * dt;
          const x = p.x + Math.sin(p.phase) * p.sway;
          if (p.y + p.r < -10) {
            p.y = h + p.r;
            p.x = Math.random() * w;
          }
          const a = p.alpha * (0.65 + 0.35 * Math.sin(p.phase * 1.5));
          const g = ctx.createRadialGradient(x, p.y, 0, x, p.y, p.r * 3.2);
          g.addColorStop(0, `hsla(${p.hue}, 90%, ${light ? 46 : 62}%, ${a})`);
          g.addColorStop(1, `hsla(${p.hue}, 90%, 55%, 0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(x, p.y, p.r * 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
        if (!this.nextBatAt) this.nextBatAt = ts + 4000;
        if (ts > this.nextBatAt && this.bats.length < 3) {
          this.nextBatAt = ts + (9000 + Math.random() * 12000) / this.intensity;
          this.spawnBat();
        }
        for (let i = this.bats.length - 1; i >= 0; i--) {
          const bat = this.bats[i];
          bat.x += bat.speed * dt;
          bat.phase += dt * 9;
          const y = bat.y + Math.sin(bat.phase * 0.35) * 14;
          if (bat.x > w + 60) {
            this.bats.splice(i, 1);
            continue;
          }
          const flap = Math.abs(Math.sin(bat.phase));
          const s = bat.size;
          ctx.fillStyle = light ? 'rgba(72, 45, 92, 0.75)' : 'rgba(226, 214, 240, 0.8)';
          ctx.beginPath();
          ctx.moveTo(bat.x, y);
          ctx.quadraticCurveTo(bat.x - s * 0.6, y - s * flap, bat.x - s * 1.4, y - s * 0.25);
          ctx.quadraticCurveTo(bat.x - s * 0.75, y + s * 0.15, bat.x - s * 0.35, y + s * 0.1);
          ctx.quadraticCurveTo(bat.x, y + s * 0.35, bat.x + s * 0.35, y + s * 0.1);
          ctx.quadraticCurveTo(bat.x + s * 0.75, y + s * 0.15, bat.x + s * 1.4, y - s * 0.25);
          ctx.quadraticCurveTo(bat.x + s * 0.6, y - s * flap, bat.x, y);
          ctx.fill();
        }
      } else if (this.theme === 'spring') {
        for (const p of this.particles) {
          p.y += p.vy * dt;
          p.phase += p.phaseSpeed * dt;
          p.rot += p.rotSpeed * dt;
          const x = p.x + Math.sin(p.phase) * p.sway;
          if (p.y - p.r > h) {
            p.y = -p.r * 2;
            p.x = Math.random() * w;
          }
          const a = p.alpha * (0.75 + 0.25 * Math.sin(p.phase));
          ctx.save();
          ctx.translate(x, p.y);
          ctx.rotate(p.rot);
          if (p.gold) {
            const g = ctx.createLinearGradient(-p.r, -p.r, p.r, p.r);
            g.addColorStop(0, `hsla(45, 95%, ${light ? 52 : 68}%, ${a})`);
            g.addColorStop(1, `hsla(38, 90%, ${light ? 40 : 52}%, ${a * 0.85})`);
            ctx.fillStyle = g;
          } else {
            ctx.fillStyle = `hsla(358, 78%, ${light ? 48 : 62}%, ${a})`;
          }
          ctx.fillRect(-p.r, -p.r * 0.55, p.r * 2, p.r * 1.1);
          ctx.restore();
        }
      }
    }
  }

  let fxEngine;
  let fxUsesFallback = false;
  function useCanvasFxFallback() {
    if (fxUsesFallback) return;
    fxUsesFallback = true;
    fxCanvas.hidden = true;
    fxFallbackCanvas.hidden = false;
    fxEngine = new ThemeFxEngine(fxFallbackCanvas);
    fxEngine.refreshColors();
    fxEngine.setIntensity(getFxIntensityPref());
    fxEngine.setEnabled(getFxEnabledPref());
    fxEngine.setTheme(resolveEffectiveTheme());
    console.warn('WebGL effects unavailable; using the Canvas 2D fallback.');
  }

  if (window.PortalGpuFxEngine) {
    try {
      fxEngine = new window.PortalGpuFxEngine(fxCanvas, useCanvasFxFallback);
    } catch (error) {
      console.warn('WebGL effects failed to initialize; using the Canvas 2D fallback.', error);
      useCanvasFxFallback();
    }
  } else {
    useCanvasFxFallback();
  }
  const festiveApi = window.PortalFestive || null;
  const mascotEngine = festiveApi && mascotCanvas
    ? new festiveApi.PixelMascotEngine(mascotCanvas)
    : null;
  if (themeMascot && mascotEngine) {
    themeMascot.addEventListener('click', () => mascotEngine.triggerReaction());
  }
  let lastAutoDateKey = '';

  function applyTheme() {
    const effective = resolveEffectiveTheme();
    const fxOn = getFxEnabledPref();
    document.documentElement.dataset.theme = effective;
    document.documentElement.dataset.themePref = themePref;
    document.documentElement.dataset.fx = fxOn ? '1' : '0';

    fxEngine.refreshColors();
    fxEngine.setEnabled(fxOn);
    fxEngine.setIntensity(getFxIntensityPref());
    fxEngine.setTheme(effective);

    if (festiveApi) {
      if (themeGarland) themeGarland.innerHTML = festiveApi.renderGarlandSvg(effective, 'nav');
      if (lockGarland) lockGarland.innerHTML = festiveApi.renderGarlandSvg(effective, 'lock');
      const ornamentHtml = festiveApi.renderBrandOrnamentSvg(effective);
      for (const el of brandOrnaments) {
        el.innerHTML = ornamentHtml;
      }
    }
    if (themeMascot && mascotEngine) {
      themeMascot.hidden = (effective === 'default');
      mascotEngine.setTheme(effective);
      mascotEngine.setAnimated(fxOn);
    }

    for (const card of themeCards) {
      card.setAttribute('aria-checked', String(card.dataset.themeValue === themePref));
    }
    if (autoHint) {
      autoHint.textContent = `当前命中：${THEME_LABELS[detectDateTheme(new Date())]}`;
    }
    for (const btn of fxEnabledButtons) {
      btn.setAttribute('aria-checked', String((btn.dataset.fxEnabled === '1') === fxOn));
    }
    const intensity = getFxIntensityPref();
    for (const btn of fxIntensityButtons) {
      btn.setAttribute('aria-checked', String(btn.dataset.fxIntensity === intensity));
    }
    updateSchemeUi();

    const d = new Date();
    lastAutoDateKey = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  }

  function maybeRecheckAutoTheme() {
    const d = new Date();
    const key = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    if (key === lastAutoDateKey) return;
    if (themePref === 'auto') {
      applyTheme();
    } else {
      lastAutoDateKey = key;
      if (autoHint) autoHint.textContent = `当前命中：${THEME_LABELS[detectDateTheme(d)]}`;
    }
  }

  // ===== Theme settings dialog =====
  function openSettings() {
    if (settingsDialog && !settingsDialog.open) {
      settingsDialog.showModal();
    }
  }

  if (settingsBtn) settingsBtn.addEventListener('click', openSettings);
  if (lockSettingsBtn) lockSettingsBtn.addEventListener('click', openSettings);

  for (const card of themeCards) {
    card.addEventListener('click', () => {
      const v = card.dataset.themeValue;
      if (!VALID_THEMES.has(v)) return;
      themePref = v;
      try {
        localStorage.setItem(THEME_KEY, themePref);
      } catch {}
      applyTheme();
    });
  }

  for (const btn of fxEnabledButtons) {
    btn.addEventListener('click', () => {
      const on = btn.dataset.fxEnabled === '1';
      try {
        localStorage.setItem(FX_ENABLED_KEY, on ? '1' : '0');
      } catch {}
      applyTheme();
    });
  }

  for (const btn of fxIntensityButtons) {
    btn.addEventListener('click', () => {
      try {
        localStorage.setItem(FX_INTENSITY_KEY, btn.dataset.fxIntensity);
      } catch {}
      applyTheme();
    });
  }

  for (const btn of schemeButtons) {
    btn.addEventListener('click', () => setColorScheme(btn.dataset.scheme));
  }

  // Safari fallback for <dialog closedby="any"> click-outside dismissal
  if (settingsDialog && !('closedBy' in HTMLDialogElement.prototype)) {
    let pressedOutside = false;
    const outside = (e) => {
      const r = settingsDialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    settingsDialog.addEventListener('pointerdown', (e) => {
      pressedOutside = outside(e);
    });
    settingsDialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && outside(e)) settingsDialog.close();
      pressedOutside = false;
    });
  }

  function createIconSvg(name) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.9');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');

    const paths = {
      car: [
        ['path', { d: 'M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2' }],
        ['circle', { cx: '7', cy: '17', r: '2' }],
        ['path', { d: 'M9 17h6' }],
        ['circle', { cx: '17', cy: '17', r: '2' }],
      ],
      map: [
        ['polygon', { points: '3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21' }],
        ['line', { x1: '9', y1: '3', x2: '9', y2: '18' }],
        ['line', { x1: '15', y1: '6', x2: '15', y2: '21' }],
      ],
      chart: [
        ['path', { d: 'M3 3v18h18' }],
        ['path', { d: 'm19 9-5 5-4-4-3 3' }],
      ],
      play: [
        ['polygon', { points: '6 3 20 12 6 21 6 3' }],
      ],
      film: [
        ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2' }],
        ['path', { d: 'M7 3v18M17 3v18M3 7.5h4M3 12h18M3 16.5h4M17 7.5h4M17 16.5h4' }],
      ],
      music: [
        ['path', { d: 'M9 18V5l12-2v13' }],
        ['circle', { cx: '6', cy: '18', r: '3' }],
        ['circle', { cx: '18', cy: '16', r: '3' }],
      ],
      download: [
        ['path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }],
        ['polyline', { points: '7 10 12 15 17 10' }],
        ['line', { x1: '12', y1: '15', x2: '12', y2: '3' }],
      ],
      nas: [
        ['rect', { width: '20', height: '8', x: '2', y: '2', rx: '2', ry: '2' }],
        ['rect', { width: '20', height: '8', x: '2', y: '14', rx: '2', ry: '2' }],
        ['line', { x1: '6', x2: '6.01', y1: '6', y2: '6' }],
        ['line', { x1: '6', x2: '6.01', y1: '18', y2: '18' }],
      ],
      router: [
        ['rect', { width: '20', height: '8', x: '2', y: '14', rx: '2' }],
        ['path', { d: 'M6.01 18H6M10.01 18H10M15 10v4M17.84 7.17a4 4 0 0 0-5.66 0M20.66 4.34a8 8 0 0 0-11.31 0' }],
      ],
      shield: [
        ['path', { d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z' }],
        ['path', { d: 'm9 12 2 2 4-4' }],
      ],
      database: [
        ['ellipse', { cx: '12', cy: '5', rx: '9', ry: '3' }],
        ['path', { d: 'M3 5v14a9 3 0 0 0 18 0V5' }],
        ['path', { d: 'M3 12a9 3 0 0 0 18 0' }],
      ],
      leaf: [
        ['path', { d: 'M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z' }],
        ['path', { d: 'M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12' }],
      ],
      headphones: [
        ['path', { d: 'M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3' }],
      ],
      book: [
        ['path', { d: 'M12 6.5c-1.6-1.2-3.6-1.8-6-1.8H3v13h3c2.4 0 4.4.6 6 1.8 1.6-1.2 3.6-1.8 6-1.8h3v-13h-3c-2.4 0-4.4.6-6 1.8z' }],
        ['path', { d: 'M12 6.5v13' }],
      ],
    };

    const defs = paths[name] || paths.nas;
    for (const [tag, attrs] of defs) {
      const el = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute(k, v);
      }
      svg.appendChild(el);
    }
    return svg;
  }

  function createArrowSvg() {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('class', 'card-arrow');
    svg.setAttribute('aria-hidden', 'true');

    const p1 = document.createElementNS(SVG_NS, 'path');
    p1.setAttribute('d', 'M7 17 17 7');
    const p2 = document.createElementNS(SVG_NS, 'path');
    p2.setAttribute('d', 'M7 7h10v10');
    svg.appendChild(p1);
    svg.appendChild(p2);
    return svg;
  }

  function resolveServiceHref(item) {
    if (currentMode === 'internal') {
      return item.internal || item.external || '#';
    }
    return item.external || item.internal || '#';
  }

  function renderCategoryTabs() {
    if (!portalData) return;
    categoryTabs.textContent = '';

    const tabs = [{ id: 'all', title: '全部' }];
    for (const g of portalData.groups || []) {
      tabs.push({ id: g.id, title: g.title });
    }

    for (const tab of tabs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cat-tab';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(activeGroupId === tab.id));
      btn.dataset.groupId = tab.id;
      btn.textContent = tab.title;
      btn.addEventListener('click', () => {
        if (activeGroupId === tab.id) return;
        activeGroupId = tab.id;
        renderCategoryTabs();
        renderGroups({ animate: true });
      });
      categoryTabs.appendChild(btn);
    }
  }

  function renderGroups(options = {}) {
    if (!portalData) return;
    const animate = Boolean(options.animate);
    const query = searchInput.value.trim().toLowerCase();
    searchClearBtn.hidden = query.length === 0;

    groupsContainer.textContent = '';
    let totalShown = 0;
    let cardIdx = 0;

    for (const group of portalData.groups || []) {
      if (activeGroupId !== 'all' && group.id !== activeGroupId) {
        continue;
      }

      const groupMatch = group.title.toLowerCase().includes(query);
      const items = (group.items || []).filter((item) => {
        if (!query || groupMatch) return true;
        const haystack = [
          item.name,
          item.subtitle,
          item.external || '',
          item.internal || '',
          item.id || '',
        ].join(' ').toLowerCase();
        return haystack.includes(query);
      });

      if (items.length === 0) continue;
      totalShown += items.length;

      const section = document.createElement('section');
      section.className = 'service-group';
      section.setAttribute('aria-labelledby', `group-${group.id}`);

      const header = document.createElement('div');
      header.className = 'group-header';

      const h2 = document.createElement('h2');
      h2.className = 'group-title';
      h2.id = `group-${group.id}`;
      h2.textContent = group.title;

      const countSpan = document.createElement('span');
      countSpan.className = 'group-count';
      countSpan.textContent = `${items.length} 项`;

      header.appendChild(h2);
      header.appendChild(countSpan);
      section.appendChild(header);

      const grid = document.createElement('div');
      grid.className = 'cards-grid';

      for (const item of items) {
        const href = resolveServiceHref(item);
        const card = document.createElement('a');
        card.className = animate ? 'service-card liquid-glass-card reveal-card' : 'service-card liquid-glass-card';
        card.href = href;
        card.target = '_blank';
        card.rel = 'noopener noreferrer';
        card.title = item.subtitle || item.name;
        card.style.setProperty('--card-tint', item.tint || '#0071e3');
        if (animate) {
          card.style.setProperty('--stagger', String(cardIdx));
          cardIdx += 1;
        }

        const spotlight = document.createElement('span');
        spotlight.className = 'card-spotlight';
        spotlight.setAttribute('aria-hidden', 'true');

        const iconBox = document.createElement('div');
        iconBox.className = 'app-icon';
        iconBox.appendChild(createIconSvg(item.icon));

        const body = document.createElement('div');
        body.className = 'card-body';

        const titleRow = document.createElement('div');
        titleRow.className = 'card-title-row';

        const titleEl = document.createElement('span');
        titleEl.className = 'card-title';
        titleEl.textContent = item.name;
        titleRow.appendChild(titleEl);

        if (item.lanOnly && currentMode === 'external') {
          const badge = document.createElement('span');
          badge.className = 'vpn-badge';
          badge.textContent = '需 VPN';
          titleRow.appendChild(badge);
        }

        body.appendChild(titleRow);

        card.appendChild(spotlight);
        card.appendChild(iconBox);
        card.appendChild(body);
        card.appendChild(createArrowSvg());
        grid.appendChild(card);
      }

      section.appendChild(grid);
      groupsContainer.appendChild(section);
    }

    emptyState.hidden = totalShown > 0;
  }

  function updateModeUi() {
    for (const btn of modeButtons) {
      const isSelected = btn.dataset.mode === currentMode;
      btn.setAttribute('aria-checked', String(isSelected));
    }
  }

  function setMode(mode) {
    currentMode = mode;
    try {
      localStorage.setItem(MODE_KEY, mode);
    } catch {}
    updateModeUi();
    renderGroups({ animate: false });
  }

  function showPortal(data, username = '', isAdmin = false) {
    portalData = data;
    currentUsername = username || '';
    currentIsAdmin = Boolean(isAdmin);
    dateText.dataset.account = currentUsername;
    adminUsersBtn.hidden = !currentIsAdmin;
    activeGroupId = 'all';
    lockView.hidden = true;
    portalView.hidden = false;
    unlockError.textContent = '';
    passwordInput.value = '';
    if (currentUsername) {
      try { localStorage.setItem(LAST_USERNAME_KEY, currentUsername); } catch {}
    }
    startClock();
    updateModeUi();
    renderCategoryTabs();
    renderGroups({ animate: true });
  }

  function lockPortal(skipServer = false) {
    stopClock();
    if (!skipServer) {
      fetch('./auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
      try {
        localStorage.setItem(LOGOUT_SIGNAL_KEY, String(Date.now()));
      } catch {}
    }
    portalData = null;
    currentUsername = '';
    currentIsAdmin = false;
    adminUsersBtn.hidden = true;
    activeGroupId = 'all';
    groupsContainer.textContent = '';
    categoryTabs.textContent = '';
    searchInput.value = '';
    portalView.hidden = true;
    lockView.hidden = false;
    unlockError.textContent = '';
    showRedirectNotice(getSafeRedirectTarget());
    usernameInput.focus();
  }

  function appLabel(id) {
    for (const group of portalData?.groups || []) {
      const item = (group.items || []).find((entry) => entry.id === id);
      if (item) return item.name;
    }
    return id;
  }

  function makeAppPicker(container, selected = []) {
    container.textContent = '';
    for (const id of availableApps) {
      const label = document.createElement('label');
      label.className = 'admin-app-option';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.value = id;
      input.checked = selected.includes(id);
      input.dataset.appId = id;
      const text = document.createElement('span');
      text.textContent = appLabel(id);
      label.append(input, text);
      container.appendChild(label);
    }
  }

  function selectedApps(container) {
    return Array.from(container.querySelectorAll('input[data-app-id]:checked'), (input) => input.dataset.appId);
  }

  async function adminRequest(path, payload) {
    const response = await fetch(path, {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || '操作失败，请重试');
    return body;
  }

  function renderAdminUsers(users) {
    adminUsersList.textContent = '';
    for (const user of users) {
      const card = document.createElement('section');
      card.className = 'admin-user-card';
      const header = document.createElement('div');
      header.className = 'admin-user-header';
      const name = document.createElement('strong');
      name.textContent = user.username;
      header.appendChild(name);
      if (user.isAdmin) {
        const badge = document.createElement('span');
        badge.className = 'admin-badge';
        badge.textContent = '管理员';
        header.appendChild(badge);
        card.appendChild(header);
        adminUsersList.appendChild(card);
        continue;
      }
      const enabledLabel = document.createElement('label');
      enabledLabel.className = 'admin-enabled-toggle';
      const enabled = document.createElement('input');
      enabled.type = 'checkbox';
      enabled.checked = user.enabled;
      enabled.dataset.enabled = '1';
      enabledLabel.append(enabled, document.createTextNode('启用账号'));
      header.appendChild(enabledLabel);
      card.appendChild(header);

      const picker = document.createElement('div');
      picker.className = 'admin-apps-picker';
      makeAppPicker(picker, user.apps || []);
      card.appendChild(picker);

      const password = document.createElement('input');
      password.className = 'text-input admin-password-input';
      password.type = 'password';
      password.autocomplete = 'new-password';
      password.placeholder = '留空则不修改密码（新密码至少 8 位）';
      card.appendChild(password);

      const actions = document.createElement('div');
      actions.className = 'admin-user-actions';
      const status = document.createElement('span');
      status.className = 'admin-status';
      const save = document.createElement('button');
      save.type = 'button';
      save.className = 'button-primary admin-save-btn';
      save.textContent = '保存';
      save.addEventListener('click', async () => {
        save.disabled = true;
        status.textContent = '保存中…';
        try {
          await adminRequest('./auth/admin/users/update', {
            username: user.username,
            enabled: enabled.checked,
            apps: selectedApps(picker),
            password: password.value,
          });
          password.value = '';
          status.textContent = '已保存';
        } catch (error) {
          status.textContent = error.message;
        } finally { save.disabled = false; }
      });
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'admin-delete-btn';
      remove.textContent = '删除';
      remove.addEventListener('click', async () => {
        if (!window.confirm(`确定删除账号“${user.username}”吗？`)) return;
        remove.disabled = true;
        try {
          await adminRequest('./auth/admin/users/delete', { username: user.username });
          await loadAdminUsers();
        } catch (error) { status.textContent = error.message; remove.disabled = false; }
      });
      actions.append(status, save, remove);
      card.appendChild(actions);
      adminUsersList.appendChild(card);
    }
  }

  async function loadAdminUsers() {
    adminUsersList.textContent = '正在加载账号…';
    const response = await fetch('./auth/admin/users', { cache: 'no-store', credentials: 'same-origin' });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || '读取账号列表失败');
    availableApps = body.availableApps || [];
    renderAdminUsers(body.users || []);
    makeAppPicker(newUserApps, []);
  }

  adminUsersBtn.addEventListener('click', async () => {
    if (!adminUsersDialog.open) adminUsersDialog.showModal();
    try { await loadAdminUsers(); }
    catch (error) { adminUsersList.textContent = error.message; }
  });

  adminCreateForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    adminCreateError.textContent = '';
    const username = document.getElementById('new-user-name').value.trim();
    const password = document.getElementById('new-user-password').value;
    try {
      await adminRequest('./auth/admin/users/create', { username, password, apps: selectedApps(newUserApps) });
      adminCreateForm.reset();
      makeAppPicker(newUserApps, []);
      await loadAdminUsers();
    } catch (error) { adminCreateError.textContent = error.message; }
  });

  // Spotlight mouse tracking on fine pointers
  const finePointerQuery = window.matchMedia('(hover: hover) and (pointer: fine)');
  groupsContainer.addEventListener('pointermove', (e) => {
    if (!finePointerQuery.matches) return;
    const card = e.target.closest('.service-card');
    if (!card) return;
    const rect = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${Math.round(e.clientX - rect.left)}px`);
    card.style.setProperty('--my', `${Math.round(e.clientY - rect.top)}px`);
  });

  // Two-state theme toggle following Modern Web Guidance (dark-mode-toggle)
  function getColorSchemeMeta() {
    return document.querySelector('meta[name="color-scheme"]');
  }

  function getSystemScheme() {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function getRenderedScheme() {
    const meta = getColorSchemeMeta();
    const c = meta ? meta.content : 'light dark';
    if (c === 'light' || c === 'dark') return c;
    return getSystemScheme();
  }

  function getSchemePref() {
    try {
      const v = localStorage.getItem('color-scheme');
      if (v === 'light' || v === 'dark') return v;
    } catch {}
    return 'system';
  }

  function setColorScheme(mode) {
    const meta = getColorSchemeMeta();
    if (mode === 'system') {
      try {
        localStorage.removeItem('color-scheme');
      } catch {}
      if (meta) meta.content = 'light dark';
    } else {
      try {
        localStorage.setItem('color-scheme', mode);
      } catch {}
      if (meta) meta.content = mode;
    }
    updateSchemeUi();
    fxEngine.refreshColors();
  }

  function updateSchemeUi() {
    const pref = getSchemePref();
    for (const btn of schemeButtons) {
      btn.setAttribute('aria-checked', String(btn.dataset.scheme === pref));
    }
  }

  themeToggleBtn.addEventListener('click', () => {
    const target = getRenderedScheme() === 'dark' ? 'light' : 'dark';
    if (target === getSystemScheme()) {
      setColorScheme('system');
    } else {
      setColorScheme(target);
    }
  });

  window.addEventListener('storage', (e) => {
    if (e.key === 'color-scheme') {
      const meta = getColorSchemeMeta();
      if (meta) {
        meta.content = e.newValue === 'light' || e.newValue === 'dark' ? e.newValue : 'light dark';
      }
      updateSchemeUi();
      fxEngine.refreshColors();
    } else if (e.key === THEME_KEY) {
      themePref = e.newValue && VALID_THEMES.has(e.newValue) ? e.newValue : 'auto';
      applyTheme();
    } else if (e.key === FX_ENABLED_KEY || e.key === FX_INTENSITY_KEY) {
      applyTheme();
    } else if (e.key === LOGOUT_SIGNAL_KEY && !portalView.hidden) {
      lockPortal(true);
    }
  });

  togglePwdBtn.addEventListener('click', () => {
    const show = passwordInput.type === 'password';
    passwordInput.type = show ? 'text' : 'password';
    const label = show ? '隐藏密码' : '显示密码';
    togglePwdBtn.setAttribute('aria-pressed', String(show));
    togglePwdBtn.setAttribute('aria-label', label);
    togglePwdBtn.title = label;
    const len = passwordInput.value.length;
    passwordInput.focus();
    try {
      passwordInput.setSelectionRange(len, len);
    } catch {}
  });

  unlockForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = usernameInput.value.trim();
    const passcode = passwordInput.value;
    if (!username || !passcode) return;

    unlockError.textContent = '';
    unlockSubmit.disabled = true;
    const labelSpan = unlockSubmit.querySelector('.btn-label');
    if (labelSpan) labelSpan.textContent = '验证中…';

    try {
      const res = await fetch('./auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username,
          password: passcode,
          remember: rememberCheckbox.checked,
          redirect: getSafeRedirectTarget(),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.ok) {
        if (body.redirect) {
          window.location.replace(body.redirect);
          return;
        }
        showPortal(body.services, body.username, body.isAdmin);
        return;
      }
      unlockError.textContent = body.error || '账号或密码不正确，请重试';
      passwordInput.select();
      passwordInput.focus();
    } catch {
      unlockError.textContent = '认证服务暂不可用，请稍后重试';
      passwordInput.focus();
    } finally {
      unlockSubmit.disabled = false;
      if (labelSpan) labelSpan.textContent = '解锁门户';
    }
  });

  for (const btn of modeButtons) {
    btn.addEventListener('click', () => {
      setMode(btn.dataset.mode);
    });
  }

  lockBtn.addEventListener('click', () => lockPortal(false));
  searchInput.addEventListener('input', () => renderGroups({ animate: false }));
  searchClearBtn.addEventListener('click', () => {
    searchInput.value = '';
    renderGroups({ animate: false });
    searchInput.focus();
  });

  document.addEventListener('keydown', (e) => {
    if (portalView.hidden) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      searchInput.focus();
      searchInput.select();
    } else if (e.key === '/' && document.activeElement !== searchInput && document.activeElement?.tagName !== 'INPUT') {
      e.preventDefault();
      searchInput.focus();
    } else if (e.key === 'Escape' && document.activeElement === searchInput) {
      if (searchInput.value) {
        searchInput.value = '';
        renderGroups({ animate: false });
      } else {
        searchInput.blur();
      }
    }
  });

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  // ===== WebAssembly Kernel Support =====
  const wasmState = {
    supported: typeof WebAssembly === 'object',
    crossOriginIsolated: Boolean(window.crossOriginIsolated),
    ready: false,
    magic: null,
    engine: 'js',
    xorshift32: null,
  };
  window.__PORTAL_WASM__ = wasmState;

  async function initWasmKernel() {
    if (!wasmState.supported) return;
    try {
      let result;
      if (typeof WebAssembly.instantiateStreaming === 'function') {
        try {
          result = await WebAssembly.instantiateStreaming(
            fetch('./fx-kernel.wasm', { credentials: 'same-origin' })
          );
        } catch {
          const res = await fetch('./fx-kernel.wasm', { credentials: 'same-origin' });
          result = await WebAssembly.instantiate(await res.arrayBuffer());
        }
      } else {
        const res = await fetch('./fx-kernel.wasm', { credentials: 'same-origin' });
        result = await WebAssembly.instantiate(await res.arrayBuffer());
      }
      const exports = result?.instance?.exports;
      if (exports && typeof exports.ping === 'function' && typeof exports.xorshift32 === 'function') {
        wasmState.magic = `0x${(exports.ping() >>> 0).toString(16)}`;
        wasmState.xorshift32 = exports.xorshift32;
        wasmState.ready = true;
        wasmState.engine = 'wasm';
      }
    } catch {}
  }

  initWasmKernel();

  applyTheme();

  try {
    const lastUsername = localStorage.getItem(LAST_USERNAME_KEY);
    if (lastUsername) usernameInput.value = lastUsername;
  } catch {}
  initSession();
})();
