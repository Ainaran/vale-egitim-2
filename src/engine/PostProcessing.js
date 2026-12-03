import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export class PostProcessingPipeline {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;

    const width = window.innerWidth;
    const height = window.innerHeight;
    const pixelRatio = renderer.getPixelRatio();

    // HalfFloat HDR buffer so specular highlights bloom naturally before ACES tone-mapping
    const renderTarget = new THREE.WebGLRenderTarget(
      width * pixelRatio,
      height * pixelRatio,
      {
        type: THREE.HalfFloatType,
        samples: 0,
      },
    );

    this.composer = new EffectComposer(renderer, renderTarget);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);

    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    // Subtle HDR bloom strictly for intense solar ocean sparkles & glowing lanterns
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.18, // strength
      0.38, // radius
      2.6,  // threshold (high enough so physical Sky never washes out!)
    );
    this.composer.addPass(this.bloomPass);

    // OutputPass applies ACESFilmicToneMapping + sRGB conversion BEFORE FXAA
    // (FXAA operates on luma in post-tonemapped perceptual space!)
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    // Fast Approximate Anti-Aliasing (FXAA)
    this.fxaaPass = new ShaderPass(FXAAShader);
    this.fxaaPass.enabled = true;
    this.composer.addPass(this.fxaaPass);

    this.resize(width, height);
  }

  setFXAAEnabled(enabled) {
    this.fxaaPass.enabled = Boolean(enabled);
  }

  setBloomEnabled(enabled) {
    this.bloomPass.enabled = Boolean(enabled);
  }

  resize(width, height) {
    const pixelRatio = this.renderer.getPixelRatio();
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.bloomPass.setSize(width, height);
    this.fxaaPass.material.uniforms.resolution.value.set(
      1 / (width * pixelRatio),
      1 / (height * pixelRatio),
    );
  }

  render() {
    this.composer.render();
  }

  dispose() {
    this.composer.dispose();
  }
}
