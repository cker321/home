(() => {
  'use strict';

  // ===== 1. Top Header Festive Garland SVGs (static pattern + canvas ornaments) =====
  // The <pattern> holds ONLY static artwork. The swaying ornaments and twinkling
  // bulbs are drawn by GarlandCanvasEngine onto a single 46px-high 2D canvas,
  // sharing the 30fps WebGL clock at ~15fps instead of 18 CSS compositor layers.
  const GARLAND_CONFIGS = {
    christmas: {
      tileWidth: 240,
      ornaments: [
        {
          pivotX: 60, pivotY: 16, x: 52, y: 15, w: 16, h: 26,
          periodMs: 4600, phaseOffset: 0,
          svg: `<line x1="60" y1="15" x2="60" y2="25" stroke="#ca8a04" stroke-width="1.2"/>
        <rect x="57.5" y="24" width="5" height="2.6" rx="0.8" fill="#eab308"/>
        <circle cx="60" cy="32.5" r="6.5" fill="#dc2626" stroke="#991b1b" stroke-width="0.9"/>
        <path d="M55,32.5 Q60,35.5 65,32.5" fill="none" stroke="#fde047" stroke-width="1.2"/>
        <circle cx="57.8" cy="29.8" r="1.6" fill="#fecaca" opacity="0.75"/>`,
        },
        {
          pivotX: 180, pivotY: 16, x: 172, y: 15, w: 16, h: 24,
          periodMs: 5200, phaseOffset: -2200 / 5200,
          svg: `<line x1="180" y1="15" x2="180" y2="24" stroke="#ca8a04" stroke-width="1.2"/>
        <rect x="177.5" y="23" width="5" height="2.6" rx="0.8" fill="#ca8a04"/>
        <circle cx="180" cy="31" r="6" fill="#eab308" stroke="#a16207" stroke-width="0.9"/>
        <circle cx="178" cy="28.8" r="1.5" fill="#fef9c3" opacity="0.85"/>`,
        },
      ],
      bulbs: [
        { cx: 29.5, cy: 18, rx: 3.4, ry: 4.5, color: '#ef4444', hiX: 28.5, hiY: 16.5, hiR: 1.1, hiColor: '#fecaca', periodMs: 3400, phaseOffset: 0 },
        { cx: 89.5, cy: 19, rx: 3.4, ry: 4.5, color: '#facc15', hiX: 88.5, hiY: 17.5, hiR: 1.1, hiColor: '#fef9c3', periodMs: 3900, phaseOffset: -0.9 / 3.9 },
        { cx: 149.5, cy: 19, rx: 3.4, ry: 4.5, color: '#38bdf8', hiX: 148.5, hiY: 17.5, hiR: 1.1, hiColor: '#e0f2fe', periodMs: 4300, phaseOffset: -1.8 / 4.3 },
        { cx: 209.5, cy: 18, rx: 3.4, ry: 4.5, color: '#22c55e', hiX: 208.5, hiY: 16.5, hiR: 1.1, hiColor: '#dcfce7', periodMs: 3600, phaseOffset: -2.6 / 3.6 },
      ],
    },
    newyear: {
      tileWidth: 220,
      ornaments: [
        {
          pivotX: 55, pivotY: 11, x: 45, y: 11, w: 20, h: 29,
          periodMs: 4600, phaseOffset: 0,
          twinkle: { periodMs: 3900, phaseOffset: -0.9 / 3.9 },
          svg: `<line x1="55" y1="11" x2="55" y2="25" stroke="#d97706" stroke-width="1"/>
        <path d="M55,22 L57.2,27.8 L63,30 L57.2,32.2 L55,38 L52.8,32.2 L47,30 L52.8,27.8 Z" fill="#facc15" stroke="#b45309" stroke-width="0.7"/>`,
        },
        {
          pivotX: 165, pivotY: 11, x: 156, y: 11, w: 18, h: 25,
          periodMs: 5200, phaseOffset: -2200 / 5200,
          twinkle: { periodMs: 4300, phaseOffset: -1.8 / 4.3 },
          svg: `<line x1="165" y1="11" x2="165" y2="23" stroke="#d97706" stroke-width="1"/>
        <path d="M165,20 L166.9,25.1 L172,27 L166.9,28.9 L165,34 L163.1,28.9 L158,27 L163.1,25.1 Z" fill="#fde047" stroke="#b45309" stroke-width="0.7"/>`,
        },
      ],
      bulbs: [],
    },
    halloween: {
      tileWidth: 240,
      ornaments: [
        {
          pivotX: 60, pivotY: 12, x: 51, y: 11, w: 18, h: 25,
          periodMs: 4600, phaseOffset: 0,
          svg: `<line x1="60" y1="11" x2="60" y2="20" stroke="#581c87" stroke-width="1"/>
        <path d="M60,18 L61.5,21 L58.5,21 Z" fill="#15803d"/>
        <ellipse cx="60" cy="27.5" rx="7.5" ry="6.2" fill="#ea580c" stroke="#431407" stroke-width="1"/>
        <polygon points="56.5,26.5 58.6,26.5 57.5,24.4" fill="#fde047"/>
        <polygon points="61.4,26.5 63.5,26.5 62.5,24.4" fill="#fde047"/>
        <path d="M56.5,29.5 L58,31 L60,29.5 L62,31 L63.5,29.5" fill="none" stroke="#fde047" stroke-width="1.2" stroke-linecap="round"/>`,
        },
        {
          pivotX: 180, pivotY: 12, x: 169, y: 11, w: 22, h: 19,
          periodMs: 5200, phaseOffset: -2200 / 5200,
          svg: `<line x1="180" y1="11" x2="180" y2="21" stroke="#581c87" stroke-width="1"/>
        <path d="M180,21 C177,19 173,21 170,25 C173,24.5 175.5,25.5 177.5,27 C178.6,26 179.4,26.8 180,28 C180.6,26.8 181.4,26 182.5,27 C184.5,25.5 187,24.5 190,25 C187,21 183,19 180,21 Z" fill="#2e1065" stroke="#a855f7" stroke-width="0.6"/>
        <circle cx="178.7" cy="23.5" r="0.8" fill="#fb923c"/>
        <circle cx="181.3" cy="23.5" r="0.8" fill="#fb923c"/>`,
        },
      ],
      bulbs: [],
    },
    spring: {
      tileWidth: 240,
      ornaments: [
        {
          pivotX: 60, pivotY: 10, x: 50, y: 10, w: 20, h: 35,
          periodMs: 4600, phaseOffset: 0,
          svg: `<line x1="60" y1="10" x2="60" y2="15" stroke="#b45309" stroke-width="1.3"/>
        <rect x="55.5" y="14.5" width="9" height="2.5" rx="0.8" fill="#eab308"/>
        <ellipse cx="60" cy="24.5" rx="9" ry="8" fill="#dc2626" stroke="#991b1b" stroke-width="1"/>
        <ellipse cx="60" cy="24.5" rx="4.5" ry="7.8" fill="none" stroke="#f59e0b" stroke-width="0.8" opacity="0.85"/>
        <ellipse cx="60" cy="24.5" rx="2.4" ry="4" fill="#fde047" opacity="0.45"/>
        <rect x="56" y="32" width="8" height="2.4" rx="0.8" fill="#eab308"/>
        <line x1="58" y1="34.5" x2="57.4" y2="42.5" stroke="#f59e0b" stroke-width="1.2" stroke-linecap="round"/>
        <line x1="60" y1="34.5" x2="60" y2="43.5" stroke="#dc2626" stroke-width="1.3" stroke-linecap="round"/>
        <line x1="62" y1="34.5" x2="62.6" y2="42.5" stroke="#f59e0b" stroke-width="1.2" stroke-linecap="round"/>`,
        },
        {
          pivotX: 180, pivotY: 10, x: 172, y: 10, w: 16, h: 31,
          periodMs: 5200, phaseOffset: -2200 / 5200,
          svg: `<line x1="180" y1="10" x2="180" y2="16" stroke="#b45309" stroke-width="1.2"/>
        <rect x="176.5" y="15.5" width="7" height="2.2" rx="0.6" fill="#eab308"/>
        <ellipse cx="180" cy="24" rx="7" ry="6.4" fill="#ef4444" stroke="#991b1b" stroke-width="0.9"/>
        <ellipse cx="180" cy="24" rx="3.4" ry="6.2" fill="none" stroke="#fde047" stroke-width="0.8" opacity="0.85"/>
        <rect x="177" y="30" width="6" height="2" rx="0.6" fill="#eab308"/>
        <line x1="180" y1="32" x2="180" y2="39.5" stroke="#f59e0b" stroke-width="1.4" stroke-linecap="round"/>`,
        },
      ],
      bulbs: [],
    },
  };

  function renderGarlandSvg(theme, uid = 'nav') {
    const pid = `${theme}-garland-${uid}`;

    if (theme === 'christmas') {
      return `
<svg class="garland-svg" width="100%" height="46" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <pattern id="${pid}" width="240" height="46" patternUnits="userSpaceOnUse">
      <!-- Draped pine swag shadow & foliage -->
      <path d="M0,2 Q60,24 120,4 Q180,24 240,2" fill="none" stroke="#14532d" stroke-width="8" stroke-linecap="round"/>
      <path d="M0,2 Q60,23 120,3 Q180,23 240,2" fill="none" stroke="#15803d" stroke-width="5" stroke-dasharray="6 4" stroke-linecap="round"/>
      <path d="M4,3 Q60,21 116,4 M124,4 Q180,21 236,3" fill="none" stroke="#22c55e" stroke-width="2" stroke-dasharray="3 7" stroke-linecap="round" opacity="0.85"/>
      <!-- Delicate fairy light wire -->
      <path d="M0,4 Q60,27 120,6 Q180,27 240,4" fill="none" stroke="#475569" stroke-width="1" opacity="0.55"/>
      <!-- Holly berries at swag peaks -->
      <g transform="translate(120,6)">
        <ellipse cx="-6" cy="-1" rx="5" ry="2.4" transform="rotate(-18 -6 -1)" fill="#166534"/>
        <ellipse cx="6" cy="-1" rx="5" ry="2.4" transform="rotate(18 6 -1)" fill="#166534"/>
        <circle cx="-2.2" cy="1" r="2.3" fill="#dc2626"/>
        <circle cx="2.2" cy="1" r="2.3" fill="#ef4444"/>
        <circle cx="0" cy="-1.4" r="2.1" fill="#b91c1c"/>
      </g>
      <!-- Fairy bulb sockets (glow drawn on canvas) -->
      <rect x="28" y="11" width="3" height="3" rx="0.8" fill="#475569"/>
      <rect x="88" y="12" width="3" height="3" rx="0.8" fill="#475569"/>
      <rect x="148" y="12" width="3" height="3" rx="0.8" fill="#475569"/>
      <rect x="208" y="11" width="3" height="3" rx="0.8" fill="#475569"/>
    </pattern>
  </defs>
  <rect width="100%" height="46" fill="url(#${pid})"/>
</svg>`;
    }

    if (theme === 'newyear') {
      return `
<svg class="garland-svg" width="100%" height="46" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <pattern id="${pid}" width="220" height="46" patternUnits="userSpaceOnUse">
      <!-- Golden scalloped festoon cord -->
      <path d="M0,2 Q55,20 110,2 Q165,20 220,2" fill="none" stroke="#d97706" stroke-width="1.6"/>
      <path d="M0,3 Q55,21 110,3 Q165,21 220,3" fill="none" stroke="#fde047" stroke-width="0.9" opacity="0.8"/>
      <!-- Bunting pennants -->
      <polygon points="24,8 38,11 30,21" fill="#1d4ed8" stroke="#f59e0b" stroke-width="0.9"/>
      <polygon points="72,11 86,8 80,21" fill="#d97706" stroke="#fde047" stroke-width="0.9"/>
      <polygon points="134,8 148,11 140,21" fill="#7c3aed" stroke="#f59e0b" stroke-width="0.9"/>
      <polygon points="182,11 196,8 190,21" fill="#e11d48" stroke="#fde047" stroke-width="0.9"/>
      <!-- Tiny gold beads -->
      <circle cx="110" cy="4" r="2.6" fill="#f59e0b" stroke="#fef08a" stroke-width="0.8"/>
      <circle cx="110" cy="12" r="1.8" fill="#fde047"/>
    </pattern>
  </defs>
  <rect width="100%" height="46" fill="url(#${pid})"/>
</svg>`;
    }

    if (theme === 'halloween') {
      const cobweb = '<path d="M0,0 L42,10 M0,0 L34,26 M0,0 L18,38 M14,3 Q12,11 6,13 M28,7 Q24,20 12,26 M40,10 Q32,26 17,36"/>';
      return `
<svg class="garland-svg" width="100%" height="46" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <pattern id="${pid}" width="240" height="46" patternUnits="userSpaceOnUse">
      <!-- Spooky purple-black garland thread -->
      <path d="M0,3 Q60,20 120,3 Q180,20 240,3" fill="none" stroke="#4c1d95" stroke-width="1.6"/>
      <!-- Tiny hanging spider -->
      <g transform="translate(120,3)">
        <line x1="0" y1="0" x2="0" y2="18" stroke="#64748b" stroke-width="0.8" opacity="0.7"/>
        <circle cx="0" cy="20" r="2.6" fill="#1e1b4b"/>
        <path d="M-5,18 L5,22 M-5,22 L5,18 M-5.5,20 L5.5,20" stroke="#1e1b4b" stroke-width="0.9"/>
      </g>
    </pattern>
  </defs>
  <rect width="100%" height="46" fill="url(#${pid})"/>
  <!-- Left & right corner cobwebs -->
  <g stroke="#64748b" stroke-width="0.9" fill="none" opacity="0.55">${cobweb}</g>
</svg>
<svg class="garland-cobweb-right" width="46" height="44" viewBox="0 0 46 44" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <g stroke="#64748b" stroke-width="0.9" fill="none" opacity="0.55">${cobweb}</g>
</svg>`;
    }

    if (theme === 'spring') {
      return `
<svg class="garland-svg" width="100%" height="46" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <pattern id="${pid}" width="240" height="46" patternUnits="userSpaceOnUse">
      <!-- Golden silk cord -->
      <path d="M0,3 Q60,18 120,3 Q180,18 240,3" fill="none" stroke="#d97706" stroke-width="1.8"/>
      <!-- Chinese knot diamond at x=120 -->
      <g transform="translate(120,4)">
        <polygon points="0,0 5,5 0,10 -5,5" fill="#dc2626" stroke="#facc15" stroke-width="1"/>
        <line x1="0" y1="10" x2="0" y2="16" stroke="#f59e0b" stroke-width="1.2"/>
      </g>
    </pattern>
  </defs>
  <rect width="100%" height="46" fill="url(#${pid})"/>
</svg>`;
    }

    return '';
  }

  // ===== 1b. GarlandCanvasEngine: one compositor layer, shared 30fps clock =====
  class GarlandCanvasEngine {
    constructor() {
      this.container = null;
      this.canvas = null;
      this.ctx = null;
      this.theme = 'default';
      this.animated = true;
      this.width = 0;
      this.height = 46;
      this.dpr = 1;
      this.sprites = [];
      this.lastDrawAt = 0;
      this.resizeObserver = null;
      this.loadToken = 0;
    }

    mount(container, theme, uid) {
      if (this.container && this.container !== container) this.container.innerHTML = '';
      if (this.resizeObserver) {
        this.resizeObserver.disconnect();
        this.resizeObserver = null;
      }
      this.container = container;
      this.theme = theme;
      this.loadToken += 1;
      this.sprites = [];
      this.canvas = null;
      this.ctx = null;
      this.lastDrawAt = 0;
      if (!container) return;
      if (theme === 'default' || !GARLAND_CONFIGS[theme]) {
        container.innerHTML = '';
        return;
      }

      container.innerHTML = renderGarlandSvg(theme, uid);
      const canvas = document.createElement('canvas');
      canvas.className = 'garland-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      container.appendChild(canvas);
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');

      const cfg = GARLAND_CONFIGS[theme];
      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver(() => this.resize());
        this.resizeObserver.observe(container);
      } else {
        window.addEventListener('resize', () => this.resize());
      }
      this.resize();

      const token = this.loadToken;
      const spritePromises = cfg.ornaments.map((o) => new Promise((resolve) => {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${o.w}" height="${o.h}" viewBox="${o.x} ${o.y} ${o.w} ${o.h}">${o.svg}</svg>`;
        const img = new Image();
        img.onload = () => {
          if (token !== this.loadToken) { resolve(null); return; }
          const off = document.createElement('canvas');
          off.width = Math.ceil(o.w * this.dpr);
          off.height = Math.ceil(o.h * this.dpr);
          const c = off.getContext('2d');
          c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
          c.drawImage(img, 0, 0, o.w, o.h);
          resolve(off);
        };
        img.onerror = () => resolve(null);
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      }));
      Promise.all(spritePromises).then((loaded) => {
        if (token !== this.loadToken) return;
        this.sprites = loaded;
        this.drawStatic();
      });
    }

    setAnimated(animated) {
      this.animated = Boolean(animated);
      if (!this.animated) this.drawStatic();
    }

    resize() {
      if (!this.canvas || !this.ctx || !this.container) return;
      this.width = this.container.clientWidth;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.drawStatic();
    }

    step(nowMs) {
      if (!this.animated || this.theme === 'default' || !this.ctx || !this.width || document.hidden) return;
      if (this.lastDrawAt && (nowMs - this.lastDrawAt) < 66) return;
      this.lastDrawAt = nowMs;
      this.draw(nowMs);
    }

    drawStatic() {
      this.draw(0, true);
    }

    draw(nowMs, staticFrame = false) {
      if (!this.ctx || !this.width) return;
      const cfg = GARLAND_CONFIGS[this.theme];
      if (!cfg) return;
      const ctx = this.ctx;
      ctx.clearRect(0, 0, this.width, this.height);
      const tiles = Math.ceil(this.width / cfg.tileWidth);

      for (let t = 0; t < tiles; t++) {
        const base = t * cfg.tileWidth;
        for (const b of cfg.bulbs) {
          const phase = 2 * Math.PI * (nowMs / b.periodMs + b.phaseOffset);
          ctx.globalAlpha = staticFrame ? 1 : 0.775 + 0.225 * Math.sin(phase);
          ctx.fillStyle = b.color;
          ctx.beginPath();
          ctx.ellipse(base + b.cx, b.cy, b.rx, b.ry, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
          ctx.fillStyle = b.hiColor;
          ctx.beginPath();
          ctx.arc(base + b.hiX, b.hiY, b.hiR, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      for (let t = 0; t < tiles; t++) {
        const base = t * cfg.tileWidth;
        for (let i = 0; i < cfg.ornaments.length; i++) {
          const o = cfg.ornaments[i];
          const sprite = this.sprites[i];
          if (!sprite) continue;
          const phase = 2 * Math.PI * (nowMs / o.periodMs + o.phaseOffset);
          const angle = staticFrame ? 0 : (3 * Math.PI / 180) * Math.sin(phase);
          const px = base + o.pivotX;
          const py = o.pivotY;
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(angle);
          if (o.twinkle) {
            const tw = 2 * Math.PI * (nowMs / o.twinkle.periodMs + o.twinkle.phaseOffset);
            ctx.globalAlpha = staticFrame ? 1 : 0.775 + 0.225 * Math.sin(tw);
          }
          ctx.drawImage(sprite, o.x - o.pivotX, o.y - o.pivotY, o.w, o.h);
          ctx.restore();
        }
      }
      ctx.globalAlpha = 1;
    }
  }

  // ===== 2. Brand Badge Corner Ornament SVGs =====
  function renderBrandOrnamentSvg(theme) {
    if (theme === 'christmas') {
      // Crisp Santa hat perched on top-right corner
      return `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M3,15 C5,7 13,4 19,9 C16,10 15,12 16,15 Z" fill="#dc2626" stroke="#7f1d1d" stroke-width="1.2" stroke-linejoin="round"/>
        <rect x="2" y="14" width="15" height="4.2" rx="2.1" fill="#ffffff" stroke="#cbd5e1" stroke-width="0.9"/>
        <circle cx="20" cy="10.5" r="2.7" fill="#ffffff" stroke="#cbd5e1" stroke-width="0.9"/>
      </svg>`;
    }
    if (theme === 'newyear') {
      // Champagne gold double-star sparkle
      return `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M13,2 L15,8.5 L21.5,10.5 L15,12.5 L13,19 L11,12.5 L4.5,10.5 L11,8.5 Z" fill="#facc15" stroke="#b45309" stroke-width="1.1" stroke-linejoin="round"/>
        <path d="M5.5,14 L6.4,16.6 L9,17.5 L6.4,18.4 L5.5,21 L4.6,18.4 L2,17.5 L4.6,16.6 Z" fill="#fde047" stroke="#b45309" stroke-width="0.7"/>
      </svg>`;
    }
    if (theme === 'halloween') {
      // Tiny witch hat
      return `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M5,16 L12,4 L18,16 Z" fill="#4c1d95" stroke="#1e1b4b" stroke-width="1.1" stroke-linejoin="round"/>
        <path d="M7.5,13.5 L16.2,13.5" stroke="#f97316" stroke-width="2.4"/>
        <ellipse cx="11.8" cy="16.8" rx="9.5" ry="2.6" fill="#581c87" stroke="#1e1b4b" stroke-width="1.1"/>
      </svg>`;
    }
    if (theme === 'spring') {
      // Mini red-gold lantern ornament
      return `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <rect x="9" y="3" width="6" height="2.4" rx="1" fill="#eab308"/>
        <ellipse cx="12" cy="11.5" rx="7.5" ry="6.5" fill="#dc2626" stroke="#991b1b" stroke-width="1.1"/>
        <ellipse cx="12" cy="11.5" rx="3.4" ry="6.3" fill="none" stroke="#fde047" stroke-width="1"/>
        <rect x="9.5" y="17.5" width="5" height="2" rx="0.8" fill="#eab308"/>
        <line x1="12" y1="19.5" x2="12" y2="23" stroke="#f59e0b" stroke-width="1.8" stroke-linecap="round"/>
      </svg>`;
    }
    return '';
  }

  // ===== 3. Pixel-Art Sprite Helper =====
  function drawSprite(ctx, rows, palette, ox, oy) {
    const x0 = Math.round(ox);
    const y0 = Math.round(oy);
    for (let y = 0; y < rows.length; y++) {
      const row = rows[y];
      for (let x = 0; x < row.length; x++) {
        const ch = row[x];
        if (ch === '.' || ch === ' ') continue;
        const color = palette[ch];
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(x0 + x, y0 + y, 1, 1);
      }
    }
  }

  function px(ctx, x, y, color, w = 1, h = 1) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), w, h);
  }

  // ===== 4. Hand-Crafted Pixel Art Sprites (64x56 stage) =====

  // --- Christmas Sprites ---
  const XMAS_PAL = {
    o: '#1e293b', // crisp dark outline
    d: '#14532d', // pine dark
    g: '#15803d', // pine mid
    l: '#22c55e', // pine light
    w: '#ffffff', // pure snow white
    i: '#dbeafe', // ice-blue snow shade
    s: '#94a3b8', // snow outline
    b: '#78350f', // wood brown
    t: '#92400e', // wood light
    r: '#dc2626', // red
    R: '#ef4444', // bright red
    y: '#facc15', // gold
    Y: '#fef08a', // bright gold
    c: '#38bdf8', // sky bulb
    p: '#f472b6', // pink bulb
    n: '#f97316', // carrot nose
    k: '#0f172a', // coal black / hat
    h: '#334155', // hat highlight
    a: '#fda4af', // rosy cheek
  };

  const XMAS_TREE = [
    '.........o.........',
    '........ogo........',
    '.......oglgo.......',
    '......odg1gdo......',
    '.....owgglggwo.....',
    '......odgggdo......',
    '.....odg2g3gdo.....',
    '....odggglgggdo....',
    '...owdgg4ggggdwo...',
    '....odgggggggdo....',
    '...odgg1ggglggdo...',
    '..odgggg3ggggggdo..',
    '.owdgg2gggg4gggdwo.',
    '..odgggggggggggdo..',
    '.odgg4ggglggg1ggdo.',
    'odgggg2gggg3gggggdo',
    'owdgggggggggggggdwo',
    '.ooooooooooooooooo.',
    '.......obtb........',
    '.......obtb........',
    '.......obtb........',
    '.......oooo........',
  ];

  const XMAS_GIFT_RED = [
    '.oyoyo.',
    'oororoo',
    'oRryrRo',
    'oyyyyyo',
    'orRyRro',
    'orRyRro',
    'ooooooo',
  ];

  const XMAS_GIFT_BLUE = [
    '.oyoyo.',
    'oocoyoo',
    'occycco',
    'oyyyyyo',
    'occycco',
    'ooooooo',
  ];

  const SNOWMAN_HEAD_OPEN = [
    '.....ooooo.....',
    '....okhhhko....',
    '....okkkkko....',
    '....orrrrro....',
    '..ooooooooooo..',
    '....oswwwso....',
    '...owwwwwwwo...',
    '...owkwwwkwo...',
    '...owawnowao...',
    '...owwwnwwwo...',
    '....owkkwwo....',
    '...oorrrrroo...',
    '...orRrrRrro...',
  ];

  const SNOWMAN_HEAD_BLINK = [
    '.....ooooo.....',
    '....okhhhko....',
    '....okkkkko....',
    '....orrrrro....',
    '..ooooooooooo..',
    '....oswwwso....',
    '...owwwwwwwo...',
    '...owwwwwwwo...',
    '...owawnowao...',
    '...owwwnwwwo...',
    '....owkkwwo....',
    '...oorrrrroo...',
    '...orRrrRrro...',
  ];

  const SNOWMAN_BODY = [
    '..oswwwwwwwso..',
    '.owwwwwkwwwwwo.',
    '.owwwwwwwwwwwo.',
    '.owwwwwkwwwwio.',
    '.owwwwwwwwwiio.',
    '..oswwwwwwiso..',
    '...ooooooooo...',
  ];

  // --- New Year Sprites ---
  const NY_PAL = {
    o: '#27272a',
    w: '#fffbeb',
    c: '#fef3c7',
    p: '#fda4af',
    r: '#dc2626',
    R: '#ef4444',
    y: '#f59e0b',
    Y: '#fde047',
    k: '#18181b',
    b: '#1e3a8a',
    B: '#3b82f6',
  };

  const CAT_HAT = [
    '......oY......',
    '.....oyYo.....',
    '....oyyyyo....',
    '...oYyyyyYo...',
    '..oooooooooo..',
  ];

  const CAT_OPEN = [
    '..oo......oo..',
    '.owpo....opwo.',
    '.owwooooowwo..',
    'owwwwwwwwwwwwo',
    'owwkwowwwkwowo',
    'owpwwwwwwwpwwo',
    'owwwwwkwwwwwco',
    '.owwwwwwwwwco.',
    '..oorrYrrroo..',
    '.owwwwwwwwwco.',
    'owwwwwwwwwwwco',
    'owwwwwwwwwwcco',
    '.owwwwwwwwcco.',
    '..oooooooooo..',
  ];

  const CAT_BLINK = [
    '..oo......oo..',
    '.owpo....opwo.',
    '.owwooooowwo..',
    'owwwwwwwwwwwwo',
    'owwkwwwwwkwwwo',
    'owpwwwwwwwpwwo',
    'owwwwwkwwwwwco',
    '.owwwwwwwwwco.',
    '..oorrYrrroo..',
    '.owwwwwwwwwco.',
    'owwwwwwwwwwwco',
    'owwwwwwwwwwcco',
    '.owwwwwwwwcco.',
    '..oooooooooo..',
  ];

  // --- Halloween Sprites ---
  const HW_PAL = {
    o: '#271738',
    g: '#15803d',
    G: '#22c55e',
    p: '#ea580c',
    P: '#f97316',
    l: '#fb923c',
    y: '#fde047',
    Y: '#fef08a',
    w: '#ffffff',
    s: '#e2e8f0',
    k: '#1e1b4b',
    c: '#374151',
    C: '#1f2937',
    v: '#a855f7',
    m: '#4ade80',
    a: '#fda4af',
  };

  const PUMPKIN_BASE = [
    '.......og......',
    '......oGgo.....',
    '...ooooppoooo..',
    '..opPplPplPppo.',
    '.opPPlPPlPPlPpo',
    '.opP11PPPl11Ppo',
    '.opP11PPPl11Ppo',
    '.opPPlPPlPPlPpo',
    '.opP1l111l11Ppo',
    '.opPPl111lPPppo',
    '..opPplPplPppo.',
    '...oooooooooo..',
  ];

  const CAULDRON_SPRITE = [
    '..ooooooooooo..',
    '.ocmvmvmvmvmco.',
    '..oCCCCCCCCCo..',
    '.oCCcCCCCCCCco.',
    '.oCCcCCCCCCCCo.',
    '.oCCCCCCCCCCCo.',
    '..oCCCCCCCCCo..',
    '...ooooooooo...',
    '...oo.....oo...',
  ];

  const GHOST_F1 = [
    '....ooooooo....',
    '..oowwwwwwwoo..',
    '.owwwwwwwwwswo.',
    '.owwwkwwwkwwso.',
    '.owwawwwwawsoo.',
    'owwwwwwwwwwwsoo',
    'owwwwwwwwwwwsoo',
    'owwwwwwwwwwwsoo',
    '.owwwwwwwwwsso.',
    '.owwwoowwwooso.',
    '.oo..oo..ooo...',
  ];

  const GHOST_F2 = [
    '....ooooooo....',
    '..oowwwwwwwoo..',
    '.owwwwwwwwwswo.',
    '.owwwkwwwkwwso.',
    '.owwawwwwawsoo.',
    'owwwwwwwwwwwsoo',
    'owwwwwwwwwwwsoo',
    'owwwwwwwwwwwsoo',
    '.owwwwwwwwwsso.',
    '..owwoowwwooo..',
    '...oo..oo..oo..',
  ];

  // --- Spring Festival Sprites ---
  const SP_PAL = {
    o: '#450a0a',
    r: '#dc2626',
    R: '#ef4444',
    d: '#991b1b',
    y: '#f59e0b',
    Y: '#fde047',
    w: '#ffffff',
    s: '#f1f5f9',
    k: '#18181b',
    g: '#16a34a',
    b: '#7c2d12',
    B: '#9a3412',
  };

  const LANTERN_SPRITE = [
    '....oyyoo....',
    '..oorRYrroo..',
    '.orRryYrRrro.',
    '.orRryYrRrro.',
    '.orRryYrRrro.',
    '.orRryYrRrro.',
    '..oorRYrroo..',
    '....oyyoo....',
  ];

  const LION_OPEN = [
    '...oYo...oYo...',
    '..oyRyo.oyRyo..',
    '.owwryyryyrywo.',
    '.owrRRyYyRRrwo.',
    'owrRwwrRrwwRrwo',
    'owrRwkwRwkwRrwo',
    'owrRwwrRrwwRrwo',
    'owrRRryYyRRRrwo',
    '.owrRyyyyyRrwo.',
    '.owwwrRRRrwwwo.',
    '..oowwwwwwwoo..',
    '...orRyYyRro...',
    '..orRryyyRrro..',
    '..ooryyryyroo..',
    '...oo.....oo...',
  ];

  const LION_BLINK = [
    '...oYo...oYo...',
    '..oyRyo.oyRyo..',
    '.owwryyryyrywo.',
    '.owrRRyYyRRrwo.',
    'owrRwwrRrwwRrwo',
    'owrRkkkRkkkRrwo',
    'owrRwwrRrwwRrwo',
    'owrRRryYyRRRrwo',
    '.owrRyyyyyRrwo.',
    '.owwwrRRRrwwwo.',
    '..oowwwwwwwoo..',
    '...orRyYyRro...',
    '..orRryyyRrro..',
    '..ooryyryyroo..',
    '...oo.....oo...',
  ];

  // ===== 5. PixelMascotEngine =====
  class PixelMascotEngine {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.w = 64;
      this.h = 56;
      this.theme = 'default';
      this.animated = true;
      this.frame = 0;
      this.timer = 0;
      this.externalClock = false;
      this.lastStepAt = 0;
      this.reactionFrames = 0;
      this.sparks = [];
      this.rockets = [];
      this.bubbles = [];
      this.miniSnow = [];

      for (let i = 0; i < 12; i++) {
        this.miniSnow.push({
          x: Math.floor(Math.random() * 64),
          y: Math.floor(Math.random() * 48),
          s: 0.4 + Math.random() * 0.6,
        });
      }

      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this.stop();
        else if (this.animated && this.theme !== 'default') this.start();
      });
    }

    setExternalClock(enabled) {
      this.externalClock = Boolean(enabled);
      if (this.externalClock) this.stop();
    }

    setTheme(theme) {
      if (this.theme === theme) return;
      this.theme = theme;
      this.frame = 0;
      this.reactionFrames = 0;
      this.sparks = [];
      this.rockets = [];
      this.bubbles = [];
      this.stop();
      if (theme === 'default') {
        this.ctx.clearRect(0, 0, this.w, this.h);
        return;
      }
      this.render();
      if (this.animated && !document.hidden) this.start();
    }

    setAnimated(animated) {
      this.animated = animated;
      if (this.theme === 'default') return;
      if (animated && !document.hidden) {
        this.start();
      } else {
        this.stop();
        this.render();
      }
    }

    triggerReaction() {
      if (this.theme === 'default') return;
      this.reactionFrames = 14;
      if (this.theme === 'christmas') {
        const cols = ['#fde047', '#ef4444', '#38bdf8', '#4ade80', '#ffffff'];
        for (let i = 0; i < 14; i++) {
          const a = -Math.PI * 0.15 - Math.random() * Math.PI * 0.7;
          const sp = 1.2 + Math.random() * 2.2;
          this.sparks.push({
            x: 45 + (Math.random() * 8 - 4),
            y: 30,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp - 0.8,
            life: 14 + Math.floor(Math.random() * 8),
            color: cols[i % cols.length],
          });
        }
      } else if (this.theme === 'newyear') {
        this.spawnRocket(44, 12);
        this.spawnRocket(28, 16);
      } else if (this.theme === 'halloween') {
        const cols = ['#a855f7', '#4ade80', '#fde047', '#f97316'];
        for (let i = 0; i < 14; i++) {
          const a = -Math.PI * 0.2 - Math.random() * Math.PI * 0.6;
          this.sparks.push({
            x: 31,
            y: 37,
            vx: Math.cos(a) * (0.8 + Math.random() * 1.6),
            vy: Math.sin(a) * (1.2 + Math.random() * 1.6),
            life: 12 + Math.floor(Math.random() * 8),
            color: cols[i % cols.length],
          });
        }
      } else if (this.theme === 'spring') {
        const cols = ['#fde047', '#f59e0b', '#ef4444', '#fef08a'];
        for (let i = 0; i < 16; i++) {
          const a = -Math.PI * 0.15 - Math.random() * Math.PI * 0.7;
          this.sparks.push({
            x: 44,
            y: 34,
            vx: Math.cos(a) * (1 + Math.random() * 2),
            vy: Math.sin(a) * (1.4 + Math.random() * 1.8),
            life: 14 + Math.floor(Math.random() * 8),
            color: cols[i % cols.length],
          });
        }
      }
      if (!this.animated) {
        this.render();
      }
    }

    spawnRocket(tx, ty) {
      const cols = ['#fde047', '#fb7185', '#38bdf8', '#4ade80', '#c084fc'];
      this.rockets.push({
        x: 50,
        y: 41,
        tx: tx ?? (26 + Math.floor(Math.random() * 28)),
        ty: ty ?? (9 + Math.floor(Math.random() * 13)),
        color: cols[Math.floor(Math.random() * cols.length)],
        step: 0,
      });
    }

    start() {
      if (this.timer || this.externalClock) return;
      // 8 FPS authentic pixel-art cadence
      this.timer = window.setInterval(() => {
        this.frame += 1;
        if (this.reactionFrames > 0) this.reactionFrames -= 1;
        this.updateParticles();
        this.render();
      }, 125);
    }

    step(nowMs) {
      if (!this.animated || this.theme === 'default' || document.hidden) return;
      if (this.lastStepAt && (nowMs - this.lastStepAt) < 125) return;
      this.lastStepAt = nowMs;
      this.frame += 1;
      if (this.reactionFrames > 0) this.reactionFrames -= 1;
      this.updateParticles();
      this.render();
    }

    stop() {
      if (this.timer) {
        window.clearInterval(this.timer);
        this.timer = 0;
      }
    }

    updateParticles() {
      for (let i = this.sparks.length - 1; i >= 0; i--) {
        const s = this.sparks[i];
        s.x += s.vx;
        s.y += s.vy;
        s.vy += 0.16;
        s.life -= 1;
        if (s.life <= 0) this.sparks.splice(i, 1);
      }

      if (this.theme === 'christmas') {
        for (const f of this.miniSnow) {
          f.y += f.s;
          f.x += Math.sin(this.frame * 0.2 + f.y * 0.2) * 0.25;
          if (f.y > 47) {
            f.y = 0;
            f.x = Math.floor(Math.random() * 64);
          }
        }
      } else if (this.theme === 'newyear') {
        if (this.frame % 26 === 6 && this.rockets.length < 2) {
          this.spawnRocket();
        }
        for (let i = this.rockets.length - 1; i >= 0; i--) {
          const r = this.rockets[i];
          r.x += (r.tx - r.x) * 0.32;
          r.y += (r.ty - r.y) * 0.32;
          r.step += 1;
          if (r.step >= 6) {
            // Burst into pixel firework ring
            for (let k = 0; k < 12; k++) {
              const ang = (Math.PI * 2 * k) / 12;
              const spd = 1.1 + (k % 2) * 0.7;
              this.sparks.push({
                x: r.tx,
                y: r.ty,
                vx: Math.cos(ang) * spd,
                vy: Math.sin(ang) * spd,
                life: 10 + (k % 3) * 2,
                color: k % 3 === 0 ? '#ffffff' : r.color,
              });
            }
            this.rockets.splice(i, 1);
          }
        }
      } else if (this.theme === 'halloween') {
        if (this.frame % 4 === 0 && this.bubbles.length < 7) {
          this.bubbles.push({
            x: 27 + Math.floor(Math.random() * 9),
            y: 37,
            life: 12 + Math.floor(Math.random() * 6),
            color: Math.random() < 0.55 ? '#4ade80' : '#c084fc',
          });
        }
        for (let i = this.bubbles.length - 1; i >= 0; i--) {
          const b = this.bubbles[i];
          b.y -= 0.9;
          b.x += Math.sin(this.frame * 0.4 + i) * 0.25;
          b.life -= 1;
          if (b.life <= 0) this.bubbles.splice(i, 1);
        }
      } else if (this.theme === 'spring') {
        if (this.frame % 18 === 5) {
          for (let i = 0; i < 6; i++) {
            const a = Math.random() * Math.PI * 2;
            this.sparks.push({
              x: 22,
              y: 44,
              vx: Math.cos(a) * 1.2,
              vy: Math.sin(a) * 1.2 - 0.5,
              life: 7,
              color: i % 2 === 0 ? '#fde047' : '#ef4444',
            });
          }
        }
      }
    }

    render() {
      const ctx = this.ctx;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, this.w, this.h);

      if (this.theme === 'christmas') this.drawChristmas(ctx);
      else if (this.theme === 'newyear') this.drawNewYear(ctx);
      else if (this.theme === 'halloween') this.drawHalloween(ctx);
      else if (this.theme === 'spring') this.drawSpring(ctx);

      // Draw pixel sparks on top
      for (const s of this.sparks) {
        const sz = s.life > 5 ? 2 : 1;
        px(ctx, s.x, s.y, s.color, sz, sz);
      }
    }

    drawChristmas(ctx) {
      const f = this.frame;
      // 1. Snow mound base
      for (let x = 2; x < 62; x++) {
        const curve = Math.round(Math.sin(((x - 2) / 60) * Math.PI) * 3);
        const top = 50 - curve;
        px(ctx, x, top - 1, '#94a3b8', 1, 1);
        px(ctx, x, top, '#ffffff', 1, 3);
        px(ctx, x, top + 3, '#dbeafe', 1, 55 - (top + 3));
      }
      px(ctx, 3, 54, '#94a3b8', 58, 1);

      // 2. Twinkling pixel tree
      const phase = f % 4;
      const treePal = Object.assign({}, XMAS_PAL, {
        1: phase === 0 ? '#fef08a' : '#ef4444',
        2: phase === 1 ? '#ffffff' : '#facc15',
        3: phase === 2 ? '#e0f2fe' : '#38bdf8',
        4: phase === 3 ? '#fce7f3' : '#f472b6',
      });
      drawSprite(ctx, XMAS_TREE, treePal, 6, 26);

      // Golden star topper with pulse
      const starBright = f % 4 < 2;
      px(ctx, 15, 22, starBright ? '#fef08a' : '#facc15', 1, 5);
      px(ctx, 13, 24, starBright ? '#fef08a' : '#facc15', 5, 1);
      px(ctx, 14, 23, '#f59e0b', 3, 3);
      px(ctx, 15, 24, '#ffffff', 1, 1);
      if (starBright) {
        px(ctx, 15, 20, '#fde047', 1, 1);
        px(ctx, 11, 24, '#fde047', 1, 1);
        px(ctx, 19, 24, '#fde047', 1, 1);
      }

      // 3. Gift boxes at tree base
      drawSprite(ctx, XMAS_GIFT_RED, XMAS_PAL, 3, 44);
      drawSprite(ctx, XMAS_GIFT_BLUE, XMAS_PAL, 24, 45);

      // 4. Bouncing & waving pixel snowman
      const hop = this.reactionFrames > 0
        ? -Math.round(Math.sin((this.reactionFrames / 14) * Math.PI) * 7)
        : (f % 8 === 3 || f % 8 === 4 ? -1 : 0);
      const sx = 39;
      const sy = 28 + hop;
      const blink = (f % 24 === 21 || f % 24 === 22);

      // Twig arms (waving!)
      const waveUp = this.reactionFrames > 0 ? (f % 2 === 0) : (f % 6 < 3);
      // Left arm
      px(ctx, sx - 2, sy + 15, '#78350f', 3, 1);
      px(ctx, sx - 3, sy + (waveUp ? 13 : 16), '#78350f', 2, 1);
      // Right arm
      px(ctx, sx + 14, sy + 15, '#78350f', 3, 1);
      px(ctx, sx + 16, sy + (waveUp ? 13 : 16), '#78350f', 2, 1);

      drawSprite(ctx, SNOWMAN_BODY, XMAS_PAL, sx, sy + 13);
      drawSprite(ctx, blink ? SNOWMAN_HEAD_BLINK : SNOWMAN_HEAD_OPEN, XMAS_PAL, sx, sy);

      // Fluttering scarf tail
      const tailDy = f % 4 < 2 ? 0 : 1;
      px(ctx, sx + 11, sy + 12, '#dc2626', 2, 3);
      px(ctx, sx + 13, sy + 13 + tailDy, '#ef4444', 2, 2);

      // Tiny pixel snowflakes in scene
      for (const fl of this.miniSnow) {
        px(ctx, fl.x, fl.y, '#93c5fd', 1, 1);
        if (fl.s > 0.8) px(ctx, fl.x, fl.y, '#ffffff', 1, 1);
      }
    }

    drawNewYear(ctx) {
      const f = this.frame;
      // 1. Deep indigo & gold festival terrace
      px(ctx, 2, 48, '#f59e0b', 60, 1);
      px(ctx, 2, 49, '#fde047', 60, 1);
      px(ctx, 3, 50, '#1e3a8a', 58, 5);
      px(ctx, 2, 54, '#0f172a', 60, 1);
      // Little bunting triangles on terrace front
      for (let bx = 6; bx <= 54; bx += 8) {
        const col = (bx / 8) % 2 === 0 ? '#ef4444' : '#facc15';
        px(ctx, bx, 50, col, 5, 1);
        px(ctx, bx + 1, 51, col, 3, 1);
        px(ctx, bx + 2, 52, col, 1, 1);
      }

      // 2. Twinkling background gold stars
      const st = f % 6;
      px(ctx, 6, 10, st < 3 ? '#fde047' : '#f59e0b', 1, 1);
      px(ctx, 24, 6, st >= 2 && st < 5 ? '#ffffff' : '#facc15', 2, 2);
      px(ctx, 56, 8, st % 2 === 0 ? '#fde047' : '#f59e0b', 1, 1);

      // 3. Firework launcher tube (right)
      px(ctx, 47, 41, '#450a0a', 7, 7);
      px(ctx, 48, 42, '#dc2626', 5, 6);
      px(ctx, 48, 44, '#facc15', 5, 1);
      px(ctx, 48, 46, '#facc15', 5, 1);
      px(ctx, 46, 40, '#f59e0b', 9, 1);

      // Active rising pixel rockets
      for (const r of this.rockets) {
        px(ctx, r.x, r.y, '#ffffff', 2, 2);
        px(ctx, r.x, r.y + 2, '#facc15', 1, 2);
        px(ctx, r.x + 1, r.y + 4, '#f97316', 1, 2);
      }

      // 4. Cute pixel lucky cat with party hat (left)
      const hop = this.reactionFrames > 0
        ? -Math.round(Math.sin((this.reactionFrames / 14) * Math.PI) * 6)
        : (f % 8 === 4 ? -1 : 0);
      const cx = 10;
      const cy = 34 + hop;
      const blink = (f % 22 === 19 || f % 22 === 20);

      drawSprite(ctx, CAT_HAT, NY_PAL, cx + 1, cy - 5);
      drawSprite(ctx, blink ? CAT_BLINK : CAT_OPEN, NY_PAL, cx, cy);

      // Beckoning raised paw (right side of cat)
      const pawUp = this.reactionFrames > 0 ? true : (f % 6 < 3);
      if (pawUp) {
        px(ctx, cx + 13, cy + 5, '#27272a', 4, 5);
        px(ctx, cx + 14, cy + 6, '#fffbeb', 2, 3);
        px(ctx, cx + 14, cy + 6, '#fda4af', 1, 1);
      } else {
        px(ctx, cx + 13, cy + 8, '#27272a', 4, 4);
        px(ctx, cx + 14, cy + 9, '#fffbeb', 2, 2);
      }
      if (this.reactionFrames > 0) {
        // Both paws up on reaction!
        px(ctx, cx - 3, cy + 5, '#27272a', 4, 5);
        px(ctx, cx - 2, cy + 6, '#fffbeb', 2, 3);
      }
    }

    drawHalloween(ctx) {
      const f = this.frame;
      // 1. Spooky moonlit hill
      for (let x = 2; x < 62; x++) {
        const curve = Math.round(Math.sin(((x - 2) / 60) * Math.PI) * 2);
        const top = 51 - curve;
        px(ctx, x, top - 1, '#4c1d95', 1, 1);
        px(ctx, x, top, '#312e81', 1, 2);
        px(ctx, x, top + 2, '#1e1b4b', 1, 55 - (top + 2));
      }

      // 2. Glowing pixel Jack-o'-Lantern (left)
      const glowBright = this.reactionFrames > 0 || (f % 6 < 4);
      const pPal = Object.assign({}, HW_PAL, {
        1: glowBright ? '#fef08a' : '#f59e0b',
      });
      drawSprite(ctx, PUMPKIN_BASE, pPal, 4, 38);

      // 3. Bubbling witch cauldron (center)
      drawSprite(ctx, CAULDRON_SPRITE, HW_PAL, 23, 41);
      for (const b of this.bubbles) {
        const sz = b.life > 5 ? 2 : 1;
        px(ctx, b.x, b.y, b.color, sz, sz);
      }

      // 4. Cute floating pixel ghost (right)
      const floatY = Math.round(Math.sin(f * 0.45) * 3);
      const hop = this.reactionFrames > 0
        ? -Math.round(Math.sin((this.reactionFrames / 14) * Math.PI) * 6)
        : 0;
      const gx = 43;
      const gy = 20 + floatY + hop;
      const ghostSprite = f % 4 < 2 ? GHOST_F1 : GHOST_F2;
      drawSprite(ctx, ghostSprite, HW_PAL, gx, gy);

      // Tiny pixel moon in upper-left corner
      px(ctx, 8, 6, '#fef08a', 5, 5);
      px(ctx, 10, 6, 'rgba(0,0,0,0)', 3, 3);
      ctx.clearRect(10, 6, 3, 3);
      px(ctx, 7, 7, '#fde047', 1, 3);
      px(ctx, 9, 10, '#fde047', 3, 1);
    }

    drawSpring(ctx) {
      const f = this.frame;
      // 1. Crimson & gold festival terrace
      px(ctx, 2, 49, '#f59e0b', 60, 1);
      px(ctx, 2, 50, '#dc2626', 60, 4);
      px(ctx, 2, 54, '#7f1d1d', 60, 1);
      for (let gx = 5; gx < 59; gx += 6) {
        px(ctx, gx, 51, '#fde047', 2, 2);
      }

      // 2. Wooden lantern post + swaying red pixel lantern (left)
      px(ctx, 7, 16, '#450a0a', 3, 33);
      px(ctx, 8, 17, '#9a3412', 1, 31);
      px(ctx, 7, 15, '#450a0a', 14, 3);
      px(ctx, 8, 16, '#9a3412', 12, 1);
      // Lantern hanging cord
      px(ctx, 17, 18, '#f59e0b', 1, 3);
      const sway = f % 8 < 4 ? 0 : 1;
      drawSprite(ctx, LANTERN_SPRITE, SP_PAL, 11 + sway, 21);
      // Swaying golden tassel
      px(ctx, 17 + sway, 29, '#f59e0b', 1, 3);
      px(ctx, 17 + (sway ? 0 : 1), 32, '#fde047', 1, 3);

      // Mini red firecrackers by post base
      px(ctx, 19, 43, '#dc2626', 2, 5);
      px(ctx, 22, 44, '#ef4444', 2, 4);
      px(ctx, 20, 42, '#facc15', 2, 1);

      // 3. Cute dancing Chinese lion (醒狮, right)
      const hop = this.reactionFrames > 0
        ? -Math.round(Math.sin((this.reactionFrames / 14) * Math.PI) * 7)
        : (f % 6 === 2 || f % 6 === 3 ? -2 : 0);
      const shiftX = f % 12 < 6 ? 0 : 1;
      const lx = 36 + shiftX;
      const ly = 34 + hop;
      const blink = (f % 20 === 17 || f % 20 === 18);
      drawSprite(ctx, blink ? LION_BLINK : LION_OPEN, SP_PAL, lx, ly);
    }
  }

  window.PortalFestive = {
    renderGarlandSvg,
    renderBrandOrnamentSvg,
    GarlandCanvasEngine,
    PixelMascotEngine,
  };
})();
