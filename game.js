const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlayTitle");
const overlayBody = document.getElementById("overlayBody");
const startButton = document.getElementById("startButton");
const crosshair = document.getElementById("crosshair");

const healthValue = document.getElementById("healthValue");
const ammoValue = document.getElementById("ammoValue");
const weaponValue = document.getElementById("weaponValue");
const keysValue = document.getElementById("keysValue");
const treasureValue = document.getElementById("treasureValue");
const levelValue = document.getElementById("levelValue");
const enemyValue = document.getElementById("enemyValue");
const scoreValue = document.getElementById("scoreValue");
const bestScoreValue = document.getElementById("bestScoreValue");
const sensitivityInput = document.getElementById("sensitivityInput");
const fovInput = document.getElementById("fovInput");
const volumeInput = document.getElementById("volumeInput");

const BASE_FOV = Math.PI / 3;
const NUM_RAYS = 320;
const MAX_DEPTH = 24;
const STEP_DEPTH = 0.02;
const RAY_WIDTH = canvas.width / NUM_RAYS;
const GRAVITY = 17;

// 1=stone wall, 2=low broken ruins wall, D=locked gate, S=start, K=key
const LEVELS = [
  [
    "111111111111111111",
    "1S0000100000000001",
    "101110101111011101",
    "100010100201000001",
    "111010111101011101",
    "1000101000010000K1",
    "101110101101011101",
    "100000001001002001",
    "101111101101110101",
    "1000001000000D0001",
    "111101111111011101",
    "100000000000000001",
    "111111111111111111",
  ],
  [
    "111111111111111111",
    "1S0000000100000001",
    "101111110010111101",
    "100000010000100001",
    "101110010220101101",
    "1000100000001000K1",
    "101011111110111101",
    "100000000010000001",
    "111011111010111101",
    "1000100000000D0001",
    "101110111111011101",
    "100000000000000001",
    "111111111111111111",
  ],
  [
    "111111111111111111",
    "1S0000100000000001",
    "101110101111011101",
    "100010100001000001",
    "111010111101011101",
    "1000101000010000K1",
    "101110101101011101",
    "100000001001002001",
    "101111101101110101",
    "1000001000200D0001",
    "111101111111011101",
    "100000000000000001",
    "111111111111111111",
  ],
];

const world = {
  width: LEVELS[0][0].length,
  height: LEVELS[0].length,
  grid: [],
  init(layout) {
    this.width = layout[0].length;
    this.height = layout.length;
    this.grid = layout.map((row) => row.split(""));
  },
  inBounds(x, y) {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  },
  tileAt(x, y) {
    if (!this.inBounds(Math.floor(x), Math.floor(y))) return "1";
    return this.grid[Math.floor(y)][Math.floor(x)];
  },
  isSolid(x, y) {
    const t = this.tileAt(x, y);
    return t === "1" || t === "2" || t === "D";
  },
  setTile(x, y, value) {
    if (!this.inBounds(x, y)) return;
    this.grid[y][x] = value;
  },
};

const WEAPONS = {
  pistol: { name: "Pistol", ammoType: "light", damage: [20, 30], spread: 0.02, cooldown: 0.2, pellets: 1, range: 14, recoil: 6 },
  shotgun: { name: "Shotgun", ammoType: "shell", damage: [9, 13], spread: 0.18, cooldown: 0.7, pellets: 8, range: 9, recoil: 12 },
  plasma: { name: "Plasma", ammoType: "cell", damage: [26, 38], spread: 0.04, cooldown: 0.1, pellets: 1, range: 16, recoil: 4 },
};

const player = {
  x: 1.5,
  y: 1.5,
  angle: 0,
  moveSpeed: 3.3,
  sprintSpeed: 5,
  health: 100,
  z: 0,
  vz: 0,
  jumpStrength: 7.5,
  keys: 0,
  weaponOrder: ["pistol", "shotgun", "plasma"],
  unlockedWeapons: new Set(["pistol"]),
  currentWeapon: "pistol",
  ammo: { light: 90, shell: 16, cell: 25 },
  shootCooldown: 0,
  bob: 0,
  landingDip: 0,
};

const controls = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  sprint: false,
  jump: false,
  use: false,
};

let gameRunning = false;
let lastTs = 0;
let score = 0;
let kills = 0;
let messageTick = 0;
let infoMessage = "";
let muzzleAlpha = 0;
let damageFlash = 0;
let screenShake = 0;
let recoilKick = 0;
let enemyAttackCooldown = 0;
let spawnTimer = 10;
let treasureCollected = 0;
let treasureTotal = 0;
let currentLevel = 0;
let bestScore = Number(localStorage.getItem("jth_best_score") || 0);
let mouseSensitivity = Number(localStorage.getItem("jth_mouse_sens") || 1);
let userFov = Number(localStorage.getItem("jth_user_fov") || BASE_FOV);
let sfxVolume = Number(localStorage.getItem("jth_sfx_volume") || 0.7);
let cameraTilt = 0;
let sprintFovBoost = 0;
let weaponSwitchTimer = 0;
let weaponSwitchTo = "pistol";
let crosshairSpread = 0;
let hitMarker = 0;
let damageDir = 0;
let footstepTimer = 0;
let breathTimer = 0;
let pendingWeaponSwap = false;

const enemies = [];
const projectiles = [];
const pickups = [];
const decor = [];
const ambientParticles = [];
const impactParticles = [];

let spawnPoints = [];
let playerSpawn = { x: 1.5, y: 1.5 };
let exitDoor = { x: -1, y: -1 };

let audioCtx = null;

function ensureAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
}

function playTone(freq, duration, type, volume) {
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.value = volume * sfxVolume;
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
  osc.stop(audioCtx.currentTime + duration);
}

function sfxShoot(weaponId) {
  if (weaponId === "pistol") playTone(280, 0.12, "square", 0.05);
  if (weaponId === "shotgun") playTone(120, 0.22, "sawtooth", 0.07);
  if (weaponId === "plasma") playTone(440, 0.09, "triangle", 0.05);
}
function sfxHit() { playTone(160, 0.08, "square", 0.03); }
function sfxPickup() { playTone(680, 0.08, "triangle", 0.04); }
function sfxDamage() { playTone(95, 0.1, "sawtooth", 0.05); }
function sfxFootstep() { playTone(90 + Math.random() * 30, 0.04, "triangle", 0.018); }
function sfxBreath() { playTone(62, 0.08, "sine", 0.018); }

