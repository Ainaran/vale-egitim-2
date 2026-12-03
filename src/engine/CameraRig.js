import * as THREE from 'three';

/**
 * Smooth maritime chase camera with free mouse-drag orbit inspection and scroll zoom.
 * Allows inspecting water reflections, shadows, and hull buoyancy from any angle.
 */
export class CameraRig {
  constructor(camera, domElement) {
    this.camera = camera;
    this.domElement = domElement;

    this.distance = 22.0;
    this.minDistance = 8.5;
    this.maxDistance = 62.0;
    this.polarAngle = 1.24; // ~19 deg elevation above horizon (ideal for ocean reflections!)
    this.orbitOffsetYaw = 0.22; // Slight cinematic 3/4 rear angle on launch
    this.autoFollow = true;

    this._isDragging = false;
    this._lastX = 0;
    this._lastY = 0;
    this._initialized = false;
    this._currentPos = new THREE.Vector3(6, 7.5, 34);
    this._currentLook = new THREE.Vector3(0, 2.5, 12);
    this._desiredPos = new THREE.Vector3();
    this._desiredLook = new THREE.Vector3();

    this._bindEvents();
  }

  _bindEvents() {
    this._onPointerDown = (e) => {
      if (e.button !== 0) return;
      this._isDragging = true;
      this._lastX = e.clientX;
      this._lastY = e.clientY;
    };

    this._onPointerMove = (e) => {
      if (!this._isDragging) return;
      const dx = e.clientX - this._lastX;
      const dy = e.clientY - this._lastY;
      this._lastX = e.clientX;
      this._lastY = e.clientY;

      this.orbitOffsetYaw -= dx * 0.0055;
      this.polarAngle = THREE.MathUtils.clamp(this.polarAngle - dy * 0.0045, 0.32, 1.48);
    };

    this._onPointerUp = () => {
      this._isDragging = false;
    };

    this._onWheel = (e) => {
      e.preventDefault();
      this.distance = THREE.MathUtils.clamp(
        this.distance + e.deltaY * 0.02,
        this.minDistance,
        this.maxDistance,
      );
    };

    this._onKeyDown = (e) => {
      if (e.code === 'KeyC') {
        this.orbitOffsetYaw = 0;
        this.polarAngle = 1.24;
        this.distance = 22.0;
      }
    };

    this.domElement.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    this.domElement.addEventListener('wheel', this._onWheel, { passive: false });
    window.addEventListener('keydown', this._onKeyDown);
  }

  update(dt, shipState, ocean) {
    const yaw = (this.autoFollow ? shipState.heading : 0) + this.orbitOffsetYaw;

    const sinPhi = Math.sin(this.polarAngle);
    const cosPhi = Math.cos(this.polarAngle);

    const offsetX = Math.sin(yaw) * sinPhi * this.distance;
    const offsetY = cosPhi * this.distance + 1.8;
    const offsetZ = Math.cos(yaw) * sinPhi * this.distance;

    this._desiredPos.set(
      shipState.position.x + offsetX,
      shipState.position.y + offsetY,
      shipState.position.z + offsetZ,
    );

    // Keep camera safely above the wave surface even during steep swells
    const waterUnderCam = ocean.getWaveHeight(this._desiredPos.x, this._desiredPos.z);
    if (this._desiredPos.y < waterUnderCam + 1.4) {
      this._desiredPos.y = waterUnderCam + 1.4;
    }

    this._desiredLook.set(
      shipState.position.x + shipState.forward.x * 3.5,
      shipState.position.y + 3.0,
      shipState.position.z + shipState.forward.z * 3.5,
    );

    if (!this._initialized) {
      this._currentPos.copy(this._desiredPos);
      this._currentLook.copy(this._desiredLook);
      this._initialized = true;
    } else {
      const smooth = 1.0 - Math.exp(-Math.max(dt, 0) * 6.0);
      this._currentPos.lerp(this._desiredPos, smooth);
      this._currentLook.lerp(this._desiredLook, smooth);
    }

    this.camera.position.copy(this._currentPos);
    this.camera.lookAt(this._currentLook);
  }

  reset() {
    this.orbitOffsetYaw = 0;
    this.polarAngle = 1.24;
    this.distance = 22.0;
    this._initialized = false;
  }

  dispose() {
    this.domElement.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    this.domElement.removeEventListener('wheel', this._onWheel);
    window.removeEventListener('keydown', this._onKeyDown);
  }
}
