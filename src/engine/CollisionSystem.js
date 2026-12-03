/**
 * Modular 2D Maritime Collision Engine (XZ-plane circle colliders with sliding deflection).
 * Designed for easy extension during gameplay development (ships, islands, buoys, triggers).
 */
export class CollisionSystem {
  constructor() {
    this.colliders = [];
    this.listeners = new Set();
  }

  /**
   * Registers a collider body.
   * @param {object} collider { id, type: 'static'|'dynamic'|'trigger', x, z, radius, restitution, tag, userData }
   */
  addCollider(collider) {
    const entry = {
      id: collider.id ?? `col_${this.colliders.length + 1}`,
      type: collider.type ?? 'static',
      x: collider.x ?? 0,
      z: collider.z ?? 0,
      radius: collider.radius ?? 2.0,
      restitution: collider.restitution ?? 0.35,
      tag: collider.tag ?? 'obstacle',
      userData: collider.userData ?? null,
    };
    this.colliders.push(entry);
    return entry;
  }

  removeCollider(id) {
    this.colliders = this.colliders.filter((c) => c.id !== id);
  }

  onCollision(callback) {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }

  /**
   * Resolves a dynamic vessel against all registered colliders.
   * Mutates position & velocity cleanly (position push-out + sliding tangential deflection).
   */
  resolveDynamicBody(body, position, velocity) {
    const hits = [];

    for (let i = 0; i < this.colliders.length; i++) {
      const other = this.colliders[i];
      if (other.id === body.id) continue;

      const dx = position.x - other.x;
      const dz = position.z - other.z;
      const minDist = body.radius + other.radius;
      const distSq = dx * dx + dz * dz;

      if (distSq >= minDist * minDist) continue;

      const dist = Math.sqrt(distSq) || 0.0001;
      const nx = dx / dist;
      const nz = dz / dist;
      const penetration = minDist - dist;

      const event = {
        body,
        other,
        normal: { x: nx, z: nz },
        penetration,
        impactSpeed: 0,
      };

      if (other.type !== 'trigger') {
        // Push body out of penetration
        position.x += nx * (penetration + 0.02);
        position.z += nz * (penetration + 0.02);

        // Reflect inward velocity component while preserving tangential glide
        const vn = velocity.x * nx + velocity.z * nz;
        if (vn < 0) {
          event.impactSpeed = -vn;
          const restitution = Math.max(body.restitution ?? 0.25, other.restitution ?? 0.25);
          velocity.x -= (1 + restitution) * vn * nx;
          velocity.z -= (1 + restitution) * vn * nz;
          // Subtle hull scrape friction
          velocity.x *= 0.88;
          velocity.z *= 0.88;
        }
      }

      hits.push(event);
      for (const listener of this.listeners) {
        listener(event);
      }
    }

    return hits;
  }
}