function setMessage(text, seconds = 1.2) {
  infoMessage = text;
  messageTick = seconds;
}

function randomInRange(min, max) {
  return min + Math.random() * (max - min);
}

function clearEntities() {
  enemies.length = 0;
  pickups.length = 0;
  projectiles.length = 0;
  decor.length = 0;
  ambientParticles.length = 0;
  impactParticles.length = 0;
}

function parseLevelMarkers() {
  spawnPoints = [];
  for (let y = 0; y < world.height; y += 1) {
    for (let x = 0; x < world.width; x += 1) {
      const tile = world.grid[y][x];
      if (tile === "S") {
        playerSpawn = { x: x + 0.5, y: y + 0.5 };
        world.setTile(x, y, "0");
      } else if (tile === "D") {
        exitDoor = { x, y };
      } else if (tile === "K") {
        pickups.push({ x: x + 0.5, y: y + 0.5, type: "key", value: 1, alive: true });
        world.setTile(x, y, "0");
      }
      if (tile === "0") spawnPoints.push([x + 0.5, y + 0.5]);
    }
  }
}

function spawnEnvironmentDecor() {
  for (let y = 1; y < world.height - 1; y += 1) {
    for (let x = 1; x < world.width - 1; x += 1) {
      if (world.grid[y][x] !== "0") continue;
      const nearWall =
        world.isSolid(x + 0.95, y + 0.5) ||
        world.isSolid(x + 0.05, y + 0.5) ||
        world.isSolid(x + 0.5, y + 0.95) ||
        world.isSolid(x + 0.5, y + 0.05);
      if (!nearWall) continue;

      const r = Math.random();
      if (r < 0.08) decor.push({ x: x + randomInRange(0.2, 0.8), y: y + randomInRange(0.2, 0.8), type: "vine", alive: true });
      else if (r < 0.14) decor.push({ x: x + randomInRange(0.2, 0.8), y: y + randomInRange(0.2, 0.8), type: "bush", alive: true });
      else if (r < 0.18) decor.push({ x: x + randomInRange(0.2, 0.8), y: y + randomInRange(0.2, 0.8), type: "root", alive: true });
      else if (r < 0.24) decor.push({ x: x + randomInRange(0.2, 0.8), y: y + randomInRange(0.2, 0.8), type: "tree", alive: true });
    }
  }
}

function spawnAmbientParticles() {
  for (let i = 0; i < 45; i += 1) {
    ambientParticles.push({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      vx: randomInRange(-6, 6),
      vy: randomInRange(-5, 5),
      r: randomInRange(0.8, 2.2),
      alpha: randomInRange(0.08, 0.22),
      color: Math.random() < 0.5 ? "190,220,170" : "150,190,170",
    });
  }
}

function createEnemy(type, x, y) {
  const base = {
    x,
    y,
    alive: true,
    patrolAngle: Math.random() * Math.PI * 2,
    shootCooldown: 1 + Math.random(),
    burstShots: 0,
    strafeDir: Math.random() < 0.5 ? -1 : 1,
    strafeTime: randomInRange(0.4, 1),
    alerted: false,
    anim: Math.random() * Math.PI * 2,
    hitFlash: 0,
  };
  if (type === "melee") return { ...base, type, color: "#8ed14a", health: 92, speed: 1.5, attackRange: 4.8, damage: 8, weapon: "pistol", aimSpread: 0.12 };
  if (type === "ranged") return { ...base, type, color: "#8a72ff", health: 75, speed: 1.2, attackRange: 6.8, damage: 7, weapon: "energy", aimSpread: 0.08 };
  return { ...base, type: "runner", color: "#d39f44", health: 62, speed: 2.45, attackRange: 2.6, damage: 10, weapon: "shotgun", aimSpread: 0.16 };
}

function spawnInitialEnemies() {
  const points = [
    [8.5, 2.5, "melee"],
    [15.5, 3.5, "runner"],
    [10.5, 8.5, "ranged"],
    [4.5, 9.5, "melee"],
    [13.5, 10.5, "ranged"],
  ];
  if (currentLevel >= 1) points.push([6.5, 8.5, "runner"]);
  if (currentLevel >= 2) points.push([9.5, 5.5, "ranged"], [3.5, 3.5, "melee"]);
  for (const [x, y, type] of points) enemies.push(createEnemy(type, x, y));
}

function spawnPickups() {
  pickups.push(
    { x: 5.5, y: 3.5, type: "ammo-light", value: 40, alive: true },
    { x: 2.5, y: 6.5, type: "health", value: 30, alive: true },
    { x: 11.5, y: 5.5, type: "weapon-shotgun", value: 1, alive: true },
    { x: 8.5, y: 10.5, type: "ammo-shell", value: 10, alive: true },
    { x: 14.5, y: 7.5, type: "weapon-plasma", value: 1, alive: true },
    { x: 15.5, y: 9.5, type: "ammo-cell", value: 30, alive: true },
    { x: 6.5, y: 2.5, type: "treasure", value: 1, alive: true },
    { x: 12.5, y: 6.5, type: "treasure", value: 1, alive: true },
    { x: 3.5, y: 10.5, type: "treasure", value: 1, alive: true }
  );
  if (currentLevel >= 1) {
    pickups.push({ x: 9.5, y: 3.5, type: "treasure", value: 1, alive: true });
  }
  if (currentLevel >= 2) {
    pickups.push({ x: 14.5, y: 2.5, type: "treasure", value: 1, alive: true });
  }
}

function resetGame(fullReset = true) {
  world.init(LEVELS[currentLevel]);
  clearEntities();
  parseLevelMarkers();
  spawnInitialEnemies();
  spawnPickups();
  spawnEnvironmentDecor();
  spawnAmbientParticles();

  player.x = playerSpawn.x;
  player.y = playerSpawn.y;
  player.angle = 0;
  if (fullReset) {
    player.health = 100;
    score = 0;
    kills = 0;
    player.currentWeapon = "pistol";
    player.unlockedWeapons = new Set(["pistol"]);
    player.ammo.light = 90;
    player.ammo.shell = 12;
    player.ammo.cell = 10;
  } else {
    player.health = Math.min(100, player.health + 30);
  }
  player.z = 0;
  player.vz = 0;
  player.keys = 0;
  player.shootCooldown = 0;
  player.bob = 0;

  spawnTimer = 12;
  enemyAttackCooldown = 0;
  muzzleAlpha = 0;
  damageFlash = 0;
  screenShake = 0;
  recoilKick = 0;
  cameraTilt = 0;
  sprintFovBoost = 0;
  weaponSwitchTimer = 0;
  crosshairSpread = 0;
  hitMarker = 0;
  footstepTimer = 0;
  breathTimer = 0.8;
  pendingWeaponSwap = false;
  treasureCollected = 0;
  treasureTotal = pickups.filter((p) => p.type === "treasure").length;
  setMessage(`Level ${currentLevel + 1}: collect treasure and escape.`, 3);
  updateHud();
}

