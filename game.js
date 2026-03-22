// ============================================================
//  APEX ASSAULT — Top-Down Shooter
//  Pure HTML5 Canvas, no external dependencies
// ============================================================

const CANVAS_W = 900;
const CANVAS_H = 650;
const TILE_SIZE = 48;

// Module-level singletons (set during Game.init)
let game, input, camera, entityManager, particleSystem, waveManager, hud, menu;

// ============================================================
//  INPUT MANAGER
// ============================================================
class InputManager {
  constructor(canvas) {
    this.keys = {};
    this.justPressed = {};
    this.justReleased = {};
    this.mouse = { x: CANVAS_W / 2, y: CANVAS_H / 2, down: false, justClicked: false };

    canvas.addEventListener('mousemove', e => {
      const rect = canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - rect.left) * (CANVAS_W / rect.width);
      this.mouse.y = (e.clientY - rect.top) * (CANVAS_H / rect.height);
    });
    canvas.addEventListener('mousedown', () => {
      this.mouse.down = true;
      this.mouse.justClicked = true;
    });
    canvas.addEventListener('mouseup', () => { this.mouse.down = false; });

    window.addEventListener('keydown', e => {
      if (!this.keys[e.key]) this.justPressed[e.key] = true;
      this.keys[e.key] = true;
      // Prevent arrow keys from scrolling
      if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key)) {
        e.preventDefault();
      }
    });
    window.addEventListener('keyup', e => {
      this.keys[e.key] = false;
      this.justReleased[e.key] = true;
    });
  }

  flush() {
    this.justPressed = {};
    this.justReleased = {};
    this.mouse.justClicked = false;
  }
}

// ============================================================
//  CAMERA
// ============================================================
class Camera {
  constructor() {
    this.x = 0;
    this.y = 0;
  }

  follow(target, dt) {
    const speed = 6;
    this.x += (target.x - CANVAS_W / 2 - this.x) * speed * dt;
    this.y += (target.y - CANVAS_H / 2 - this.y) * speed * dt;
  }

  begin(ctx) {
    ctx.save();
    ctx.translate(-Math.round(this.x), -Math.round(this.y));
  }

  end(ctx) {
    ctx.restore();
  }

  // Convert screen coords to world coords
  toWorld(sx, sy) {
    return { x: sx + this.x, y: sy + this.y };
  }
}

// ============================================================
//  TILE MAP  (baked offscreen for performance)
// ============================================================
class TileMap {
  constructor() {
    this.worldW = 3000;
    this.worldH = 3000;
    this.offscreen = document.createElement('canvas');
    this.offscreen.width = this.worldW;
    this.offscreen.height = this.worldH;
    this.bake();
  }

  bake() {
    const ctx = this.offscreen.getContext('2d');
    const W = this.worldW, H = this.worldH;

    // 1. Deep space base gradient
    const base = ctx.createRadialGradient(W * 0.5, H * 0.45, 0, W * 0.5, H * 0.45, W * 0.75);
    base.addColorStop(0,   '#0a0a22');
    base.addColorStop(0.5, '#05051a');
    base.addColorStop(1,   '#03030f');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, W, H);

    // 2. Nebula clouds — soft radial blobs at low opacity
    const nebulas = [
      { x: 0.18, y: 0.22, r: 0.28, c0: 'rgba(80,20,160,0.11)',  c1: 'transparent' },
      { x: 0.72, y: 0.15, r: 0.22, c0: 'rgba(20,80,160,0.09)',  c1: 'transparent' },
      { x: 0.55, y: 0.60, r: 0.32, c0: 'rgba(140,20,100,0.10)', c1: 'transparent' },
      { x: 0.85, y: 0.75, r: 0.25, c0: 'rgba(20,120,140,0.08)', c1: 'transparent' },
      { x: 0.30, y: 0.80, r: 0.20, c0: 'rgba(60,20,130,0.09)',  c1: 'transparent' },
      { x: 0.10, y: 0.55, r: 0.18, c0: 'rgba(100,40,180,0.07)', c1: 'transparent' },
      { x: 0.65, y: 0.35, r: 0.24, c0: 'rgba(20,60,120,0.08)',  c1: 'transparent' },
      { x: 0.42, y: 0.90, r: 0.19, c0: 'rgba(160,30,80,0.07)',  c1: 'transparent' },
    ];
    for (const n of nebulas) {
      const nx = n.x * W, ny = n.y * H, nr = n.r * W;
      const g = ctx.createRadialGradient(nx, ny, 0, nx, ny, nr);
      g.addColorStop(0, n.c0);
      g.addColorStop(1, n.c1);
      ctx.fillStyle = g;
      ctx.fillRect(nx - nr, ny - nr, nr * 2, nr * 2);
    }

    // 3. Distant tiny stars (~3000)
    const tinyColors = ['rgba(200,210,255,', 'rgba(220,220,255,', 'rgba(180,200,255,'];
    for (let i = 0; i < 3000; i++) {
      const x = Math.random() * W;
      const y = Math.random() * H;
      const alpha = 0.15 + Math.random() * 0.55;
      const color = tinyColors[Math.floor(Math.random() * tinyColors.length)];
      ctx.fillStyle = `${color}${alpha})`;
      ctx.fillRect(x, y, 1, 1);
    }

    // 4. Mid stars (~600, small circles)
    const midColors = ['#ffffff', '#dde8ff', '#ffeedd', '#cce0ff'];
    for (let i = 0; i < 600; i++) {
      const x = Math.random() * W;
      const y = Math.random() * H;
      const r = 0.7 + Math.random() * 1.1;
      const alpha = 0.45 + Math.random() * 0.5;
      const color = midColors[Math.floor(Math.random() * midColors.length)];
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 5. Bright stars with glow (~80) — some with 4-point sparkle
    const brightColors = ['#ffffff', '#ddeeff', '#ffeedd', '#aaccff'];
    for (let i = 0; i < 80; i++) {
      const x = Math.random() * W;
      const y = Math.random() * H;
      const r = 1.5 + Math.random() * 2;
      const color = brightColors[Math.floor(Math.random() * brightColors.length)];
      const hasSparkle = Math.random() < 0.45;

      ctx.shadowColor = color;
      ctx.shadowBlur = 6 + Math.random() * 8;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();

      if (hasSparkle) {
        const sl = r * 4.5;
        ctx.strokeStyle = color;
        ctx.lineWidth = 0.6;
        ctx.globalAlpha = 0.6;
        ctx.beginPath();
        ctx.moveTo(x - sl, y); ctx.lineTo(x + sl, y);
        ctx.moveTo(x, y - sl); ctx.lineTo(x, y + sl);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
    ctx.shadowBlur = 0;

    // 6. Faint sector grid — "space map" feel
    const gridSpacing = 96;
    ctx.strokeStyle = 'rgba(40,60,140,0.08)';
    ctx.lineWidth = 0.8;
    for (let x = 0; x < W; x += gridSpacing) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = 0; y < H; y += gridSpacing) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
  }

  draw(ctx) {
    // Only draw the visible portion
    const sx = Math.max(0, camera.x);
    const sy = Math.max(0, camera.y);
    const sw = Math.min(CANVAS_W + 2, this.worldW - sx);
    const sh = Math.min(CANVAS_H + 2, this.worldH - sy);
    ctx.drawImage(this.offscreen, sx, sy, sw, sh, sx, sy, sw, sh);
  }
}

// ============================================================
//  ENTITY BASE
// ============================================================
class Entity {
  constructor(x, y) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.radius = 16;
    this.dead = false;
  }

