(function attachNeonTowerEngine(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.NeonTowerEngine = api;
})(typeof globalThis === "undefined" ? this : globalThis, function createNeonTowerEngine() {
  "use strict";

  const ZONES = Object.freeze([
    Object.freeze({ id: "city", name: "Ciudad", from: 1, to: 4 }),
    Object.freeze({ id: "clouds", name: "Nubes", from: 5, to: 9 }),
    Object.freeze({ id: "storm", name: "Tormenta", from: 10, to: 14 }),
    Object.freeze({ id: "atmosphere", name: "Alta atmósfera", from: 15, to: 19 }),
    Object.freeze({ id: "space", name: "Espacio", from: 20, to: Infinity }),
  ]);

  const DEFAULTS = Object.freeze({
    blockHeight: 32,
    baseHeight: 44,
    initialWidthRatio: 0.43,
    minInitialWidth: 96,
    maxInitialWidth: 300,
    sideMargin: 24,
    dropDistance: 150,
    perfectTolerance: 3.25,
    minimumVisibleWidth: 8,
    citySpeed: 88,
    cloudSpeed: 112,
    stormSpeed: 126,
    atmosphereSpeed: 135,
    spaceSpeed: 145,
    speedPerFloor: 2.25,
    maxSpeed: 330,
    cityGravity: 1050,
    cloudGravity: 1050,
    stormGravity: 1050,
    atmosphereGravity: 880,
    spaceGravity: 365,
    windMaxAcceleration: 172,
    cloudWindScale: 0.16,
    stormWindScale: 1,
    atmosphereWindScale: 0.42,
    windWaveSlow: 0.18,
    windWaveFast: 0.43,
    swingFrequency: 1.65,
    swingMaxTilt: 0.035,
    citySwingAmplitude: 5,
    cloudSwingAmplitude: 7,
    stormSwingAmplitude: 13,
    atmosphereSwingAmplitude: 9,
    spaceSwingAmplitude: 5,
    windSwingBonus: 5,
    cameraFollow: 4.2,
    landingScreenRatio: 0.71,
    bestScoreKey: "december-neon-tower-best-score-v1",
  });

  function normalizeConfig(overrides = {}) {
    return { ...DEFAULTS, ...overrides };
  }

  function zoneForFloor(floor) {
    const value = Math.max(1, Math.floor(Number(floor) || 1));
    return ZONES.find((zone) => value >= zone.from && value <= zone.to) || ZONES[ZONES.length - 1];
  }

  function speedForFloor(floor, config = DEFAULTS) {
    const zone = zoneForFloor(floor);
    const base = {
      city: config.citySpeed,
      clouds: config.cloudSpeed,
      storm: config.stormSpeed,
      atmosphere: config.atmosphereSpeed,
      space: config.spaceSpeed,
    }[zone.id];
    const ramp = zone.id === "space" ? Math.max(0, floor - 20) * config.speedPerFloor : 0;
    return Math.min(config.maxSpeed, base + ramp);
  }

  function gravityForFloor(floor, config = DEFAULTS) {
    const zone = zoneForFloor(floor);
    return {
      city: config.cityGravity,
      clouds: config.cloudGravity,
      storm: config.stormGravity,
      atmosphere: config.atmosphereGravity,
      space: config.spaceGravity,
    }[zone.id];
  }

  function windForFloor(floor, elapsed, config = DEFAULTS) {
    const zone = zoneForFloor(floor);
    const wave = Math.sin(elapsed * config.windWaveFast) * 0.64
      + Math.sin(elapsed * config.windWaveSlow + 1.15) * 0.36;
    if (zone.id === "clouds") return wave * config.windMaxAcceleration * config.cloudWindScale;
    if (zone.id === "storm") return wave * config.windMaxAcceleration * config.stormWindScale;
    if (zone.id === "atmosphere") return wave * config.windMaxAcceleration * config.atmosphereWindScale;
    return 0;
  }

  function swingAmplitudeForFloor(floor, wind, config = DEFAULTS) {
    const zone = zoneForFloor(floor);
    const base = {
      city: config.citySwingAmplitude,
      clouds: config.cloudSwingAmplitude,
      storm: config.stormSwingAmplitude,
      atmosphere: config.atmosphereSwingAmplitude,
      space: config.spaceSwingAmplitude,
    }[zone.id];
    const gustScale = zone.id === "storm" || zone.id === "atmosphere"
      ? Math.min(1, Math.abs(wind) / Math.max(1, config.windMaxAcceleration))
      : 0;
    return base + gustScale * config.windSwingBonus;
  }

  function bestFromStorage(storage, config = DEFAULTS) {
    try {
      const value = Number(storage?.getItem(config.bestScoreKey));
      return Number.isSafeInteger(value) && value > 0 ? value : 0;
    } catch {
      return 0;
    }
  }

  function saveBestToStorage(storage, score, config = DEFAULTS) {
    const best = Math.max(0, Math.floor(Number(score) || 0));
    try {
      storage?.setItem(config.bestScoreKey, String(best));
      return true;
    } catch {
      return false;
    }
  }

  function makeActive(game, direction = 1) {
    const top = game.blocks[game.blocks.length - 1];
    const left = game.config.sideMargin;
    const right = Math.max(left, game.width - game.config.sideMargin - top.width);
    const nextFloor = game.floor + 1;
    const travelDirection = direction || (nextFloor % 2 === 1 ? 1 : -1);
    const amplitude = Math.min(swingAmplitudeForFloor(nextFloor, game.windAcceleration, game.config), (right - left) / 2);
    const carrierLeft = left + amplitude;
    const carrierRight = right - amplitude;
    const swingPhase = nextFloor * 0.71 + 0.3;
    const swingOffset = Math.sin(game.elapsed * game.config.swingFrequency + swingPhase) * amplitude;
    const carrierX = travelDirection > 0 ? carrierLeft : carrierRight;
    return {
      x: Math.max(left, Math.min(right, carrierX + swingOffset)),
      carrierX,
      swingOffset,
      swingAmplitude: amplitude,
      swingPhase,
      tilt: Math.sin(game.elapsed * game.config.swingFrequency + swingPhase) * game.config.swingMaxTilt,
      releasedTilt: 0,
      fallTime: 0,
      y: game.topY + game.config.dropDistance,
      width: top.width,
      height: game.config.blockHeight,
      direction: travelDirection,
      speed: speedForFloor(nextFloor, game.config),
      phase: "moving",
      vy: 0,
      vx: 0,
      dropWind: 0,
    };
  }

  function createGame(width, height, options = {}) {
    const config = normalizeConfig(options.config);
    const safeWidth = Math.max(180, Number(width) || 390);
    const safeHeight = Math.max(320, Number(height) || 700);
    const baseWidth = Math.max(config.minInitialWidth, Math.min(config.maxInitialWidth, safeWidth * config.initialWidthRatio));
    const baseX = (safeWidth - baseWidth) / 2;
    const game = {
      config,
      width: safeWidth,
      height: safeHeight,
      status: "playing",
      floor: 0,
      score: 0,
      bestScore: Math.max(0, Math.floor(Number(options.bestScore) || 0)),
      streak: 0,
      elapsed: 0,
      topY: config.baseHeight,
      craneMastX: baseX + baseWidth + Math.min(17, Math.max(6, baseWidth * 0.055)) + 24,
      cameraY: 0,
      windAcceleration: 0,
      blocks: [{ x: baseX, y: 0, width: baseWidth, height: config.baseHeight, base: true }],
      active: null,
      lastEvent: null,
    };
    game.active = makeActive(game, 1);
    return game;
  }

  function releaseBlock(game) {
    if (!game || game.status !== "playing" || game.active?.phase !== "moving") return false;
    const floor = game.floor + 1;
    const zone = zoneForFloor(floor);
    const wind = zone.id === "clouds" || zone.id === "storm" || zone.id === "atmosphere"
      ? game.windAcceleration
      : 0;
    game.active.phase = "falling";
    game.active.vy = 0;
    game.active.vx = 0;
    game.active.fallTime = 0;
    game.active.releasedTilt = game.active.tilt || 0;
    game.active.dropWind = wind;
    game.lastEvent = { type: "release", floor, wind };
    return true;
  }

  function resolveLanding(game) {
    const active = game.active;
    const top = game.blocks[game.blocks.length - 1];
    const left = Math.max(top.x, active.x);
    const right = Math.min(top.x + top.width, active.x + active.width);
    const overlap = right - left;
    if (overlap <= 0) {
      game.status = "gameover";
      game.lastEvent = {
        type: "miss",
        floor: game.floor + 1,
        x: active.x,
        width: active.width,
        y: active.y,
        height: active.height,
        vy: active.vy,
        tilt: active.tilt || 0,
      };
      game.active = null;
      return game.lastEvent;
    }

    const landingY = game.topY;
    const sourceX = active.x;
    const sourceRight = active.x + active.width;
    const perfect = Math.abs(active.x - top.x) <= game.config.perfectTolerance;
    const placedX = perfect ? top.x : left;
    const placedWidth = perfect ? top.width : overlap;
    const leftOverhang = Math.max(0, top.x - active.x);
    const rightOverhang = Math.max(0, active.x + active.width - (top.x + top.width));
    let points = 100;
    let bonus = 0;
    if (perfect) {
      points += 150;
      game.streak++;
      if (game.streak === 3) bonus += 300;
      if (game.streak === 5) bonus += 500;
    } else {
      game.streak = 0;
    }
    points += bonus;
    const placedFloor = game.floor + 1;
    game.score += points;
    game.bestScore = Math.max(game.bestScore, game.score);
    game.blocks.push({ x: placedX, y: landingY, width: placedWidth, height: active.height, perfect, floor: placedFloor });
    if (game.blocks.length > 120) game.blocks.splice(0, game.blocks.length - 120);
    game.topY += active.height;
    game.floor = placedFloor;
    game.active = makeActive(game, placedFloor % 2 === 1 ? -1 : 1);
    game.lastEvent = {
      type: "placed",
      floor: placedFloor,
      perfect,
      streak: game.streak,
      points,
      bonus,
      score: game.score,
      leftOverhang,
      rightOverhang,
      x: placedX,
      width: placedWidth,
      sourceX,
      sourceRight,
      landingY,
      zone: zoneForFloor(placedFloor).id,
    };
    return game.lastEvent;
  }

  function stepGame(game, deltaSeconds) {
    if (!game || game.status !== "playing") return [];
    const dt = Math.min(0.05, Math.max(0, Number(deltaSeconds) || 0));
    if (dt <= 0) return [];
    game.elapsed += dt;
    const nextFloor = game.floor + 1;
    const targetWind = windForFloor(nextFloor, game.elapsed, game.config);
    const windBlend = 1 - Math.exp(-dt * 1.8);
    game.windAcceleration += (targetWind - game.windAcceleration) * windBlend;

    const active = game.active;
    if (active?.phase === "moving") {
      const left = game.config.sideMargin;
      const right = Math.max(left, game.width - game.config.sideMargin - active.width);
      const amplitude = Math.min(swingAmplitudeForFloor(nextFloor, game.windAcceleration, game.config), (right - left) / 2);
      const carrierLeft = left + amplitude;
      const carrierRight = right - amplitude;
      active.swingAmplitude = amplitude;
      active.carrierX += active.direction * active.speed * dt;
      if (active.carrierX >= carrierRight) { active.carrierX = carrierRight; active.direction = -1; }
      if (active.carrierX <= carrierLeft) { active.carrierX = carrierLeft; active.direction = 1; }
      const swing = game.elapsed * game.config.swingFrequency + active.swingPhase;
      active.swingOffset = Math.sin(swing) * amplitude;
      active.x = Math.max(left, Math.min(right, active.carrierX + active.swingOffset));
      active.tilt = Math.sin(swing) * game.config.swingMaxTilt;
    } else if (active?.phase === "falling") {
      active.fallTime += dt;
      const gravity = gravityForFloor(nextFloor, game.config);
      active.y -= active.vy * dt + 0.5 * gravity * dt * dt;
      active.vy += gravity * dt;
      active.x += active.vx * dt + 0.5 * active.dropWind * dt * dt;
      active.vx += active.dropWind * dt;
      active.tilt = active.releasedTilt * Math.exp(-active.fallTime * 2.6);
      if (active.y <= game.topY) return [resolveLanding(game)];
    }

    const groundY = game.height - 70;
    const landingY = game.height * game.config.landingScreenRatio;
    const desiredCamera = Math.max(0, game.topY - (groundY - landingY));
    const cameraBlend = 1 - Math.exp(-dt * game.config.cameraFollow);
    game.cameraY += (desiredCamera - game.cameraY) * cameraBlend;
    return [];
  }

  function resizeGame(game, width, height) {
    const nextWidth = Math.max(180, Number(width) || game.width);
    const nextHeight = Math.max(320, Number(height) || game.height);
    const scaleX = nextWidth / game.width;
    for (const block of game.blocks) {
      block.x *= scaleX;
      block.width *= scaleX;
    }
    if (game.active) {
      game.active.x *= scaleX;
      game.active.carrierX *= scaleX;
      game.active.swingOffset *= scaleX;
      game.active.swingAmplitude *= scaleX;
      game.active.width *= scaleX;
      game.active.speed = speedForFloor(game.floor + 1, game.config);
    }
    game.craneMastX *= scaleX;
    game.width = nextWidth;
    game.height = nextHeight;
    return game;
  }

  return Object.freeze({
    DEFAULTS,
    ZONES,
    createGame,
    releaseBlock,
    stepGame,
    resizeGame,
    zoneForFloor,
    speedForFloor,
    gravityForFloor,
    windForFloor,
    swingAmplitudeForFloor,
    bestFromStorage,
    saveBestToStorage,
  });
});