function updateHud() {
  const weapon = WEAPONS[player.currentWeapon];
  const ammo = player.ammo[weapon.ammoType];
  levelValue.textContent = `${currentLevel + 1}/${LEVELS.length}`;
  healthValue.textContent = Math.max(0, Math.round(player.health));
  ammoValue.textContent = Math.round(ammo);
  weaponValue.textContent = weapon.name;
  keysValue.textContent = player.keys;
  treasureValue.textContent = `${treasureCollected}/${treasureTotal}`;
  enemyValue.textContent = enemies.filter((e) => e.alive).length;
  scoreValue.textContent = `${score} (${kills} kills)`;
  bestScoreValue.textContent = bestScore;
}

function showOverlay(title, body, buttonText) {
  overlayTitle.textContent = title;
  overlayBody.textContent = body;
  startButton.textContent = buttonText;
  overlay.classList.remove("hidden");
}
function hideOverlay() { overlay.classList.add("hidden"); }

function canMoveTo(x, y) {
  const margin = 0.16;
  return (
    !world.isSolid(x - margin, y - margin) &&
    !world.isSolid(x + margin, y - margin) &&
    !world.isSolid(x - margin, y + margin) &&
    !world.isSolid(x + margin, y + margin)
  );
}

function raycast(rayAngle) {
  const cosA = Math.cos(rayAngle);
  const sinA = Math.sin(rayAngle);
  let depth = 0;
  let hitX = player.x;
  let hitY = player.y;
  let tile = "0";
  while (depth < MAX_DEPTH) {
    depth += STEP_DEPTH;
    hitX = player.x + cosA * depth;
    hitY = player.y + sinA * depth;
    tile = world.tileAt(hitX, hitY);
    if (tile === "1" || tile === "2" || tile === "D") break;
  }
  const corrected = Math.max(depth * Math.cos(rayAngle - player.angle), 0.0001);
  return { depth: corrected, hitX, hitY, tile };
}

function castRays() {
  const activeFov = userFov + sprintFovBoost;
  const halfActiveFov = activeFov / 2;
  const projPlane = (canvas.width / 2) / Math.tan(halfActiveFov);
  const rays = [];
  for (let i = 0; i < NUM_RAYS; i += 1) {
    const a = player.angle - halfActiveFov + (i / NUM_RAYS) * activeFov;
    const hit = raycast(a);
    const wallHeightScale = hit.tile === "2" ? 0.62 : 1;
    const wallHeight = (wallHeightScale / hit.depth) * projPlane;
    rays.push({ ...hit, wallHeight, projPlane });
  }
  return rays;
}

function textureNoise(x, y, seed = 0) {
  const v = Math.sin((x * 12.9898 + y * 78.233 + seed * 37.71)) * 43758.5453;
  return v - Math.floor(v);
}

function wallTexColor(tile, u, v, shade) {
  const crack = textureNoise(u * 9, v * 18, 1);
  const moss = textureNoise(u * 5, v * 7, 2);
  const blotch = textureNoise(u * 13, v * 11, 3);
  let base = tile === "D" ? [136, 108, 46] : [96, 96, 90];
  if (tile === "2") base = [86, 82, 72];
  const mossBoost = tile === "D" ? 0.12 : 0.42;
  const r = Math.floor(base[0] * shade * (0.85 + crack * 0.35));
  const g = Math.floor((base[1] + moss * 88 * mossBoost) * shade * (0.82 + blotch * 0.4));
  const b = Math.floor(base[2] * shade * (0.82 + crack * 0.25));
  return `rgb(${r},${g},${b})`;
}

function drawWorld(rays, time) {
  const horizonShift = player.z * 70 + Math.sin(player.bob) * 2;
  const horizon = canvas.height / 2 + horizonShift;
  const flicker = 0.94 + Math.sin(time * 1.2) * 0.06;

  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, "#173b37");
  sky.addColorStop(1, "#112520");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, canvas.width, horizon);

  const floor = ctx.createLinearGradient(0, horizon, 0, canvas.height);
  floor.addColorStop(0, "#2b261f");
  floor.addColorStop(1, "#0b0907");
  ctx.fillStyle = floor;
  ctx.fillRect(0, horizon, canvas.width, canvas.height - horizon);

  // Ground detail: leaves and dirt noise
  for (let i = 0; i < 150; i += 1) {
    const y = randomInRange(horizon + 5, canvas.height);
    const x = randomInRange(0, canvas.width);
    const a = randomInRange(0.03, 0.08);
    ctx.fillStyle = Math.random() < 0.5 ? `rgba(55,90,48,${a})` : `rgba(90,75,48,${a})`;
    ctx.fillRect(x, y, randomInRange(1, 3), randomInRange(1, 3));
  }

  for (let i = 0; i < rays.length; i += 1) {
    const { depth, hitX, hitY, wallHeight, tile } = rays[i];
    const shade = Math.max(0.14, 1 - depth / MAX_DEPTH) * flicker;
    const x = i * RAY_WIDTH;
    const y = horizon - wallHeight / 2;

    // Vertical textured bands (custom procedural assets, DOOM-like style).
    const bands = Math.max(6, Math.floor(wallHeight / 6));
    const bandH = wallHeight / bands;
    for (let b = 0; b < bands; b += 1) {
      const uv = b / bands;
      const u = Math.abs((hitX * 0.7 + hitY * 0.7) % 1);
      ctx.fillStyle = wallTexColor(tile, u, uv, shade);
      ctx.fillRect(x, y + b * bandH, RAY_WIDTH + 1, bandH + 1);
    }

    // Fake depth ledges and trims
    ctx.fillStyle = "rgba(22, 26, 19, 0.28)";
    ctx.fillRect(x, y + wallHeight * 0.15, RAY_WIDTH + 1, Math.max(1, wallHeight * 0.02));
    ctx.fillRect(x, y + wallHeight * 0.78, RAY_WIDTH + 1, Math.max(1, wallHeight * 0.03));
    if ((i + Math.floor(hitX * 5)) % 13 === 0) {
      ctx.fillStyle = "rgba(15, 18, 14, 0.35)";
      ctx.fillRect(x, y + wallHeight * 0.22, RAY_WIDTH + 1, wallHeight * 0.18);
    }

    // Depth haze per column
    const haze = Math.min(0.6, depth / MAX_DEPTH);
    ctx.fillStyle = `rgba(70, 106, 86, ${haze * 0.35})`;
    ctx.fillRect(x, y, RAY_WIDTH + 1, wallHeight);
  }
}

