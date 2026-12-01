(() => {
  "use strict";

  // ========================================
  // ROGUE 60
  // STEP 4 : GAME BALANCE UPDATE
  // ========================================

  const canvas = document.getElementById("gameCanvas");

console.log("Canvas:", canvas);
console.log("Canvas type:", canvas instanceof HTMLCanvasElement);
console.log("Canvas style:", canvas.style);


  const ctx = canvas.getContext("2d");

  const titleOverlay = document.getElementById("titleOverlay");
  const startButton = document.getElementById("startButton");
  const pauseOverlay = document.getElementById("pauseOverlay");
  const resumeButton = document.getElementById("resumeButton");
  const pauseButton = document.getElementById("pauseButton");

  const gameOverOverlay = document.getElementById("gameOverOverlay");
  const restartButton = document.getElementById("restartButton");
  const finalKills = document.getElementById("finalKills");

  const levelUpOverlay = document.getElementById("levelUpOverlay");
  const upgradeChoices = document.getElementById("upgradeChoices");

let WIDTH = 960;
let HEIGHT = 540;
  const SURVIVAL_TIME = 60;

  canvas.width = WIDTH;
  canvas.height = HEIGHT;


console.log("Canvas width:", canvas.width);
console.log("Canvas height:", canvas.height);
console.log("Canvas style width:", canvas.style.width);
console.log("Canvas style height:", canvas.style.height);

  // ========================================
  // GAME SETTINGS
  // ========================================

  const GAME = {
    state: "title",
    lastTime: 0,
    elapsed: 0,
    spawnTimer: 0,
    spawnInterval: 1.5,
    maxEnemies: 12
  };

// ==============================
// 60 SERIES ANALYTICS
// ==============================

const ANALYTICS_GAME_ID = "ROGUE-60";
const ANALYTICS_PLAYER_KEY = "60series_player_id";

let analyticsSessionId = null;
let analyticsFinishSent = false;

// プレイヤーIDを取得（初回のみ発行）
function getAnalyticsPlayerId() {

    let playerId = localStorage.getItem(ANALYTICS_PLAYER_KEY);

    if (!playerId) {
        playerId = crypto.randomUUID();
        localStorage.setItem(ANALYTICS_PLAYER_KEY, playerId);
    }

    return playerId;
}

// 分析データをSupabaseへ送信
async function sendAnalyticsEvent(
    eventType,
    durationSeconds = null,
    result = null
) {

    if (!window.supabaseClient || !analyticsSessionId) {
        console.warn("分析データを送信できませんでした。");
        return;
    }

    const { error } = await window.supabaseClient
        .from("game_analytics_events")
        .insert({
            game_id: ANALYTICS_GAME_ID,
            player_id: getAnalyticsPlayerId(),
            session_id: analyticsSessionId,
            event_type: eventType,
            duration_seconds: durationSeconds,
            result: result
        });

    if (error) {
        console.error("分析データ送信エラー:", error);
    }
}

// ゲーム終了データを記録
function finishAnalyticsSession(result) {

    if (analyticsFinishSent || !analyticsSessionId) {
        return;
    }

    analyticsFinishSent = true;

    const duration = Math.max(
        0,
        Math.floor(GAME.elapsed)
    );

    sendAnalyticsEvent(
        "finish",
        duration,
        result
    );
}


  let defeatedEnemies = 0;
  let pendingLevelUps = 0;

  // ========================================
  // PLAYER
  // ========================================

  const player = {
    x: WIDTH / 2,
    y: HEIGHT / 2,
    size: 24,
    speed: 230,
    color: "#4da6ff",

    attackDamage: 10,
    attackInterval: 0.65,
    attackTimer: 0,

    hp: 100,
    maxHp: 100,
    invulnerableTimer: 0,

    level: 1,
    exp: 0,
    nextExp: 20,
    expMultiplier: 1,

    criticalChance: 0,
    doubleShot: 1,
    regen: 0,
    regenTimer: 0
  };

  // ========================================
  // ENEMY TYPES
  // ========================================

  const ENEMY_TYPES = {
    slime: {
      name: "SLIME",
      hp: 30,
      speed: 65,
      size: 20,
      color: "#5bd66f",
      exp: 5
    },

    goblin: {
      name: "GOBLIN",
      hp: 20,
      speed: 115,
      size: 18,
      color: "#e0c34f",
      exp: 8
    },

    skeleton: {
      name: "SKELETON",
      hp: 25,
      speed: 55,
      size: 20,
      color: "#dddddd",
      attackRange: 180,
      exp: 10
    },

    ogre: {
      name: "OGRE",
      hp: 100,
      speed: 35,
      size: 30,
      color: "#d66b53",
      exp: 25
    }
  };

  const enemies = [];
  const projectiles = [];
  const playerProjectiles = [];
  const effects = [];

  // ========================================
  // INPUT
  // ========================================

  const keys = {};

  const joystick = {
    active: false,
    pointerId: null,
    originX: 0,
    originY: 0,
    x: 0,
    y: 0,
    dx: 0,
    dy: 0,
    radius: 55
  };

  // ========================================
  // GAME CLEAR OVERLAY
  // HTMLを追加せずJavaScriptで生成
  // ========================================

  const gameClearOverlay = document.createElement("div");

  gameClearOverlay.id = "gameClearOverlay";
  gameClearOverlay.className = "overlay";
  gameClearOverlay.hidden = true;

  gameClearOverlay.innerHTML = `
    <div class="panel compact">
      <p class="panel-kicker">SURVIVAL COMPLETE</p>
      <h2>GAME <span>CLEAR!</span></h2>
      <p id="clearKills">KILLS : 0</p>
      <p class="panel-copy">60秒間の生存に成功した！</p>
      <button id="clearRestartButton" class="primary-button">
        PLAY AGAIN ▶
      </button>
    </div>
  `;

  canvas.parentElement.appendChild(gameClearOverlay);

  const clearKills = gameClearOverlay.querySelector("#clearKills");
  const clearRestartButton =
    gameClearOverlay.querySelector("#clearRestartButton");

function updateGameOrientation() {

    const isMobile = window.matchMedia("(max-width: 650px)").matches;

    if (isMobile) {
        WIDTH = 540;
        HEIGHT = 960;
    } else {
        WIDTH = 960;
        HEIGHT = 540;
    }

    canvas.style.aspectRatio = `${WIDTH} / ${HEIGHT}`;
}

  // ========================================
  // CANVAS RESIZE
  // ========================================

function resizeCanvas() {

    updateGameOrientation();

    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;

    if (rect.width <= 0 || rect.height <= 0) {
        return;
    }

    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);

    const scaleX = canvas.width / WIDTH;
    const scaleY = canvas.height / HEIGHT;

    ctx.setTransform(
        scaleX,
        0,
        0,
        scaleY,
        0,
        0
    );
}

  window.addEventListener("resize", resizeCanvas);

  // ========================================
  // RANDOM
  // ========================================

  function random(min, max) {
    return Math.random() * (max - min) + min;
  }

  // ========================================
  // DIFFICULTY
  // ========================================

function updateDifficulty() {

    if (GAME.elapsed < 10) {
      GAME.spawnInterval = 1.5;
      GAME.maxEnemies = 12;

    } else if (GAME.elapsed < 20) {
      GAME.spawnInterval = 1.3;
      GAME.maxEnemies = 14;

    } else if (GAME.elapsed < 30) {
      GAME.spawnInterval = 1.1;
      GAME.maxEnemies = 16;

    } else if (GAME.elapsed < 40) {
      GAME.spawnInterval = 0.85;
      GAME.maxEnemies = 19;

    } else if (GAME.elapsed < 50) {
      GAME.spawnInterval = 0.7;
      GAME.maxEnemies = 23;

    } else {
      GAME.spawnInterval = 0.55;
      GAME.maxEnemies = 28;
    }
}

function getEnemyScaling() {

    if (GAME.elapsed < 10) {
      return {
        hp: 1.00,
        speed: 1.00
      };

    } else if (GAME.elapsed < 20) {
      return {
        hp: 1.05,
        speed: 1.03
      };

    } else if (GAME.elapsed < 30) {
      return {
        hp: 1.12,
        speed: 1.07
      };

    } else if (GAME.elapsed < 40) {
      return {
        hp: 1.25,
        speed: 1.12
      };

    } else if (GAME.elapsed < 50) {
      return {
        hp: 1.40,
        speed: 1.20
      };

    } else {
      return {
        hp: 1.60,
        speed: 1.30
      };
    }
}

  // ========================================
  // ENEMY SPAWN
  // ========================================

  function spawnEnemy() {
    if (enemies.length >= GAME.maxEnemies) return;

    let availableTypes = [
      "slime",
      "slime",
      "goblin",
      "goblin"
    ];

    if (GAME.elapsed >= 15) {
      availableTypes.push(
        "skeleton",
        "skeleton"
      );
    }

    if (GAME.elapsed >= 30) {
      availableTypes.push(
        "ogre",
        "ogre"
      );
    }

    if (GAME.elapsed >= 45) {
      availableTypes.push(
        "slime",
        "goblin",
        "skeleton",
        "ogre"
      );
    }

    const type = availableTypes[
      Math.floor(Math.random() * availableTypes.length)
    ];

    const settings = ENEMY_TYPES[type];
    const scaling = getEnemyScaling();

    let x;
    let y;

    const side = Math.floor(Math.random() * 4);

    if (side === 0) {
      x = random(20, WIDTH - 20);
      y = 15;
    } else if (side === 1) {
      x = WIDTH - 15;
      y = random(20, HEIGHT - 20);
    } else if (side === 2) {
      x = random(20, WIDTH - 20);
      y = HEIGHT - 15;
    } else {
      x = 15;
      y = random(20, HEIGHT - 20);
    }

    const maxHp = Math.round(settings.hp * scaling.hp);

    enemies.push({
      type,
      x,
      y,
      hp: maxHp,
      maxHp,
      speed: settings.speed * scaling.speed,
      size: settings.size,
      color: settings.color,
      attackRange: settings.attackRange || 0,
      shootTimer: random(0.5, 1.5),

      // オーガの範囲攻撃
      ogreCooldown: random(1.5, 3),
      warningTimer: 0,
      warningX: 0,
      warningY: 0,
      warningRadius: 85
    });
  }

  // ========================================
  // ENEMY UPDATE
  // ========================================

  function updateEnemies(delta) {
    for (const enemy of enemies) {

      const dx = player.x - enemy.x;
      const dy = player.y - enemy.y;

      const distance = Math.sqrt(dx * dx + dy * dy);

      if (distance === 0) continue;

      const nx = dx / distance;
      const ny = dy / distance;

      // ------------------------------------
      // OGRE
      // ------------------------------------

      if (enemy.type === "ogre") {

        if (enemy.warningTimer > 0) {

          enemy.warningTimer -= delta;

          // 攻撃予告終了 → 範囲攻撃
          if (enemy.warningTimer <= 0) {

            const blastDx = player.x - enemy.warningX;
            const blastDy = player.y - enemy.warningY;

            const blastDistance = Math.sqrt(
              blastDx * blastDx +
              blastDy * blastDy
            );

            createEffect(
              enemy.warningX,
              enemy.warningY,
              "#ff4444",
              24
            );

            if (blastDistance <= enemy.warningRadius) {
              damagePlayer(30);
            }
          }

          // 攻撃予告中は移動しない
          continue;
        }

        enemy.ogreCooldown -= delta;

        // 攻撃可能距離に入ったら範囲攻撃を予告
        if (
          distance < 190 &&
          enemy.ogreCooldown <= 0
        ) {

          enemy.warningTimer = 1.0;

          // プレイヤーの現在位置を攻撃地点に設定
          enemy.warningX = player.x;
          enemy.warningY = player.y;

          enemy.ogreCooldown = 3.5;

          continue;
        }

        // 通常時はプレイヤーへ接近
        enemy.x += nx * enemy.speed * delta;
        enemy.y += ny * enemy.speed * delta;

      }

      // ------------------------------------
      // SKELETON
      // ------------------------------------

      else if (enemy.type === "skeleton") {

        if (distance > enemy.attackRange) {
          enemy.x += nx * enemy.speed * delta;
          enemy.y += ny * enemy.speed * delta;

        } else if (distance < enemy.attackRange - 35) {
          enemy.x -= nx * enemy.speed * delta;
          enemy.y -= ny * enemy.speed * delta;
        }

        enemy.shootTimer -= delta;

        if (
          enemy.shootTimer <= 0 &&
          distance <= enemy.attackRange
        ) {
          shootProjectile(enemy, nx, ny);
          enemy.shootTimer = 1.7;
        }

      }

      // ------------------------------------
      // SLIME / GOBLIN
      // ------------------------------------

      else {

        enemy.x += nx * enemy.speed * delta;
        enemy.y += ny * enemy.speed * delta;
      }

      enemy.x = Math.max(
        enemy.size,
        Math.min(WIDTH - enemy.size, enemy.x)
      );

      enemy.y = Math.max(
        enemy.size,
        Math.min(HEIGHT - enemy.size, enemy.y)
      );
    }
  }

  // ========================================
  // ENEMY PROJECTILE
  // ========================================

  function shootProjectile(enemy, nx, ny) {
    projectiles.push({
      x: enemy.x,
      y: enemy.y,
      vx: nx * 180,
      vy: ny * 180,
      size: 6,
      life: 2.0,
      damage: 8
    });
  }

  function updateProjectiles(delta) {
    for (let i = projectiles.length - 1; i >= 0; i--) {

      const p = projectiles[i];

      p.x += p.vx * delta;
      p.y += p.vy * delta;
      p.life -= delta;

      const dx = player.x - p.x;
      const dy = player.y - p.y;

      const distance = Math.sqrt(dx * dx + dy * dy);

      if (distance < player.size / 2 + p.size / 2) {
        damagePlayer(p.damage);
        projectiles.splice(i, 1);
        continue;
      }

      if (
        p.life <= 0 ||
        p.x < 0 ||
        p.x > WIDTH ||
        p.y < 0 ||
        p.y > HEIGHT
      ) {
        projectiles.splice(i, 1);
      }

      if (GAME.state !== "playing") return;
    }
  }

  // ========================================
  // PLAYER AUTO ATTACK
  // ========================================

  function updateAutoAttack(delta) {
    if (enemies.length === 0) return;

    player.attackTimer -= delta;

    if (player.attackTimer > 0) return;

    let target = null;
    let minDistance = Infinity;

    for (const enemy of enemies) {
      const dx = enemy.x - player.x;
      const dy = enemy.y - player.y;

      const distance = Math.sqrt(dx * dx + dy * dy);

      if (distance < minDistance) {
        minDistance = distance;
        target = enemy;
      }
    }

    if (!target) return;

    const dx = target.x - player.x;
    const dy = target.y - player.y;

    const distance = Math.sqrt(dx * dx + dy * dy);

    if (distance === 0) return;

    const speed = 420;
    const baseAngle = Math.atan2(dy, dx);

    for (let i = 0; i < player.doubleShot; i++) {

      const spread =
        (i - (player.doubleShot - 1) / 2) * 0.12;

      const angle = baseAngle + spread;

      const isCritical =
        Math.random() < player.criticalChance;

      const damage = isCritical
        ? player.attackDamage * 2
        : player.attackDamage;

      playerProjectiles.push({
        x: player.x,
        y: player.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 8,
        damage,
        life: 1.5
      });
    }

    player.attackTimer = player.attackInterval;
  }

  // ========================================
  // PLAYER PROJECTILE UPDATE
  // ========================================

  function updatePlayerProjectiles(delta) {

    for (let i = playerProjectiles.length - 1; i >= 0; i--) {

      const p = playerProjectiles[i];

      p.x += p.vx * delta;
      p.y += p.vy * delta;
      p.life -= delta;

      let hit = false;

      for (let j = enemies.length - 1; j >= 0; j--) {

        const enemy = enemies[j];

        const dx = enemy.x - p.x;
        const dy = enemy.y - p.y;

        const distance = Math.sqrt(dx * dx + dy * dy);

        if (distance < enemy.size / 2 + p.size / 2) {

          enemy.hp -= p.damage;

          createEffect(
            enemy.x,
            enemy.y,
            enemy.color,
            5
          );

          hit = true;

          if (enemy.hp <= 0) {

            createEffect(
              enemy.x,
              enemy.y,
              "#ffffff",
              12
            );

            enemies.splice(j, 1);

            defeatedEnemies++;

            gainExperience(
              ENEMY_TYPES[enemy.type].exp
            );
          }

          break;
        }
      }

      if (
        hit ||
        p.life <= 0 ||
        p.x < 0 ||
        p.x > WIDTH ||
        p.y < 0 ||
        p.y > HEIGHT
      ) {
        playerProjectiles.splice(i, 1);
      }

      if (GAME.state !== "playing") return;
    }
  }

  // ========================================
  // EXPERIENCE SYSTEM
  // ========================================

  function gainExperience(amount) {

    player.exp += Math.floor(
      amount * player.expMultiplier
    );

    while (player.exp >= player.nextExp) {

      player.exp -= player.nextExp;

      player.level++;

      player.nextExp = Math.floor(
        player.nextExp * 1.35
      );

      pendingLevelUps++;
    }

    if (
      pendingLevelUps > 0 &&
      GAME.state === "playing"
    ) {
      showNextLevelUp();
    }
  }

  // ========================================
  // UPGRADE LIST
  // ========================================

  const UPGRADES = [

    {
      id: "atk",
      icon: "⚔️",
      name: "ATK UP",
      description: "攻撃力が5アップする。",
      apply: () => {
        player.attackDamage += 5;
      }
    },

    {
      id: "speed",
      icon: "👟",
      name: "SPEED UP",
      description: "移動速度が20アップする。",
      apply: () => {
        player.speed += 20;
      }
    },

    {
      id: "hp",
      icon: "❤️",
      name: "HP UP",
      description: "最大HPが20アップし、HPも回復する。",
      apply: () => {
        player.maxHp += 20;
        player.hp = Math.min(
          player.maxHp,
          player.hp + 20
        );
      }
    },

    {
      id: "rapid",
      icon: "⚡",
      name: "RAPID FIRE",
      description: "攻撃間隔が15%短縮する。",
      apply: () => {
        player.attackInterval = Math.max(
          0.15,
          player.attackInterval * 0.85
        );
      }
    },

    {
      id: "critical",
      icon: "💥",
      name: "CRITICAL",
      description: "クリティカル率が10%アップする。",
      apply: () => {
        player.criticalChance = Math.min(
          0.75,
          player.criticalChance + 0.10
        );
      }
    },

    {
      id: "regen",
      icon: "🌿",
      name: "REGEN",
      description: "2秒ごとにHPを2回復する。",
      apply: () => {
        player.regen += 2;
      }
    },

    {
      id: "double",
      icon: "🏹",
      name: "DOUBLE SHOT",
      description: "攻撃時に発射する弾が1発増える。",
      apply: () => {
        player.doubleShot = Math.min(
          5,
          player.doubleShot + 1
        );
      }
    },

    {
      id: "exp",
      icon: "⭐",
      name: "EXP UP",
      description: "獲得経験値が20%アップする。",
      apply: () => {
        player.expMultiplier += 0.2;
      }
    }

  ];

  // ========================================
  // LEVEL UP
  // ========================================

  function showNextLevelUp() {

    if (pendingLevelUps <= 0) return;

    pendingLevelUps--;

    GAME.state = "levelup";

    pauseOverlay.hidden = true;
    levelUpOverlay.hidden = false;

    showUpgradeChoices();

    for (const key in keys) {
      keys[key] = false;
    }

    joystick.active = false;
    joystick.pointerId = null;
    joystick.dx = 0;
    joystick.dy = 0;
  }

  function showUpgradeChoices() {

    upgradeChoices.innerHTML = "";

    const shuffled = [...UPGRADES].sort(
      () => Math.random() - 0.5
    );

    const selected = shuffled.slice(0, 3);

    for (const upgrade of selected) {

      const card = document.createElement("button");

      card.className = "upgrade-card";

      card.innerHTML = `
        <div class="upgrade-icon">${upgrade.icon}</div>
        <div>
          <div class="upgrade-name">${upgrade.name}</div>
          <div class="upgrade-description">
            ${upgrade.description}
          </div>
        </div>
      `;

      card.addEventListener("click", () => {

        if (GAME.state !== "levelup") return;

        upgrade.apply();

        levelUpOverlay.hidden = true;

        if (pendingLevelUps > 0) {
          showNextLevelUp();
        } else {
          GAME.state = "playing";
        }
      });

      upgradeChoices.appendChild(card);
    }
  }

  // ========================================
  // EFFECT SYSTEM
  // ========================================

  function createEffect(x, y, color, count) {

    for (let i = 0; i < count; i++) {

      const angle = random(0, Math.PI * 2);
      const speed = random(40, 150);

      effects.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: random(2, 5),
        color,
        life: random(0.2, 0.5),
        maxLife: 0.5
      });
    }
  }

  function updateEffects(delta) {

    for (let i = effects.length - 1; i >= 0; i--) {

      const effect = effects[i];

      effect.x += effect.vx * delta;
      effect.y += effect.vy * delta;

      effect.life -= delta;

      if (effect.life <= 0) {
        effects.splice(i, 1);
      }
    }
  }

  function drawEffects() {

    for (const effect of effects) {

      ctx.globalAlpha = Math.max(
        0,
        effect.life / effect.maxLife
      );

      ctx.fillStyle = effect.color;

      ctx.fillRect(
        Math.round(effect.x),
        Math.round(effect.y),
        effect.size,
        effect.size
      );
    }

    ctx.globalAlpha = 1;
  }

  // ========================================
  // PLAYER DAMAGE
  // ========================================

  function damagePlayer(amount) {

    if (GAME.state !== "playing") return;

    if (player.invulnerableTimer > 0) return;

    player.hp -= amount;

    player.invulnerableTimer = 0.7;

    createEffect(
      player.x,
      player.y,
      "#ff5555",
      8
    );

    if (player.hp <= 0) {

      player.hp = 0;

      gameOver();
    }
  }

  // ========================================
  // COLLISION
  // ========================================

  function checkCollisions() {

    for (const enemy of enemies) {

      const dx = player.x - enemy.x;
      const dy = player.y - enemy.y;

      const distance = Math.sqrt(dx * dx + dy * dy);

      if (distance < player.size / 2 + enemy.size / 2) {

        damagePlayer(10);

        break;
      }
    }
  }

  // ========================================
  // GAME OVER
  // ========================================