  distanceTo(other) {
    return Math.hypot(this.x - other.x, this.y - other.y);
  }

  overlaps(other) {
    return this.distanceTo(other) < this.radius + other.radius;
  }

  update(dt) {}
  draw(ctx) {}
}

// ============================================================
//  PARTICLE
// ============================================================
class Particle extends Entity {
  constructor(x, y, vx, vy, color, life, size) {
    super(x, y);
    this.vx = vx;
    this.vy = vy;
    this.color = color;
    this.life = life;
    this.maxLife = life;
    this.size = size;
  }

  update(dt) {
    this.vx *= Math.max(0, 1 - dt * 4);
    this.vy *= Math.max(0, 1 - dt * 4);
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.life -= dt;
    if (this.life <= 0) this.dead = true;
  }

  draw(ctx) {
    const alpha = Math.max(0, this.life / this.maxLife);
    const size = this.size * alpha;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = this.color;
    ctx.beginPath();
    ctx.arc(this.x, this.y, size, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

// ============================================================
//  SHOCKWAVE EFFECT
// ============================================================
class ShockwaveEffect {
  constructor(x, y) {
    this.x = x;
    this.y = y;
    this.radius = 4;
    this.maxRadius = 55;
    this.life = 0.35;
    this.maxLife = 0.35;
    this.dead = false;
  }

  update(dt) {
    this.radius += (this.maxRadius / this.maxLife) * dt;
    this.life -= dt;
    if (this.life <= 0) this.dead = true;
  }

  draw(ctx) {
    const alpha = (this.life / this.maxLife) * 0.7;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255,200,80,${alpha})`;
    ctx.lineWidth = 3 * (this.life / this.maxLife);
    ctx.stroke();
  }
}

// ============================================================
//  PARTICLE SYSTEM
// ============================================================
class ParticleSystem {
  explosion(x, y, color, count = 20) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 60 + Math.random() * 200;
      const life = 0.3 + Math.random() * 0.5;
      const size = 2 + Math.random() * 5;
      entityManager.particles.push(
        new Particle(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, color, life, size)
      );
    }
    entityManager.shockwaves.push(new ShockwaveEffect(x, y));
  }

  muzzleFlash(x, y, angle) {
    for (let i = 0; i < 8; i++) {
      const spread = (Math.random() - 0.5) * 0.9;
      const speed = 90 + Math.random() * 140;
      const color = i % 2 === 0 ? '#ffe080' : '#ff8800';
      entityManager.particles.push(
        new Particle(
          x, y,
          Math.cos(angle + spread) * speed,
          Math.sin(angle + spread) * speed,
          color, 0.05 + Math.random() * 0.07, 2 + Math.random() * 3
        )
      );
    }
  }

  hit(x, y) {
    for (let i = 0; i < 8; i++) {
      const angle = Math.random() * Math.PI * 2;
      entityManager.particles.push(
        new Particle(x, y, Math.cos(angle) * 70, Math.sin(angle) * 70, '#cc2222', 0.3 + Math.random() * 0.2, 2 + Math.random() * 3)
      );
    }
  }

  sparks(x, y, count = 10) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 40 + Math.random() * 100;
      entityManager.particles.push(
        new Particle(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, '#ffcc44', 0.2 + Math.random() * 0.3, 1.5 + Math.random() * 2)
      );
    }
  }
}

// ============================================================
//  BULLET
// ============================================================
class Bullet extends Entity {
  constructor(x, y, angle, speed, damage, fromPlayer) {
    super(x, y);
    this.vx = Math.cos(angle) * speed;
    this.vy = Math.sin(angle) * speed;
    this.damage = damage;
    this.fromPlayer = fromPlayer;
    this.radius = fromPlayer ? 5 : 7;
    this.life = 2.5;
    this.trail = [];
  }

  update(dt) {
    this.trail.push({ x: this.x, y: this.y });
    if (this.trail.length > 7) this.trail.shift();
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.life -= dt;
    if (this.life <= 0) this.dead = true;
  }

  draw(ctx) {
    // Trail
    for (let i = 0; i < this.trail.length; i++) {
      const t = i / this.trail.length;
      const r = this.radius * t * 0.7;
      ctx.globalAlpha = t * 0.4;
      ctx.fillStyle = this.fromPlayer ? '#ffe040' : '#cc44ff';
      ctx.beginPath();
      ctx.arc(this.trail[i].x, this.trail[i].y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Head glow
    ctx.shadowColor = this.fromPlayer ? '#ffcc00' : '#cc44ff';
    ctx.shadowBlur = 10;

    ctx.beginPath();
    ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
    ctx.fillStyle = this.fromPlayer ? '#ffe040' : '#dd44ff';
    ctx.fill();

    // Core
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.radius * 0.4, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    ctx.shadowBlur = 0;
  }
}

// ============================================================
//  PLAYER
// ============================================================
class Player extends Entity {
  constructor(x, y) {
    super(x, y);
    this.hp = 100;
    this.maxHp = 100;
    this.speed = 190;
    this.aimAngle = 0;
    this.fireRate = 0.11;
    this.fireCooldown = 0;
    this.muzzleFlashTimer = 0;
    this.isMoving = false;
    this.walkCycle = 0;
    this.invincibleTimer = 0;
    this.radius = 16;
    this.damageCooldown = 0; // contact damage cooldown per enemy
  }

  update(dt) {
    // Movement
    let dx = 0, dy = 0;
    if (input.keys['ArrowUp']    || input.keys['w'] || input.keys['W']) dy -= 1;
    if (input.keys['ArrowDown']  || input.keys['s'] || input.keys['S']) dy += 1;
    if (input.keys['ArrowLeft']  || input.keys['a'] || input.keys['A']) dx -= 1;
    if (input.keys['ArrowRight'] || input.keys['d'] || input.keys['D']) dx += 1;

    const len = Math.hypot(dx, dy);
    if (len > 0) { dx /= len; dy /= len; }

    this.x += dx * this.speed * dt;
    this.y += dy * this.speed * dt;

    // Clamp to world
    const tileMap = entityManager.tileMap;
    this.x = Math.max(this.radius, Math.min(tileMap.worldW - this.radius, this.x));
    this.y = Math.max(this.radius, Math.min(tileMap.worldH - this.radius, this.y));

    this.isMoving = len > 0;
    if (this.isMoving) this.walkCycle += dt * 9;

    // Aim toward mouse (world space)
    const wx = input.mouse.x + camera.x;
    const wy = input.mouse.y + camera.y;
    this.aimAngle = Math.atan2(wy - this.y, wx - this.x);

    // Shooting
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);
    this.invincibleTimer = Math.max(0, this.invincibleTimer - dt);

    if (input.mouse.down && this.fireCooldown <= 0) {
      this.shoot();
    }
  }

  shoot() {
    this.fireCooldown = this.fireRate;
    this.muzzleFlashTimer = 0.07;
    // Barrel tip in world space
    const muzzleX = this.x + Math.cos(this.aimAngle) * 30;
    const muzzleY = this.y + Math.sin(this.aimAngle) * 30;
    entityManager.bullets.push(new Bullet(muzzleX, muzzleY, this.aimAngle, 520, 25, true));
    particleSystem.muzzleFlash(muzzleX, muzzleY, this.aimAngle);
  }

  takeDamage(amount) {
    if (this.invincibleTimer > 0) return;
    this.hp -= amount;
    this.invincibleTimer = 0.6;
    particleSystem.hit(this.x, this.y);
    if (this.hp <= 0) {
      this.hp = 0;
      game.onGameOver();
    }
  }

  draw(ctx) {
    ctx.save();
    ctx.translate(this.x, this.y);

    // Flicker when invincible
    if (this.invincibleTimer > 0 && Math.floor(this.invincibleTimer * 14) % 2 === 0) {
      ctx.restore();
      return;
    }

    // Shadow
    ctx.beginPath();
    ctx.ellipse(0, 8, 13, 5, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fill();

    // Legs (behind body)
    this.drawLegs(ctx);

    // Body
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fillStyle = '#3a78c9';
    ctx.fill();
    ctx.strokeStyle = '#1e4a8a';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Chest detail
    ctx.beginPath();
    ctx.arc(0, 1, 8, 0, Math.PI * 2);
    ctx.fillStyle = '#2a5caa';
    ctx.fill();

    // Head
    ctx.beginPath();
    ctx.arc(0, -3, 9, 0, Math.PI * 2);
    ctx.fillStyle = '#f0c090';
    ctx.fill();
    ctx.strokeStyle = '#c89060';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Helmet
    ctx.beginPath();
    ctx.arc(0, -5, 10, -Math.PI * 0.9, 0.1, false);
    ctx.lineTo(0, -5);
    ctx.closePath();
    ctx.fillStyle = '#1e2d3d';
    ctx.fill();

    // Helmet visor slit
    ctx.fillStyle = 'rgba(100,200,255,0.6)';
    ctx.beginPath();
    ctx.ellipse(2, -5, 6, 2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Arm + gun (rotated to aimAngle)
    ctx.rotate(this.aimAngle);
    this.drawGunArm(ctx);

    ctx.restore();
  }

  drawLegs(ctx) {
    const spread = 7;
    const bobAmp = this.isMoving ? 5 : 0;
    const leftY  =  Math.sin(this.walkCycle) * bobAmp + 12;
    const rightY =  Math.sin(this.walkCycle + Math.PI) * bobAmp + 12;

    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#1e2d3d';

    ctx.beginPath(); ctx.moveTo(-spread, 6); ctx.lineTo(-spread, leftY);  ctx.stroke();
    ctx.beginPath(); ctx.moveTo( spread, 6); ctx.lineTo( spread, rightY); ctx.stroke();

    ctx.fillStyle = '#141e28';
    ctx.beginPath(); ctx.arc(-spread, leftY,  4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc( spread, rightY, 4, 0, Math.PI * 2); ctx.fill();
  }

  drawGunArm(ctx) {
    // Arm
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#f0c090';
    ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(17, 0); ctx.stroke();

    // Gun body
    ctx.fillStyle = '#2a2a2a';
    ctx.beginPath();
    ctx.roundRect(10, -5, 18, 10, 2);
    ctx.fill();
    ctx.strokeStyle = '#555';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Barrel
    ctx.lineWidth = 5;
    ctx.lineCap = 'square';
    ctx.strokeStyle = '#444';
    ctx.beginPath(); ctx.moveTo(24, -1.5); ctx.lineTo(34, -1.5); ctx.stroke();
    ctx.strokeStyle = '#555';
    ctx.beginPath(); ctx.moveTo(24,  1.5); ctx.lineTo(34,  1.5); ctx.stroke();

    // Grip detail
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(12, 2, 8, 4);

    // Muzzle flash
    if (this.muzzleFlashTimer > 0) {
      const alpha = this.muzzleFlashTimer / 0.07;
      ctx.save();
      ctx.translate(35, 0);
      ctx.globalAlpha = alpha;
      ctx.shadowColor = '#ffcc00';
      ctx.shadowBlur = 15;
      // Star shape
      ctx.beginPath();
      const spikes = 7;
      for (let i = 0; i < spikes * 2; i++) {
        const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
        const r = i % 2 === 0 ? 11 : 4;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fillStyle = '#ffee88';
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.shadowBlur = 0;
      ctx.restore();
    }
  }
}

// ============================================================
//  ENEMY BASE
// ============================================================
class Enemy extends Entity {
  constructor(x, y) {
    super(x, y);
    this.hp = 40;
    this.maxHp = 40;
    this.speed = 80;
    this.contactDamage = 10;
    this.scoreValue = 100;
    this.hitFlashTimer = 0;
    this.wobble = Math.random() * Math.PI * 2;
    this.deathColor = '#ff4444';
    this.damageCooldown = 0;
  }

  update(dt) {
    this.wobble += dt * 3;
    this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
    this.damageCooldown = Math.max(0, this.damageCooldown - dt);

    const angle = Math.atan2(
      entityManager.player.y - this.y,
      entityManager.player.x - this.x
    );
    this.x += Math.cos(angle) * this.speed * dt;
    this.y += Math.sin(angle) * this.speed * dt;
  }

  takeDamage(amount) {
    this.hp -= amount;
    this.hitFlashTimer = 0.12;
    particleSystem.sparks(this.x, this.y, 5);
    if (this.hp <= 0) this.die();
  }

  die() {
    this.dead = true;
    particleSystem.explosion(this.x, this.y, this.deathColor, 22);
    game.addScore(this.scoreValue);
  }

  drawHealthBar(ctx) {
    if (this.hp >= this.maxHp) return;
    const w = 36, h = 4;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(-w / 2 - 1, -this.radius - 12, w + 2, h + 2);
    ctx.fillStyle = '#550000';
    ctx.fillRect(-w / 2, -this.radius - 11, w, h);
    const ratio = Math.max(0, this.hp / this.maxHp);
    ctx.fillStyle = ratio > 0.5 ? '#22cc44' : ratio > 0.25 ? '#ffaa00' : '#cc2222';
    ctx.fillRect(-w / 2, -this.radius - 11, w * ratio, h);
  }
}

// ============================================================
//  RUNNER ENEMY — Fast triangle, zigzags
// ============================================================
class RunnerEnemy extends Enemy {
  constructor(x, y) {
    super(x, y);
    this.hp = this.maxHp = 25;
    this.speed = 145 + Math.random() * 40;
    this.radius = 13;
    this.contactDamage = 8;
    this.scoreValue = 80;
    this.deathColor = '#ff4444';
    this.zigzagPhase = Math.random() * Math.PI * 2;
    this.zigzagSpeed = 2.5 + Math.random();
    this.zigzagAmp = 0.6 + Math.random() * 0.5;
  }

  update(dt) {
    this.wobble += dt * 7;
    this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
    this.damageCooldown = Math.max(0, this.damageCooldown - dt);
    this.zigzagPhase += dt * this.zigzagSpeed;

    const player = entityManager.player;
    const base = Math.atan2(player.y - this.y, player.x - this.x);
    const offset = Math.sin(this.zigzagPhase) * this.zigzagAmp;
    const angle = base + offset;
    this.x += Math.cos(angle) * this.speed * dt;
    this.y += Math.sin(angle) * this.speed * dt;
  }

  draw(ctx) {
    ctx.save();
    ctx.translate(this.x, this.y);
    const faceAngle = Math.atan2(
      entityManager.player.y - this.y,
      entityManager.player.x - this.x
    );
    ctx.rotate(faceAngle);

    const flash = this.hitFlashTimer > 0;

    // Shadow
    ctx.beginPath();
    ctx.ellipse(0, 5, 10, 4, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fill();

    // Body triangle
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-10, -10);
    ctx.lineTo(-10,  10);
    ctx.closePath();
    ctx.fillStyle = flash ? '#ffffff' : '#cc2222';
    ctx.fill();
    ctx.strokeStyle = flash ? '#ffaaaa' : '#ff6666';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Spikes on sides
    ctx.fillStyle = flash ? '#ffcccc' : '#aa1111';
    ctx.beginPath(); ctx.moveTo(-4, -10); ctx.lineTo(-8, -15); ctx.lineTo(0, -10); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-4,  10); ctx.lineTo(-8,  15); ctx.lineTo(0,  10); ctx.closePath(); ctx.fill();

    // Eyes
    ctx.fillStyle = flash ? '#ffff00' : '#ffee00';
    ctx.shadowColor = '#ffee00';
    ctx.shadowBlur = flash ? 0 : 6;
    ctx.beginPath(); ctx.arc(5, -4, 3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(5,  4, 3, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.arc(6, -4, 1.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(6,  4, 1.2, 0, Math.PI * 2); ctx.fill();

    this.drawHealthBar(ctx);
    ctx.restore();
  }
}

// ============================================================
//  TANK ENEMY — Slow hexagon, high HP
// ============================================================
class TankEnemy extends Enemy {
  constructor(x, y) {
    super(x, y);
    this.hp = this.maxHp = 220;
    this.speed = 42;
    this.radius = 28;
    this.contactDamage = 22;
    this.scoreValue = 300;
    this.deathColor = '#cc8800';
    this.angle = 0;
  }

  update(dt) {
    super.update(dt);
    const player = entityManager.player;
    this.angle = Math.atan2(player.y - this.y, player.x - this.x);
  }

  draw(ctx) {
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.angle);

    const flash = this.hitFlashTimer > 0;
    const r = 28;

    // Shadow
    ctx.beginPath();
    ctx.ellipse(0, 6, 24, 8, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fill();

    // Outer hex
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 6;
      i === 0
        ? ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r)
        : ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fillStyle = flash ? '#ffffff' : '#8a6030';
    ctx.fill();
    ctx.strokeStyle = flash ? '#ffccaa' : '#4a3010';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Plating lines
    if (!flash) {
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 2;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(-22, i * 8);
        ctx.lineTo(22, i * 8);
        ctx.stroke();
      }
      // Rivet dots
      ctx.fillStyle = '#5a4020';
      const rivets = [[15,-13],[15,13],[-15,-13],[-15,13]];
      for (const [rx,ry] of rivets) {
        ctx.beginPath(); ctx.arc(rx, ry, 3, 0, Math.PI*2); ctx.fill();
      }
    }

    // Red visor
    ctx.fillStyle = flash ? '#ff8888' : '#cc0000';
    ctx.shadowColor = flash ? '#ff8888' : '#cc0000';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.roundRect(2, -5, 22, 10, 3);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Visor scan line
    ctx.fillStyle = 'rgba(255,80,80,0.4)';
    ctx.fillRect(4, -2, 18, 4);

    this.drawHealthBar(ctx);
    ctx.restore();
  }
}

// ============================================================
//  SPITTER ENEMY — Ranged blob with tentacles
// ============================================================
class SpitterEnemy extends Enemy {
  constructor(x, y) {
    super(x, y);
    this.hp = this.maxHp = 70;
    this.speed = 52;
    this.radius = 17;
    this.contactDamage = 6;
    this.scoreValue = 200;
    this.deathColor = '#9933cc';
    this.preferredRange = 260;
    this.fireRate = 2.2;
    this.fireCooldown = 0.5 + Math.random() * 1.5;
    this.tentaclePhase = Math.random() * Math.PI * 2;
  }

  update(dt) {
    this.wobble += dt * 2.5;
    this.tentaclePhase += dt * 1.8;
    this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
    this.damageCooldown = Math.max(0, this.damageCooldown - dt);
    this.fireCooldown -= dt;

    const player = entityManager.player;
    const dist = this.distanceTo(player);
    const angle = Math.atan2(player.y - this.y, player.x - this.x);

    if (dist > this.preferredRange + 40) {
      this.x += Math.cos(angle) * this.speed * dt;
      this.y += Math.sin(angle) * this.speed * dt;
    } else if (dist < this.preferredRange - 40) {
      this.x -= Math.cos(angle) * (this.speed * 0.4) * dt;
      this.y -= Math.sin(angle) * (this.speed * 0.4) * dt;
    } else {
      // Strafe
      const strafe = angle + Math.PI / 2;
      this.x += Math.cos(strafe) * this.speed * 0.3 * dt;
      this.y += Math.sin(strafe) * this.speed * 0.3 * dt;
    }

    if (this.fireCooldown <= 0 && dist < 450) {
      this.fireCooldown = this.fireRate;
      const fireAngle = Math.atan2(player.y - this.y, player.x - this.x);
      entityManager.bullets.push(new Bullet(this.x, this.y, fireAngle, 165, 12, false));
    }
  }

  draw(ctx) {
    ctx.save();
    ctx.translate(this.x, this.y);

    const pulse = Math.sin(this.wobble) * 3;
    const r = 17 + pulse;
    const flash = this.hitFlashTimer > 0;

    // Shadow
    ctx.beginPath();
    ctx.ellipse(0, r + 3, r * 0.8, 5, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fill();

    // Tentacles
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    const tentCount = 5;
    for (let i = 0; i < tentCount; i++) {
      const baseAngle = (i / tentCount) * Math.PI * 2 + this.tentaclePhase * 0.4;
      const waveAngle = baseAngle + Math.sin(this.tentaclePhase + i * 1.3) * 0.5;
      const bx = Math.cos(baseAngle) * r;
      const by = Math.sin(baseAngle) * r;
      const tx = Math.cos(waveAngle) * (r + 16);
      const ty = Math.sin(waveAngle) * (r + 16);
      ctx.strokeStyle = flash ? 'rgba(255,255,255,0.8)' : 'rgba(130,40,200,0.9)';
      ctx.beginPath();
      ctx.moveTo(bx, by);
      // Slight curve
      ctx.quadraticCurveTo(
        (bx + tx) / 2 + Math.cos(waveAngle + Math.PI / 2) * 8,
        (by + ty) / 2 + Math.sin(waveAngle + Math.PI / 2) * 8,
        tx, ty
      );
      ctx.stroke();
      // Tip
      ctx.fillStyle = flash ? '#ffaaff' : '#cc66ff';
      ctx.beginPath(); ctx.arc(tx, ty, 3, 0, Math.PI * 2); ctx.fill();
    }

    // Body glow
    ctx.shadowColor = flash ? '#ffffff' : '#aa44dd';
    ctx.shadowBlur = 14;

    // Body blob (slight squish)
    ctx.beginPath();
    ctx.ellipse(0, 0, r, r * 0.95, 0, 0, Math.PI * 2);
    ctx.fillStyle = flash ? '#ffffff' : '#aa44dd';
    ctx.fill();
    ctx.strokeStyle = flash ? '#ffaaff' : '#7722aa';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Inner pattern
    if (!flash) {
      ctx.fillStyle = 'rgba(180,80,255,0.3)';
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.6, r * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Single large eye
    ctx.fillStyle = flash ? '#ffff88' : '#ffee00';
    ctx.shadowColor = '#ffee00';
    ctx.shadowBlur = flash ? 0 : 8;
    ctx.beginPath(); ctx.arc(3, -2, 7, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#222';
    ctx.beginPath(); ctx.arc(4, -2, 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(3, -4, 1.5, 0, Math.PI * 2); ctx.fill();

    this.drawHealthBar(ctx);
    ctx.restore();
  }
}

// ============================================================
//  ENTITY MANAGER
// ============================================================
class EntityManager {
  constructor() {
    this.player = null;
    this.enemies = [];
    this.bullets = [];
    this.particles = [];
    this.shockwaves = [];
    this.tileMap = new TileMap();
  }

  reset() {
    this.enemies = [];
    this.bullets = [];
    this.particles = [];
    this.shockwaves = [];
    const cx = this.tileMap.worldW / 2;
    const cy = this.tileMap.worldH / 2;
    this.player = new Player(cx, cy);
    camera.x = cx - CANVAS_W / 2;
    camera.y = cy - CANVAS_H / 2;
  }

  update(dt) {
    this.player.update(dt);

    this.enemies  = this.enemies.filter(e  => { e.update(dt);  return !e.dead; });
    this.bullets  = this.bullets.filter(b  => { b.update(dt);  return !b.dead; });
    this.particles= this.particles.filter(p=> { p.update(dt);  return !p.dead; });
    this.shockwaves= this.shockwaves.filter(s=> { s.update(dt); return !s.dead; });

    this.checkCollisions();
    camera.follow(this.player, dt);
  }

  checkCollisions() {
    const player = this.player;

    for (const b of this.bullets) {
      if (b.dead) continue;
      if (b.fromPlayer) {
        for (const e of this.enemies) {
          if (!e.dead && b.overlaps(e)) {
            e.takeDamage(b.damage);
            b.dead = true;
            break;
          }
        }
      } else {
        // Enemy bullet hitting player
        if (!b.dead && b.overlaps(player)) {
          player.takeDamage(b.damage);
          b.dead = true;
        }
      }
    }

    // Enemy contact damage (with per-enemy cooldown)
    for (const e of this.enemies) {
      if (e.overlaps(player) && e.damageCooldown <= 0) {
        player.takeDamage(e.contactDamage);
        e.damageCooldown = 1.0;
      }
    }
  }

  draw(ctx) {
    camera.begin(ctx);

    this.tileMap.draw(ctx);
    this.shockwaves.forEach(s => s.draw(ctx));
    this.particles.forEach(p => p.draw(ctx));
    this.bullets.forEach(b => b.draw(ctx));
    this.enemies.forEach(e => e.draw(ctx));
    this.player.draw(ctx);

    camera.end(ctx);
  }
}

// ============================================================
//  WAVE MANAGER
// ============================================================
const LEVEL_CONFIGS = [
  // Level 1 — tutorial
  {
    waves: [
      { runners: 4, tanks: 0, spitters: 0 },
      { runners: 6, tanks: 0, spitters: 1 },
    ],
    speedMult: 1.0, hpMult: 1.0, spawnInterval: 0.9
  },
  // Level 2
  {
    waves: [
      { runners: 5, tanks: 1, spitters: 1 },
      { runners: 7, tanks: 1, spitters: 2 },
      { runners: 5, tanks: 2, spitters: 1 },
    ],
    speedMult: 1.15, hpMult: 1.2, spawnInterval: 0.75
  },
  // Level 3
  {
    waves: [
      { runners: 7, tanks: 2, spitters: 2 },
      { runners: 9, tanks: 2, spitters: 3 },
      { runners: 6, tanks: 3, spitters: 2 },
      { runners: 10, tanks: 2, spitters: 3 },
    ],
    speedMult: 1.3, hpMult: 1.5, spawnInterval: 0.6
  },
];

function getLevelConfig(level) {
  if (level <= LEVEL_CONFIGS.length) return LEVEL_CONFIGS[level - 1];
  // Procedural beyond level 3
  const extra = level - LEVEL_CONFIGS.length;
  const waveCount = 3 + extra;
  const waves = Array.from({ length: waveCount }, (_, i) => ({
    runners:  8 + level * 2 + i,
    tanks:    1 + level + (i > 1 ? 1 : 0),
    spitters: 2 + level + (i > 0 ? 1 : 0),
  }));
  return {
    waves,
    speedMult: 1.0 + level * 0.14,
    hpMult:    1.0 + level * 0.22,
    spawnInterval: Math.max(0.3, 0.9 - level * 0.07),
  };
}

class WaveManager {
  constructor() {
    this.currentLevel = 1;
    this.currentWave  = 0;
    this.spawnQueue   = [];
    this.spawnTimer   = 0;
    this.spawnInterval= 0.9;
    this.wavePending  = false;
    this.waveTimer    = 0; // delay between waves
  }

  startLevel(level) {
    this.currentLevel = level;
    this.currentWave  = 0;
    this.spawnQueue   = [];
    this.wavePending  = false;
    this.waveTimer    = 0;
    this.loadNextWave();
  }

  loadNextWave() {
    const cfg = getLevelConfig(this.currentLevel);
    if (this.currentWave >= cfg.waves.length) {
      // Level complete
      game.onLevelComplete();
      return;
    }
    const waveCfg = cfg.waves[this.currentWave];
    this.currentWave++;
    this.spawnInterval = cfg.spawnInterval;
    this.spawnQueue = this.buildQueue(waveCfg, cfg.speedMult, cfg.hpMult);
    this.spawnTimer = 0.5;
    this.wavePending = false;
  }

  buildQueue(waveCfg, speedMult, hpMult) {
    const q = [];
    for (let i = 0; i < waveCfg.runners;  i++) q.push({ type: 'runner',  speedMult, hpMult });
    for (let i = 0; i < waveCfg.tanks;    i++) q.push({ type: 'tank',    speedMult, hpMult });
    for (let i = 0; i < waveCfg.spitters; i++) q.push({ type: 'spitter', speedMult, hpMult });
    // Shuffle
    for (let i = q.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [q[i], q[j]] = [q[j], q[i]];
    }
    return q;
  }

  update(dt) {
    if (this.wavePending) {
      this.waveTimer -= dt;
      if (this.waveTimer <= 0) this.loadNextWave();
      return;
    }

    if (this.spawnQueue.length > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = this.spawnInterval;
        this.spawnNext();
      }
    } else if (entityManager.enemies.length === 0 && !this.wavePending) {
      // Wave clear — brief pause before next wave
      this.wavePending = true;
      this.waveTimer = 1.6;
    }
  }

  spawnNext() {
    const entry = this.spawnQueue.pop();
    const pos = this.getSpawnPos();
    const enemy = this.createEnemy(entry.type, pos.x, pos.y);
    enemy.speed *= entry.speedMult;
    enemy.hp    *= entry.hpMult;
    enemy.maxHp *= entry.hpMult;
    entityManager.enemies.push(enemy);
  }

  createEnemy(type, x, y) {
    switch (type) {
      case 'runner':  return new RunnerEnemy(x, y);
      case 'tank':    return new TankEnemy(x, y);
      case 'spitter': return new SpitterEnemy(x, y);
    }
  }

  getSpawnPos() {
    const margin = 80;
    const cx = camera.x + CANVAS_W / 2;
    const cy = camera.y + CANVAS_H / 2;
    const hw = CANVAS_W / 2 + margin;
    const hh = CANVAS_H / 2 + margin;
    const edge = Math.floor(Math.random() * 4);
    const spread = (v, range) => v + (Math.random() - 0.5) * range;
    const positions = [
      { x: spread(cx, CANVAS_W), y: cy - hh },
      { x: spread(cx, CANVAS_W), y: cy + hh },
      { x: cx - hw, y: spread(cy, CANVAS_H) },
      { x: cx + hw, y: spread(cy, CANVAS_H) },
    ];
    const p = positions[edge];
    // Clamp to world bounds
    const tileMap = entityManager.tileMap;
    p.x = Math.max(40, Math.min(tileMap.worldW - 40, p.x));
    p.y = Math.max(40, Math.min(tileMap.worldH - 40, p.y));
    return p;
  }

  get waveNumber() { return this.currentWave; }
  get totalWaves()  {
    const cfg = getLevelConfig(this.currentLevel);
    return cfg.waves.length;
  }
}

// ============================================================
//  HUD
// ============================================================
class HUD {
  draw(ctx) {
    const player = entityManager.player;
    if (!player) return;

    // --- Health bar ---
    const bw = 210, bh = 20;
    const bx = 20, by = CANVAS_H - 46;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath(); ctx.roundRect(bx - 2, by - 2, bw + 4, bh + 4, 5); ctx.fill();

    ctx.fillStyle = '#3a0000';
    ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 4); ctx.fill();

    const ratio = player.hp / player.maxHp;
    const hpColor = ratio > 0.5 ? '#22cc44' : ratio > 0.25 ? '#ffaa00' : '#cc2222';
    ctx.shadowColor = hpColor;
    ctx.shadowBlur = 8;
    ctx.fillStyle = hpColor;
    ctx.beginPath(); ctx.roundRect(bx, by, bw * ratio, bh, 4); ctx.fill();
    ctx.shadowBlur = 0;

    ctx.fillStyle = '#fff';
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`HP  ${Math.ceil(player.hp)} / ${player.maxHp}`, bx + 7, by + 14);

    // --- Score ---
    ctx.shadowColor = '#ffee88';
    ctx.shadowBlur = 6;
    ctx.fillStyle = '#ffe080';
    ctx.font = 'bold 22px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${game.score}`, CANVAS_W - 20, 36);
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,220,120,0.5)';
    ctx.font = '12px monospace';
    ctx.fillText('SCORE', CANVAS_W - 20, 52);

    // --- Level / Wave ---
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath(); ctx.roundRect(CANVAS_W / 2 - 90, 8, 180, 38, 6); ctx.fill();
    ctx.fillStyle = '#aaddff';
    ctx.font = 'bold 16px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`LEVEL ${game.currentLevel}`, CANVAS_W / 2, 26);
    ctx.fillStyle = 'rgba(150,200,255,0.6)';
    ctx.font = '12px monospace';
    ctx.fillText(`WAVE ${waveManager.currentWave} / ${waveManager.totalWaves}`, CANVAS_W / 2, 40);

    // --- Crosshair ---
    this.drawCrosshair(ctx, input.mouse.x, input.mouse.y);
  }