function visibleDepthAtScreenX(x, rays) {
  const idx = Math.min(NUM_RAYS - 1, Math.max(0, Math.floor((x / canvas.width) * NUM_RAYS)));
  return rays[idx].depth;
}

function drawSpriteEntity(entity, style, sizeScale, rays, wave = 0) {
  const activeFov = userFov + sprintFovBoost;
  const halfActiveFov = activeFov / 2;
  const dx = entity.x - player.x;
  const dy = entity.y - player.y;
  const dist = Math.hypot(dx, dy);
  let angle = Math.atan2(dy, dx) - player.angle;
  angle = Math.atan2(Math.sin(angle), Math.cos(angle));
  if (Math.abs(angle) > halfActiveFov + 0.25) return;

  const projPlane = (canvas.width / 2) / Math.tan(halfActiveFov);
  const screenX = (angle / activeFov + 0.5) * canvas.width;
  const size = Math.min(canvas.height, (sizeScale / Math.max(dist, 0.25)) * projPlane);
  const y = canvas.height / 2 - size / 2 + player.z * 70 + wave;
  const x = screenX - size / 2;
  if (dist > visibleDepthAtScreenX(screenX, rays) + 0.1) return;

  ctx.fillStyle = style;
  ctx.fillRect(x, y, size, size);
  return { x, y, size, dist };
}

function drawDecor(rays, time) {
  for (const d of decor) {
    const sway = d.type === "vine" ? Math.sin(time * 2 + d.x * 5) * 3 : 0;
    if (d.type === "vine") {
      const s = drawSpriteEntity(d, "#457542", 0.62, rays, sway);
      if (s) {
        ctx.fillStyle = "rgba(24, 56, 25, 0.85)";
        ctx.fillRect(s.x + s.size * 0.45, s.y - s.size * 0.4, s.size * 0.1, s.size * 1.2);
      }
    } else if (d.type === "bush") {
      drawSpriteEntity(d, "#507437", 0.52, rays, 0);
    } else if (d.type === "tree") {
      const s = drawSpriteEntity(d, "#2f4f2d", 0.9, rays, 0);
      if (s) {
        ctx.fillStyle = "#5f3f24";
        ctx.fillRect(s.x + s.size * 0.4, s.y + s.size * 0.2, s.size * 0.2, s.size * 0.8);
        ctx.fillStyle = "rgba(55, 96, 44, 0.88)";
        ctx.fillRect(s.x + s.size * 0.08, s.y + s.size * 0.05, s.size * 0.84, s.size * 0.4);
      }
    } else {
      drawSpriteEntity(d, "#66533d", 0.55, rays, 0);
    }
  }
}

function drawEnemies(rays, time) {
  const living = enemies.filter((e) => e.alive);
  living.sort((a, b) => ((b.x - player.x) ** 2 + (b.y - player.y) ** 2) - ((a.x - player.x) ** 2 + (a.y - player.y) ** 2));

  for (const enemy of living) {
    enemy.anim += 0.12;
    const wave = Math.sin(enemy.anim + time * 4) * 5;
    const color = enemy.hitFlash > 0 ? "#ff7a7a" : enemy.color;
    const s = drawSpriteEntity(enemy, color, 0.95, rays, wave);
    if (!s) continue;

    // Custom villain sprite details (helmet, torso, weapon pose).
    ctx.fillStyle = "#1b1d1e";
    ctx.fillRect(s.x + s.size * 0.24, s.y + s.size * 0.08, s.size * 0.52, s.size * 0.18);
    ctx.fillStyle = enemy.type === "ranged" ? "#7156e6" : enemy.type === "runner" ? "#bb6d2d" : "#628e39";
    ctx.fillRect(s.x + s.size * 0.2, s.y + s.size * 0.3, s.size * 0.6, s.size * 0.4);
    const armSwing = Math.sin(enemy.anim * 2.5) * 0.07;
    ctx.fillStyle = "#2b2f38";
    ctx.fillRect(s.x + s.size * (0.12 + armSwing), s.y + s.size * 0.4, s.size * 0.2, s.size * 0.14);
    ctx.fillRect(s.x + s.size * (0.68 - armSwing), s.y + s.size * 0.4, s.size * 0.2, s.size * 0.14);
    ctx.fillStyle = enemy.type === "ranged" ? "rgba(156,120,255,0.9)" : "rgba(152,255,120,0.86)";
    ctx.fillRect(s.x + s.size * 0.28, s.y + s.size * 0.15, s.size * 0.14, s.size * 0.12);
    ctx.fillRect(s.x + s.size * 0.58, s.y + s.size * 0.15, s.size * 0.14, s.size * 0.12);
  }
}

function drawRetroPostFx(time) {
  const pulse = 0.02 + (Math.sin(time * 3.2) + 1) * 0.01;
  for (let y = 0; y < canvas.height; y += 3) {
    ctx.fillStyle = `rgba(0,0,0,${pulse})`;
    ctx.fillRect(0, y, canvas.width, 1);
  }
  ctx.fillStyle = "rgba(36, 110, 70, 0.04)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function drawPickups(rays) {
  for (const item of pickups) {
    if (!item.alive) continue;
    let color = "#47ff66";
    if (item.type.startsWith("ammo")) color = "#4bc2ff";
    if (item.type === "key") color = "#ffdd39";
    if (item.type.startsWith("weapon")) color = "#ff6cc7";
    if (item.type === "treasure") color = "#ffd052";
    drawSpriteEntity(item, color, 0.52, rays, Math.sin(performance.now() * 0.004 + item.x * 7) * 4);
  }
}

function drawProjectiles(rays) {
  for (const p of projectiles) {
    if (!p.alive) continue;
    drawSpriteEntity(p, p.color || "#ff5e5e", 0.2, rays, 0);
  }
}

function drawImpactParticles(rays) {
  for (const p of impactParticles) {
    if (!p.alive) continue;
    drawSpriteEntity(p, "rgba(255, 196, 120, 0.9)", 0.08, rays, 0);
  }
}

