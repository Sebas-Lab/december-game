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
  let debrisBlocks = [];
  let impactTime = 0;
  let edgeFlashUntil = 0;
  let audioContext = null;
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
    debrisBlocks = [];
    impactTime = 0;
    edgeFlashUntil = 0;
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
        impactTime = event.perfect ? 0.2 : 0.1;
        if (event.perfect) {
          edgeFlashUntil = game.elapsed + 0.28;
          playImpact(true);
          showToast(perfectToast, 850);
          statusElement.textContent = event.bonus ? `¡Perfecto! +${event.points} puntos · bonus de racha +${event.bonus}.` : `¡Perfecto! +${event.points} puntos.`;
        } else {
          playImpact(false);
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
        addFallingModule(event);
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
    if (width <= 0) return;
    debrisBlocks.push({
      x: worldX,
      y: worldY,
      width,
      height: game.config.blockHeight,
      vx: (side === "left" ? -1 : 1) * (26 + random() * 24),
      vy: 0,
      tilt: side === "left" ? -0.045 : 0.045,
      spin: (side === "left" ? -1 : 1) * (0.5 + random() * 0.35),
      life: 2.2,
      maxLife: 2.2,
      base: false,
      debris: true,
    });
    addSparks(worldX + width / 2, worldY, Math.max(3, Math.min(8, Math.round(width / 8))), true);
  }

  function addFallingModule(event) {
    const towerCenter = game.blocks.at(-1).x + game.blocks.at(-1).width / 2;
    debrisBlocks.push({
      x: event.x,
      y: event.y,
      width: event.width,
      height: event.height,
      vx: event.x + event.width / 2 < towerCenter ? -32 : 32,
      vy: event.vy || 36,
      tilt: event.tilt || 0,
      spin: event.x + event.width / 2 < towerCenter ? -0.26 : 0.26,
      life: 2.4,
      maxLife: 2.4,
      base: false,
      debris: true,
    });
  }

  function updateDebris(dt) {
    for (const block of debrisBlocks) {
      block.life -= dt;
      block.vy += 900 * dt;
      block.y -= block.vy * dt;
      block.x += block.vx * dt;
      block.tilt += block.spin * dt;
    }
    debrisBlocks = debrisBlocks.filter((block) => block.life > 0 && block.width > 0.5);
    if (debrisBlocks.length > 12) debrisBlocks.splice(0, debrisBlocks.length - 12);
  }

  function ensureAudio() {
    if (audioContext) {
      if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
      return;
    }
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    try {
      audioContext = new AudioContextClass();
      if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
    } catch { audioContext = null; }
  }

  function playImpact(perfect) {
    if (!audioContext || audioContext.state === "closed") return;
    if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
    try {
      const start = audioContext.currentTime;
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = perfect ? "triangle" : "sine";
      oscillator.frequency.setValueAtTime(perfect ? 640 : 390, start);
      oscillator.frequency.exponentialRampToValueAtTime(perfect ? 280 : 210, start + 0.12);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(perfect ? 0.055 : 0.035, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.17);
    } catch {}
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
    const displayedWind = game.active?.phase === "falling" ? game.active.dropWind : game.windAcceleration;
    const strength = Math.abs(displayedWind);
    windPanel.hidden = !["clouds", "storm", "atmosphere"].includes(zone.id);
    windArrow.textContent = strength < 2 ? "↔" : displayedWind >= 0 ? "→" : "←";
    windArrow.setAttribute("aria-label", strength < 2 ? "Viento en calma" : displayedWind >= 0 ? "Viento hacia la derecha" : "Viento hacia la izquierda");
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
    ensureAudio();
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

  function polygon(points, fill, stroke, lineWidth = 1) {
    context.beginPath();
    context.moveTo(points[0][0], points[0][1]);
    for (let index = 1; index < points.length; index++) context.lineTo(points[index][0], points[index][1]);
    context.closePath();
    context.fillStyle = fill;
    context.fill();
    if (stroke) {
      context.strokeStyle = stroke;
      context.lineWidth = lineWidth;
      context.stroke();
    }
  }

  function drawSolidPrism(x, bottom, width, height, depthX, depthY, palette) {
    const top = bottom - height;
    polygon([[x + width, top], [x + width + depthX, top - depthY], [x + width + depthX, bottom - depthY], [x + width, bottom]], "#111a2d", "#5b7693", 1);
    polygon([[x, top], [x + depthX, top - depthY], [x + width + depthX, top - depthY], [x + width, top]], "#35445b", palette.glow, 1);
    polygon([[x, top], [x + width, top], [x + width, bottom], [x, bottom]], "#26364b", "#7890a5", 1);
  }

  function drawFoundation(palette) {
    const base = game.blocks.find((block) => block.base);
    if (!base) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const ground = worldBottomToScreen(0, height);
    if (ground > height + 24 || ground < -20) return;
    context.save();
    const terrain = context.createLinearGradient(0, ground - 2, 0, height);
    terrain.addColorStop(0, "#1b2530");
    terrain.addColorStop(1, "#080d18");
    polygon([[0, ground + 9], [width * 0.22, ground - 3], [width * 0.78, ground - 3], [width, ground + 11], [width, height], [0, height]], terrain, null);
    context.strokeStyle = "#66efdb55";
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(0, ground + 9);
    context.lineTo(width * 0.22, ground - 3);
    context.lineTo(width * 0.78, ground - 3);
    context.lineTo(width, ground + 11);
    context.stroke();
    const slabWidth = Math.min(width - 20, base.width + 94);
    const slabX = Math.max(10, Math.min(width - slabWidth - 10, base.x - (slabWidth - base.width) / 2));
    drawSolidPrism(slabX, ground + 18, slabWidth, 18, 19, 9, palette);
    context.fillStyle = "#0b1322";
    context.fillRect(slabX + 9, ground + 12, slabWidth - 18, 5);
    context.fillStyle = "#ffcf71";
    context.shadowColor = "#ffb858";
    context.shadowBlur = 9;
    context.fillRect(slabX + 8, ground + 8, 5, 4);
    context.fillRect(slabX + slabWidth - 13, ground + 8, 5, 4);
    context.shadowBlur = 0;
    context.strokeStyle = "#a9b9c966";
    context.lineWidth = 2;
    for (const side of [slabX + 19, slabX + slabWidth - 19]) {
      context.beginPath();
      context.moveTo(side, ground + 18);
      context.lineTo(side, ground + 38);
      context.stroke();
    }
    for (let index = 0; index < 5; index++) {
      const x = slabX + 24 + index * (slabWidth - 48) / 4;
      context.fillStyle = index % 2 ? "#54ecdc" : "#ffc76c";
      context.globalAlpha = 0.52 + 0.3 * Math.sin(game.elapsed * 2.3 + index);
      context.fillRect(x, ground + 26, 3, 2);
    }
    context.restore();
  }

  function drawCrane(palette) {
    const active = game.active;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const landingY = worldBottomToScreen(game.topY, height);
    const mastX = game.craneMastX;
    const boomY = Math.max(34, landingY - game.config.dropDistance - game.config.blockHeight - 82);
    const mastTop = boomY - 27;
    const groundY = worldBottomToScreen(0, height);
    const mastEnd = Math.min(groundY, height + 42);
    const leftTip = 9;
    const rightTip = width - 12;
    const stroke = (x1, y1, x2, y2, color, lineWidth, alpha = 1) => {
      context.globalAlpha = alpha;
      context.strokeStyle = color;
      context.lineWidth = lineWidth;
      context.beginPath();
      context.moveTo(x1, y1);
      context.lineTo(x2, y2);
      context.stroke();
    };
    context.save();
    context.lineCap = "square";
    context.lineJoin = "round";
    // Continuous tower mast: it reaches the real ground at low height and keeps running below the viewport as the camera climbs.
    stroke(mastX - 10, mastTop + 14, mastX - 10, mastEnd, "#101a2c", 6);
    stroke(mastX + 10, mastTop + 14, mastX + 10, mastEnd, "#101a2c", 6);
    stroke(mastX - 10, mastTop + 14, mastX - 10, mastEnd, palette.glow, 1.2, 0.72);
    stroke(mastX + 10, mastTop + 14, mastX + 10, mastEnd, palette.glow, 1.2, 0.72);
    for (let y = mastTop + 19; y < mastEnd; y += 25) {
      const next = Math.min(mastEnd, y + 25);
      stroke(mastX - 9, y, mastX + 9, next, "#86a4bb", 1.4, 0.7);
      stroke(mastX + 9, y, mastX - 9, next, "#86a4bb", 1.4, 0.7);
      if (next < height + 2 || groundY <= height + 2) stroke(mastX - 10, next, mastX + 10, next, "#101a2c", 3.5);
    }
    if (groundY <= height + 24) {
      stroke(mastX - 19, groundY + 2, mastX + 19, groundY + 2, "#b2c2cb", 3, 0.86);
      stroke(mastX - 17, groundY + 7, mastX + 17, groundY + 7, palette.glow, 1.6, 0.82);
      context.fillStyle = "#ffc66c";
      context.shadowColor = "#ffb858";
      context.shadowBlur = 8;
      context.fillRect(mastX - 15, groundY - 2, 4, 4);
      context.fillRect(mastX + 11, groundY - 2, 4, 4);
      context.shadowBlur = 0;
    }
    // Jib and counter-jib, with a readable industrial truss silhouette.
    stroke(leftTip, boomY + 5, rightTip, boomY + 5, "#0b1424", 8);
    stroke(leftTip, boomY + 5, rightTip, boomY + 5, "#8196a9", 2, 0.92);
    stroke(leftTip, boomY + 16, rightTip, boomY + 16, "#0b1424", 6);
    stroke(leftTip, boomY + 16, rightTip, boomY + 16, palette.glow, 1.1, 0.62);
    for (let x = leftTip + 16; x < rightTip - 8; x += 24) {
      const endX = Math.min(rightTip, x + 24);
      stroke(x, boomY + 6, endX, boomY + 15, "#8ea4b8", 1.2, 0.72);
      stroke(x, boomY + 15, endX, boomY + 6, "#8ea4b8", 1.2, 0.72);
    }
    stroke(mastX, mastTop + 14, leftTip + 4, boomY + 5, "#afc1ce", 2, 0.74);
    stroke(mastX, mastTop + 14, rightTip - 4, boomY + 5, "#afc1ce", 2, 0.74);
    // Counterweight and signal beacons.
    polygon([[mastX + 13, boomY + 5], [Math.min(rightTip - 4, mastX + 48), boomY + 5], [Math.min(rightTip - 4, mastX + 48), boomY + 17], [mastX + 13, boomY + 17]], "#263348", "#8296a8", 1);
    const beaconPulse = 0.55 + Math.sin(game.elapsed * 3.1) * 0.25;
    context.globalAlpha = beaconPulse;
    context.shadowColor = "#ff856d";
    context.shadowBlur = 8;
    context.fillStyle = "#ff8b72";
    context.beginPath();
    context.arc(leftTip + 4, boomY + 3, 2.5, 0, Math.PI * 2);
    context.arc(rightTip - 4, boomY + 3, 2.5, 0, Math.PI * 2);
    context.fill();
    context.shadowBlur = 0;
    // The trolley follows the carrier; the suspended module follows the pendulum swing.
    const trolleyX = active ? active.carrierX + active.width / 2 : game.lastEvent?.x + (game.lastEvent?.width || 0) / 2 || mastX - 45;
    const safeTrolleyX = Math.max(leftTip + 10, Math.min(rightTip - 10, trolleyX));
    context.globalAlpha = 1;
    context.fillStyle = "#18273b";
    context.strokeStyle = palette.glow;
    context.lineWidth = 1.3;
    roundedRect(context, safeTrolleyX - 9, boomY + 5, 18, 12, 3);
    context.fill();
    context.stroke();
    context.fillStyle = "#a9fff1";
    for (const wheelX of [safeTrolleyX - 5, safeTrolleyX + 5]) {
      context.beginPath();
      context.arc(wheelX, boomY + 4, 2.2, 0, Math.PI * 2);
      context.fill();
    }
    if (active?.phase === "moving") {
      const cableX = active.x + active.width / 2;
      const blockTop = worldBottomToScreen(active.y, height) - active.height + 2;
      const cableEndY = Math.max(boomY + 21, blockTop - 4);
      const wind = game.windAcceleration;
      const windBow = Math.max(-12, Math.min(12, wind / game.config.windMaxAcceleration * 12));
      const cableMidX = (safeTrolleyX + cableX) / 2 + windBow;
      const cableMidY = (boomY + 17 + cableEndY) / 2;
      const drawCable = (color, lineWidth, alpha) => {
        context.globalAlpha = alpha;
        context.strokeStyle = color;
        context.lineWidth = lineWidth;
        context.beginPath();
        context.moveTo(safeTrolleyX, boomY + 17);
        context.quadraticCurveTo(cableMidX, cableMidY, cableX, cableEndY);
        context.stroke();
      };
      drawCable("#d1e5e9", 2, 0.92);
      drawCable(palette.glow, 0.8, 0.85);
      context.strokeStyle = "#ffe28d";
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(cableX, cableEndY - 1);
      context.lineTo(cableX, cableEndY + 5);
      context.quadraticCurveTo(cableX + 5, cableEndY + 7, cableX + 4, cableEndY + 2);
      context.stroke();
    }
    context.restore();
  }

  function drawWindGuide(palette) {
    const active = game.active;
    if (active?.phase !== "moving") return;
    const wind = game.windAcceleration;
    if (Math.abs(wind) < 0.65) return;
    const height = canvas.clientHeight;
    const gravity = Engine.gravityForFloor(game.floor + 1, game.config);
    const fallTime = Math.sqrt((2 * game.config.dropDistance) / gravity);
    const predictedDrift = 0.5 * wind * fallTime * fallTime;
    const startX = active.x + active.width / 2;
    const startY = worldBottomToScreen(active.y, height) - active.height / 2;
    const landingY = worldBottomToScreen(game.topY, height);
    const endX = startX + predictedDrift;
    const endY = landingY - active.height / 2;
    const strength = Math.min(1, Math.abs(wind) / game.config.windMaxAcceleration);
    const direction = Math.sign(wind) || 1;
    const accent = wind > 0 ? "#8ff8ef" : "#b9a4ff";
    context.save();
    context.globalAlpha = 0.13 + strength * 0.27;
    context.strokeStyle = accent;
    context.lineWidth = 1.5;
    context.setLineDash([3, 5]);
    context.beginPath();
    context.moveTo(startX, startY);
    context.quadraticCurveTo(startX + predictedDrift * 0.48, (startY + endY) / 2, endX, endY);
    context.stroke();
    context.setLineDash([4, 4]);
    context.strokeRect(endX - active.width / 2, landingY - active.height, active.width, active.height);
    context.setLineDash([]);
    // A short animated arrow beside the load teaches the horizontal drift before release.
    const pulse = 1 + Math.sin(game.elapsed * 4.2) * 0.12;
    const arrowLength = (15 + strength * 17) * pulse;
    let arrowStart = direction > 0 ? active.x + active.width + 7 : active.x - 7;
    let arrowEnd = arrowStart + direction * arrowLength;
    const margin = 8;
    if (arrowEnd > canvas.clientWidth - margin) {
      arrowStart = active.x + active.width - 27;
      arrowEnd = arrowStart + direction * arrowLength;
    } else if (arrowEnd < margin) {
      arrowStart = active.x + 27;
      arrowEnd = arrowStart + direction * arrowLength;
    }
    const arrowY = startY;
    context.globalAlpha = 0.56 + strength * 0.36;
    context.strokeStyle = accent;
    context.fillStyle = accent;
    context.lineWidth = 2.3;
    context.shadowColor = accent;
    context.shadowBlur = 8;
    context.beginPath();
    context.moveTo(arrowStart, arrowY);
    context.lineTo(arrowEnd, arrowY);
    context.moveTo(arrowEnd - direction * 6, arrowY - 4);
    context.lineTo(arrowEnd, arrowY);
    context.lineTo(arrowEnd - direction * 6, arrowY + 4);
    context.stroke();
    context.restore();
  }

  function drawBlock(block, palette, active = false, opacity = 1) {
    const width = block.width;
    const height = block.height;
    const bottom = worldBottomToScreen(block.y, canvas.clientHeight);
    const top = bottom - height;
    const depthX = Math.min(17, Math.max(6, width * 0.055));
    const depthY = depthX * 0.52;
    if (top - depthY > canvas.clientHeight + 34 || bottom < -depthY - 35 || width <= 0.5) return;
    const centerX = block.x + width / 2;
    const tilt = active || block.debris ? block.tilt || 0 : 0;
    context.save();
    context.globalAlpha = opacity;
    context.translate(centerX, bottom);
    context.rotate(tilt);
    const x = -width / 2;
    const right = x + width;
    const y = -height;
    const flash = block.floor === game.floor && game.elapsed < edgeFlashUntil;
    const front = context.createLinearGradient(x, y, right, 0);
    front.addColorStop(0, block.base ? "#263a50" : active ? "#34466a" : "#1b2c46");
    front.addColorStop(0.52, active ? "#202f4f" : "#15243b");
    front.addColorStop(1, "#10192d");
    context.shadowColor = active ? palette.glow : flash ? "#f5fff5" : palette.glow;
    context.shadowBlur = active ? 13 : flash ? 16 : 5;
    polygon([[right, y], [right + depthX, y - depthY], [right + depthX, -depthY], [right, 0]], "#0c1428", "#617b98", active ? 1.4 : 0.8);
    polygon([[x, y], [x + depthX, y - depthY], [right + depthX, y - depthY], [right, y]], active ? "#465878" : "#34445d", palette.glow, active ? 1.5 : 0.9);
    polygon([[x, y], [right, y], [right, 0], [x, 0]], front, flash ? "#f1fff4" : palette.glow, active || flash ? 2 : 1.1);
    context.shadowBlur = 0;
    const small = width < 30;
    if (!small) {
      // Structural columns are repeated at the same facade positions on every floor.
      const columnWidth = Math.min(4.2, Math.max(2.2, width * 0.025));
      context.fillStyle = "#7293a4";
      context.globalAlpha = opacity * (active ? 0.88 : 0.72);
      context.fillRect(x + 5, y + 3, columnWidth, Math.max(1, height - 5));
      if (width > 2 * columnWidth + 15) context.fillRect(right - 5 - columnWidth, y + 3, columnWidth, Math.max(1, height - 5));
      context.fillStyle = palette.glow;
      context.globalAlpha = opacity * 0.38;
      context.fillRect(x + 5 + columnWidth, y + 4, 1, Math.max(1, height - 7));
      if (width > 2 * columnWidth + 15) context.fillRect(right - 6, y + 4, 1, Math.max(1, height - 7));
      const available = Math.max(0, width - 28);
      const count = Math.max(1, Math.min(11, Math.floor(available / 19)));
      const spacing = available / (count + 1);
      const windowWidth = Math.min(9, Math.max(4, spacing * 0.5));
      const windowHeight = Math.min(14, Math.max(8, height * 0.42));
      const windowY = y + (height - windowHeight) / 2;
      context.globalAlpha = opacity * (active ? 0.96 : 0.78);
      for (let index = 1; index <= count; index++) {
        const windowX = x + 14 + spacing * index - windowWidth / 2;
        context.fillStyle = (index + (block.floor || 0)) % 5 === 0 ? "#ffe09a" : active ? "#bdfff5" : "#71e9e0";
        context.shadowColor = context.fillStyle;
        context.shadowBlur = active ? 7 : 3;
        context.fillRect(windowX, windowY, windowWidth, windowHeight);
        context.shadowBlur = 0;
        context.fillStyle = "#13233b";
        context.fillRect(windowX + 1, windowY + windowHeight * 0.55, Math.max(1, windowWidth - 2), 1);
      }
      context.globalAlpha = opacity * 0.9;
      context.fillStyle = "#0c172b";
      context.fillRect(x, -4, width, 4);
      context.fillStyle = flash ? "#f7fff6" : palette.glow;
      context.globalAlpha = opacity * (flash ? 1 : 0.58);
      context.fillRect(x, -2, width, 1.5);
    }
    context.restore();
  }

  function drawTower(palette) {
    const height = canvas.clientHeight;
    const top = game.blocks[game.blocks.length - 1];
    const topScreen = worldBottomToScreen(game.topY, height);
    context.save();
    if (impactTime > 0) context.translate(0, Math.sin(impactTime * 72) * impactTime * 5);
    context.strokeStyle = palette.glow;
    context.globalAlpha = 0.58;
    context.shadowColor = palette.glow;
    context.shadowBlur = 9;
    context.beginPath();
    context.moveTo(top.x - 9, topScreen);
    context.lineTo(top.x + top.width + 9, topScreen);
    context.stroke();
    for (const block of game.blocks) drawBlock(block, palette);
    if (game.active) drawBlock(game.active, palette, true);
    context.restore();
  }

  function drawFallingDebris(palette) {
    for (const block of debrisBlocks) {
      const alpha = Math.min(1, block.life / Math.min(0.7, block.maxLife));
      drawBlock(block, palette, false, alpha);
    }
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
    const spaceBlend = Math.max(0, Math.min(1, (game.floor + 1 - 18) / 3));
    drawStars(width, height, Math.max(0, Math.min(1, (game.floor + 1 - 13) / 7)));
    drawCity(width, height, 1 - cloudBlend * 0.45 - spaceBlend * 0.55);
    drawClouds(width, height, cloudBlend * (1 - spaceBlend));
    drawClouds(width, height, cloudBlend * (1 - spaceBlend) * 0.42, true);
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
    drawFoundation(palette);
    drawCrane(palette);
    drawTower(palette);
    drawWindGuide(palette);
    drawFallingDebris(palette);
    drawParticles(palette);
  }

  function frame(timestamp) {
    if (!previousFrame) previousFrame = timestamp;
    const delta = Math.min(0.05, Math.max(0, (timestamp - previousFrame) / 1000));
    previousFrame = timestamp;
    if (game?.status === "playing") {
      const events = Engine.stepGame(game, delta);
      handleEvents(events);
      updateHud();
    }
    updateParticles(delta);
    updateDebris(delta);
    impactTime = Math.max(0, impactTime - delta);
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
