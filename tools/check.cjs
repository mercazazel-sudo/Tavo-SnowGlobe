/** Проверка шара в headless Edge с заглушкой tavo. Это не настоящий Tavo. */
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const SRC = path.join(__dirname, '..', 'src');
const SHOTS = process.argv[2] || os.tmpdir();
const EDGE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(p => fs.existsSync(p));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PAGE = `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><body style="margin:0;background:#1c1f26;height:100vh">
<div style="position:fixed;top:0;left:0;right:0;height:64px;background:#333"></div><div style="position:fixed;bottom:0;left:0;right:0;height:84px;background:#333"></div>
<script>window.__cfg={show:true,scale:100,figure:'tree'};window.__saved=null;window.__errors=[];console.error=(...a)=>__errors.push(a.join(' '));addEventListener('error',e=>__errors.push(e.message));
const dict=${fs.readFileSync(path.join(SRC, 'locales/ru.json'), 'utf8')};
window.tavo={plugin:{config:{all:()=>({...__cfg})},i18n:{t:k=>dict[k]||k,onChange:()=>()=>{}}},variable:{get:async()=>__saved,set:async(n,v)=>{__saved=JSON.parse(JSON.stringify(v))}},ui:{getInsets:()=>({topBar:64,bottomInput:84}),onInsetsChanged:()=>()=>{}}};</script>
${fs.readFileSync(path.join(SRC, 'ui/globe.html'), 'utf8')}`;