function drawWeapon() {
  const active = WEAPONS[player.currentWeapon];
  const bob = Math.sin(player.bob) * 6 + Math.abs(player.vz) * 3;
  const sway = Math.cos(player.bob * 0.75) * 8;
  const switchOffset = weaponSwitchTimer > 0 ? Math.sin((weaponSwitchTimer / 0.16) * Math.PI) * 26 : 0;
  const baseY = canvas.height - 110 + bob + recoilKick + switchOffset + player.landingDip;
  const baseX = canvas.width / 2 - 80 + sway;

  // Hero hands/gloves in first-person view.
  ctx.fillStyle = "#2c2a2a";
  ctx.fillRect(baseX - 34, baseY + 30, 42, 62);
  ctx.fillRect(baseX + 152, baseY + 30, 42, 62);
  ctx.fillStyle = "#5a8057";
  ctx.fillRect(baseX - 34, baseY + 18, 42, 16);
  ctx.fillRect(baseX + 152, baseY + 18, 42, 16);

  if (active.name === "Pistol") ctx.fillStyle = "#4a5368";
  if (active.name === "Shotgun") ctx.fillStyle = "#6b4f39";
  if (active.name === "Plasma") ctx.fillStyle = "#3f5aa8";
  ctx.fillRect(baseX, baseY, 160, 100);

  ctx.fillStyle = "#1f2234";
  ctx.fillRect(baseX + 42, baseY - 32, 76, 32);
  ctx.fillStyle = "#8ca2e2";
  ctx.fillRect(baseX + 66, baseY - 58, 28, 28);
}

function drawMuzzleFlash() {
  if (muzzleAlpha <= 0.01) return;
  ctx.fillStyle = `rgba(255, 225, 150, ${muzzleAlpha})`;
  ctx.beginPath();
  ctx.arc(canvas.width / 2, canvas.height - 185 + recoilKick * 0.7, 62, 0, Math.PI * 2);
  ctx.fill();
}

