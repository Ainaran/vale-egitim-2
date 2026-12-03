import './style.css';
import { MaritimeEngine } from './engine/MaritimeEngine.js';
import { SailingGame } from './game/SailingGame.js';

const canvas = document.getElementById('engine-canvas');
const hudRoot = document.getElementById('hud-root');

const engine = new MaritimeEngine({ canvas, hudRoot });
const game = new SailingGame(engine);
if (engine.hud) {
  engine.hud.attachGame(game);
}

engine.start();

// Expose handles for live inspection
window.__MARITIME_ENGINE__ = engine;
window.__SAILING_GAME__ = game;
