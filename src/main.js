import './style.css';
import { MaritimeEngine } from './engine/MaritimeEngine.js';

const canvas = document.getElementById('engine-canvas');
const hudRoot = document.getElementById('hud-root');

const engine = new MaritimeEngine({ canvas, hudRoot });
engine.start();

// Expose engine handle for live console inspection & workshop gameplay scripting
window.__MARITIME_ENGINE__ = engine;