  drawCrosshair(ctx, x, y) {
    const r = 12, gap = 5;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 1.5;
    ctx.shadowColor = '#fff';
    ctx.shadowBlur = 3;
    ctx.beginPath();
    ctx.moveTo(x - r, y); ctx.lineTo(x - gap, y);
    ctx.moveTo(x + gap, y); ctx.lineTo(x + r, y);
    ctx.moveTo(x, y - r); ctx.lineTo(x, y - gap);
    ctx.moveTo(x, y + gap); ctx.lineTo(x, y + r);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(x, y, 1.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fill();
  }
}

// ============================================================
//  MENU SCREEN
// ============================================================
class MenuScreen {
  constructor() {
    this.titlePulse = 0;
    this.previewAngle = 0;
    this.bgStars = Array.from({ length: 60 }, () => ({
      x: Math.random() * CANVAS_W,
      y: Math.random() * CANVAS_H,
      vx: (Math.random() - 0.5) * 15,
      vy: (Math.random() - 0.5) * 15,
      r: 0.8 + Math.random() * 2.5,
      alpha: 0.08 + Math.random() * 0.35,
    }));
  }

  update(dt) {
    this.titlePulse += dt * 1.8;
    this.previewAngle += dt * 0.9;
    for (const s of this.bgStars) {
      s.x = ((s.x + s.vx * dt) + CANVAS_W) % CANVAS_W;
      s.y = ((s.y + s.vy * dt) + CANVAS_H) % CANVAS_H;
    }
  }

