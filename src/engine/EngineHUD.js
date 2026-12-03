import { LIGHTING_PRESETS } from './SkyLightingSystem.js';

function formatClock(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export class EngineHUD {
  constructor(rootEl, engine) {
    this.rootEl = rootEl;
    this.engine = engine;
    this.game = null;
    this.visible = true;
    this.labOpen = false;
    this._collisionTimer = 0;
    this._toastTimer = 0;

    this._render();
    this._bindControls();
  }

  attachGame(game) {
    this.game = game;
    this.game.onStateChange((type, payload) => {
      if (type === 'mode') {
        this._syncModeOverlays(payload.mode);
      } else if (type === 'finished') {
        this._showFinishedOverlay(payload);
      } else if (type === 'toast') {
        this.showToast(payload.text, payload.tone);
      } else if (type === 'mute') {
        this._syncMuteUI(payload.muted);
      }
    });
    this._syncModeOverlays(game.mode);
    if (this.els.menuBest) {
      this.els.menuBest.textContent =
        game.bestScore > 0 ? `EN İYİ SKOR: ${game.bestScore.toLocaleString('tr-TR')}` : 'İLK SEFERE HAZIR';
    }
  }

  _render() {
    const presetButtons = Object.entries(LIGHTING_PRESETS)
      .map(
        ([key, cfg]) =>
          `<button class="hud-btn ${key === 'golden' ? 'active' : ''}" data-preset="${key}">${cfg.label}</button>`,
      )
      .join('');

    this.rootEl.innerHTML = `
      <!-- Top-Left Ship Telemetry -->
      <div class="hud-panel hud-top-left">
        <div class="hud-title">
          <span>MAVİ UFUK • DÜMEN</span>
          <span id="hud-col-badge" class="hud-badge">AÇIK DENİZ</span>
        </div>
        <div class="hud-grid">
          <div>
            <div class="hud-metric-label">Hız</div>
            <div class="hud-metric-value" id="hud-speed">0.0 kn</div>
          </div>
          <div>
            <div class="hud-metric-label">Rota</div>
            <div class="hud-metric-value" id="hud-heading">000°</div>
          </div>
          <div>
            <div class="hud-metric-label">Yelken</div>
            <div class="hud-metric-value" id="hud-sail">45%</div>
          </div>
          <div>
            <div class="hud-metric-label">FPS</div>
            <div class="hud-metric-value" id="hud-fps">60</div>
          </div>
        </div>
        <div class="hud-boost-wrap">
          <div class="hud-row-header">
            <span>Rüzgar Desteği [SHIFT]</span>
            <span id="hud-boost-val">100%</span>
          </div>
          <div class="hud-boost-track">
            <div id="hud-boost-fill" class="hud-boost-fill" style="width:100%"></div>
          </div>
        </div>
      </div>

      <!-- Top-Center Active Regatta / Score Pill -->
      <div id="hud-regatta-bar" class="hud-panel hud-top-center hidden">
        <div class="regatta-stat">
          <span class="hud-metric-label">KAPI</span>
          <span class="regatta-val" id="hud-gates">0 / 8</span>
        </div>
        <div class="regatta-divider"></div>
        <div class="regatta-stat">
          <span class="hud-metric-label">SKOR</span>
          <span class="regatta-val gold" id="hud-score">0</span>
        </div>
        <div class="regatta-divider"></div>
        <div class="regatta-stat">
          <span class="hud-metric-label">KOMBO</span>
          <span class="regatta-val cyan" id="hud-combo">×1</span>
        </div>
        <div class="regatta-divider" id="hud-timer-div"></div>
        <div class="regatta-stat" id="hud-timer-box">
          <span class="hud-metric-label">SÜRE</span>
          <span class="regatta-val" id="hud-timer">01:35</span>
        </div>
        <div class="regatta-divider" id="hud-waypoint-div"></div>
        <div class="regatta-waypoint" id="hud-waypoint-box">
          <span id="hud-wp-arrow" class="wp-arrow">▲</span>
          <div>
            <div class="hud-metric-label" id="hud-wp-name">SONRAKİ KAPI</div>
            <div class="regatta-val" id="hud-wp-dist">-- m</div>
          </div>
        </div>
      </div>

      <!-- Event Toast Banner -->
      <div id="hud-toast" class="hud-toast hidden"></div>

      <!-- Top-Right Quick Actions + Collapsible Ocean Lab -->
      <div class="hud-top-right-stack">
        <div class="hud-quick-actions">
          <button id="hud-sound-btn" class="hud-pill-btn" title="Sesi Aç/Kapat (M)">🔊 Ses</button>
          <button id="hud-lab-toggle" class="hud-pill-btn" title="Okyanus & Işık Laboratuvarı (L)">⚙ Atmosfer Lab</button>
          <button id="hud-restart-btn" class="hud-pill-btn hidden" title="Yeniden Başlat (R)">↻ Tekrar</button>
        </div>

        <div id="hud-lab-panel" class="hud-panel hud-lab-panel collapsed">
          <div class="hud-title">
            <span>OKYANUS &amp; IŞIK LAB</span>
            <span style="color:#94a3b8;font-size:10px">1-4 TUŞLARI</span>
          </div>

          <div class="hud-presets" id="hud-presets">
            ${presetButtons}
          </div>

          <div class="hud-row">
            <div class="hud-row-header">
              <span>Güneş Yüksekliği</span>
              <span id="hud-sun-val">9.0°</span>
            </div>
            <input id="hud-sun-slider" class="hud-slider" type="range" min="2" max="72" step="0.5" value="9.0" />
          </div>

          <div class="hud-row">
            <div class="hud-row-header">
              <span>Dalga Şiddeti</span>
              <span id="hud-wave-val">1.00x</span>
            </div>
            <input id="hud-wave-slider" class="hud-slider" type="range" min="0.2" max="2.0" step="0.05" value="1.0" />
          </div>

          <div class="hud-toggle-row">
            <span>FXAA Kenar Yumuşatma</span>
            <button id="hud-fxaa-btn" class="hud-btn active">AÇIK</button>
          </div>

          <div class="hud-toggle-row">
            <span>Güneş Parıltısı (Bloom)</span>
            <button id="hud-bloom-btn" class="hud-btn active">AÇIK</button>
          </div>
        </div>
      </div>

      <!-- Bottom-Left Key Legend -->
      <div class="hud-panel hud-bottom-left">
        <span><span class="hud-key">W</span><span class="hud-key">S</span> Yelken</span>
        <span><span class="hud-key">A</span><span class="hud-key">D</span> Dümen</span>
        <span><span class="hud-key">Shift</span> Rüzgar Desteği</span>
        <span><span class="hud-key">Space</span> Fren</span>
        <span><span class="hud-key">1-4</span> Atmosfer</span>
        <span><span class="hud-key">Drag</span> Kamera</span>
        <span><span class="hud-key">C</span> Sıfırla</span>
        <span><span class="hud-key">H</span> Gizle</span>
      </div>

      <!-- Bottom-Right Circular Marine Radar Minimap -->
      <div class="hud-panel hud-radar-panel">
        <canvas id="hud-radar-canvas" width="152" height="152"></canvas>
        <div class="hud-radar-label">DENİZ RADARI • RÜZGAR</div>
      </div>

      <!-- Title / Start Overlay (Floating over live sunlit ocean) -->
      <div id="overlay-menu" class="game-overlay">
        <div class="overlay-card">
          <div class="overlay-eyebrow">GERSTNER DALGA FİZİĞİ • THREE.JS WEBGL</div>
          <h1 class="overlay-title">MAVİ UFUK</h1>
          <p class="overlay-subtitle">
            Açık denizde dalgaları yarın, deniz feneri ve kayalıkların etrafındaki 8 ışıklı kapıdan
            geçerek en yüksek regatta skorunu yakalayın.
          </p>
          <div id="menu-best-score" class="overlay-best">İLK SEFERE HAZIR</div>

          <div class="overlay-actions">
            <button id="btn-start-regatta" class="btn-primary">⛵ REGATTA YARIŞI BAŞLAT</button>
            <button id="btn-start-free" class="btn-secondary">🌊 SERBEST SEYİR</button>
          </div>

          <div class="overlay-presets">
            <span class="overlay-presets-label">Atmosfer Seç:</span>
            ${presetButtons}
          </div>
        </div>
      </div>

      <!-- Victory / Time-Up Overlay -->
      <div id="overlay-finish" class="game-overlay hidden">
        <div class="overlay-card">
          <div id="finish-eyebrow" class="overlay-eyebrow">SEFER TAMAMLANDI</div>
          <h2 id="finish-title" class="overlay-title small">REGATTA ZAFERİ!</h2>
          <p id="finish-sub" class="overlay-subtitle">Tüm kapılardan başarıyla geçtiniz.</p>

          <div class="finish-stats-grid">
            <div class="finish-stat">
              <span class="hud-metric-label">TOPLAM SKOR</span>
              <span id="fin-score" class="finish-stat-val gold">0</span>
            </div>
            <div class="finish-stat">
              <span class="hud-metric-label">EN İYİ SKOR</span>
              <span id="fin-best" class="finish-stat-val">0</span>
            </div>
            <div class="finish-stat">
              <span class="hud-metric-label">GEÇİLEN KAPI</span>
              <span id="fin-gates" class="finish-stat-val">8 / 8</span>
            </div>
            <div class="finish-stat">
              <span class="hud-metric-label">EN YÜKSEK HIZ</span>
              <span id="fin-speed" class="finish-stat-val cyan">0.0 kn</span>
            </div>
          </div>

          <div class="overlay-actions">
            <button id="btn-replay-regatta" class="btn-primary">↻ TEKRAR YARIŞ</button>
            <button id="btn-go-free" class="btn-secondary">🌊 SERBEST SEYRE GEÇ</button>
          </div>
        </div>
      </div>
    `;

    this.els = {
      fps: this.rootEl.querySelector('#hud-fps'),
      speed: this.rootEl.querySelector('#hud-speed'),
      heading: this.rootEl.querySelector('#hud-heading'),
      sail: this.rootEl.querySelector('#hud-sail'),
      colBadge: this.rootEl.querySelector('#hud-col-badge'),
      boostVal: this.rootEl.querySelector('#hud-boost-val'),
      boostFill: this.rootEl.querySelector('#hud-boost-fill'),

      regattaBar: this.rootEl.querySelector('#hud-regatta-bar'),
      gates: this.rootEl.querySelector('#hud-gates'),
      score: this.rootEl.querySelector('#hud-score'),
      combo: this.rootEl.querySelector('#hud-combo'),
      timer: this.rootEl.querySelector('#hud-timer'),
      timerBox: this.rootEl.querySelector('#hud-timer-box'),
      timerDiv: this.rootEl.querySelector('#hud-timer-div'),
      waypointBox: this.rootEl.querySelector('#hud-waypoint-box'),
      waypointDiv: this.rootEl.querySelector('#hud-waypoint-div'),
      wpArrow: this.rootEl.querySelector('#hud-wp-arrow'),
      wpName: this.rootEl.querySelector('#hud-wp-name'),
      wpDist: this.rootEl.querySelector('#hud-wp-dist'),

      toast: this.rootEl.querySelector('#hud-toast'),
      soundBtn: this.rootEl.querySelector('#hud-sound-btn'),
      labToggle: this.rootEl.querySelector('#hud-lab-toggle'),
      labPanel: this.rootEl.querySelector('#hud-lab-panel'),
      restartBtn: this.rootEl.querySelector('#hud-restart-btn'),

      sunSlider: this.rootEl.querySelector('#hud-sun-slider'),
      sunVal: this.rootEl.querySelector('#hud-sun-val'),
      waveSlider: this.rootEl.querySelector('#hud-wave-slider'),
      waveVal: this.rootEl.querySelector('#hud-wave-val'),
      fxaaBtn: this.rootEl.querySelector('#hud-fxaa-btn'),
      bloomBtn: this.rootEl.querySelector('#hud-bloom-btn'),
      presetBtns: Array.from(this.rootEl.querySelectorAll('[data-preset]')),

      radarCanvas: this.rootEl.querySelector('#hud-radar-canvas'),
      menuOverlay: this.rootEl.querySelector('#overlay-menu'),
      menuBest: this.rootEl.querySelector('#menu-best-score'),
      finishOverlay: this.rootEl.querySelector('#overlay-finish'),
      finishEyebrow: this.rootEl.querySelector('#finish-eyebrow'),
      finishTitle: this.rootEl.querySelector('#finish-title'),
      finishSub: this.rootEl.querySelector('#finish-sub'),
      finScore: this.rootEl.querySelector('#fin-score'),
      finBest: this.rootEl.querySelector('#fin-best'),
      finGates: this.rootEl.querySelector('#fin-gates'),
      finSpeed: this.rootEl.querySelector('#fin-speed'),

      btnStartRegatta: this.rootEl.querySelector('#btn-start-regatta'),
      btnStartFree: this.rootEl.querySelector('#btn-start-free'),
      btnReplayRegatta: this.rootEl.querySelector('#btn-replay-regatta'),
      btnGoFree: this.rootEl.querySelector('#btn-go-free'),
    };
    this.radarCtx = this.els.radarCanvas.getContext('2d');
  }

  _bindControls() {
    this.els.presetBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.preset;
        this.engine.setLightingPreset(key);
        this._syncPresetUI(key);
      });
    });

    this.els.labToggle.addEventListener('click', () => {
      this.labOpen = !this.labOpen;
      this.els.labPanel.classList.toggle('collapsed', !this.labOpen);
      this.els.labToggle.classList.toggle('active', this.labOpen);
    });

    this.els.soundBtn.addEventListener('click', () => {
      if (!this.game) return;
      this.game.sound.unlock();
      const muted = this.game.sound.toggleMute();
      this._syncMuteUI(muted);
    });

    this.els.restartBtn.addEventListener('click', () => {
      if (this.game) this.game.startRegatta();
    });

    this.els.btnStartRegatta.addEventListener('click', () => {
      if (this.game) this.game.startRegatta();
    });
    this.els.btnStartFree.addEventListener('click', () => {
      if (this.game) this.game.startFreeSail();
    });
    this.els.btnReplayRegatta.addEventListener('click', () => {
      if (this.game) this.game.startRegatta();
    });
    this.els.btnGoFree.addEventListener('click', () => {
      if (this.game) this.game.startFreeSail();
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
      this.els.fxaaBtn.textContent = next ? 'AÇIK' : 'KAPALI';
      this.engine.setFXAA(next);
    });

    this.els.bloomBtn.addEventListener('click', () => {
      const next = !this.els.bloomBtn.classList.contains('active');
      this.els.bloomBtn.classList.toggle('active', next);
      this.els.bloomBtn.textContent = next ? 'AÇIK' : 'KAPALI';
      this.engine.setBloom(next);
    });

    this._onKeyDown = (e) => {
      if (e.code === 'KeyH') {
        this.visible = !this.visible;
        this.rootEl.classList.toggle('hud-hidden', !this.visible);
      } else if (e.code === 'KeyL') {
        this.labOpen = !this.labOpen;
        this.els.labPanel.classList.toggle('collapsed', !this.labOpen);
        this.els.labToggle.classList.toggle('active', this.labOpen);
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

  _syncMuteUI(muted) {
    this.els.soundBtn.textContent = muted ? '🔇 Sessiz' : '🔊 Ses';
    this.els.soundBtn.classList.toggle('muted', muted);
  }

  _syncModeOverlays(mode) {
    this.els.menuOverlay.classList.toggle('hidden', mode !== 'menu');
    this.els.finishOverlay.classList.toggle('hidden', mode !== 'finished');

    const activePlay = mode === 'regatta' || mode === 'free';
    this.els.regattaBar.classList.toggle('hidden', !activePlay);
    this.els.restartBtn.classList.toggle('hidden', mode !== 'regatta');

    const isRegatta = mode === 'regatta';
    this.els.timerBox.classList.toggle('hidden', !isRegatta);
    this.els.timerDiv.classList.toggle('hidden', !isRegatta);
    this.els.waypointBox.classList.toggle('hidden', !isRegatta);
    this.els.waypointDiv.classList.toggle('hidden', !isRegatta);
  }

  _showFinishedOverlay(stats) {
    this._syncModeOverlays('finished');
    if (stats.victory) {
      this.els.finishEyebrow.textContent = 'TÜM KAPILAR GEÇİLDİ';
      this.els.finishTitle.textContent = 'REGATTA ZAFERİ!';
      this.els.finishSub.textContent = `Harika denizcilik! Kalan ${stats.timeRemaining.toFixed(1)} saniye için ekstra zaman bonusu eklendi.`;
    } else {
      this.els.finishEyebrow.textContent = 'SÜRE DOLDU';
      this.els.finishTitle.textContent = 'SEFER SONA ERDİ';
      this.els.finishSub.textContent = `${stats.gatesCleared} / ${stats.totalGates} kapıyı geçtiniz. Rüzgar desteğini (Shift) kullanarak tekrar deneyin!`;
    }
    this.els.finScore.textContent = stats.score.toLocaleString('tr-TR');
    this.els.finBest.textContent = stats.bestScore.toLocaleString('tr-TR');
    this.els.finGates.textContent = `${stats.gatesCleared} / ${stats.totalGates}`;
    this.els.finSpeed.textContent = `${stats.maxSpeedKnots.toFixed(1)} kn`;
  }

  showToast(text, tone = 'gold') {
    this._toastTimer = 2.6;
    this.els.toast.textContent = text;
    this.els.toast.className = `hud-toast ${tone}`;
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
    this._collisionTimer = 1.4;
    const label = tag === 'island' ? 'KAYA TEMASI!' : 'ŞAMANDIRA!';
    this.els.colBadge.textContent = label;
    this.els.colBadge.classList.add('alert');
  }

  _drawRadar(shipState, tel) {
    const ctx = this.radarCtx;
    const size = 152;
    const cx = size / 2;
    const cy = size / 2;
    const r = 68;
    const worldRange = 125;
    const scale = r / worldRange;

    ctx.clearRect(0, 0, size, size);

    // Background radar circle
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(4, 15, 29, 0.85)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.clip();

    // Concentric range rings
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.lineWidth = 1;
    [0.35, 0.7].forEach((f) => {
      ctx.beginPath();
      ctx.arc(cx, cy, r * f, 0, Math.PI * 2);
      ctx.stroke();
    });

    // Helper: transform world XZ into ship-up radar XY
    const toRadar = (wx, wz) => {
      const dx = wx - shipState.position.x;
      const dz = wz - shipState.position.z;
      const fwd = dx * shipState.forward.x + dz * shipState.forward.z;
      const right = dx * shipState.right.x + dz * shipState.right.z;
      return { x: cx + right * scale, y: cy - fwd * scale };
    };

    // Islands
    for (const isl of tel.islands) {
      const p = toRadar(isl.x, isl.z);
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(3, isl.radius * scale), 0, Math.PI * 2);
      ctx.fillStyle = isl.lighthouse ? 'rgba(245, 158, 11, 0.45)' : 'rgba(148, 163, 184, 0.38)';
      ctx.fill();
      ctx.strokeStyle = isl.lighthouse ? '#fbbf24' : 'rgba(203, 213, 225, 0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Relics
    for (const rel of tel.relics) {
      if (rel.collected) continue;
      const p = toRadar(rel.x, rel.z);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.6, 0, Math.PI * 2);
      ctx.fillStyle = '#38bdf8';
      ctx.fill();
    }

    // Active & next Regatta Gate
    if (tel.mode === 'regatta' || tel.mode === 'menu') {
      const active = tel.gates[tel.currentGateIdx];
      if (active && !active.cleared) {
        const p = toRadar(active.cfg.x, active.cfg.z);
        // Clamp to edge if outside range so player ALWAYS sees direction
        const vx = p.x - cx;
        const vy = p.y - cy;
        const d = Math.hypot(vx, vy);
        const px = d > r - 6 ? cx + (vx / d) * (r - 6) : p.x;
        const py = d > r - 6 ? cy + (vy / d) * (r - 6) : p.y;

        ctx.beginPath();
        ctx.arc(px, py, 5.2, 0, Math.PI * 2);
        ctx.fillStyle = '#fbbf24';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    // Ship triangle at center pointing up
    ctx.beginPath();
    ctx.moveTo(cx, cy - 7);
    ctx.lineTo(cx + 4.8, cy + 5);
    ctx.lineTo(cx, cy + 2.5);
    ctx.lineTo(cx - 4.8, cy + 5);
    ctx.closePath();
    ctx.fillStyle = '#f8fafc';
    ctx.fill();

    // Wind direction indicator arrow near top rim
    const wFwd =
      shipState.windDirection.x * shipState.forward.x +
      shipState.windDirection.y * shipState.forward.z;
    const wRight =
      shipState.windDirection.x * shipState.right.x +
      shipState.windDirection.y * shipState.right.z;
    const wAngle = Math.atan2(wRight, wFwd);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(wAngle);
    ctx.beginPath();
    ctx.moveTo(0, -r + 4);
    ctx.lineTo(4, -r + 12);
    ctx.lineTo(-4, -r + 12);
    ctx.closePath();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
    ctx.fill();
    ctx.restore();

    ctx.restore();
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
        this.els.colBadge.textContent = 'AÇIK DENİZ';
        this.els.colBadge.classList.remove('alert');
      }
    }

    if (this._toastTimer > 0) {
      this._toastTimer -= dt;
      if (this._toastTimer <= 0) {
        this.els.toast.classList.add('hidden');
      }
    }

    if (this.game) {
      const tel = this.game.getTelemetry();
      this.els.boostVal.textContent = `${Math.round(tel.boostEnergy)}%`;
      this.els.boostFill.style.width = `${tel.boostEnergy}%`;
      this.els.boostFill.classList.toggle('active', tel.boostActive);

      this.els.gates.textContent =
        tel.mode === 'free' ? 'SERBEST' : `${tel.gatesCleared} / ${tel.totalGates}`;
      this.els.score.textContent = tel.score.toLocaleString('tr-TR');
      this.els.combo.textContent = `×${tel.combo}`;
      this.els.timer.textContent = formatClock(tel.timeRemaining);
      this.els.timer.classList.toggle('danger', tel.mode === 'regatta' && tel.timeRemaining < 15);

      if (tel.nextGateDist !== null) {
        this.els.wpDist.textContent = `${Math.round(tel.nextGateDist)} m`;
        this.els.wpName.textContent = tel.nextGateName || 'SONRAKİ KAPI';
        this.els.wpArrow.style.transform = `rotate(${Math.round(tel.nextGateBearingDeg)}deg)`;
      }

      this._drawRadar(shipState, tel);
    }
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
  }
}
