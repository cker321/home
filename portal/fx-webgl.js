(() => {
  'use strict';

  const INTENSITY = { subtle: 0.55, normal: 1, rich: 1.65 };

  function hslToRgb(h, s, l) {
    h = ((h % 360) + 360) % 360 / 360;
    s /= 100;
    l /= 100;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs((h * 6) % 2 - 1));
    const m = l - c / 2;
    let rgb;
    if (h < 1 / 6) rgb = [c, x, 0];
    else if (h < 2 / 6) rgb = [x, c, 0];
    else if (h < 3 / 6) rgb = [0, c, x];
    else if (h < 4 / 6) rgb = [0, x, c];
    else if (h < 5 / 6) rgb = [x, 0, c];
    else rgb = [c, 0, x];
    return rgb.map((v) => v + m);
  }

  class WebGLThemeFxEngine {
    constructor(canvas, onContextLost) {
      this.canvas = canvas;
      this.onContextLost = onContextLost;
      this.gl = canvas.getContext('webgl2', {
        alpha: true,
        antialias: false,
        powerPreference: 'low-power',
        premultipliedAlpha: false,
      });
      if (!this.gl) throw new Error('WebGL2 is unavailable');

      this.theme = 'default';
      this.intensity = 1;
      this.intensityName = 'normal';
      this.enabled = true;
      this.lightMode = false;
      this.contextLost = false;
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
      this.vertices = new Float32Array(4096 * 9);
      this.vertexCount = 0;

      this.tick = this.tick.bind(this);
      this.handleResize = this.handleResize.bind(this);
      this.handleContextLost = (event) => {
        event.preventDefault();
        this.contextLost = true;
        this.stopLoop();
        this.onContextLost();
      };

      this.initProgram();
      this.canvas.addEventListener('webglcontextlost', this.handleContextLost);
      window.addEventListener('resize', () => {
        window.clearTimeout(this.resizeTimer);
        this.resizeTimer = window.setTimeout(this.handleResize, 120);
      });
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this.stopLoop();
        else this.startLoop();
      });
      this.handleResize();
    }

    compileShader(type, source) {
      const shader = this.gl.createShader(type);
      this.gl.shaderSource(shader, source);
      this.gl.compileShader(shader);
      if (!this.gl.getShaderParameter(shader, this.gl.COMPILE_STATUS)) {
        const message = this.gl.getShaderInfoLog(shader);
        this.gl.deleteShader(shader);
        throw new Error(`WebGL shader compilation failed: ${message}`);
      }
      return shader;
    }

    initProgram() {
      const gl = this.gl;
      const vertexShader = this.compileShader(gl.VERTEX_SHADER, `#version 300 es
        in vec2 a_position;
        in float a_size;
        in vec4 a_color;
        in float a_shape;
        in float a_rotation;
        uniform vec2 u_resolution;
        uniform float u_dpr;
        out vec4 v_color;
        out float v_shape;
        out float v_rotation;
        void main() {
          vec2 clip = (a_position / u_resolution) * 2.0 - 1.0;
          gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
          gl_PointSize = a_size * u_dpr;
          v_color = a_color;
          v_shape = a_shape;
          v_rotation = a_rotation;
        }
      `);
      const fragmentShader = this.compileShader(gl.FRAGMENT_SHADER, `#version 300 es
        precision mediump float;
        in vec4 v_color;
        in float v_shape;
        in float v_rotation;
        out vec4 outColor;
        void main() {
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          float alpha = v_color.a;
          if (v_shape < 0.5) {
            float d = length(p);
            if (d > 1.0) discard;
            alpha *= 1.0 - smoothstep(0.08, 1.0, d);
          } else if (v_shape < 1.5) {
            float d1 = abs(p.y);
            float d2 = abs(p.y - p.x * 0.57735);
            float d3 = abs(p.y + p.x * 0.57735);
            float line = min(d1, min(d2, d3));
            alpha *= 1.0 - smoothstep(0.035, 0.13, line);
            if (alpha < 0.015) discard;
          } else if (v_shape < 2.5) {
            if (abs(p.x) > 0.16 && abs(p.y) > 0.16) discard;
          } else if (v_shape < 3.5) {
            float c = cos(v_rotation);
            float s = sin(v_rotation);
            p = mat2(c, -s, s, c) * p;
            if (abs(p.x) > 0.82 || abs(p.y) > 0.32) discard;
          } else {
            float wingEdge = 0.78 - 0.52 * abs(p.x);
            bool wing = abs(p.x) < 0.96 && p.y > -0.5 && p.y < wingEdge
              && p.y > -0.18 + 0.4 * abs(p.x);
            bool body = abs(p.x) < 0.16 && p.y > -0.82 && p.y < 0.82;
            if (!wing && !body) discard;
          }
          outColor = vec4(v_color.rgb, alpha);
        }
      `);
      const program = gl.createProgram();
      gl.attachShader(program, vertexShader);
      gl.attachShader(program, fragmentShader);
      gl.linkProgram(program);
      gl.deleteShader(vertexShader);
      gl.deleteShader(fragmentShader);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        const message = gl.getProgramInfoLog(program);
        gl.deleteProgram(program);
        throw new Error(`WebGL program linking failed: ${message}`);
      }

      this.program = program;
      this.buffer = gl.createBuffer();
      this.locations = {
        position: gl.getAttribLocation(program, 'a_position'),
        size: gl.getAttribLocation(program, 'a_size'),
        color: gl.getAttribLocation(program, 'a_color'),
        shape: gl.getAttribLocation(program, 'a_shape'),
        rotation: gl.getAttribLocation(program, 'a_rotation'),
        resolution: gl.getUniformLocation(program, 'u_resolution'),
        dpr: gl.getUniformLocation(program, 'u_dpr'),
      };

      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      const stride = 9 * Float32Array.BYTES_PER_ELEMENT;
      const attributes = [
        [this.locations.position, 2, 0],
        [this.locations.size, 1, 2],
        [this.locations.color, 4, 3],
        [this.locations.shape, 1, 7],
        [this.locations.rotation, 1, 8],
      ];
      for (const [location, size, offset] of attributes) {
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset * 4);
      }
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    }

    refreshColors() {
      const meta = document.querySelector('meta[name="color-scheme"]');
      const scheme = meta ? meta.content : 'light dark';
      const lightMode = scheme === 'light'
        || (scheme !== 'dark' && !window.matchMedia('(prefers-color-scheme: dark)').matches);
      if (lightMode !== this.lightMode) {
        this.lightMode = lightMode;
        this.reseed();
      }
    }

    handleResize() {
      if (this.contextLost) return;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.canvas.style.width = `${this.width}px`;
      this.canvas.style.height = `${this.height}px`;
      this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      this.gl.uniform2f(this.locations.resolution, this.width, this.height);
      this.gl.uniform1f(this.locations.dpr, this.dpr);
      this.reseed();
    }

    setTheme(theme) {
      if (theme === this.theme) return;
      this.theme = theme;
      this.reseed();
      if (theme === 'default') this.stopLoop();
      else this.startLoop();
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
      const value = INTENSITY[name] || 1;
      if (value === this.intensity) return;
      this.intensityName = name;
      this.intensity = value;
      this.reseed();
    }

    clear() {
      this.particles = [];
      this.bursts = [];
      this.bats = [];
      this.gl.clearColor(0, 0, 0, 0);
      this.gl.clear(this.gl.COLOR_BUFFER_BIT);
    }

    stopLoop() {
      if (this.rafId) cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }

    startLoop() {
      if (this.contextLost || this.rafId || !this.enabled || this.theme === 'default' || document.hidden) return;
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
        this.clear();
        return;
      }

      const w = this.width;
      const h = this.height;
      const k = this.intensity;
      let particleBudget = 1800;
      const rand = (a, b) => a + Math.random() * (b - a);
      const addParticles = (count, create) => {
        const boundedCount = Math.min(particleBudget, Math.round(count * k));
        particleBudget -= boundedCount;
        for (let i = 0; i < boundedCount; i++) this.particles.push(create());
      };

      if (this.theme === 'christmas') {
        const layers = [
          { density: 16500, rMin: 1, rMax: 1.9, speed: 15, alpha: 0.62, depth: 0 },
          { density: 11000, rMin: 2, rMax: 3.4, speed: 28, alpha: 0.85, depth: 1 },
          { density: 32000, rMin: 4.5, rMax: 8.5, speed: 40, alpha: 0.92, depth: 2 },
        ];
        for (const layer of layers) {
          addParticles((w * h) / layer.density, () => ({
            type: 'snow',
            x: rand(0, w),
            y: rand(-h * 0.3, h),
            r: rand(layer.rMin, layer.rMax),
            vy: rand(layer.speed * 0.75, layer.speed * 1.35),
            sway: rand(10, 34),
            phase: rand(0, Math.PI * 2),
            phaseSpeed: rand(0.15, 0.5),
            alpha: rand(layer.alpha * 0.68, layer.alpha),
            depth: layer.depth,
            pixel: layer.depth === 1 && Math.random() < 0.28,
          }));
        }
      } else if (this.theme === 'newyear') {
        addParticles((w * h) / 26000, () => {
          const hue = rand(38, 52);
          return {
            type: 'stardust',
            x: rand(0, w),
            y: rand(0, h),
            r: rand(0.8, 2.4),
            vy: rand(6, 18),
            sway: rand(6, 20),
            phase: rand(0, Math.PI * 2),
            phaseSpeed: rand(0.2, 0.6),
            alpha: rand(0.25, 0.75),
            color: hslToRgb(hue, 85, this.lightMode ? 55 : 68),
          };
        });
      } else if (this.theme === 'halloween') {
        addParticles((w * h) / 26000, () => {
          const hue = Math.random() < 0.55 ? rand(20, 36) : rand(265, 285);
          return {
            type: 'wisp',
            x: rand(0, w),
            y: rand(0, h),
            r: rand(1.2, 3.4),
            vy: rand(-10, -3),
            sway: rand(12, 30),
            phase: rand(0, Math.PI * 2),
            phaseSpeed: rand(0.25, 0.7),
            alpha: rand(0.2, 0.55),
            color: hslToRgb(hue, 90, this.lightMode ? 46 : 62),
          };
        });
      } else if (this.theme === 'spring') {
        addParticles((w * h) / 20000, () => {
          const gold = Math.random() < 0.55;
          return {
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
            color: gold
              ? hslToRgb(43, 92, this.lightMode ? 48 : 64)
              : hslToRgb(358, 78, this.lightMode ? 48 : 62),
          };
        });
      }
    }

    spawnBurst() {
      const x = this.width * (0.12 + Math.random() * 0.76);
      const y = this.height * (0.12 + Math.random() * 0.4);
      const count = Math.round(26 * this.intensity);
      const hue = Math.random() < 0.5 ? 43 : 320;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + Math.random() * 0.2;
        const speed = 40 + Math.random() * 70;
        this.bursts.push({
          x, y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 1.8 + Math.random() * 0.8,
          age: 0,
          r: 1 + Math.random() * 1.8,
          hue,
          color: hslToRgb(hue, 90, this.lightMode ? 52 : 68),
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

    appendVertex(x, y, size, color, alpha, shape, rotation = 0) {
      const offset = this.vertexCount * 9;
      if (offset + 9 > this.vertices.length) {
        const expanded = new Float32Array(this.vertices.length * 2);
        expanded.set(this.vertices);
        this.vertices = expanded;
      }
      this.vertices[offset] = x;
      this.vertices[offset + 1] = y;
      this.vertices[offset + 2] = size;
      this.vertices[offset + 3] = color[0];
      this.vertices[offset + 4] = color[1];
      this.vertices[offset + 5] = color[2];
      this.vertices[offset + 6] = alpha;
      this.vertices[offset + 7] = shape;
      this.vertices[offset + 8] = rotation;
      this.vertexCount += 1;
    }

    tick(ts) {
      this.rafId = requestAnimationFrame(this.tick);
      if (!this.lastTs) {
        this.lastTs = ts;
        return;
      }
      const dt = Math.min((ts - this.lastTs) / 1000, 0.1);
      this.lastTs = ts;
      this.vertexCount = 0;
      const h = this.height;
      const w = this.width;
      const light = this.lightMode;

      for (const p of this.particles) {
        p.y += (p.type === 'stardust' ? -p.vy : p.vy) * dt;
        p.phase += p.phaseSpeed * dt;
        if (p.rot !== undefined) p.rot += p.rotSpeed * dt;
        const x = p.x + Math.sin(p.phase) * p.sway;

        if (p.type === 'snow' && p.y - p.r > h) {
          p.y = -p.r * 2;
          p.x = Math.random() * w;
        } else if (p.type === 'stardust' && p.y + p.r < 0) {
          p.y = h + p.r;
          p.x = Math.random() * w;
        } else if (p.type === 'wisp' && p.y + p.r < -10) {
          p.y = h + p.r;
          p.x = Math.random() * w;
        } else if (p.type === 'confetti' && p.y - p.r > h) {
          p.y = -p.r * 2;
          p.x = Math.random() * w;
        }

        let rgb;
        let alpha;
        let size;
        let shape;
        if (p.type === 'snow') {
          const pulse = 0.82 + 0.18 * Math.sin(p.phase * 1.7);
          rgb = light ? (p.depth === 0 ? [0.45, 0.62, 0.8] : [0.38, 0.57, 0.78]) : [1, 1, 1];
          alpha = p.alpha * pulse * (light ? 0.84 : 1);
          size = p.depth === 2 ? p.r * 4.2 : p.r * 2;
          shape = p.depth === 2 ? 1 : (p.pixel ? 2 : 0);
        } else if (p.type === 'stardust') {
          alpha = p.alpha * (0.7 + 0.3 * Math.sin(p.phase * 2));
          rgb = p.color;
          size = p.r * 6;
          shape = 0;
        } else if (p.type === 'wisp') {
          alpha = p.alpha * (0.65 + 0.35 * Math.sin(p.phase * 1.5));
          rgb = p.color;
          size = p.r * 6.4;
          shape = 0;
        } else {
          alpha = p.alpha * (0.75 + 0.25 * Math.sin(p.phase));
          rgb = p.color;
          size = p.r * 2.4;
          shape = 3;
        }
        this.appendVertex(x, p.y, size, rgb, alpha, shape, p.rot || 0);
      }

      if (this.theme === 'newyear') {
        if (!this.nextBurstAt || ts > this.nextBurstAt) {
          this.nextBurstAt = ts + (4500 + Math.random() * 4500) / this.intensity;
          this.spawnBurst();
        }
        for (let i = this.bursts.length - 1; i >= 0; i--) {
          const burst = this.bursts[i];
          burst.age += dt;
          if (burst.age > burst.life) {
            this.bursts.splice(i, 1);
            continue;
          }
          burst.x += burst.vx * dt;
          burst.y += burst.vy * dt;
          burst.vy += 26 * dt;
          this.appendVertex(
            burst.x,
            burst.y,
            burst.r * 2,
            burst.color,
            (1 - burst.age / burst.life) * 0.85,
            0
          );
        }
      } else if (this.theme === 'halloween') {
        if (!this.nextBatAt) this.nextBatAt = ts + 4000;
        if (ts > this.nextBatAt && this.bats.length < 3) {
          this.nextBatAt = ts + (9000 + Math.random() * 12000) / this.intensity;
          this.spawnBat();
        }
        for (let i = this.bats.length - 1; i >= 0; i--) {
          const bat = this.bats[i];
          bat.x += bat.speed * dt;
          bat.phase += dt * 9;
          if (bat.x > w + 60) {
            this.bats.splice(i, 1);
            continue;
          }
          this.appendVertex(
            bat.x,
            bat.y + Math.sin(bat.phase * 0.35) * 14,
            bat.size * 2.8,
            light ? [0.28, 0.18, 0.36] : [0.88, 0.84, 0.94],
            0.8,
            4
          );
        }
      }

      const gl = this.gl;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (!this.vertexCount) return;

      gl.useProgram(this.program);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        this.vertices.subarray(0, this.vertexCount * 9),
        gl.DYNAMIC_DRAW
      );
      gl.drawArrays(gl.POINTS, 0, this.vertexCount);
    }
  }

  window.PortalGpuFxEngine = WebGLThemeFxEngine;
})();
