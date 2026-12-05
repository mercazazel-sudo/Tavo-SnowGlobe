/**
 * Физика снега внутри шара. Про DOM и Tavo не знает. Перенесена из Колизея.
 * Координаты в долях радиуса стекла: центр (0, 0), вниз = плюс.
 */
const WALL = 0.95;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Где ложится снежинка: сугроб фона; под ногами фигуры чуть ниже, чтобы не засыпать подставку и копыта. */
function floorAt(x, extra) {
  const y = 0.5 - 0.05 * Math.cos(x * 2.6) + extra;
  return Math.abs(x) < 0.4 ? Math.max(y, 0.63 + extra * 0.5) : y;
}

function restingSpot() {
  for (;;) {
    const x = rand(-0.85, 0.85);
    const y = floorAt(x, rand(0.02, 0.24));
    if (Math.hypot(x, y) < WALL) return { x, y };
  }
}

function createSnow(count = 260) {
  const flakes = Array.from({ length: count }, () => {
    const depth = rand(0.35, 1);
    return { ...restingSpot(), vx: 0, vy: 0, depth, size: 0.006 + depth * 0.012, fall: 0.07 + depth * 0.12, lift: rand(0.06, 0.75), phase: rand(0, Math.PI * 2), resting: true, air: 0 };
  });
  const water = { x: 0, y: 0, spin: 0 };
  let energy = 0, time = 0;

  /** Толчок: изменение скорости шара в радиусах в секунду. */
  function jolt(dvx, dvy) {
    const power = Math.hypot(dvx, dvy);
    if (!power) return;
    energy = Math.min(1, energy + power / 45);
    water.x = clamp(water.x - dvx * 0.03, -0.8, 0.8);
    water.y = clamp(water.y - dvy * 0.03, -0.8, 0.8);
    water.spin = clamp(water.spin + (dvx - dvy * 0.4) * 0.04, -1.5, 1.5);
  }

  /** Встряхнуть без перетаскивания: нажатие или клавиатура. */
  function stir(strength) {
    energy = Math.min(1, energy + strength);
    water.spin = clamp(water.spin + (Math.random() < 0.5 ? -1 : 1) * strength * 1.4, -1.5, 1.5);
    water.y = clamp(water.y - strength * 0.5, -0.8, 0.8);
  }

  function step(dt) {
    time += dt;
    energy *= Math.exp(-dt / 1.3);
    const calm = Math.exp(-dt * 3.5);   // шар закрыт: вода долго течь в одну сторону не может, а крутиться может
    water.x *= calm;
    water.y *= calm;
    water.spin *= Math.exp(-dt * 0.8);
    let airborne = 0;
    for (const f of flakes) {
      if (f.resting) {
        if (energy <= f.lift || Math.random() > dt * 14) continue;
        Object.assign(f, { resting: false, air: 0, vx: rand(-1.5, 1.5) * energy, vy: -rand(0.6, 2.4) * energy });
      }
      airborne++;
      f.air += dt;
      const noiseX = Math.sin(time * 2.1 + f.phase + f.y * 5) * (0.035 + energy * 0.7);
      const noiseY = Math.cos(time * 1.7 + f.phase * 1.9 + f.x * 5) * (0.02 + energy * 0.55);
      // у стекла поток заворачивает внутрь, иначе снег липнет к стенке
      const edge = Math.max(0, Math.hypot(f.x, f.y) - 0.55) * (Math.abs(water.spin) + energy) * 1.8;
      const tx = water.x - f.y * water.spin * f.depth + noiseX - f.x * edge;
      const ty = water.y + f.x * water.spin * f.depth + noiseY + f.fall - f.y * edge;
      const grip = Math.min(1, dt * (1.5 + f.depth * 1.6));
      const churn = energy * Math.sqrt(dt) * 1.5;
      f.vx += (tx - f.vx) * grip + rand(-churn, churn);
      f.vy += (ty - f.vy) * grip + rand(-churn, churn);
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      const dist = Math.hypot(f.x, f.y);
      if (dist > WALL) {
        const nx = f.x / dist, ny = f.y / dist, out = f.vx * nx + f.vy * ny;
        const back = WALL - Math.random() * 0.06;
        f.x = nx * back;
        f.y = ny * back;
        if (out > 0) { f.vx -= 1.6 * out * nx; f.vy -= 1.6 * out * ny; }
      }
      const floor = floorAt(f.x, 0.02 + (f.phase / (Math.PI * 2)) ** 2 * 0.2);
      if (f.y >= floor && f.vy > 0) {
        if (energy < f.lift || f.air > 12) {
          f.resting = true;
          f.y = Math.min(floor, Math.sqrt(Math.max(0, WALL * WALL - f.x * f.x)));
          f.vx = f.vy = 0;
        } else f.vy *= -0.5;
      }
    }
    return airborne > 0 || energy > 0.05;
  }

  return { flakes, jolt, stir, step };
}