function gameOver() {

    GAME.state = "gameover";

    // 分析データ：ゲームオーバー
    finishAnalyticsSession("gameover");

    pauseOverlay.hidden = true;
    levelUpOverlay.hidden = true;
    gameOverOverlay.hidden = false;
    gameClearOverlay.hidden = true;

    finalKills.textContent = "KILLS : " + defeatedEnemies;

    resetInput();
}

  // ========================================
  // GAME CLEAR
  // ========================================

function gameClear() {

    GAME.elapsed = SURVIVAL_TIME;
    GAME.state = "clear";

    // 分析データ：ゲームクリア
    finishAnalyticsSession("clear");

    pauseOverlay.hidden = true;
    levelUpOverlay.hidden = true;
    gameOverOverlay.hidden = true;
    gameClearOverlay.hidden = false;

    clearKills.textContent = "KILLS : " + defeatedEnemies;

    resetInput();
}

  // ========================================
  // INPUT RESET
  // ========================================

  function resetInput() {

    for (const key in keys) {
      keys[key] = false;
    }

    joystick.active = false;
    joystick.pointerId = null;
    joystick.dx = 0;
    joystick.dy = 0;
  }

  // ========================================
  // PLAYER MOVEMENT
  // ========================================

  function updatePlayer(delta) {

    let dx = 0;
    let dy = 0;

    if (keys["ArrowUp"] || keys["w"] || keys["W"]) dy -= 1;
    if (keys["ArrowDown"] || keys["s"] || keys["S"]) dy += 1;
    if (keys["ArrowLeft"] || keys["a"] || keys["A"]) dx -= 1;
    if (keys["ArrowRight"] || keys["d"] || keys["D"]) dx += 1;

    if (joystick.active) {
      dx += joystick.dx;
      dy += joystick.dy;
    }

    const length = Math.sqrt(dx * dx + dy * dy);

    if (length > 0) {

      dx /= length;
      dy /= length;

      player.x += dx * player.speed * delta;
      player.y += dy * player.speed * delta;
    }

    player.x = Math.max(
      player.size / 2,
      Math.min(WIDTH - player.size / 2, player.x)
    );

    player.y = Math.max(
      player.size / 2,
      Math.min(HEIGHT - player.size / 2, player.y)
    );

    if (player.invulnerableTimer > 0) {
      player.invulnerableTimer -= delta;
    }

    // 自動回復
    if (player.regen > 0 && player.hp < player.maxHp) {

      player.regenTimer += delta;

      if (player.regenTimer >= 2) {

        player.regenTimer = 0;

        player.hp = Math.min(
          player.maxHp,
          player.hp + player.regen
        );
      }
    }
  }

  // ========================================
  // DRAW BACKGROUND
  // ========================================

  function drawBackground() {

    ctx.fillStyle = "#171b25";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const tileSize = 48;

    for (let y = 0; y < HEIGHT; y += tileSize) {
      for (let x = 0; x < WIDTH; x += tileSize) {

        ctx.fillStyle =
          ((x / tileSize + y / tileSize) % 2 === 0)
            ? "#252b38"
            : "#202633";

        ctx.fillRect(x, y, tileSize, tileSize);

        ctx.strokeStyle = "rgba(0,0,0,0.12)";
        ctx.strokeRect(x, y, tileSize, tileSize);
      }
    }

    ctx.strokeStyle = "#626b7c";
    ctx.lineWidth = 12;
    ctx.strokeRect(6, 6, WIDTH - 12, HEIGHT - 12);

    ctx.strokeStyle = "rgba(130,150,180,0.12)";
    ctx.lineWidth = 3;

    ctx.beginPath();
    ctx.arc(WIDTH / 2, HEIGHT / 2, 85, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(WIDTH / 2, HEIGHT / 2, 65, 0, Math.PI * 2);
    ctx.stroke();
  }

  // ========================================
  // DRAW PLAYER
  // ========================================

  function drawPlayer() {

    const x = Math.round(player.x);
    const y = Math.round(player.y);

    if (
      player.invulnerableTimer > 0 &&
      Math.floor(player.invulnerableTimer * 15) % 2 === 0
    ) {
      return;
    }

    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.fillRect(x - 12, y + 10, 24, 6);

    ctx.fillStyle = "#263f73";
    ctx.fillRect(x - 9, y + 4, 7, 9);
    ctx.fillRect(x + 2, y + 4, 7, 9);

    ctx.fillStyle = "#3478c9";
    ctx.fillRect(x - 11, y - 8, 22, 16);

    ctx.fillStyle = "#f1c69a";
    ctx.fillRect(x - 8, y - 18, 16, 12);

    ctx.fillStyle = "#45342d";
    ctx.fillRect(x - 9, y - 21, 18, 6);

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x - 5, y - 14, 3, 3);
    ctx.fillRect(x + 2, y - 14, 3, 3);
  }

  // ========================================
  // DRAW ENEMIES
  // ========================================

  function drawEnemies() {

    for (const enemy of enemies) {

      const x = Math.round(enemy.x);
      const y = Math.round(enemy.y);

      // オーガの攻撃予告範囲
      if (
        enemy.type === "ogre" &&
        enemy.warningTimer > 0
      ) {

        const warningRatio = enemy.warningTimer / 1.0;

        ctx.save();

        ctx.fillStyle = `rgba(255, 40, 40, ${0.12 + warningRatio * 0.22})`;

        ctx.beginPath();
        ctx.arc(
          enemy.warningX,
          enemy.warningY,
          enemy.warningRadius,
          0,
          Math.PI * 2
        );
        ctx.fill();

        ctx.strokeStyle = "#ff3333";
        ctx.lineWidth = 4;

        ctx.setLineDash([10, 7]);

        ctx.beginPath();
        ctx.arc(
          enemy.warningX,
          enemy.warningY,
          enemy.warningRadius,
          0,
          Math.PI * 2
        );
        ctx.stroke();

        ctx.setLineDash([]);

        ctx.fillStyle = "#ff7777";
        ctx.font = "bold 18px monospace";
        ctx.textAlign = "center";

        ctx.fillText(
          "DANGER!",
          enemy.warningX,
          enemy.warningY - enemy.warningRadius - 12
        );

        ctx.restore();
      }

      ctx.fillStyle = "rgba(0,0,0,0.35)";

      ctx.fillRect(
        x - enemy.size / 2,
        y + enemy.size / 2,
        enemy.size,
        5
      );

      if (enemy.type === "slime") {
        drawSlime(x, y, enemy);
      }

      if (enemy.type === "goblin") {
        drawGoblin(x, y, enemy);
      }

      if (enemy.type === "skeleton") {
        drawSkeleton(x, y, enemy);
      }

      if (enemy.type === "ogre") {
        drawOgre(x, y, enemy);
      }

      drawEnemyHP(enemy);
    }
  }

  function drawSlime(x, y, enemy) {

    ctx.fillStyle = enemy.color;

    ctx.fillRect(x - 10, y - 7, 20, 14);
    ctx.fillRect(x - 7, y - 12, 14, 5);
    ctx.fillRect(x - 5, y + 7, 10, 3);

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x - 5, y - 5, 3, 3);
    ctx.fillRect(x + 3, y - 5, 3, 3);

    ctx.fillStyle = "#263b2b";
    ctx.fillRect(x - 4, y - 4, 2, 2);
    ctx.fillRect(x + 4, y - 4, 2, 2);
  }

  function drawGoblin(x, y, enemy) {

    ctx.fillStyle = enemy.color;

    ctx.fillRect(x - 8, y - 9, 16, 17);
    ctx.fillRect(x - 10, y - 15, 20, 10);

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x - 5, y - 12, 3, 3);
    ctx.fillRect(x + 3, y - 12, 3, 3);

    ctx.fillStyle = "#29251b";
    ctx.fillRect(x - 4, y - 11, 2, 2);
    ctx.fillRect(x + 4, y - 11, 2, 2);

    ctx.fillStyle = "#9b693a";
    ctx.fillRect(x - 7, y + 8, 5, 6);
    ctx.fillRect(x + 2, y + 8, 5, 6);
  }

  function drawSkeleton(x, y, enemy) {

    ctx.fillStyle = "#d9dce0";

    ctx.fillRect(x - 8, y - 13, 16, 15);

    ctx.fillStyle = "#33343b";
    ctx.fillRect(x - 5, y - 8, 4, 4);
    ctx.fillRect(x + 2, y - 8, 4, 4);

    ctx.fillStyle = "#d9dce0";
    ctx.fillRect(x - 6, y + 3, 12, 10);
    ctx.fillRect(x - 9, y + 4, 4, 8);
    ctx.fillRect(x + 5, y + 4, 4, 8);

    ctx.fillStyle = "#a5a9b0";
    ctx.fillRect(x - 5, y + 13, 4, 5);
    ctx.fillRect(x + 2, y + 13, 4, 5);
  }

  function drawOgre(x, y, enemy) {

    ctx.fillStyle = enemy.color;

    ctx.fillRect(x - 15, y - 14, 30, 28);
    ctx.fillRect(x - 18, y - 10, 6, 14);
    ctx.fillRect(x + 12, y - 10, 6, 14);

    ctx.fillStyle = "#f0d5a0";
    ctx.fillRect(x - 10, y - 19, 20, 12);

    ctx.fillStyle = "#28201e";
    ctx.fillRect(x - 6, y - 15, 4, 4);
    ctx.fillRect(x + 3, y - 15, 4, 4);

    ctx.fillStyle = "#7e342c";
    ctx.fillRect(x - 5, y - 5, 10, 4);

    ctx.fillStyle = "#8c4335";
    ctx.fillRect(x - 10, y + 14, 8, 8);
    ctx.fillRect(x + 2, y + 14, 8, 8);
  }

  // ========================================
  // ENEMY HP BAR
  // ========================================

  function drawEnemyHP(enemy) {

    const width = enemy.size + 8;
    const height = 4;

    const x = enemy.x - width / 2;
    const y = enemy.y - enemy.size / 2 - 10;

    ctx.fillStyle = "#351d1d";
    ctx.fillRect(x, y, width, height);

    ctx.fillStyle = "#e64c4c";

    ctx.fillRect(
      x,
      y,
      width * Math.max(0, enemy.hp / enemy.maxHp),
      height
    );
  }

  // ========================================
  // DRAW PROJECTILES
  // ========================================

  function drawProjectiles() {

    for (const p of projectiles) {

      ctx.fillStyle = "#e5e5ff";

      ctx.fillRect(
        Math.round(p.x - p.size / 2),
        Math.round(p.y - p.size / 2),
        p.size,
        p.size
      );

      ctx.fillStyle = "#8e9bff";

      ctx.fillRect(
        Math.round(p.x - 2),
        Math.round(p.y - 2),
        4,
        4
      );
    }
  }

  function drawPlayerProjectiles() {

    for (const p of playerProjectiles) {

      ctx.fillStyle = "#ffe66d";

      ctx.fillRect(
        Math.round(p.x - p.size / 2),
        Math.round(p.y - p.size / 2),
        p.size,
        p.size
      );

      ctx.fillStyle = "#ffffff";

      ctx.fillRect(
        Math.round(p.x - 2),
        Math.round(p.y - 2),
        4,
        4
      );
    }
  }

  // ========================================
  // PLAYER HP BAR
  // ========================================

  function drawPlayerHP() {

    const x = WIDTH - 225;
    const y = 20;
    const width = 200;
    const height = 18;

    ctx.fillStyle = "rgba(0,0,0,0.75)";
    ctx.fillRect(x - 10, y - 7, width + 20, 58);

    ctx.fillStyle = "#ffffff";
    ctx.font = "14px monospace";
    ctx.textAlign = "left";

    ctx.fillText("PLAYER HP", x, y + 4);

    ctx.fillStyle = "#451f28";
    ctx.fillRect(x, y + 13, width, height);

    const hpRatio = Math.max(0, player.hp / player.maxHp);

    ctx.fillStyle =
      hpRatio > 0.5 ? "#5bd66f" :
      hpRatio > 0.25 ? "#e0c34f" :
      "#e64c4c";

    ctx.fillRect(
      x,
      y + 13,
      width * hpRatio,
      height
    );

    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.font = "12px monospace";

    ctx.fillText(
      player.hp + " / " + player.maxHp,
      x + width / 2,
      y + 26
    );

    ctx.textAlign = "left";
  }

  // ========================================
  // EXPERIENCE BAR
  // ========================================

  function drawExperienceBar() {

const isMobile = WIDTH < HEIGHT;

const width = isMobile ? 300 : Math.min(460, WIDTH - 40);
const x = (WIDTH - width) / 2;
const y = HEIGHT - (isMobile ? 25 : 35);
const height = 14;

    ctx.fillStyle = "rgba(0,0,0,0.8)";
    ctx.fillRect(x - 10, y - 22, width + 20, 42);

    ctx.fillStyle = "#ffffff";
    ctx.font = "13px monospace";
    ctx.textAlign = "left";

    ctx.fillText(
      "LEVEL " + player.level,
      x,
      y - 7
    );

    ctx.textAlign = "right";

    ctx.fillText(
      player.exp + " / " + player.nextExp + " EXP",
      x + width,
      y - 7
    );

    ctx.fillStyle = "#30394a";
    ctx.fillRect(x, y, width, height);

    ctx.fillStyle = "#6ee7b7";

    ctx.fillRect(
      x,
      y,
      width * Math.min(1, player.exp / player.nextExp),
      height
    );

    ctx.textAlign = "left";
  }

  // ========================================
  // HUD
  // ========================================