function drawAmbientParticles(dt) {
  for (const p of ambientParticles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.x < 0) p.x = canvas.width;
    if (p.x > canvas.width) p.x = 0;
    if (p.y < 0) p.y = canvas.height;
    if (p.y > canvas.height) p.y = 0;
    ctx.fillStyle = `rgba(${p.color}, ${p.alpha})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawMessage() {
  if (messageTick <= 0) return;
  ctx.fillStyle = "rgba(8, 12, 24, 0.58)";
  ctx.fillRect(20, canvas.height - 58, 500, 34);
  ctx.fillStyle = "#d2dcff";
  ctx.font = "16px Segoe UI";
  ctx.fillText(infoMessage, 32, canvas.height - 36);
}

function drawVignette() {
  const gradient = ctx.createRadialGradient(
    canvas.width / 2,
    canvas.height / 2,
    canvas.height * 0.2,
    canvas.width / 2,
    canvas.height / 2,
    canvas.height * 0.75
  );
  gradient.addColorStop(0, "rgba(0, 0, 0, 0)");
  gradient.addColorStop(1, "rgba(0, 0, 0, 0.42)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (damageFlash > 0.01) {
    ctx.fillStyle = `rgba(180, 18, 18, ${damageFlash * 0.35})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  if (player.health < 30) {
    const pulse = (Math.sin(performance.now() * 0.01) + 1) * 0.5;
    ctx.fillStyle = `rgba(120, 12, 12, ${0.08 + pulse * 0.1})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  if (hitMarker > 0.01) {
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const s = 8 + hitMarker * 25;
    ctx.strokeStyle = `rgba(255,255,255,${hitMarker * 1.6})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - s, cy - s);
    ctx.lineTo(cx - s * 0.45, cy - s * 0.45);
    ctx.moveTo(cx + s, cy - s);
    ctx.lineTo(cx + s * 0.45, cy - s * 0.45);
    ctx.moveTo(cx - s, cy + s);
    ctx.lineTo(cx - s * 0.45, cy + s * 0.45);
    ctx.moveTo(cx + s, cy + s);
    ctx.lineTo(cx + s * 0.45, cy + s * 0.45);
    ctx.stroke();
  }

  if (damageFlash > 0.05) {
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(damageDir);
    ctx.fillStyle = `rgba(255, 70, 70, ${damageFlash * 0.42})`;
    ctx.beginPath();
    ctx.moveTo(0, -170);
    ctx.lineTo(-16, -138);
    ctx.lineTo(16, -138);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function switchWeaponBySlot(slot) {
  const weaponId = player.weaponOrder[slot];
  if (!weaponId) return;
  if (!player.unlockedWeapons.has(weaponId)) {
    setMessage("Weapon locked. Find pickup.", 1.2);
    return;
  }
  if (player.currentWeapon === weaponId) return;
  weaponSwitchTo = weaponId;
  weaponSwitchTimer = 0.16;
  pendingWeaponSwap = true;
}

function spawnImpact(x, y) {
  for (let i = 0; i < 4; i += 1) {
    impactParticles.push({
      x,
      y,
      vx: randomInRange(-2.2, 2.2),
      vy: randomInRange(-2.2, 2.2),
      life: randomInRange(0.25, 0.5),
      alive: true,
    });
  }
}

function applyDamageToEnemy(enemy, dmg) {
  enemy.health -= dmg;
  enemy.hitFlash = 0.16;
  hitMarker = 0.12;
  if (enemy.health <= 0 && enemy.alive) {
    enemy.alive = false;
    kills += 1;
    score += 120;
  } else {
    score += 8;
  }
}

function tryShoot() {
  if (!gameRunning || player.shootCooldown > 0) return;
  const weapon = WEAPONS[player.currentWeapon];
  const ammoType = weapon.ammoType;
  if (player.ammo[ammoType] <= 0) {
    setMessage("Out of ammo for " + weapon.name, 0.9);
    return;
  }

  player.ammo[ammoType] -= 1;
  player.shootCooldown = weapon.cooldown;
  muzzleAlpha = 0.78;
  recoilKick = weapon.recoil;
  screenShake = Math.min(5, screenShake + weapon.recoil * 0.25);
  crosshairSpread = Math.min(14, crosshairSpread + 5 + weapon.recoil * 0.35);
  ensureAudio();
  sfxShoot(player.currentWeapon);

  const candidates = enemies.filter((e) => e.alive);
  for (let p = 0; p < weapon.pellets; p += 1) {
    const pelletAngle = player.angle + randomInRange(-weapon.spread, weapon.spread);
    const ray = raycast(pelletAngle);
    let bestEnemy = null;
    let bestDist = Math.min(ray.depth, weapon.range);
    for (const enemy of candidates) {
      const dx = enemy.x - player.x;
      const dy = enemy.y - player.y;
      const dist = Math.hypot(dx, dy);
      if (dist > bestDist) continue;
      const a = Math.atan2(dy, dx);
      const delta = Math.atan2(Math.sin(a - pelletAngle), Math.cos(a - pelletAngle));
      if (Math.abs(delta) < 0.12) {
        bestEnemy = enemy;
        bestDist = dist;
      }
    }
    if (bestEnemy) {
      const dmg = randomInRange(weapon.damage[0], weapon.damage[1]);
      applyDamageToEnemy(bestEnemy, dmg);
      spawnImpact(bestEnemy.x, bestEnemy.y);
      ensureAudio();
      sfxHit();
    } else {
      const ix = player.x + Math.cos(pelletAngle) * bestDist;
      const iy = player.y + Math.sin(pelletAngle) * bestDist;
      spawnImpact(ix, iy);
    }
  }
  updateHud();
}

function handleJump(dt) {
  const wasAirborne = player.z > 0.01;
  if (controls.jump && player.z <= 0.001) player.vz = player.jumpStrength;
  player.vz -= GRAVITY * dt;
  player.z += player.vz * dt;
  if (player.z < 0) {
    player.z = 0;
    player.vz = 0;
    if (wasAirborne) {
      player.landingDip = 8;
      screenShake = Math.min(6, screenShake + 1.4);
    }
  }
}

function handleMovement(dt) {
  let moveX = 0;
  let moveY = 0;
  const speed = (controls.sprint ? player.sprintSpeed : player.moveSpeed) * dt;
  if (controls.forward) { moveX += Math.cos(player.angle) * speed; moveY += Math.sin(player.angle) * speed; }
  if (controls.backward) { moveX -= Math.cos(player.angle) * speed; moveY -= Math.sin(player.angle) * speed; }
  if (controls.left) { moveX += Math.cos(player.angle - Math.PI / 2) * speed; moveY += Math.sin(player.angle - Math.PI / 2) * speed; }
  if (controls.right) { moveX += Math.cos(player.angle + Math.PI / 2) * speed; moveY += Math.sin(player.angle + Math.PI / 2) * speed; }
  const nx = player.x + moveX;
  const ny = player.y + moveY;
  if (canMoveTo(nx, player.y)) player.x = nx;
  if (canMoveTo(player.x, ny)) player.y = ny;

  const moving = controls.forward || controls.backward || controls.left || controls.right;
  if (moving) player.bob += dt * (controls.sprint ? 12 : 8);
  const targetTilt = controls.left ? -0.04 : controls.right ? 0.04 : 0;
  cameraTilt += (targetTilt - cameraTilt) * Math.min(1, dt * 9);

  if (moving && player.z <= 0.01) {
    footstepTimer -= dt;
    if (footstepTimer <= 0) {
      ensureAudio();
      sfxFootstep();
      footstepTimer = controls.sprint ? 0.22 : 0.33;
    }
  } else {
    footstepTimer = 0;
  }
}

function updatePlayerAudio(dt) {
  breathTimer -= dt;
  if (breathTimer <= 0 && player.health < 35) {
    ensureAudio();
    sfxBreath();
    breathTimer = 0.8;
  } else if (breathTimer <= 0) {
    breathTimer = 1.4;
  }
}

function tileDistanceToPlayer(tileX, tileY) {
  return Math.hypot(player.x - (tileX + 0.5), player.y - (tileY + 0.5));
}

function handleUseAction() {
  if (!controls.use) return;
  controls.use = false;
  const frontX = player.x + Math.cos(player.angle) * 0.85;
  const frontY = player.y + Math.sin(player.angle) * 0.85;
  const tx = Math.floor(frontX);
  const ty = Math.floor(frontY);
  const t = world.tileAt(frontX, frontY);
  if (t === "D") {
    if (player.keys <= 0) {
      setMessage("Door locked. Find a key.", 1.3);
      return;
    }
    if (treasureCollected < treasureTotal) {
      setMessage("Collect all treasure before opening gate.", 1.3);
      return;
    }
    player.keys -= 1;
    world.setTile(tx, ty, "0");
    setMessage("Temple gate unlocked.", 1.3);
    ensureAudio();
    sfxPickup();
    updateHud();
  }
}

function handlePickups() {
  for (const item of pickups) {
    if (!item.alive) continue;
    if (Math.hypot(item.x - player.x, item.y - player.y) > 0.65) continue;
    item.alive = false;
    if (item.type === "health") { player.health = Math.min(100, player.health + item.value); setMessage("+Health", 0.8); }
    else if (item.type === "key") { player.keys += item.value; setMessage("Found ancient key.", 1.1); }
    else if (item.type === "ammo-light") { player.ammo.light += item.value; setMessage("+Light ammo", 0.8); }
    else if (item.type === "ammo-shell") { player.ammo.shell += item.value; setMessage("+Shells", 0.8); }
    else if (item.type === "ammo-cell") { player.ammo.cell += item.value; setMessage("+Plasma cells", 0.8); }
    else if (item.type === "weapon-shotgun") { player.unlockedWeapons.add("shotgun"); player.currentWeapon = "shotgun"; player.ammo.shell += 8; setMessage("Shotgun acquired!", 1.2); }
    else if (item.type === "weapon-plasma") { player.unlockedWeapons.add("plasma"); player.currentWeapon = "plasma"; player.ammo.cell += 20; setMessage("Plasma gun acquired!", 1.2); }
    else if (item.type === "treasure") { treasureCollected += 1; score += 250; setMessage(`Treasure found! ${treasureCollected}/${treasureTotal}`, 1.2); }
    ensureAudio();
    sfxPickup();
    updateHud();
  }
}

function hasLineOfSight(fromX, fromY, toX, toY) {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const dist = Math.hypot(dx, dy);
  const steps = Math.floor(dist / 0.1);
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    if (world.isSolid(fromX + dx * t, fromY + dy * t)) return false;
  }
  return true;
}

