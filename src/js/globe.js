(() => {
'use strict';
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

/* Шар на странице чата: рисование, жесты, выбор фигурки. */
const ID = 'com.azazel.wintersnowglobe';
const STORE = 'wintersnowglobe';
const asset = name => `/plugins/${ID}/images/${name}.webp`;
/** Размеры картинки стекла и круг внутри неё, в её пикселях. */
const ART = { w: 540, h: 693, cx: 270, cy: 270, r: 264 };
const RATIO = ART.h / ART.w;
const BASE_WIDTH = 104;
const GAP = 8;
const TAP_SLOP = 8;
const HOLD_MS = 480;
/** Насколько закреплённый шар отклоняется от точки, px: вбок и по высоте. */
const SWING = 34;
const SWING_Y = 24;
/** Высота фигуры в долях радиуса стекла. */
const FIGURES = { tree: { file: 'tree', h: 1.3 }, treeWhite: { file: 'tree-white', h: 1.3 }, deer: { file: 'deer-standing', h: 1.12 }, strenia: { file: 'strenia', h: 1.34 } };
const report = (where, error) => console.error(`[snow-globe] ${where}:`, error);
const t = key => tavo.plugin.i18n.t(key);

function readConfig() {
  try {
    const raw = tavo.plugin.config.all() || {};
    return {
      show: raw.show !== false,
      scale: clamp(Number(raw.scale) || 100, 60, 200),
      figure: FIGURES[raw.figure] ? raw.figure : 'tree',
    };
  } catch (error) {
    report('настройки', error);
    return { show: true, scale: 100, figure: 'tree' };
  }
}

function insets() {
  const fallback = { topBar: 64, bottomInput: 84 };
  try {
    const got = tavo.ui && typeof tavo.ui.getInsets === 'function' ? tavo.ui.getInsets() : null;
    return { topBar: got?.topBar || fallback.topBar, bottomInput: got?.bottomInput || fallback.bottomInput };
  } catch (error) {
    report('отступы', error);
    return fallback;
  }
}

function start() {
  document.querySelectorAll('.wsg-globe, .wsg-menu').forEach(old => old.remove());

  const node = Object.assign(document.createElement('div'), { className: 'wsg-globe', tabIndex: 0, hidden: true });
  node.setAttribute('role', 'button');
  const canvas = document.createElement('canvas');
  node.append(canvas);
  const menu = Object.assign(document.createElement('div'), { className: 'wsg-menu', hidden: true });
  document.body.append(node, menu);

  const ctx = canvas.getContext('2d');
  const snow = createSnow();
  const images = new Map();
  /* x, y: доли свободного места. picked: выбор на шаре, действует, пока в настройках не выбрали другое. */
  let state = { x: 1, y: 0, picked: null, over: null, pinned: false, at: null };
  let config = readConfig();
  let layers = null, building = 0;
  const size = { w: 0, h: 0 };
  const pos = { x: 0, y: 0 };
  const rock = { x: 0, y: 0, v: 0, vy: 0 };          // смещение от точки: качание и ход закреплённого
  const last = { x: 0, y: 0, vx: 0, vy: 0, time: 0 };
  let drag = null, frame = 0, hold = 0;

  const figure = () => (state.picked && state.over === config.figure ? state.picked : config.figure);
  const save = () => Promise.resolve(tavo.variable.set(STORE, state, 'global')).catch(error => report('сохранение', error));

  function load(src) {
    if (!images.has(src)) {
      const img = new Image();
      images.set(src, new Promise((resolve, reject) => {
        img.onload = () => resolve(img);
        img.onerror = () => { images.delete(src); reject(new Error(`не загрузилась картинка ${src}`)); };
        img.src = src;
      }));
    }
    return images.get(src);
  }

  /* Неподвижные слои под нынешний размер: пейзаж с фигурой и стекло с подставкой. */
  async function build() {
    const turn = ++building;
    const spec = FIGURES[figure()];
    try {
      const [glass, back, fig] = await Promise.all([load(asset('snowglobe')), load(asset('snowglobe-back')), load(asset(spec.file))]);
      if (turn !== building) return;
      const pixels = Math.round(size.w * Math.min(window.devicePixelRatio || 1, 3));
      const scale = pixels / ART.w;
      const layer = paintLayer => {
        const c = document.createElement('canvas');
        c.width = pixels;
        c.height = Math.round(pixels * RATIO);
        const g = c.getContext('2d');
        g.imageSmoothingQuality = 'high';
        g.setTransform(scale, 0, 0, scale, 0, 0);
        paintLayer(g);
        return c;
      };
      const { cx, cy, r } = ART;
      layers = {
        scale,
        glass: layer(g => g.drawImage(glass, 0, 0, ART.w, ART.h)),
        back: layer(g => {
          g.beginPath();
          g.arc(cx, cy, r, 0, Math.PI * 2);
          g.clip();
          g.drawImage(back, cx - r, cy - r, r * 2, r * 2);
          const foot = cy + r * 0.62, h = spec.h * r, w = h * fig.naturalWidth / fig.naturalHeight;
          g.save();
          g.translate(cx, foot - 2);
          g.scale(1, 0.12);
          const shade = g.createRadialGradient(0, 0, 0, 0, 0, w * 0.46);
          shade.addColorStop(0, 'rgba(70, 95, 130, .32)');
          shade.addColorStop(1, 'rgba(70, 95, 130, 0)');
          g.fillStyle = shade;
          g.beginPath();
          g.arc(0, 0, w * 0.46, 0, Math.PI * 2);
          g.fill();
          g.restore();
          g.drawImage(fig, cx - w / 2, foot - h, w, h);
        }),
      };
      canvas.width = layers.back.width;
      canvas.height = layers.back.height;
      paint();
      wake();
    } catch (error) { report('картинки', error); }
  }

  function paint() {
    if (!layers) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(layers.back, 0, 0);
    ctx.setTransform(layers.scale, 0, 0, layers.scale, 0, 0);
    ctx.fillStyle = '#fff';
    for (const f of snow.flakes) {
      ctx.globalAlpha = f.resting ? 0.75 : 0.55 + f.depth * 0.45;
      ctx.beginPath();
      ctx.arc(ART.cx + f.x * ART.r, ART.cy + f.y * ART.r, f.size * ART.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(layers.glass, 0, 0);
  }

  /* ───────── место и размер ───────── */
  function bounds() {
    const edge = insets();
    const minY = edge.topBar + GAP;
    return {
      minX: GAP,
      maxX: Math.max(GAP, window.innerWidth - size.w - GAP),
      minY,
      maxY: Math.max(minY, window.innerHeight - edge.bottomInput - size.h - GAP),
    };
  }

  function moveTo(x, y) {
    const b = bounds();
    pos.x = clamp(x, b.minX, b.maxX);
    pos.y = clamp(y, b.minY, b.maxY);
    node.style.left = `${pos.x}px`;
    node.style.top = `${pos.y}px`;
  }

  function restore() {
    const b = bounds();
    node.classList.toggle('is-pinned', !!state.pinned);
    if (state.pinned && state.at) moveTo(state.at.x, state.at.y);
    else moveTo(b.minX + state.x * (b.maxX - b.minX), b.minY + state.y * (b.maxY - b.minY));
    Object.assign(last, { x: pos.x, y: pos.y, vx: 0, vy: 0, time: 0 });   // перестановка не считается ударом
  }

  function remember() {
    const b = bounds();
    state.x = b.maxX > b.minX ? (pos.x - b.minX) / (b.maxX - b.minX) : 0;
    state.y = b.maxY > b.minY ? (pos.y - b.minY) / (b.maxY - b.minY) : 0;
    save();
  }

  function apply() {
    node.setAttribute('aria-label', t('runtime.label'));
    node.hidden = !config.show;
    if (node.hidden) {
      closeMenu();
      cancelAnimationFrame(frame);
      frame = 0;
      return;
    }
    size.w = Math.round(BASE_WIDTH * config.scale / 100);
    size.h = Math.round(size.w * RATIO);
    node.style.width = `${size.w}px`;
    node.style.height = `${size.h}px`;
    restore();
    build();
  }

  /* ───────── движение ───────── */
  function tick(now) {
    frame = 0;
    try {
      const dt = last.time ? clamp((now - last.time) / 1000, 0.001, 0.05) : 1 / 60;
      if (!(drag?.pinned && drag.moved)) {
        rock.v += (-rock.x * 170 - rock.v * 5) * dt;
        rock.x += rock.v * dt;
        rock.vy += (-rock.y * 170 - rock.vy * 5) * dt;
        rock.y += rock.vy * dt;
      }
      const x = pos.x + rock.x, y = pos.y + rock.y;
      const radius = Math.max(20, size.w * ART.r / ART.w);
      const vx = last.vx + ((x - last.x) / dt - last.vx) * 0.5;      // сглаживание: палец присылает позиции рывками
      const vy = last.vy + ((y - last.y) / dt - last.vy) * 0.5;
      snow.jolt(clamp((vx - last.vx) / radius, -9, 9) * 0.6, clamp((vy - last.vy) / radius, -9, 9) * 0.6);
      Object.assign(last, { x, y, vx, vy, time: now });
      const alive = snow.step(dt);
      const calm = Math.hypot(rock.x, rock.y) < 0.15 && Math.hypot(rock.v, rock.vy) < 2;
      node.style.transform = calm ? '' : `translateX(${rock.x.toFixed(1)}px) translateY(${rock.y.toFixed(1)}px) rotate(${clamp(rock.x * 0.8, -16, 16).toFixed(2)}deg)`;
      paint();
      if (alive || drag || !calm) wake();
      else { Object.assign(rock, { x: 0, y: 0, v: 0, vy: 0 }); last.time = 0; }
    } catch (error) { report('кадр', error); }
  }

  const wake = () => { if (!frame && !node.hidden) frame = requestAnimationFrame(tick); };

  function shake() {
    snow.stir(0.8);
    rock.v += (Math.random() < 0.5 ? -1 : 1) * 230;
    wake();
  }

  /* ───────── выбор фигурки ───────── */
  const closeMenu = () => { menu.hidden = true; };

  function openMenu() {
    menu.textContent = '';
    for (const [key, spec] of Object.entries(FIGURES)) {
      const button = Object.assign(document.createElement('button'), { type: 'button', title: t(`figure.${key}`) });
      button.setAttribute('aria-label', button.title);
      button.setAttribute('aria-pressed', String(key === figure()));
      button.append(Object.assign(document.createElement('img'), { src: asset(spec.file), alt: '' }));
      button.addEventListener('click', () => {
        state.picked = key;
        state.over = config.figure;
        save();
        closeMenu();
        build().then(shake);
      });
      menu.append(button);
    }
    const pin = Object.assign(document.createElement('button'), { type: 'button', className: 'wsg-pin', innerHTML: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="currentColor"><path d="M8 2h8v2h-1.5l.7 7.2c1.8.8 2.8 2.2 2.8 3.8v1h-5v5l-1 2-1-2v-5H6v-1c0-1.6 1-3 2.8-3.8L9.5 4H8z"/></svg>' });
    pin.title = state.pinned ? t('runtime.unpin') : t('runtime.pin');
    pin.setAttribute('aria-label', pin.title);
    pin.setAttribute('aria-pressed', String(!!state.pinned));
    pin.addEventListener('click', () => {
      state.pinned = !state.pinned;
      state.at = state.pinned ? { x: pos.x, y: pos.y } : null;
      if (!state.pinned) remember(); else save();
      closeMenu();
      restore();
      shake();
    });
    menu.append(pin);
    const home = Object.assign(document.createElement('button'), { type: 'button', textContent: '↗', title: t('runtime.home') });
    home.setAttribute('aria-label', home.title);
    home.addEventListener('click', () => {
      Object.assign(state, { x: 1, y: 0, at: null });
      closeMenu();
      restore();
      if (state.pinned) state.at = { x: pos.x, y: pos.y };
      save();
      shake();
    });
    menu.append(home);
    menu.hidden = false;
    const edge = insets();
    const w = menu.offsetWidth, h = menu.offsetHeight;
    const below = pos.y + size.h + 6;
    const fits = below + h <= window.innerHeight - edge.bottomInput;
    menu.style.left = `${clamp(pos.x + size.w / 2 - w / 2, GAP, Math.max(GAP, window.innerWidth - w - GAP))}px`;
    menu.style.top = `${fits ? below : Math.max(edge.topBar, pos.y - h - 6)}px`;
  }

  /* ───────── жесты ───────── */
  node.addEventListener('pointerdown', event => {
    if (event.button !== 0 || drag) return;
    event.preventDefault();
    drag = { id: event.pointerId, sx: event.clientX, sy: event.clientY, ox: pos.x, oy: pos.y, moved: false, held: false, wasOpen: !menu.hidden, pinned: !!state.pinned };
    closeMenu();
    try { node.setPointerCapture(event.pointerId); } catch (error) { report('захват указателя', error); }
    clearTimeout(hold);
    hold = setTimeout(() => {
      if (!drag || drag.moved) return;
      drag.held = true;
      try { openMenu(); } catch (error) { report('меню', error); }
    }, HOLD_MS);
    wake();
  });

  node.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.sx, dy = event.clientY - drag.sy;
    if (!drag.moved && Math.hypot(dx, dy) < TAP_SLOP) return;
    drag.moved = true;
    clearTimeout(hold);
    closeMenu();
    if (drag.pinned) Object.assign(rock, { x: SWING * Math.tanh(dx / SWING), y: SWING_Y * Math.tanh(dy / SWING_Y), v: 0, vy: 0 });
    else moveTo(drag.ox + dx, drag.oy + dy);
    wake();
  });

  function release(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const { moved, held, wasOpen, pinned } = drag;
    drag = null;
    clearTimeout(hold);
    if (moved) { if (!pinned) remember(); }
    else if (!held && !wasOpen && event.type === 'pointerup') shake();
    wake();
  }
  node.addEventListener('pointerup', release);
  node.addEventListener('pointercancel', release);
  node.addEventListener('contextmenu', event => event.preventDefault());
  node.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); shake(); }
    else if (event.key === 'ContextMenu') { event.preventDefault(); openMenu(); }
    else if (event.key === 'Escape') closeMenu();
  });
  // жесты на шаре и меню не должны листать чат под ними
  for (const el of [node, menu]) {
    for (const type of ['click', 'touchstart', 'touchmove', 'touchend']) el.addEventListener(type, event => event.stopPropagation(), { passive: true });
  }
  document.addEventListener('pointerdown', event => {
    if (!menu.hidden && !menu.contains(event.target) && !node.contains(event.target)) closeMenu();
  }, true);

  const reflow = () => { if (!node.hidden) { closeMenu(); restore(); } };
  window.addEventListener('resize', reflow);
  try { tavo.ui?.onInsetsChanged?.(reflow); } catch (error) { report('подписка на отступы', error); }
  try { tavo.plugin.i18n.onChange(() => { closeMenu(); apply(); }); } catch (error) { report('подписка на язык', error); }
  // подписки на настройки в API нет: раз в секунду сверяемся
  setInterval(() => {
    const next = readConfig();
    if (JSON.stringify(next) === JSON.stringify(config)) return;
    if (next.figure !== config.figure) { state.picked = null; save(); }
    config = next;
    apply();
  }, 1000);

  (async () => {
    try {
      const saved = await tavo.variable.get(STORE, 'global');
      if (saved && typeof saved === 'object') state = { ...state, ...saved };
    } catch (error) { report('чтение сохранённого', error); }
    apply();
  })();
}

try { start(); } catch (error) { report('запуск', error); }
})();
