// Everything the eye sees: the lakeside circuit, the cars, the skid marks,
// the HUD with its lap counter, speed dial and minimap, and the title and
// results screens. All of it is drawn on one canvas, so a screenshot is
// always exactly what a player sees.
import { CARS, CAR_LENGTH, CAR_WIDTH, LAPS, TRACK_HALF_WIDTH, VIEW_H, VIEW_W } from './config.js';
import { SCREEN_COUNTDOWN, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_RESULTS, SCREEN_TITLE } from './world.js';

const PLAY_ZOOM = 0.62;

export function formatTime(ms) {
  if (!ms || ms <= 0) return '--:--.---';
  const total = Math.floor(ms);
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const millis = total % 1000;
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createRenderer(canvas) {
  canvas.width = VIEW_W;
  canvas.height = VIEW_H;
  const ctx = canvas.getContext('2d');
  let decor = null;

  /** Scatter trees, grass patches and tyre stacks once, from the race seed. */
  function buildDecor(race) {
    const track = race.track;
    const random = race.random;
    const trees = [];
    const patches = [];
    const tyres = [];
    const b = track.bounds;
    for (let i = 0; i < 90; i += 1) {
      const x = random.range(b.minX - 260, b.maxX + 260);
      const y = random.range(b.minY - 260, b.maxY + 260);
      let clear = Infinity;
      for (let s = 0; s < track.count; s += 18) {
        const d = Math.hypot(track.xs[s] - x, track.ys[s] - y);
        if (d < clear) clear = d;
      }
      if (clear > TRACK_HALF_WIDTH + 130) trees.push({ x, y, r: random.range(16, 30) });
    }
    for (let i = 0; i < 26; i += 1) {
      patches.push({ x: random.range(b.minX, b.maxX), y: random.range(b.minY, b.maxY), rx: random.range(90, 260), ry: random.range(50, 130) });
    }
    for (let s = 0; s < track.count; s += 1) {
      if (Math.abs(track.curves[s]) > 0.0011 && s % 90 === 0) {
        const a = track.angles[s];
        const nx = -Math.sin(a);
        const ny = Math.cos(a);
        tyres.push({ x: track.xs[s] + nx * (TRACK_HALF_WIDTH + 34), y: track.ys[s] + ny * (TRACK_HALF_WIDTH + 34) });
      }
    }
    decor = { trees, patches, tyres };
  }

  function trackPath(track) {
    ctx.beginPath();
    ctx.moveTo(track.xs[0], track.ys[0]);
    for (let i = 1; i < track.count; i += 1) ctx.lineTo(track.xs[i], track.ys[i]);
    ctx.closePath();
  }

  function offsetPath(track, side) {
    ctx.beginPath();
    for (let i = 0; i < track.count; i += 1) {
      const a = track.angles[i];
      const x = track.xs[i] - Math.sin(a) * side;
      const y = track.ys[i] + Math.cos(a) * side;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function drawStartLine(track) {
    const p = track.pointAt(0);
    const cols = 8;
    const rows = 2;
    const cell = (TRACK_HALF_WIDTH * 2) / cols;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle + Math.PI / 2);
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#f5f5f5' : '#141414';
        ctx.fillRect(-TRACK_HALF_WIDTH + c * cell, -cell + r * cell, cell, cell);
      }
    }
    ctx.restore();
  }

  function drawKerbs(track) {
    // Red/white kerbing, only where the road actually bends.
    for (const side of [-1, 1]) {
      for (const [color, offset] of [['#d84040', 0], ['#f5f5f5', 26]]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 12;
        ctx.setLineDash([26, 26]);
        ctx.lineDashOffset = offset;
        ctx.beginPath();
        let drawing = false;
        for (let i = 0; i <= track.count; i += 1) {
          const s = i % track.count;
          if (Math.abs(track.curves[s]) > 0.00055) {
            const a = track.angles[s];
            const x = track.xs[s] - Math.sin(a) * side * (TRACK_HALF_WIDTH - 2);
            const y = track.ys[s] + Math.cos(a) * side * (TRACK_HALF_WIDTH - 2);
            if (!drawing) {
              ctx.moveTo(x, y);
              drawing = true;
            } else ctx.lineTo(x, y);
          } else if (drawing) {
            ctx.stroke();
            ctx.beginPath();
            drawing = false;
          }
        }
        if (drawing) ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }

  function drawWorld(race) {
    const track = race.track;
    const b = track.bounds;
    if (!decor) buildDecor(race);
    ctx.fillStyle = '#4c9440';
    ctx.fillRect(b.minX - 700, b.minY - 700, b.maxX - b.minX + 1400, b.maxY - b.minY + 1400);
    // The lake, bottom centre, and the mown infield.
    ctx.fillStyle = '#3f7fb5';
    ctx.beginPath();
    ctx.ellipse(1650, 2280, 300, 130, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#69b455';
    ctx.beginPath();
    ctx.ellipse(1750, 1150, 620, 420, 0.15, 0, Math.PI * 2);
    ctx.fill();
    for (const p of decor.patches) {
      ctx.fillStyle = 'rgba(0,0,0,0.05)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Asphalt, edge lines, kerbs, start line.
    trackPath(track);
    ctx.strokeStyle = '#3a3f47';
    ctx.lineWidth = TRACK_HALF_WIDTH * 2;
    ctx.lineJoin = 'round';
    ctx.stroke();
    trackPath(track);
    ctx.strokeStyle = '#4a505c';
    ctx.lineWidth = TRACK_HALF_WIDTH * 2 - 26;
    ctx.stroke();
    offsetPath(track, TRACK_HALF_WIDTH - 6);
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 4;
    ctx.stroke();
    offsetPath(track, -(TRACK_HALF_WIDTH - 6));
    ctx.stroke();
    drawKerbs(track);
    drawStartLine(track);
    // Grandstand beside the start straight.
    ctx.fillStyle = '#8a6f4d';
    roundedRect(ctx, 420, 168, 420, 56, 8);
    ctx.fill();
    ctx.fillStyle = '#f2e14c';
    for (let i = 0; i < 9; i += 1) ctx.fillRect(440 + i * 44, 178, 26, 12);
    ctx.fillStyle = '#20242b';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('EMBER GRANDSTAND', 630, 214);
    // Trees and tyre stacks.
    for (const t of decor.trees) {
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath();
      ctx.ellipse(t.x + 6, t.y + 8, t.r, t.r * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2e6b2a';
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3f8a3a';
      ctx.beginPath();
      ctx.arc(t.x - t.r * 0.25, t.y - t.r * 0.25, t.r * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const t of decor.tyres) {
      ctx.fillStyle = '#22252b';
      ctx.beginPath();
      ctx.arc(t.x, t.y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3a3f47';
      ctx.beginPath();
      ctx.arc(t.x, t.y, 7, 0, Math.PI * 2);
      ctx.fill();
    }
    // Skid marks, then dust, then the cars.
    for (const s of race.skids) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.fillStyle = `rgba(20,20,24,${0.35 * s.life})`;
      ctx.fillRect(-CAR_LENGTH / 2, -CAR_WIDTH / 2 + 3, CAR_LENGTH, 4);
      ctx.fillRect(-CAR_LENGTH / 2, CAR_WIDTH / 2 - 7, CAR_LENGTH, 4);
      ctx.restore();
    }
    for (const d of race.dust) {
      ctx.fillStyle = `rgba(214,196,150,${0.5 * d.life})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, 9 * (1.6 - d.life), 0, Math.PI * 2);
      ctx.fill();
    }
    const ordered = [...race.cars].sort((a, b) => a.y - b.y);
    for (const car of ordered) drawCar(car, car === race.player);
  }

  function drawCar(car, isPlayer) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    roundedRect(ctx, -CAR_LENGTH / 2 + 4, -CAR_WIDTH / 2 + 5, CAR_LENGTH, CAR_WIDTH, 8);
    ctx.fill();
    ctx.fillStyle = car.dark;
    roundedRect(ctx, -CAR_LENGTH / 2, -CAR_WIDTH / 2, CAR_LENGTH, CAR_WIDTH, 8);
    ctx.fill();
    ctx.fillStyle = car.color;
    roundedRect(ctx, -CAR_LENGTH / 2 + 2, -CAR_WIDTH / 2 + 2, CAR_LENGTH - 4, CAR_WIDTH - 4, 7);
    ctx.fill();
    // Nose stripe, cockpit and rear wing.
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(CAR_LENGTH / 2 - 12, -3, 9, 6);
    ctx.fillStyle = '#1d2733';
    roundedRect(ctx, -6, -9, 18, 18, 5);
    ctx.fill();
    ctx.fillStyle = car.dark;
    ctx.fillRect(-CAR_LENGTH / 2 + 1, -CAR_WIDTH / 2 + 1, 5, CAR_WIDTH - 2);
    // Headlights.
    ctx.fillStyle = '#fff8c9';
    ctx.fillRect(CAR_LENGTH / 2 - 2, -CAR_WIDTH / 2 + 4, 3, 5);
    ctx.fillRect(CAR_LENGTH / 2 - 2, CAR_WIDTH / 2 - 9, 3, 5);
    ctx.restore();
    if (isPlayer) {
      ctx.save();
      ctx.translate(car.x, car.y);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(0, -CAR_WIDTH / 2 - 26);
      ctx.lineTo(-9, -CAR_WIDTH / 2 - 40);
      ctx.lineTo(9, -CAR_WIDTH / 2 - 40);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function drawMinimap(race) {
    const track = race.track;
    const w = 236;
    const h = 150;
    const x0 = VIEW_W - w - 18;
    const y0 = 16;
    const b = track.bounds;
    const scale = Math.min(w / (b.maxX - b.minX), h / (b.maxY - b.minY));
    const ox = x0 + (w - (b.maxX - b.minX) * scale) / 2;
    const oy = y0 + (h - (b.maxY - b.minY) * scale) / 2;
    ctx.fillStyle = 'rgba(12,16,22,0.72)';
    roundedRect(ctx, x0 - 6, y0 - 6, w + 12, h + 12, 10);
    ctx.fill();
    ctx.beginPath();
    for (let i = 0; i < track.count; i += 6) {
      const x = ox + (track.xs[i] - b.minX) * scale;
      const y = oy + (track.ys[i] - b.minY) * scale;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = '#c8ccd4';
    ctx.lineWidth = 5;
    ctx.stroke();
    for (const car of race.cars) {
      const x = ox + (car.x - b.minX) * scale;
      const y = oy + (car.y - b.minY) * scale;
      ctx.fillStyle = car === race.player ? '#ffffff' : car.color;
      ctx.beginPath();
      ctx.arc(x, y, car === race.player ? 6 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      if (car === race.player) {
        ctx.strokeStyle = '#19b8a6';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  }

  function panel(x, y, w, h) {
    ctx.fillStyle = 'rgba(12,16,22,0.72)';
    roundedRect(ctx, x, y, w, h, 10);
    ctx.fill();
  }

  function drawHud(race) {
    const kmh = Math.round(Math.max(0, race.player.speed) * 0.55);
    panel(16, 16, 210, 86);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillText(`LAP ${race.playerLap}/${LAPS}`, 32, 54);
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillStyle = race.position === 1 ? '#f2e14c' : '#dfe6ee';
    ctx.fillText(`P${race.position} / ${race.cars.length}`, 32, 86);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(formatTime(race.raceMs), VIEW_W / 2, 52);
    drawMinimap(race);
    panel(VIEW_W - 218, VIEW_H - 108, 202, 92);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 52px system-ui, sans-serif';
    ctx.fillText(String(kmh), VIEW_W - 92, VIEW_H - 44);
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillStyle = '#9fb0c3';
    ctx.fillText('km/h', VIEW_W - 28, VIEW_H - 44);
    if (race.player.drifting) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#f5a623';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.fillText('DRIFT!', VIEW_W - 30, VIEW_H - 122);
    }
    if (race.player.offTrack) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ff6b5e';
      ctx.font = 'bold 22px system-ui, sans-serif';
      ctx.fillText('OFF TRACK — SLOWING', VIEW_W / 2, VIEW_H - 30);
    }
    panel(16, VIEW_H - 108, 250, 92);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#9fb0c3';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillText('BEST LAP', 32, VIEW_H - 76);
    ctx.fillText('LAST LAP', 32, VIEW_H - 44);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText(formatTime(race.playerBestLapMs), 140, VIEW_H - 76);
    ctx.fillText(formatTime(race.playerLastLapMs), 140, VIEW_H - 44);
    if (race.message) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f2e14c';
      ctx.font = 'bold 44px system-ui, sans-serif';
      ctx.fillText(race.message, VIEW_W / 2, 150);
    }
  }

  function drawCountdown(race) {
    const lit = Math.max(0, Math.ceil(race.countdown));
    ctx.textAlign = 'center';
    for (let i = 0; i < 3; i += 1) {
      const x = VIEW_W / 2 + (i - 1) * 84;
      // One more light joins each second: 3, 2, 1, then GO.
      ctx.fillStyle = lit > 0 && i < 4 - lit ? '#ff5347' : '#2a2f38';
      ctx.beginPath();
      ctx.arc(x, 300, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px system-ui, sans-serif';
    ctx.fillText(lit > 0 ? String(lit) : 'GO!', VIEW_W / 2, 380);
  }

  function drawTitle(race, selectedCar, bestMs) {
    ctx.fillStyle = 'rgba(8,12,18,0.45)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 84px system-ui, sans-serif';
    ctx.fillText('EMBER CIRCUIT', VIEW_W / 2, 150);
    ctx.fillStyle = '#f2e14c';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText('THREE LAPS · SIX CARS · ONE LAKESIDE LOOP', VIEW_W / 2, 192);
    const cardW = 300;
    const cardH = 190;
    const gap = 24;
    const total = cardW * 3 + gap * 2;
    const x0 = (VIEW_W - total) / 2;
    const y0 = 480;
    for (let i = 0; i < CARS.length; i += 1) {
      const car = CARS[i];
      const x = x0 + i * (cardW + gap);
      const selected = i === selectedCar;
      ctx.fillStyle = selected ? 'rgba(255,255,255,0.96)' : 'rgba(12,16,22,0.82)';
      roundedRect(ctx, x, y0, cardW, cardH, 12);
      ctx.fill();
      if (selected) {
        ctx.strokeStyle = car.color;
        ctx.lineWidth = 5;
        roundedRect(ctx, x, y0, cardW, cardH, 12);
        ctx.stroke();
      }
      const fg = selected ? '#14181f' : '#ffffff';
      const dim = selected ? '#4a5568' : '#9fb0c3';
      ctx.fillStyle = car.color;
      roundedRect(ctx, x + 24, y0 + 22, 52, 30, 6);
      ctx.fill();
      ctx.fillStyle = fg;
      ctx.font = 'bold 28px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(car.name, x + 92, y0 + 48);
      ctx.fillStyle = dim;
      ctx.font = '16px system-ui, sans-serif';
      ctx.fillText(car.blurb, x + 24, y0 + 84, cardW - 48);
      const stats = [
        ['TOP SPEED', car.topSpeed / 595],
        ['ACCEL', car.accelFactor / 1.12],
        ['GRIP', car.gripFactor / 1.18],
      ];
      stats.forEach(([label, value], row) => {
        const y = y0 + 116 + row * 22;
        ctx.fillStyle = dim;
        ctx.font = 'bold 13px system-ui, sans-serif';
        ctx.fillText(label, x + 24, y);
        ctx.fillStyle = 'rgba(128,138,150,0.4)';
        ctx.fillRect(x + 120, y - 10, 150, 8);
        ctx.fillStyle = car.color;
        ctx.fillRect(x + 120, y - 10, 150 * Math.min(1, value), 8);
      });
      ctx.fillStyle = dim;
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`PRESS ${i + 1}`, x + cardW / 2, y0 + cardH - 12);
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText('ENTER or CLICK to race', VIEW_W / 2, 724);
    ctx.fillStyle = '#c8d2de';
    ctx.font = '19px system-ui, sans-serif';
    ctx.fillText('Arrows / WASD drive · Space handbrake · P pause · R restart · M mute', VIEW_W / 2, 758);
    if (bestMs) {
      ctx.fillStyle = '#f2e14c';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.fillText(`BEST RACE ${formatTime(bestMs)}`, VIEW_W / 2, 250);
    }
  }

  function drawResults(race) {
    ctx.fillStyle = 'rgba(8,12,18,0.6)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    const w = 620;
    const h = 480;
    const x0 = (VIEW_W - w) / 2;
    const y0 = 130;
    panel(x0, y0, w, h);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f2e14c';
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.fillText('RACE COMPLETE', VIEW_W / 2, y0 + 58);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(`You finished P${race.position} of ${race.cars.length}`, VIEW_W / 2, y0 + 102);
    const rows = race.standings ?? [];
    rows.forEach((row, i) => {
      const y = y0 + 150 + i * 46;
      ctx.textAlign = 'left';
      ctx.fillStyle = row.isPlayer ? '#f2e14c' : '#ffffff';
      ctx.font = 'bold 24px system-ui, sans-serif';
      ctx.fillText(`${i + 1}`, x0 + 36, y);
      ctx.fillStyle = row.color;
      ctx.fillRect(x0 + 70, y - 18, 22, 22);
      ctx.fillStyle = row.isPlayer ? '#f2e14c' : '#dfe6ee';
      ctx.fillText(row.isPlayer ? `${row.name}  (YOU)` : row.name, x0 + 106, y);
      ctx.textAlign = 'right';
      ctx.font = '20px system-ui, sans-serif';
      ctx.fillText(row.finished ? formatTime(row.timeMs) : `+${(row.gapProgress / 10).toFixed(1)} m behind`, x0 + w - 36, y);
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText('R — race again', VIEW_W / 2, y0 + h - 24);
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(8,12,18,0.55)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 52px system-ui, sans-serif';
    ctx.fillText('PAUSED', VIEW_W / 2, VIEW_H / 2);
    ctx.font = '22px system-ui, sans-serif';
    ctx.fillStyle = '#c8d2de';
    ctx.fillText('P to resume · R to restart', VIEW_W / 2, VIEW_H / 2 + 44);
  }

  return {
    draw(race, screen, selectedCar, bestMs) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, VIEW_W, VIEW_H);
      if (screen === SCREEN_TITLE) {
        const b = race.track.bounds;
        // Frame the whole loop plus the grandstand above the start straight.
        const top = Math.min(b.minY, 150);
        const scale = Math.min(VIEW_W / (b.maxX - b.minX + 320), VIEW_H / (b.maxY - top + 320));
        const cx = (b.minX + b.maxX) / 2;
        const cy = (top + b.maxY) / 2;
        ctx.setTransform(scale, 0, 0, scale, VIEW_W / 2 - cx * scale, VIEW_H / 2 - cy * scale);
        drawWorld(race);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        drawTitle(race, selectedCar, bestMs);
        return;
      }
      const p = race.player;
      const scale = PLAY_ZOOM;
      ctx.setTransform(scale, 0, 0, scale, VIEW_W / 2 - p.x * scale, VIEW_H / 2 - p.y * scale);
      drawWorld(race);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      drawHud(race);
      if (screen === SCREEN_COUNTDOWN) drawCountdown(race);
      else if (screen === SCREEN_PAUSED) drawPaused();
      else if (screen === SCREEN_RESULTS) drawResults(race);
    },
  };
}