function pushEnemyProjectile(enemy, spreadOverride = enemy.aimSpread) {
  const baseAngle = Math.atan2(player.y - enemy.y, player.x - enemy.x);
  const angle = baseAngle + randomInRange(-spreadOverride, spreadOverride);
  const speed = enemy.weapon === "energy" ? 5.4 : enemy.weapon === "shotgun" ? 4.2 : 4.8;
  projectiles.push({
    x: enemy.x,
    y: enemy.y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    alive: true,
    life: 2.6,
    damage: enemy.damage,
    color: enemy.weapon === "energy" ? "#9d86ff" : enemy.weapon === "shotgun" ? "#ffb36e" : "#ff6e6e",
  });
}

function updateEnemies(dt) {
  enemyAttackCooldown = Math.max(0, enemyAttackCooldown - dt);
  for (const enemy of enemies) {
    if (!enemy.alive) continue;
    enemy.hitFlash = Math.max(0, enemy.hitFlash - dt);

    const dx = player.x - enemy.x;
    const dy = player.y - enemy.y;
    const dist = Math.hypot(dx, dy);
    const seesPlayer = hasLineOfSight(enemy.x, enemy.y, player.x, player.y);
    enemy.shootCooldown -= dt;
    enemy.strafeTime -= dt;

    if (!enemy.alerted && seesPlayer && dist < 11) {
      enemy.alerted = true;
      ensureAudio();
      playTone(190 + Math.random() * 80, 0.06, "square", 0.02);
    }

    if (dist > enemy.attackRange || !seesPlayer) {
      if (seesPlayer || enemy.alerted) {
        const moveAngle = Math.atan2(dy, dx) + randomInRange(-0.15, 0.15);
        const nx = enemy.x + Math.cos(moveAngle) * enemy.speed * dt;
        const ny = enemy.y + Math.sin(moveAngle) * enemy.speed * dt;
        if (!world.isSolid(nx, ny)) { enemy.x = nx; enemy.y = ny; }
      } else {
        enemy.patrolAngle += dt;
        const nx = enemy.x + Math.cos(enemy.patrolAngle) * enemy.speed * 0.35 * dt;
        const ny = enemy.y + Math.sin(enemy.patrolAngle) * enemy.speed * 0.35 * dt;
        if (!world.isSolid(nx, ny)) { enemy.x = nx; enemy.y = ny; }
      }
      continue;
    }

    // Combat pattern: shoot -> short pause -> reposition -> shoot
    if (enemy.strafeTime <= 0) {
      enemy.strafeDir *= -1;
      enemy.strafeTime = randomInRange(0.4, 1.1);
    }
    const strafeAngle = Math.atan2(dy, dx) + (Math.PI / 2) * enemy.strafeDir;
    const sx = enemy.x + Math.cos(strafeAngle) * enemy.speed * 0.5 * dt;
    const sy = enemy.y + Math.sin(strafeAngle) * enemy.speed * 0.5 * dt;
    if (!world.isSolid(sx, sy)) { enemy.x = sx; enemy.y = sy; }

    if (enemy.weapon === "shotgun" && dist < 1.15 && enemyAttackCooldown <= 0) {
      player.health -= enemy.damage;
      enemyAttackCooldown = 0.45;
      damageFlash = 1;
      damageDir = Math.atan2(enemy.y - player.y, enemy.x - player.x) - player.angle;
      screenShake = Math.min(6, screenShake + 2.4);
      ensureAudio();
      sfxDamage();
      if (player.health <= 0) {
        player.health = 0;
        endGame(false);
      }
      updateHud();
      continue;
    }

    if (enemy.shootCooldown <= 0 && seesPlayer) {
      if (enemy.burstShots <= 0) enemy.burstShots = enemy.weapon === "energy" ? 3 : enemy.weapon === "pistol" ? 2 : 1;
      pushEnemyProjectile(enemy);
      enemy.burstShots -= 1;
      enemy.shootCooldown =
        enemy.burstShots > 0
          ? randomInRange(0.12, 0.22)
          : enemy.weapon === "energy"
            ? randomInRange(1.0, 1.6)
            : enemy.weapon === "pistol"
              ? randomInRange(0.8, 1.3)
              : randomInRange(1.1, 1.8);
      if (enemy.burstShots <= 0) enemy.burstShots = 0;
    }
  }
}

function updateProjectiles(dt) {
  for (const p of projectiles) {
    if (!p.alive) continue;
    p.life -= dt;
    if (p.life <= 0) { p.alive = false; continue; }
    const nx = p.x + p.vx * dt;
    const ny = p.y + p.vy * dt;
    if (world.isSolid(nx, ny)) { p.alive = false; spawnImpact(nx, ny); continue; }
    p.x = nx;
    p.y = ny;
    if (Math.hypot(p.x - player.x, p.y - player.y) < 0.35) {
      p.alive = false;
      player.health -= p.damage;
      damageFlash = 1;
      damageDir = Math.atan2(p.y - player.y, p.x - player.x) - player.angle;
      screenShake = Math.min(6, screenShake + 1.7);
      ensureAudio();
      sfxDamage();
      if (player.health <= 0) { player.health = 0; endGame(false); }
      updateHud();
    }
  }
}

