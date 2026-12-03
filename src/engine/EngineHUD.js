import { LIGHTING_PRESETS } from './SkyLightingSystem.js';

export class EngineHUD {
  constructor(rootEl, engine) {
    this.rootEl = rootEl;
    this.engine = engine;
    this.visible = true;
    this._collisionTimer = 0;

    this._render();
    this._bindControls();
  }

  _render() {
    const presetButtons = Object.entries(LIGHTING_PRESETS)
      .map(
        ([key, cfg]) =>
          `<button class="hud-btn ${key === 'golden' ? 'active' : ''}" data-preset="${key}">${cfg.label}</button>`,
      )
      .join('');

    this.rootEl.innerHTML = `
      <div class="hud-panel hud-top-left">
        <div class="hud-title">
          <span>VALE MARITIME ENGINE</span>
          <span id="hud-col-badge" class="hud-badge">CLEAR</span>
        </div>
        <div class="hud-grid">
          <div>
            <div class="hud-metric-label">FPS</div>
            <div class="hud-metric-value" id="hud-fps">60</div>
          </div>
          <div>
            <div class="hud-metric-label">Speed</div>
            <div class="hud-metric-value" id="hud-speed">0.0 kn</div>
          </div>
          <div>
            <div class="hud-metric-label">Heading</div>
            <div class="hud-metric-value" id="hud-heading">000°</div>
          </div>
          <div>
            <div class="hud-metric-label">Sail Trim</div>
            <div class="hud-metric-value" id="hud-sail">45%</div>
          </div>
        </div>
      </div>

      <div class="hud-panel hud-top-right">
        <div class="hud-title">
          <span>RENDER &amp; OCEAN LAB</span>
          <span style="color:#94a3b8;font-size:10px">v1.0 CORE</span>
        </div>

        <div class="hud-presets" id="hud-presets">
          ${presetButtons}
        </div>

        <div class="hud-row">
          <div class="hud-row-header">
            <span>Sun Elevation</span>
            <span id="hud-sun-val">9.5°</span>
          </div>
          <input id="hud-sun-slider" class="hud-slider" type="range" min="2" max="72" step="0.5" value="9.5" />
        </div>

        <div class="hud-row">
          <div class="hud-row-header">
            <span>Wave Swell</span>
            <span id="hud-wave-val">1.00x</span>
          </div>
          <input id="hud-wave-slider" class="hud-slider" type="range" min="0.2" max="2.0" step="0.05" value="1.0" />
        </div>

        <div class="hud-toggle-row">
          <span>FXAA Anti-Aliasing</span>
          <button id="hud-fxaa-btn" class="hud-btn active">ON</button>
        </div>

        <div class="hud-toggle-row">
          <span>Solar Glint Bloom</span>
          <button id="hud-bloom-btn" class="hud-btn active">ON</button>
        </div>
      </div>

      <div class="hud-panel hud-bottom-left">
        <span><span class="hud-key">W</span><span class="hud-key">S</span> Sails</span>
        <span><span class="hud-key">A</span><span class="hud-key">D</span> Rudder</span>
        <span><span class="hud-key">Space</span> Furl</span>
        <span><span class="hud-key">Drag</span> Orbit</span>
        <span><span class="hud-key">C</span> Reset Cam</span>
        <span><span class="hud-key">H</span> Hide HUD</span>
      </div>
    `;

    this.els = {
      fps: this.rootEl.querySelector('#hud-fps'),
      speed: this.rootEl.querySelector('#hud-speed'),
      heading: this.rootEl.querySelector('#hud-heading'),
      sail: this.rootEl.querySelector('#hud-sail'),
      colBadge: this.rootEl.querySelector('#hud-col-badge'),
      sunSlider: this.rootEl.querySelector('#hud-sun-slider'),
      sunVal: this.rootEl.querySelector('#hud-sun-val'),
      waveSlider: this.rootEl.querySelector('#hud-wave-slider'),
      waveVal: this.rootEl.querySelector('#hud-wave-val'),
      fxaaBtn: this.rootEl.querySelector('#hud-fxaa-btn'),
      bloomBtn: this.rootEl.querySelector('#hud-bloom-btn'),
      presetBtns: Array.from(this.rootEl.querySelectorAll('[data-preset]')),
    };
  }

  _bindControls() {
    this.els.presetBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.preset;
        this.engine.setLightingPreset(key);
        this._syncPresetUI(key);
      });
    });

    this.els.sunSlider.addEventListener('input', (e) => {
      const deg = parseFloat(e.target.value);
      this.els.sunVal.textContent = `${deg.toFixed(1)}°`;
      this.engine.setSunElevation(deg, false);
    });

    this.els.sunSlider.addEventListener('change', (e) => {
      const deg = parseFloat(e.target.value);
      this.engine.setSunElevation(deg, true);
    });

    this.els.waveSlider.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value);
      this.els.waveVal.textContent = `${val.toFixed(2)}x`;
      this.engine.setWaveIntensity(val);
    });

    this.els.fxaaBtn.addEventListener('click', () => {
      const next = !this.els.fxaaBtn.classList.contains('active');
      this.els.fxaaBtn.classList.toggle('active', next);
      this.els.fxaaBtn.textContent = next ? 'ON' : 'OFF';
      this.engine.setFXAA(next);
    });

    this.els.bloomBtn.addEventListener('click', () => {
      const next = !this.els.bloomBtn.classList.contains('active');
      this.els.bloomBtn.classList.toggle('active', next);
      this.els.bloomBtn.textContent = next ? 'ON' : 'OFF';
      this.engine.setBloom(next);
    });

    this._onKeyDown = (e) => {
      if (e.code === 'KeyH') {
        this.visible = !this.visible;
        this.rootEl.classList.toggle('hud-hidden', !this.visible);
      } else if (['Digit1', 'Digit2', 'Digit3', 'Digit4'].includes(e.code)) {
        const keys = Object.keys(LIGHTING_PRESETS);
        const idx = parseInt(e.code.replace('Digit', ''), 10) - 1;
        if (keys[idx]) {
          this.engine.setLightingPreset(keys[idx]);
          this._syncPresetUI(keys[idx]);
        }
      }
    };
    window.addEventListener('keydown', this._onKeyDown);
  }

  _syncPresetUI(key) {
    this.els.presetBtns.forEach((b) =>
      b.classList.toggle('active', b.dataset.preset === key),
    );
    const p = LIGHTING_PRESETS[key];
    if (p) {
      this.els.sunSlider.value = String(p.elevation);
      this.els.sunVal.textContent = `${p.elevation.toFixed(1)}°`;
    }
  }

  flashCollision(tag) {
    this._collisionTimer = 1.2;
    this.els.colBadge.textContent = `HIT: ${String(tag).toUpperCase()}`;
    this.els.colBadge.classList.add('alert');
  }

  update(dt, { fps, shipState }) {
    this.els.fps.textContent = String(Math.round(fps));
    const knots = Math.abs(shipState.speed) * 1.94384;
    this.els.speed.textContent = `${knots.toFixed(1)} kn`;

    const deg = (((-shipState.heading * 180) / Math.PI) % 360 + 360) % 360;
    this.els.heading.textContent = `${String(Math.round(deg)).padStart(3, '0')}°`;
    this.els.sail.textContent = `${Math.round(shipState.sailThrottle * 100)}%`;

    if (this._collisionTimer > 0) {
      this._collisionTimer -= dt;
      if (this._collisionTimer <= 0) {
        this.els.colBadge.textContent = 'CLEAR';
        this.els.colBadge.classList.remove('alert');
      }
    }
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
  }
}