function drawHUD() {

    const isMobile = WIDTH < HEIGHT;

    ctx.fillStyle = "rgba(0,0,0,0.75)";

    if (isMobile) {
        // スマホ：左上の情報パネルをコンパクト化
        ctx.fillRect(10, 10, 145, 65);

        ctx.fillStyle = "#ffffff";
        ctx.font = "12px monospace";
        ctx.textAlign = "left";

        ctx.fillText("ROGUE 60", 18, 27);
        ctx.fillText("ENEMIES : " + enemies.length, 18, 47);
        ctx.fillText("KILLS : " + defeatedEnemies, 18, 65);

        // スマホ：タイマーを上部中央に配置
        const timerText = "TIME : " + Math.floor(GAME.elapsed) + "s";

        ctx.font = "bold 17px monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        ctx.fillStyle = "rgba(0,0,0,0.9)";
        ctx.fillRect(WIDTH / 2 - 65, 85, 130, 38);

        ctx.fillStyle = "#ffffff";
        ctx.fillText(timerText, WIDTH / 2, 104);

        ctx.textAlign = "left";
        ctx.textBaseline = "alphabetic";

        drawPlayerHP();
        drawExperienceBar();

    } else {

        // PC版は従来の配置を維持
        ctx.fillRect(15, 15, 205, 75);

        ctx.fillStyle = "#ffffff";
        ctx.font = "14px monospace";
        ctx.textAlign = "left";

        ctx.fillText("ROGUE 60", 28, 35);
        ctx.fillText("ENEMIES : " + enemies.length, 28, 55);
        ctx.fillText("KILLS : " + defeatedEnemies, 28, 75);

        const timerText = "TIME : " + Math.floor(GAME.elapsed) + "s";

        ctx.font = "bold 18px monospace";

        const timerWidth = ctx.measureText(timerText).width;
        const panelWidth = timerWidth + 30;
        const panelHeight = 42;

        const panelX = (WIDTH - panelWidth) / 2;
        const panelY = 15;

        ctx.fillStyle = "rgba(0,0,0,0.85)";
        ctx.fillRect(panelX, panelY, panelWidth, panelHeight);

        ctx.fillStyle = "#ffffff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        ctx.fillText(timerText, WIDTH / 2, panelY + panelHeight / 2);

        ctx.textAlign = "left";
        ctx.textBaseline = "alphabetic";

        drawPlayerHP();
        drawExperienceBar();
    }
}

