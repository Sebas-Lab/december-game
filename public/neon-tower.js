(() => {
  "use strict";
  const Engine = window.NeonTowerEngine;
  const canvas = document.querySelector("#neon-canvas");
  const context = canvas.getContext("2d", { alpha: false });
  const field = document.querySelector(".neon-playfield");
  const gameRoot = document.querySelector("#neon-game");
  const scoreElement = document.querySelector("#neon-score");
  const bestElement = document.querySelector("#neon-best");
  const floorElement = document.querySelector("#neon-floor");
  const streakElement = document.querySelector("#neon-streak");
  const zoneElement = document.querySelector("#neon-zone");
  const zoneDot = document.querySelector(".zone-dot");
  const zoneToast = document.querySelector("#neon-zone-toast");
  const zoneToastName = document.querySelector("#neon-zone-toast-name");
  const perfectToast = document.querySelector("#neon-perfect-toast");
  const windPanel = document.querySelector("#neon-wind");
  const windArrow = document.querySelector("#neon-wind-arrow");
  const windStrength = document.querySelector("#neon-wind-strength");
  const statusElement = document.querySelector("#neon-status");
  const gameOver = document.querySelector("#neon-game-over");
  const finalScore = document.querySelector("#neon-final-score");
  const resultDetail = document.querySelector("#neon-result-detail");
  const restartButton = document.querySelector("#neon-restart");
  const backLinks = [...document.querySelectorAll(".neon-back, .neon-secondary-link")];

  const palettes = [
    { top: "#11122d", bottom: "#191438", glow: "#58f2d8", haze: "#b056ff" },
    { top: "#132744", bottom: "#536287", glow: "#91f6ff", haze: "#d9e8ff" },
    { top: "#171b31", bottom: "#293b59", glow: "#68dfff", haze: "#7894c8" },
    { top: "#1d2850", bottom: "#7567b2", glow: "#d3c5ff", haze: "#f2c9ff" },
    { top: "#050718", bottom: "#0c1031", glow: "#76f6ff", haze: "#7860e8" },
  ];
  const paletteStops = [1, 5, 10, 15, 20];
  let pixelRatio = 1;
  let game = null;
  let storedBest = 0;
  let previousFrame = 0;
  let previousZone = "city";
  let particles = [];
  let toastTimer = 0;
  let perfectTimer = 0;
  let randomSeed = 271828;

  function random() {
    randomSeed = (randomSeed * 1664525 + 1013904223) >>> 0;
    return randomSeed / 4294967296;
  }

  function safeStorage() {
    try { return window.localStorage; } catch { return null; }
  }

  function hexToRgb(hex) {
    const value = hex.replace("#", "");
    return { r: parseInt(value.slice(0, 2), 16), g: parseInt(value.slice(2, 4), 16), b: parseInt(value.slice(4, 6), 16) };
  }

  function blendColor(first, second, amount) {
    const a = hexToRgb(first);
    const b = hexToRgb(second);
    const t = Math.max(0, Math.min(1, amount));
    return `rgb(${Math.round(a.r + (b.r - a.r) * t)} ${Math.round(a.g + (b.g - a.g) * t)} ${Math.round(a.b + (b.b - a.b) * t)})`;
  }

  function currentPalette(floor) {
    for (let index = 1; index < palettes.length; index++) {
      const edge = paletteStops[index];
      const start = edge - 1;
      const end = edge + 1;
      if (floor < start) return palettes[index - 1];
      if (floor < end) {
        const amount = (floor - start) / (end - start);
        return Object.fromEntries(Object.keys(palettes[index - 1]).map((key) => [
          key,
          blendColor(palettes[index - 1][key], palettes[index][key], amount),
        ]));
      }
    }
    return palettes[palettes.length - 1];
  }

  function resizeCanvas() {
    const rect = field.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    const oldWidth = game?.width;
    pixelRatio = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    canvas.width = Math.round(rect.width * pixelRatio);
    canvas.height = Math.round(rect.height * pixelRatio);
    canvas.style.width = `${rect.width}px`;
    canvas.style.height = `${rect.height}px`;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    if (game && oldWidth) Engine.resizeGame(game, rect.width, rect.height);
    else startGame(rect.width, rect.height);
  }

  function startGame(width, height) {
    storedBest = Engine.bestFromStorage(safeStorage());
    game = Engine.createGame(width, height, { bestScore: storedBest });
    particles = [];
    previousZone = Engine.zoneForFloor(1).id;
    gameOver.hidden = true;
    updateHud();
    statusElement.textContent = "Suelta el bloque cuando coincida con la torre.";
  }

  function showToast(element, duration) {
    element.hidden = false;
    element.style.animation = "none";
    void element.offsetWidth;
    element.style.animation = "";
    window.clearTimeout(element === zoneToast ? toastTimer : perfectTimer);
    const timer = window.setTimeout(() => { element.hidden = true; }, duration);
    if (element === zoneToast) toastTimer = timer;
    else perfectTimer = timer;
  }

  function handleEvents(events) {
    for (const event of events) {
      if (event.type === "placed") {
        if (event.leftOverhang > 0) addDebris(event.sourceX, event.landingY, event.leftOverhang, "left");
        if (event.rightOverhang > 0) addDebris(event.sourceRight - event.rightOverhang, event.landingY, event.rightOverhang, "right");
        addSparks(event.x + event.width / 2, event.landingY, event.perfect ? 18 : 8);
        if (event.perfect) {
          showToast(perfectToast, 850);
          statusElement.textContent = event.bonus ? `¡Perfecto! +${event.points} puntos · bonus de racha +${event.bonus}.` : `¡Perfecto! +${event.points} puntos.`;
        } else {
          statusElement.textContent = `Bloque colocado · +${event.points} puntos. La torre se estrechó.`;
        }
        updateHud();
        const zone = Engine.zoneForFloor(game.floor + 1);
        if (zone.id !== previousZone) {
          previousZone = zone.id;
          zoneToastName.textContent = zone.name.toLocaleUpperCase("es");
          showToast(zoneToast, 2_100);
          statusElement.textContent = `Nueva zona: ${zone.name}. La partida continúa.`;
        }
        if (game.score > storedBest) {
          storedBest = game.score;
          Engine.saveBestToStorage(safeStorage(), storedBest);
        }
      } else if (event.type === "miss") {
        addSparks(event.x + event.width / 2, game.topY, 28, true);
        finishGame();
      }
    }
  }

  function addSparks(worldX, worldY, count, fall = false) {
    const palette = currentPalette(game.floor + 1);
    for (let index = 0; index < count; index++) {
      const angle = random() * Math.PI * 2;
      const speed = 38 + random() * (fall ? 180 : 120);
      particles.push({
        x: worldX,
        y: worldY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (fall ? 15 : 38),
        life: 0.35 + random() * 0.5,
        maxLife: 0.8,
        size: 1.5 + random() * 3.5,
        color: random() > 0.4 ? palette.glow : "#ffe99a",
      });
    }
  }

  function addDebris(worldX, worldY, width, side) {
    const count = Math.max(3, Math.min(12, Math.round(width / 6)));
    for (let index = 0; index < count; index++) {
      const spread = Math.max(8, width);
      particles.push({
        x: worldX + (side === "left" ? -random() * spread : random() * spread),
        y: worldY,
        vx: (side === "left" ? -1 : 1) * (26 + random() * 72),
        vy: -30 - random() * 105,
        life: 0.55 + random() * 0.35,
        maxLife: 0.9,
        size: 2 + random() * 5,
        color: random() > 0.5 ? "#ffad68" : "#75fff0",
      });
    }
  }

  function updateParticles(dt) {
    for (const particle of particles) {
      particle.life -= dt;
      particle.vy += 280 * dt;
      particle.x += particle.vx * dt;
      particle.y -= particle.vy * dt;
    }
    particles = particles.filter((particle) => particle.life > 0);
  }

  function updateHud() {
    if (!game) return;
    scoreElement.textContent = game.score.toLocaleString("es");
    bestElement.textContent = Math.max(storedBest, game.bestScore).toLocaleString("es");
    floorElement.textContent = String(game.floor);
    streakElement.textContent = String(game.streak);
    const zone = Engine.zoneForFloor(game.floor + 1);
    zoneElement.textContent = zone.name;
    gameRoot.dataset.zone = zone.id;
    const strength = Math.abs(game.windAcceleration);
    windPanel.hidden = zone.id !== "storm";
    windArrow.textContent = strength < 4 ? "↔" : game.windAcceleration >= 0 ? "→" : "←";
    windArrow.setAttribute("aria-label", strength < 4 ? "Viento en calma" : game.windAcceleration >= 0 ? "Viento hacia la derecha" : "Viento hacia la izquierda");
    windStrength.textContent = `${Math.round(Math.min(100, strength / game.config.windMaxAcceleration * 100))}%`;
    zoneDot.style.background = currentPalette(game.floor + 1).glow;
    zoneDot.style.boxShadow = `0 0 10px ${currentPalette(game.floor + 1).glow}`;
  }

  function finishGame() {
    game.status = "gameover";
    finalScore.textContent = game.score.toLocaleString("es");
    resultDetail.textContent = `${game.floor} ${game.floor === 1 ? "piso" : "pisos"} · racha perfecta ${game.streak} · récord ${storedBest.toLocaleString("es")}`;
    statusElement.textContent = "La torre cayó. Inténtalo otra vez.";
    gameOver.hidden = false;
    updateHud();
  }

  function release() {
    if (!game || game.status !== "playing") return;
    if (Engine.releaseBlock(game)) statusElement.textContent = "¡Bloque soltado! Ajusta el siguiente al ritmo.";
  }

  function roundedRect(ctx, x, y, width, height, radius) {
    const r = Math.max(0, Math.min(radius, width / 2, height / 2));
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, r);
  }

  function drawSky(palette, width, height) {
    const gradient = context.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, palette.top);
    gradient.addColorStop(1, palette.bottom);
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
    const glow = context.createRadialGradient(width * 0.55, height * 0.43, 10, width * 0.55, height * 0.43, width * 0.78);
    glow.addColorStop(0, palette.haze);
    glow.addColorStop(1, "#05061100");
    context.save();
    context.globalAlpha = 0.12;
    context.fillStyle = glow;
    context.fillRect(0, 0, width, height);
    context.restore();
  }

  function drawStars(width, height, intensity) {
    if (intensity <= 0.01) return;
    context.save();
    for (let index = 0; index < 92; index++) {
      const x = ((index * 97.3 + 31) % width);
      const y = ((index * 53.7 + 13) % (height * 0.78));
      const blink = 0.55 + 0.45 * Math.sin(game.elapsed * (0.8 + (index % 5) * 0.15) + index);
      context.globalAlpha = intensity * (0.28 + blink * 0.62);
      context.fillStyle = index % 9 === 0 ? "#b8fff9" : "#e6e8ff";
      const size = index % 11 === 0 ? 2 : 1.15;
      context.fillRect(x, y, size, size);
    }
    context.restore();
  }

  function drawCity(width, height, opacity) {
    if (opacity <= 0.02) return;
    const ground = height - 14 + ((game.cameraY * 0.12) % 80);
    context.save();
    context.globalAlpha = opacity;
    for (let index = 0; index < 18; index++) {
      context.globalAlpha = opacity;
      const buildingWidth = 29 + (index * 17 % 31);
      const buildingHeight = 48 + (index * 39 % 116);
      const x = index * width / 17 - 18;
      const y = ground - buildingHeight;
      context.fillStyle = index % 3 === 0 ? "#11152e" : "#0b1027";
      context.fillRect(x, y, buildingWidth, buildingHeight);
      context.strokeStyle = index % 4 === 0 ? "#8e60ff6b" : "#4debd248";
      context.lineWidth = 1;
      context.strokeRect(x + 0.5, y + 0.5, buildingWidth - 1, buildingHeight - 1);
      for (let row = 0; row < Math.floor(buildingHeight / 13); row++) {
        for (let column = 0; column < Math.floor(buildingWidth / 11); column++) {
          if ((index * 7 + row * 3 + column * 5) % 4 === 0) continue;
          context.fillStyle = (row + column + index) % 5 === 0 ? "#ffcf7a" : "#56e9dd";
          context.globalAlpha = opacity * (0.34 + 0.32 * Math.sin(game.elapsed * 1.7 + index + row));
          context.fillRect(x + 6 + column * 11, y + 7 + row * 13, 4, 6);
        }
      }
    }
    context.restore();
  }

  function drawCloud(x, y, scale, alpha, color) {
    context.save();
    context.globalAlpha = alpha;
    context.fillStyle = color;
    context.beginPath();
    context.ellipse(x, y, 42 * scale, 12 * scale, 0, 0, Math.PI * 2);
    context.ellipse(x - 19 * scale, y - 7 * scale, 19 * scale, 14 * scale, 0, 0, Math.PI * 2);
    context.ellipse(x + 7 * scale, y - 12 * scale, 25 * scale, 19 * scale, 0, 0, Math.PI * 2);
    context.ellipse(x + 28 * scale, y - 4 * scale, 20 * scale, 13 * scale, 0, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function drawClouds(width, height, opacity, foreground = false) {
    if (opacity <= 0.01) return;
    const colors = foreground ? "#d7efff" : "#a9c3e7";
    for (let index = 0; index < 8; index++) {
      const speed = foreground ? 21 : 8;
      let x = ((index * width / 6 + game.elapsed * speed + width) % (width + 160)) - 80;
      let y = height * (0.13 + (index % 4) * 0.125) + Math.sin(game.elapsed * 0.24 + index * 2.2) * 10;
      if (foreground && y > height * 0.62) y = height * 0.54;
      drawCloud(x, y, 0.52 + (index % 3) * 0.18, opacity * (foreground ? 0.19 : 0.34), colors);
    }
  }

  function drawRain(width, height, opacity) {
    if (opacity <= 0.01) return;
    context.save();
    context.strokeStyle = "#a7d9ff";
    context.lineWidth = 1;
    context.globalAlpha = opacity * 0.45;
    for (let index = 0; index < 90; index++) {
      const x = (index * 47 + game.elapsed * (70 + (index % 5) * 9) + width) % width;
      const y = (index * 83 + game.elapsed * (190 + index % 4 * 25)) % height;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x - 5 - game.windAcceleration * 0.02, y + 12 + index % 9);
      context.stroke();
    }
    context.restore();
  }

  function drawEarth(width, height, opacity) {
    if (opacity <= 0.01) return;
    context.save();
    const centerX = width * 0.52;
    const centerY = height + 78;
    const radius = Math.max(width * 0.48, height * 0.7);
    context.globalAlpha = opacity;
    context.shadowColor = "#66b6ff";
    context.shadowBlur = 24;
    const gradient = context.createRadialGradient(centerX - radius * 0.2, centerY - radius * 0.75, 8, centerX, centerY, radius);
    gradient.addColorStop(0, "#70c9ff");
    gradient.addColorStop(0.4, "#2673bd");
    gradient.addColorStop(1, "#121b57");
    context.fillStyle = gradient;
    context.beginPath();
    context.arc(centerX, centerY, radius, Math.PI, Math.PI * 2);
    context.fill();
    context.shadowBlur = 0;
    context.strokeStyle = "#a1f2ff";
    context.lineWidth = 2;
    context.beginPath();
    context.arc(centerX, centerY, radius, Math.PI, Math.PI * 2);
    context.stroke();
    context.globalAlpha *= 0.25;
    context.fillStyle = "#a9fff4";
    for (let index = 0; index < 12; index++) {
      const x = ((index * 91 + 31) % width);
      const y = height - 19 - (index % 4) * 7;
      context.fillRect(x, y, 3, 2);
    }
    context.restore();
  }

  function worldBottomToScreen(worldY, height) {
    return height - 70 - worldY + game.cameraY;
  }

  function drawBlock(block, palette, active = false) {
    const width = block.width;
    const height = block.height;
    const bottom = worldBottomToScreen(block.y, canvas.clientHeight);
    const x = block.x;
    const y = bottom - height;
    if (y > canvas.clientHeight + 30 || bottom < -40 || width <= 0) return;
    context.save();
    const small = width < 22;
    context.shadowColor = palette.glow;
    context.shadowBlur = active ? 19 : block.base ? 11 : 13;
    context.fillStyle = active ? "#242548" : block.base ? "#141b39" : "#10172f";
    context.strokeStyle = palette.glow;
    context.lineWidth = active ? 2 : 1.5;
    roundedRect(context, x, y, width, height, small ? 2 : 5);
    context.fill();
    context.stroke();
    context.shadowBlur = 0;
    if (!small) {
      const windowWidth = Math.max(3, Math.min(8, width / 16));
      const gap = Math.max(5, Math.min(13, width / 10));
      const count = Math.max(1, Math.min(20, Math.floor((width - 18) / gap)));
      context.fillStyle = active ? "#b9fff2" : block.perfect ? "#99fff0" : "#68deea";
      context.globalAlpha = active ? 0.82 : 0.48;
      for (let index = 0; index < count; index++) {
        const windowX = x + 10 + index * gap;
        if (windowX + windowWidth < x + width - 4) context.fillRect(windowX, y + 7, windowWidth, Math.max(3, height - 14));
      }
    }
    context.restore();
  }

  function drawTower(palette) {
    const height = canvas.clientHeight;
    const top = game.blocks[game.blocks.length - 1];
    const topScreen = worldBottomToScreen(game.topY, height);
    context.save();
    context.strokeStyle = palette.glow;
    context.globalAlpha = 0.42;
    context.shadowColor = palette.glow;
    context.shadowBlur = 8;
    context.beginPath();
    context.moveTo(top.x - 14, topScreen);
    context.lineTo(top.x + top.width + 14, topScreen);
    context.stroke();
    context.restore();
    for (const block of game.blocks) drawBlock(block, palette);
    if (game.active) drawBlock(game.active, palette, true);
  }

  function drawParticles(palette) {
    context.save();
    for (const particle of particles) {
      const alpha = Math.max(0, particle.life / particle.maxLife);
      const x = particle.x;
      const y = worldBottomToScreen(particle.y, canvas.clientHeight);
      context.globalAlpha = alpha;
      context.fillStyle = particle.color || palette.glow;
      context.shadowColor = particle.color || palette.glow;
      context.shadowBlur = 8;
      context.fillRect(x, y, particle.size, particle.size);
    }
    context.restore();
  }

  function draw() {
    if (!game || canvas.clientWidth < 1 || canvas.clientHeight < 1) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const palette = currentPalette(game.floor + 1);
    drawSky(palette, width, height);
    const cloudBlend = Math.max(0, Math.min(1, (game.floor + 1 - 4) / 3));
    const stormBlend = Math.max(0, Math.min(1, (game.floor + 1 - 9) / 3));
    const spaceBlend = Math.max(0, Math.min(1, (game.floor + 1 - 18) / 4));
    drawStars(width, height, Math.max(0, Math.min(1, (game.floor + 1 - 13) / 7)));
    drawCity(width, height, 1 - cloudBlend * 0.45 - spaceBlend * 0.55);
    drawClouds(width, height, cloudBlend * (1 - spaceBlend * 0.5));
    drawClouds(width, height, cloudBlend * 0.42, true);
    drawRain(width, height, stormBlend * (1 - spaceBlend));
    if (game.floor + 1 >= 15) {
      context.save();
      const alpha = Math.max(0, Math.min(1, (game.floor + 1 - 14) / 5));
      context.globalAlpha = alpha * 0.32;
      context.strokeStyle = palette.haze;
      context.lineWidth = 2;
      context.beginPath();
      context.ellipse(width / 2, height + 100, width * 0.8, height * 0.36, 0, Math.PI, Math.PI * 2);
      context.stroke();
      context.restore();
    }
    drawEarth(width, height, spaceBlend);
    const gridAlpha = game.floor + 1 < 20 ? 0.08 : 0.16;
    context.save();
    context.globalAlpha = gridAlpha;
    context.strokeStyle = palette.glow;
    context.lineWidth = 1;
    for (let index = 1; index < 8; index++) {
      const y = height * (0.2 + index * 0.085) + Math.sin(game.elapsed * 0.4 + index) * 2;
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(width, y);
      context.stroke();
    }
    context.restore();
    drawTower(palette);
    drawParticles(palette);
  }

  function frame(timestamp) {
    if (!previousFrame) previousFrame = timestamp;
    const delta = Math.min(0.05, Math.max(0, (timestamp - previousFrame) / 1000));
    previousFrame = timestamp;
    if (game?.status === "playing") {
      const events = Engine.stepGame(game, delta);
      updateParticles(delta);
      handleEvents(events);
      updateHud();
    } else updateParticles(delta);
    draw();
    window.requestAnimationFrame(frame);
  }

  function handleKey(event) {
    if (event.code !== "Space" || event.repeat || event.target?.closest?.("button, a, input")) return;
    event.preventDefault();
    release();
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    event.preventDefault();
    canvas.setPointerCapture?.(event.pointerId);
    release();
  });
  window.addEventListener("keydown", handleKey);
  restartButton.addEventListener("click", () => {
    previousFrame = 0;
    startGame(canvas.clientWidth || field.clientWidth, canvas.clientHeight || field.clientHeight);
  });
  let menuHref = "/host";
  try {
    const backPath = new URLSearchParams(window.location.search).get("back");
    const backUrl = backPath ? new URL(backPath, window.location.origin) : null;
    if (backUrl && backUrl.origin === window.location.origin && backUrl.pathname === "/host") menuHref = `/host${backUrl.search}`;
  } catch {}
  for (const link of backLinks) link.href = menuHref;
  window.addEventListener("resize", resizeCanvas, { passive: true });
  if ("ResizeObserver" in window) new ResizeObserver(resizeCanvas).observe(field);

  resizeCanvas();
  updateHud();
  window.requestAnimationFrame(frame);
})();
