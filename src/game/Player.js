import * as THREE from 'three';

const COLLISION_SAMPLES = [
  [0, 0], [.32, 0], [-.32, 0], [0, .32], [0, -.32],
  [.32, .32], [-.32, .32], [.32, -.32], [-.32, -.32]
];

export class Player {
  constructor(camera, generator) {
    this.camera = camera;
    this.generator = generator;
    this.isBlocked = (position) => this.generator.isBlocked(position);
    this.velocity = new THREE.Vector3();
    this.position = camera.position;
    this.forward = new THREE.Vector3();
    this.right = new THREE.Vector3();
    this.wish = new THREE.Vector3();
    this.nextPosition = new THREE.Vector3();
    this.collisionProbe = { x: 0, z: 0 };
    this.height = 1.7;
    this.stamina = 100;
    this.health = 100;
    this.onGround = true;
    this.crouched = false;
    this.inventory = [];
    this.inventoryLimit = 10;
    this.footstepTimer = 0;
  }

  update(dt, controls, flashlight, isBlocked = this.isBlocked) {
    this.forward.set(-Math.sin(this.camera.rotation.y), 0, -Math.cos(this.camera.rotation.y));
    this.right.set(Math.cos(this.camera.rotation.y), 0, -Math.sin(this.camera.rotation.y));
    this.wish.set(0,0,0);
    if (controls.move.forward) this.wish.add(this.forward);
    if (controls.move.back) this.wish.sub(this.forward);
    if (controls.move.right) this.wish.add(this.right);
    if (controls.move.left) this.wish.sub(this.right);
    if (this.wish.lengthSq()) this.wish.normalize();

    const heavy = this.inventory.reduce((sum, item) => sum + item.weight, 0);
    const moveSpeed = 4.1 * Math.max(.35, 1 - heavy / 28);
    let speed = moveSpeed;
    if (controls.actions.sprint && this.stamina > 1 && this.wish.lengthSq()) {
      speed *= 1.72;
      this.stamina = Math.max(0, this.stamina - dt * 17);
    } else {
      this.stamina = Math.min(100, this.stamina + dt * 10);
    }
    if (controls.actions.crouch) speed *= .55;
    this.wish.multiplyScalar(speed);
    this.velocity.x = THREE.MathUtils.damp(this.velocity.x, this.wish.x, this.wish.lengthSq() ? 9 : 13, dt);
    this.velocity.z = THREE.MathUtils.damp(this.velocity.z, this.wish.z, this.wish.lengthSq() ? 9 : 13, dt);

    if (controls.actions.jump && this.onGround) {
      this.velocity.y = 5.2;
      this.onGround = false;
    }
    this.velocity.y -= 11 * dt;

    this.tryMove(this.velocity.x * dt, 0, isBlocked);
    this.tryMove(0, this.velocity.z * dt, isBlocked);
    this.position.y += this.velocity.y * dt;
    if (this.position.y < this.height) {
      this.position.y = this.height;
      this.velocity.y = 0;
      this.onGround = true;
    }

    if (this.wish.lengthSq() && this.onGround) {
      this.footstepTimer -= dt;
      if (this.footstepTimer <= 0) {
        this.footstepTimer = controls.actions.sprint ? .32 : .48;
        if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('footstep'));
      }
    }

    const targetHeight = controls.actions.crouch ? 1.05 : 1.7;
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, targetHeight, 12, dt);
    flashlight.position.copy(this.camera.position);
  }

  tryMove(dx, dz, isBlocked) {
    this.nextPosition.copy(this.position);
    this.nextPosition.x += dx;
    this.nextPosition.z += dz;
    const canMove = COLLISION_SAMPLES.every(([x, z]) => {
      this.collisionProbe.x = this.nextPosition.x + x;
      this.collisionProbe.z = this.nextPosition.z + z;
      return !isBlocked(this.collisionProbe);
    });
    if (canMove) {
      this.position.copy(this.nextPosition);
    }
  }

  damage(amount) {
    this.health = Math.max(0, this.health - amount);
  }

  addItem(item) {
    if (this.inventory.length >= this.inventoryLimit) return false;
    this.inventory.push(item);
    return true;
  }
}