// ========================================
// VIRTUAL JOYSTICK DISPLAY
// ========================================

function getJoystickBaseX() {
    return WIDTH < HEIGHT ? 80 : 95;
}

function getJoystickBaseY() {
    return HEIGHT - 130;
}

function drawJoystick() {

    // タッチ操作に対応した端末だけ表示
    if (navigator.maxTouchPoints <= 0) return;

const baseX = getJoystickBaseX();
const baseY = getJoystickBaseY();

    const knobX = joystick.active ? joystick.x : baseX;
    const knobY = joystick.active ? joystick.y : baseY;

    ctx.save();

    // スティックの土台
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(baseX, baseY, joystick.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.7;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 3;
    ctx.stroke();

    // 操作用の円
    ctx.globalAlpha = 0.75;
    ctx.fillStyle = "#55d6ff";
    ctx.beginPath();
    ctx.arc(knobX, knobY, 23, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 1;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.restore();
}

  // ========================================
  // DRAW
  // ========================================

function draw() {

    ctx.clearRect(0, 0, WIDTH, HEIGHT);

    drawBackground();
    drawProjectiles();
    drawPlayerProjectiles();
    drawEffects();
    drawEnemies();
    drawPlayer();
    drawHUD();

    // 仮想スティック
    drawJoystick();
}

  // ========================================
  // GAME UPDATE
  // ========================================

  function update(delta) {

    if (GAME.state !== "playing") return;

    GAME.elapsed += delta;

    // 60秒到達
    if (GAME.elapsed >= SURVIVAL_TIME) {
      gameClear();
      return;
    }

    updateDifficulty();

    updatePlayer(delta);

    GAME.spawnTimer += delta;

    if (GAME.spawnTimer >= GAME.spawnInterval) {
      GAME.spawnTimer = 0;
      spawnEnemy();
    }

    updateEnemies(delta);

    updateProjectiles(delta);

    if (GAME.state !== "playing") return;

    updateAutoAttack(delta);

    updatePlayerProjectiles(delta);

    if (GAME.state !== "playing") return;

    updateEffects(delta);

    checkCollisions();
  }

  // ========================================
  // GAME LOOP
  // ========================================

  function loop(timestamp) {

    const delta = Math.min(
      (timestamp - GAME.lastTime) / 1000,
      0.05
    );

    GAME.lastTime = timestamp;

    update(delta);
    draw();

    requestAnimationFrame(loop);
  }

  // ========================================
  // START / RESTART GAME
  // ========================================

function startGame() {

    player.x = WIDTH / 2;
    player.y = HEIGHT / 2;

    player.hp = 100;
    player.maxHp = 100;
    player.speed = 230;

    player.attackDamage = 10;
    player.attackInterval = 0.65;
    player.attackTimer = 0;

    player.level = 1;
    player.exp = 0;
    player.nextExp = 20;
    player.expMultiplier = 1;

    player.criticalChance = 0;
    player.doubleShot = 1;
    player.regen = 0;
    player.regenTimer = 0;

    player.invulnerableTimer = 0;

    enemies.length = 0;
    projectiles.length = 0;
    playerProjectiles.length = 0;
    effects.length = 0;

    defeatedEnemies = 0;
    pendingLevelUps = 0;

    GAME.elapsed = 0;
    GAME.spawnTimer = 0;
    GAME.spawnInterval = 1.5;
    GAME.maxEnemies = 12;
    GAME.state = "playing";

    // 分析データ：新しいセッションを開始
    analyticsSessionId = crypto.randomUUID();
    analyticsFinishSent = false;

    sendAnalyticsEvent("start");

    resetInput();

    titleOverlay.hidden = true;
    pauseOverlay.hidden = true;
    gameOverOverlay.hidden = true;
    levelUpOverlay.hidden = true;
    gameClearOverlay.hidden = true;

    spawnEnemy();
}

  // ========================================
  // PAUSE
  // ========================================

  function togglePause() {

    if (GAME.state === "playing") {

      GAME.state = "paused";
      pauseOverlay.hidden = false;

    } else if (GAME.state === "paused") {

      GAME.state = "playing";
      pauseOverlay.hidden = true;
    }
  }

  // ========================================
  // KEYBOARD
  // ========================================

  window.addEventListener("keydown", (event) => {

    keys[event.key] = true;

    if (
      ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)
    ) {
      event.preventDefault();
    }

    if (event.key === "Escape") {
      togglePause();
    }
  });

  window.addEventListener("keyup", (event) => {
    keys[event.key] = false;
  });

  window.addEventListener("blur", resetInput);

  // ========================================
  // TOUCH JOYSTICK
  // ========================================

  function getCanvasPosition(event) {

    const rect = canvas.getBoundingClientRect();

    return {
      x: (event.clientX - rect.left) * WIDTH / rect.width,
      y: (event.clientY - rect.top) * HEIGHT / rect.height
    };
  }

canvas.addEventListener("pointerdown", (event) => {

    const pos = getCanvasPosition(event);

    if (GAME.state !== "playing") {
        return;
    }

    const distance = Math.sqrt(
Math.pow(pos.x - getJoystickBaseX(), 2) +
Math.pow(pos.y - getJoystickBaseY(), 2)
    );

    if (distance > joystick.radius * 1.8) {
        return;
    }

    joystick.active = true;
    joystick.pointerId = event.pointerId;

joystick.originX = getJoystickBaseX();
joystick.originY = getJoystickBaseY();
joystick.x = getJoystickBaseX();
joystick.y = getJoystickBaseY();

    joystick.dx = 0;
    joystick.dy = 0;

    canvas.setPointerCapture(event.pointerId);
});

  canvas.addEventListener("pointermove", (event) => {

    if (
      !joystick.active ||
      event.pointerId !== joystick.pointerId
    ) {
      return;
    }

    const pos = getCanvasPosition(event);

    let dx = pos.x - joystick.originX;
    let dy = pos.y - joystick.originY;

    const distance = Math.sqrt(dx * dx + dy * dy);

    if (distance > joystick.radius) {
      dx = dx / distance * joystick.radius;
      dy = dy / distance * joystick.radius;
    }

    joystick.x = joystick.originX + dx;
    joystick.y = joystick.originY + dy;

    joystick.dx = dx / joystick.radius;
    joystick.dy = dy / joystick.radius;
  });

  function endJoystick(event) {

    if (event.pointerId !== joystick.pointerId) return;

    joystick.active = false;
    joystick.pointerId = null;

    joystick.dx = 0;
    joystick.dy = 0;
  }

  canvas.addEventListener("pointerup", endJoystick);
  canvas.addEventListener("pointercancel", endJoystick);

  // ========================================
  // BUTTON EVENTS
  // ========================================

  startButton.addEventListener("click", startGame);
  pauseButton.addEventListener("click", togglePause);
  resumeButton.addEventListener("click", togglePause);
  restartButton.addEventListener("click", startGame);
  clearRestartButton.addEventListener("click", startGame);

  // ========================================
  // INITIALIZE
  // ========================================

  resizeCanvas();

  GAME.lastTime = performance.now();

  requestAnimationFrame(loop);

})();