  draw(ctx) {
    // Background
    const grad = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
    grad.addColorStop(0, '#06061a');
    grad.addColorStop(1, '#0d0d28');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Stars
    for (const s of this.bgStars) {
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(120,160,255,${s.alpha})`;
      ctx.fill();
    }

    // Title
    const sc = 1 + Math.sin(this.titlePulse) * 0.018;
    ctx.save();
    ctx.translate(CANVAS_W / 2, CANVAS_H * 0.22);
    ctx.scale(sc, sc);
    ctx.shadowColor = '#4488ff';
    ctx.shadowBlur = 35;
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 62px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('APEX ASSAULT', 0, 0);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#6699cc';
    ctx.font = '16px monospace';
    ctx.fillText('TOP-DOWN SHOOTER', 0, 34);
    ctx.restore();

    // Player preview
    this.drawPlayerPreview(ctx, CANVAS_W / 2, CANVAS_H * 0.48);

    // Enemy previews
    this.drawEnemyPreviews(ctx, CANVAS_W / 2, CANVAS_H * 0.48);

    // Start button
    const by = CANVAS_H * 0.72;
    const hover = this.hoveringStart();
    ctx.shadowColor = hover ? '#88bbff' : '#4488ff';
    ctx.shadowBlur = hover ? 25 : 12;
    ctx.fillStyle = hover ? '#3366ee' : '#1a44cc';
    ctx.beginPath();
    ctx.roundRect(CANVAS_W / 2 - 110, by - 28, 220, 56, 10);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('START GAME', CANVAS_W / 2, by + 9);

    // Controls
    ctx.fillStyle = 'rgba(180,210,255,0.45)';
    ctx.font = '13px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ARROWS / WASD: Move   MOUSE: Aim   CLICK: Fire', CANVAS_W / 2, CANVAS_H - 22);
  }

  drawPlayerPreview(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);
    const t = performance.now() / 1000;

    // Shadow
    ctx.beginPath(); ctx.ellipse(0, 20, 16, 6, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fill();

    // Legs bob
    const wc = t * 6;
    const spread = 8;
    ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.strokeStyle = '#1e2d3d';
    ctx.beginPath(); ctx.moveTo(-spread, 8); ctx.lineTo(-spread, 12 + Math.sin(wc) * 4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo( spread, 8); ctx.lineTo( spread, 12 + Math.sin(wc + Math.PI) * 4); ctx.stroke();
    ctx.fillStyle = '#141e28';
    ctx.beginPath(); ctx.arc(-spread, 12 + Math.sin(wc) * 4, 4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc( spread, 12 + Math.sin(wc + Math.PI) * 4, 4, 0, Math.PI * 2); ctx.fill();

    // Body
    ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fillStyle = '#3a78c9'; ctx.fill();
    ctx.strokeStyle = '#1e4a8a'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 1, 8, 0, Math.PI * 2);
    ctx.fillStyle = '#2a5caa'; ctx.fill();

    // Head
    ctx.beginPath(); ctx.arc(0, -3, 9, 0, Math.PI * 2);
    ctx.fillStyle = '#f0c090'; ctx.fill();

    // Helmet
    ctx.beginPath();
    ctx.arc(0, -5, 10, -Math.PI * 0.9, 0.1, false);
    ctx.lineTo(0, -5); ctx.closePath();
    ctx.fillStyle = '#1e2d3d'; ctx.fill();
    ctx.fillStyle = 'rgba(100,200,255,0.6)';
    ctx.beginPath(); ctx.ellipse(2, -5, 6, 2, 0, 0, Math.PI * 2); ctx.fill();

    // Gun arm rotating
    ctx.rotate(this.previewAngle);
    ctx.strokeStyle = '#f0c090'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(17, 0); ctx.stroke();
    ctx.fillStyle = '#2a2a2a';
    ctx.beginPath(); ctx.roundRect(10, -5, 18, 10, 2); ctx.fill();
    ctx.strokeStyle = '#444'; ctx.lineWidth = 5; ctx.lineCap = 'square';
    ctx.beginPath(); ctx.moveTo(24, -1.5); ctx.lineTo(34, -1.5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(24,  1.5); ctx.lineTo(34,  1.5); ctx.stroke();

    ctx.restore();
  }

  drawEnemyPreviews(ctx, cx, cy) {
    const t = performance.now() / 1000;
    const orbit = 110;
    const enemies = [
      { angle: t * 0.4,       label: 'RUNNER',  color: '#cc2222', drawFn: this.drawRunnerIcon.bind(this) },
      { angle: t * 0.4 + 2.1, label: 'TANK',    color: '#cc8800', drawFn: this.drawTankIcon.bind(this) },
      { angle: t * 0.4 + 4.2, label: 'SPITTER', color: '#aa44dd', drawFn: this.drawSpitterIcon.bind(this) },
    ];
    for (const e of enemies) {
      const ex = cx + Math.cos(e.angle) * orbit;
      const ey = cy + Math.sin(e.angle) * orbit;
      e.drawFn(ctx, ex, ey, t);
      ctx.fillStyle = e.color;
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(e.label, ex, ey + 28);
    }
  }

  drawRunnerIcon(ctx, x, y, t) {
    ctx.save(); ctx.translate(x, y);
    ctx.rotate(t * 2);
    ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-10, -10); ctx.lineTo(-10, 10); ctx.closePath();
    ctx.fillStyle = '#cc2222'; ctx.fill();
    ctx.fillStyle = '#ffee00';
    ctx.beginPath(); ctx.arc(5, -4, 3, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(5,  4, 3, 0, Math.PI*2); ctx.fill();
    ctx.restore();
  }

  drawTankIcon(ctx, x, y) {
    ctx.save(); ctx.translate(x, y);
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i/6)*Math.PI*2 - Math.PI/6;
      i===0 ? ctx.moveTo(Math.cos(a)*18, Math.sin(a)*18) : ctx.lineTo(Math.cos(a)*18, Math.sin(a)*18);
    }
    ctx.closePath();
    ctx.fillStyle = '#8a6030'; ctx.fill();
    ctx.fillStyle = '#cc0000';
    ctx.beginPath(); ctx.roundRect(2, -4, 16, 8, 2); ctx.fill();
    ctx.restore();
  }

  drawSpitterIcon(ctx, x, y, t) {
    ctx.save(); ctx.translate(x, y);
    const r = 14 + Math.sin(t * 3) * 2;
    for (let i = 0; i < 4; i++) {
      const ba = (i/4)*Math.PI*2 + t;
      ctx.strokeStyle = 'rgba(130,40,200,0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ba)*r, Math.sin(ba)*r);
      ctx.lineTo(Math.cos(ba+Math.sin(t)*0.4)*(r+10), Math.sin(ba+Math.sin(t)*0.4)*(r+10));
      ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI*2);
    ctx.fillStyle = '#aa44dd'; ctx.fill();
    ctx.fillStyle = '#ffee00';
    ctx.beginPath(); ctx.arc(2, -1, 5, 0, Math.PI*2); ctx.fill();
    ctx.restore();
  }

  hoveringStart() {
    const by = CANVAS_H * 0.72;
    return (
      input.mouse.x > CANVAS_W / 2 - 110 && input.mouse.x < CANVAS_W / 2 + 110 &&
      input.mouse.y > by - 28 && input.mouse.y < by + 28
    );
  }

  handleClick() {
    if (this.hoveringStart()) game.startGame();
  }
}

// ============================================================
//  GAME
// ============================================================
class Game {
  constructor() {
    this.canvas = document.getElementById('gameCanvas');
    this.canvas.width  = CANVAS_W;
    this.canvas.height = CANVAS_H;
    this.ctx = this.canvas.getContext('2d');
    this.lastTime = performance.now();
    this.state = 'MENU';
    this.score = 0;
    this.currentLevel = 1;
    this.transitionTimer = 0;
    this.gameOverTimer = 0;
  }

  init() {
    // Init singletons
    input          = new InputManager(this.canvas);
    camera         = new Camera();
    entityManager  = new EntityManager();
    particleSystem = new ParticleSystem();
    waveManager    = new WaveManager();
    hud            = new HUD();
    menu           = new MenuScreen();

    this.canvas.addEventListener('click', () => {
      if (this.state === 'MENU') menu.handleClick();
      if (this.state === 'GAME_OVER') this.returnToMenu();
    });

    this.loop();
  }

  loop() {
    const now = performance.now();
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;
    this.update(dt);
    this.render();
    input.flush();
    requestAnimationFrame(() => this.loop());
  }

  update(dt) {
    switch (this.state) {
      case 'MENU':
        menu.update(dt);
        break;
      case 'PLAYING':
        entityManager.update(dt);
        waveManager.update(dt);
        break;
      case 'LEVEL_TRANSITION':
        this.transitionTimer -= dt;
        // Keep particles/effects animating
        entityManager.particles = entityManager.particles.filter(p => { p.update(dt); return !p.dead; });
        entityManager.shockwaves = entityManager.shockwaves.filter(s => { s.update(dt); return !s.dead; });
        camera.follow(entityManager.player, dt);
        if (this.transitionTimer <= 0) this.beginNextLevel();
        break;
      case 'GAME_OVER':
        this.gameOverTimer -= dt;
        entityManager.particles = entityManager.particles.filter(p => { p.update(dt); return !p.dead; });
        entityManager.shockwaves = entityManager.shockwaves.filter(s => { s.update(dt); return !s.dead; });
        break;
    }
  }

  render() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    switch (this.state) {
      case 'MENU':
        menu.draw(ctx);
        break;
      case 'PLAYING':
        entityManager.draw(ctx);
        hud.draw(ctx);
        break;
      case 'LEVEL_TRANSITION':
        entityManager.draw(ctx);
        hud.draw(ctx);
        this.renderTransition(ctx);
        break;
      case 'GAME_OVER':
        entityManager.draw(ctx);
        hud.draw(ctx);
        this.renderGameOver(ctx);
        break;
    }
  }

  renderTransition(ctx) {
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    ctx.shadowColor = '#44ff88';
    ctx.shadowBlur = 30;
    ctx.fillStyle = '#88ffaa';
    ctx.font = 'bold 52px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`LEVEL ${this.currentLevel - 1} COMPLETE`, CANVAS_W / 2, CANVAS_H * 0.4);
    ctx.shadowBlur = 0;

    ctx.fillStyle = '#aaddff';
    ctx.font = '24px monospace';
    ctx.fillText(`Next level in ${Math.ceil(this.transitionTimer)}...`, CANVAS_W / 2, CANVAS_H * 0.55);

    ctx.fillStyle = '#ffe080';
    ctx.font = '20px monospace';
    ctx.fillText(`Score: ${this.score}`, CANVAS_W / 2, CANVAS_H * 0.64);
  }

  renderGameOver(ctx) {
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    ctx.shadowColor = '#ff3333';
    ctx.shadowBlur = 40;
    ctx.fillStyle = '#ff4444';
    ctx.font = 'bold 64px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('GAME OVER', CANVAS_W / 2, CANVAS_H * 0.38);
    ctx.shadowBlur = 0;

    ctx.fillStyle = '#ffe080';
    ctx.font = '30px monospace';
    ctx.fillText(`SCORE: ${this.score}`, CANVAS_W / 2, CANVAS_H * 0.52);

    ctx.fillStyle = '#aaddff';
    ctx.font = '20px monospace';
    ctx.fillText(`Reached Level ${this.currentLevel}`, CANVAS_W / 2, CANVAS_H * 0.62);

    const pulse = Math.sin(performance.now() / 400) * 0.15 + 0.85;
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#cccccc';
    ctx.font = '18px monospace';
    ctx.fillText('Click to return to menu', CANVAS_W / 2, CANVAS_H * 0.74);
    ctx.globalAlpha = 1;
  }

  startGame() {
    this.score = 0;
    this.currentLevel = 1;
    this.state = 'PLAYING';
    entityManager.reset();
    waveManager.startLevel(1);
  }

  addScore(amount) {
    this.score += amount;
  }

  onLevelComplete() {
    this.currentLevel++;
    this.transitionTimer = 3.5;
    this.state = 'LEVEL_TRANSITION';
    // Restore some HP
    const player = entityManager.player;
    player.hp = Math.min(player.maxHp, player.hp + 30);
  }

  beginNextLevel() {
    this.state = 'PLAYING';
    entityManager.enemies = [];
    entityManager.bullets = [];
    waveManager.startLevel(this.currentLevel);
  }

  onGameOver() {
    this.state = 'GAME_OVER';
    this.gameOverTimer = 0.5; // brief delay before click-to-return activates
    // Big explosion at player position
    particleSystem.explosion(entityManager.player.x, entityManager.player.y, '#ff4444', 40);
    particleSystem.explosion(entityManager.player.x, entityManager.player.y, '#ffcc44', 30);
    entityManager.player.dead = true;
  }

  returnToMenu() {
    if (this.gameOverTimer > 0) return;
    this.state = 'MENU';
    entityManager.enemies = [];
    entityManager.bullets = [];
    entityManager.particles = [];
    entityManager.shockwaves = [];
  }
}

// ============================================================
//  BOOT
// ============================================================
window.addEventListener('load', () => {
  game = new Game();
  game.init();
});