(async () => {
  const server = http.createServer((req, res) => {
    if (req.url === '/') { res.setHeader('content-type', 'text/html; charset=utf-8'); return res.end(PAGE); }
    const file = path.join(SRC, req.url.replace('/plugins/com.azazel.wintersnowglobe/', ''));
    if (!fs.existsSync(file)) { res.statusCode = 404; return res.end(); }
    res.setHeader('content-type', { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.webp': 'image/webp' }[path.extname(file)] || 'text/plain');
    res.end(fs.readFileSync(file));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'wsg-'));
  const proc = spawn(EDGE, ['--headless=new', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  try {
    const portFile = path.join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await sleep(100);
    await sleep(200);
    const port = fs.readFileSync(portFile, 'utf8').split('\n')[0];
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const ws = new WebSocket(list.find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise(r => ws.onopen = r);
    let id = 0; const waiting = new Map();
    ws.onmessage = e => { const m = JSON.parse(e.data); waiting.get(m.id)?.(m); };
    const send = (method, params = {}) => new Promise(r => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
    const run = async expression => (await send('Runtime.evaluate', { expression, returnByValue: true })).result.result.value;
    const shot = async name => fs.writeFileSync(path.join(SHOTS, name), Buffer.from((await send('Page.captureScreenshot')).result.data, 'base64'));
    const touch = (type, x, y) => send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const rect = () => run(`(()=>{const r=document.querySelector('.wsg-globe').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()`);
    const menuOpen = () => run(`!document.querySelector('.wsg-menu').hidden`);
    const check = (name, ok, extra = '') => { console.log(ok ? 'OK  ' : 'FAIL', name, extra); if (!ok) process.exitCode = 1; };
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 2, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
    await sleep(1500);
    let r = await rect(); check('правый верхний угол', Math.round(r.x + r.w) === 382 && Math.round(r.y) === 72, JSON.stringify(r));
    await shot('1-start.png');
    let cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    await touch('touchStart', cx, cy); await sleep(60); await touch('touchEnd'); await sleep(90);
    check('тап качает', await run(`document.querySelector('.wsg-globe').style.transform.includes('translateX')`));
    check('тап не открывает меню', !(await menuOpen()));
    await shot('2-tap.png'); await sleep(2500);
    r = await rect(); cx = r.x + r.w / 2; cy = r.y + r.h / 2;
    await touch('touchStart', cx, cy); await sleep(700); await touch('touchEnd'); await sleep(150);
    check('долгое нажатие открывает меню', await menuOpen());
    await shot('3-menu.png');
    const b = await run(`(()=>{const r=document.querySelectorAll('.wsg-menu button')[3].getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await touch('touchStart', b.x, b.y); await sleep(50); await touch('touchEnd'); await sleep(2500);
    check('выбор Стрении сохранён', (await run('__saved?.picked')) === 'strenia'); await shot('4-strenia.png');
    r = await rect(); cx = r.x + r.w / 2; cy = r.y + r.h / 2;
    await touch('touchStart', cx, cy);
    for (let i = 1; i <= 12; i++) { await touch('touchMove', cx - i * 18, cy + i * 25); await sleep(30); }
    await sleep(600); await touch('touchEnd'); await sleep(200);
    const moved = await rect(); check('перетаскивание двигает', moved.x < r.x - 150 && moved.y > r.y + 250, JSON.stringify(moved));
    check('перетаскивание не открывает меню', !(await menuOpen()));
    const press = async () => { const q = await rect(); await touch('touchStart', q.x + q.w / 2, q.y + q.h / 2); await sleep(700); await touch('touchEnd'); await sleep(200); };
    const tapPin = async () => { const p = await run(`(()=>{const r=document.querySelector('.wsg-pin').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,right:document.querySelector('.wsg-menu').getBoundingClientRect().right}})()`); await shot('6-pin-menu.png'); await touch('touchStart', p.x, p.y); await sleep(50); await touch('touchEnd'); await sleep(2500); return p; };
    await press(); const p = await tapPin(); check('меню с булавкой влезает', p.right <= 390, String(p.right));
    check('булавка закрепляет', await run('__saved.pinned === true'));
    const at = await rect(); const ax = at.x + at.w / 2, ay = at.y + at.h / 2;
    await touch('touchStart', ax, ay);
    for (let i = 1; i <= 8; i++) { await touch('touchMove', ax + i * 20, ay - i * 20); await sleep(30); }
    await sleep(100);
    const swing = await run(`document.querySelector('.wsg-globe').style.transform`);
    check('закреплённый качается', /translateX\((2|3)\d/.test(swing), swing);
    check('закреплённый не уезжает', await run(`document.querySelector('.wsg-globe').style.left+'|'+document.querySelector('.wsg-globe').style.top`) === `${await run('__saved.at.x')}px|${await run('__saved.at.y')}px`);
    const seen = [];
    for (let i = 0; i <= 16; i++) {
      const a = i / 16 * Math.PI * 2;
      await touch('touchMove', ax + Math.cos(a) * 90, ay + Math.sin(a) * 90); await sleep(60);
      const m = (await run(`document.querySelector('.wsg-globe').style.transform`)).match(/translateX\((-?[\d.]+)px\) translateY\((-?[\d.]+)px\)/);
      if (m) seen.push([+m[1], +m[2]]);
    }
    const xs = seen.map(p => p[0]), ys = seen.map(p => p[1]);
    check('закреплённый ходит по кругу', Math.min(...xs) < -20 && Math.max(...xs) > 20 && Math.min(...ys) < -14 && Math.max(...ys) > 14, `x ${Math.min(...xs)}..${Math.max(...xs)}, y ${Math.min(...ys)}..${Math.max(...ys)}`);
    await touch('touchEnd'); await sleep(2500);
    check('вернулся в точку', (await run(`document.querySelector('.wsg-globe').style.transform`)) === '');
    await press(); await tapPin(); check('открепляется', await run('__saved.pinned === false'));
    const free = await rect(); await touch('touchStart', free.x + 50, free.y + 60);
    for (let i = 1; i <= 6; i++) { await touch('touchMove', free.x + 50 + i * 20, free.y + 60); await sleep(30); }
    await touch('touchEnd'); await sleep(1500);
    check('открепленный снова переносится', (await rect()).x > free.x + 60);
    await run(`__cfg.figure='deer';__cfg.scale=160`); await sleep(1800);
    const big = await rect(); check('масштаб из настроек', Math.round(big.w) >= 160, String(big.w));
    check('настройка перебивает выбор на шаре', (await run('__saved.picked')) === null); await shot('5-deer-big.png');
    await run(`__cfg.show=false`); await sleep(1300);
    check('тумблер прячет', await run(`document.querySelector('.wsg-globe').hidden`));
    const errors = await run('__errors'); check('без ошибок', errors.length === 0, errors.join(' | '));
    ws.close();
  } catch (error) { console.error(error); process.exitCode = 1; }
  finally { proc.kill(); server.close(); }
})();