function updateImpactParticles(dt) {
  for (const p of impactParticles) {
    if (!p.alive) continue;
    p.life -= dt;
    if (p.life <= 0) { p.alive = false; continue; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
}

function updateSpawning(dt) {
  spawnTimer -= dt;
  if (spawnTimer > 0) return;
  spawnTimer = 14 + Math.random() * 8;
  if (enemies.filter((e) => e.alive).length > 12) return;
  const point = spawnPoints[Math.floor(Math.random() * spawnPoints.length)];
  if (!point) return;
  const [x, y] = point;
  if (Math.hypot(x - player.x, y - player.y) < 4) return;
  const typeRoll = Math.random();
  const type = typeRoll < 0.45 ? "melee" : typeRoll < 0.75 ? "runner" : "ranged";
  enemies.push(createEnemy(type, x, y));
}

function reachedExit() {
  if (world.tileAt(exitDoor.x + 0.5, exitDoor.y + 0.5) !== "0") return false;
  if (treasureCollected < treasureTotal) return false;
  return tileDistanceToPlayer(exitDoor.x, exitDoor.y) < 1;
}

function saveBestScore() {
  if (score > bestScore) {
    bestScore = score;
    localStorage.setItem("jth_best_score", String(bestScore));
  }
}

function completeLevel() {
  if (currentLevel < LEVELS.length - 1) {
    currentLevel += 1;
    resetGame(false);
    setMessage(`Level ${currentLevel + 1} started. Stay alive.`, 2.2);
    return;
  }
  saveBestScore();
  endGame(true);
}

function endGame(victory) {
  if (!gameRunning) return;
  gameRunning = false;
  document.exitPointerLock();
  if (victory) {
    showOverlay("Temple Saga Cleared", "All levels complete. You escaped with the relics.", "Restart");
  } else {
    saveBestScore();
    showOverlay("Game Over", "Villains overwhelmed you. Retry and fight back.", "Retry");
  }
  updateHud();
}

function updateGame(dt) {
  if (!gameRunning) return;
  player.shootCooldown = Math.max(0, player.shootCooldown - dt);
  muzzleAlpha = Math.max(0, muzzleAlpha - dt * 5);
  damageFlash = Math.max(0, damageFlash - dt * 2.8);
  screenShake = Math.max(0, screenShake - dt * 16);
  recoilKick = Math.max(0, recoilKick - dt * 45);
  player.landingDip = Math.max(0, player.landingDip - dt * 38);
  crosshairSpread = Math.max(0, crosshairSpread - dt * 22);
  hitMarker = Math.max(0, hitMarker - dt * 6);
  sprintFovBoost += ((controls.sprint ? 0.12 : 0) - sprintFovBoost) * Math.min(1, dt * 8);
  messageTick = Math.max(0, messageTick - dt);
  if (weaponSwitchTimer > 0) {
    weaponSwitchTimer = Math.max(0, weaponSwitchTimer - dt);
    if (pendingWeaponSwap && weaponSwitchTimer <= 0.08) {
      player.currentWeapon = weaponSwitchTo;
      pendingWeaponSwap = false;
      updateHud();
    }
  }

  handleMovement(dt);
  handleJump(dt);
  updatePlayerAudio(dt);
  handleUseAction();
  handlePickups();
  updateEnemies(dt);
  updateProjectiles(dt);
  updateImpactParticles(dt);
  updateSpawning(dt);

  if (reachedExit()) completeLevel();
  updateHud();

  const baseSize = 26 + crosshairSpread;
  crosshair.style.width = `${baseSize}px`;
  crosshair.style.height = `${baseSize}px`;
  crosshair.style.opacity = `${0.8 + Math.min(0.2, hitMarker)}`;
}

function renderGame(dt) {
  const time = performance.now() * 0.001;
  const rays = castRays();

  const shakeX = randomInRange(-screenShake, screenShake);
  const shakeY = randomInRange(-screenShake, screenShake);
  ctx.save();
  ctx.translate(canvas.width / 2 + shakeX, canvas.height / 2 + shakeY);
  ctx.rotate(cameraTilt);
  ctx.translate(-canvas.width / 2, -canvas.height / 2 + player.landingDip * 0.4);

  drawWorld(rays, time);
  drawDecor(rays, time);
  drawPickups(rays);
  drawEnemies(rays, time);
  drawProjectiles(rays);
  drawImpactParticles(rays);
  drawWeapon();
  drawMuzzleFlash();
  drawAmbientParticles(dt);
  drawMessage();
  drawVignette();
  drawRetroPostFx(time);

  ctx.restore();
}

function gameLoop(ts) {
  const dt = Math.min(0.033, (ts - lastTs) / 1000 || 0.016);
  lastTs = ts;
  updateGame(dt);
  renderGame(dt);
  requestAnimationFrame(gameLoop);
}

function startGame() {
  ensureAudio();
  if (audioCtx.state === "suspended") audioCtx.resume();
  currentLevel = 0;
  resetGame(true);
  gameRunning = true;
  hideOverlay();
  canvas.requestPointerLock();
}

function togglePause() {
  if (!gameRunning) return;
  if (document.pointerLockElement === canvas) {
    document.exitPointerLock();
    showOverlay("Paused", "Press Resume or click viewport to continue.", "Resume");
  } else {
    hideOverlay();
    canvas.requestPointerLock();
  }
}

function onKeyDown(event) {
  if (event.code === "Escape") {
    togglePause();
    return;
  }
  if (event.code === "KeyW") controls.forward = true;
  if (event.code === "KeyS") controls.backward = true;
  if (event.code === "KeyA") controls.left = true;
  if (event.code === "KeyD") controls.right = true;
  if (event.code === "ShiftLeft" || event.code === "ShiftRight") controls.sprint = true;
  if (event.code === "Space") controls.jump = true;
  if (event.code === "KeyE") controls.use = true;
  if (event.code === "Digit1") switchWeaponBySlot(0);
  if (event.code === "Digit2") switchWeaponBySlot(1);
  if (event.code === "Digit3") switchWeaponBySlot(2);
}
function onKeyUp(event) {
  if (event.code === "KeyW") controls.forward = false;
  if (event.code === "KeyS") controls.backward = false;
  if (event.code === "KeyA") controls.left = false;
  if (event.code === "KeyD") controls.right = false;
  if (event.code === "ShiftLeft" || event.code === "ShiftRight") controls.sprint = false;
  if (event.code === "Space") controls.jump = false;
}

document.addEventListener("keydown", onKeyDown);
document.addEventListener("keyup", onKeyUp);
document.addEventListener("mousemove", (event) => {
  if (!gameRunning || document.pointerLockElement !== canvas) return;
  player.angle += event.movementX * 0.0026 * mouseSensitivity;
});
document.addEventListener("mousedown", () => {
  if (!gameRunning || document.pointerLockElement !== canvas) return;
  tryShoot();
});

startButton.addEventListener("click", () => {
  if (gameRunning) {
    hideOverlay();
    canvas.requestPointerLock();
    return;
  }
  startGame();
});
canvas.addEventListener("click", () => {
  if (gameRunning && document.pointerLockElement !== canvas) canvas.requestPointerLock();
});

sensitivityInput.value = String(mouseSensitivity);
fovInput.value = String(Math.round((userFov * 180) / Math.PI));
volumeInput.value = String(sfxVolume);

sensitivityInput.addEventListener("input", () => {
  mouseSensitivity = Number(sensitivityInput.value);
  localStorage.setItem("jth_mouse_sens", String(mouseSensitivity));
});

fovInput.addEventListener("input", () => {
  userFov = (Number(fovInput.value) * Math.PI) / 180;
  localStorage.setItem("jth_user_fov", String(userFov));
});

volumeInput.addEventListener("input", () => {
  sfxVolume = Number(volumeInput.value);
  localStorage.setItem("jth_sfx_volume", String(sfxVolume));
});

resetGame();
showOverlay(
  "Click To Start",
  "WASD move, Space jump, collect treasure, E unlock temple gate, click shoot.",
  "Play"
);
requestAnimationFrame(gameLoop);
