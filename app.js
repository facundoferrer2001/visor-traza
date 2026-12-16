/* Bitak (bitácora de obra) — antes Visor de traza (PWA). Datos de proyecto: obra.json generado desde Civil 3D. */
{
const VERSION = '0.15.0';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const f2 = (v, d = 2) => (v == null || isNaN(v)) ? '—' : v.toFixed(d);
const fprog = s => { if (s == null || isNaN(s)) return '—'; const neg = s < 0; s = Math.abs(s); const km = Math.floor(s / 1000); const m = s - km * 1000; return (neg ? '-' : '') + km + '+' + (m < 10 ? '00' : m < 100 ? '0' : '') + m.toFixed(1); };
const fdist = d => Math.abs(d) >= 1000 ? (d / 1000).toFixed(2) + ' km' : Math.round(d) + ' m';

let O = null;            // datos de obra
let AX = null;           // eje: Float64Array E,N,S intercalados
let NA = 0;
let BUCK = null;         // índice espacial
let G = null;            // grillas TN/TOP
let toLL = null, toEN = null;
let map, ejeLayer, userMk, accCircle, viewMk;
let estado = { gps: null, sim: null, seguir: true, ventana: 250 };
let ultimo = null;       // último cálculo de posición
let wakeLock = null;

/* ---------- almacenamiento (IndexedDB) ---------- */
let _db = null;
function idb() {
  if (_db) return _db;
  _db = new Promise((res, rej) => {
    const r = indexedDB.open('visor-traza', 3);
    r.onupgradeneeded = () => { for (const n of ['kv', 'estado', 'obs', 'fotos', 'lluvia', 'cat', 'parte']) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n); };
    r.onsuccess = () => res(r.result); r.onerror = () => { _db = null; rej(r.error); };
  });
  return _db;
}
async function dbGet(st, k) { try { const db = await idb(); return await new Promise(res => { const t = db.transaction(st).objectStore(st).get(k); t.onsuccess = () => res(t.result); t.onerror = () => res(null); }); } catch { return null; } }
async function dbPut(st, k, v) { const db = await idb(); await new Promise((res, rej) => { const t = db.transaction(st, 'readwrite'); t.objectStore(st).put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }); }
async function dbDel(st, k) { const db = await idb(); await new Promise((res, rej) => { const t = db.transaction(st, 'readwrite'); t.objectStore(st).delete(k); t.oncomplete = res; t.onerror = () => rej(t.error); }); }
async function dbAll(st) { try { const db = await idb(); return await new Promise(res => { const os = db.transaction(st).objectStore(st); const out = []; const c = os.openCursor(); c.onsuccess = () => { const cur = c.result; if (cur) { out.push([cur.key, cur.value]); cur.continue(); } else res(out); }; c.onerror = () => res(out); }); } catch { return []; } }
const kvGet = k => dbGet('kv', k);
async function borrarTodo() { // cierra y borra la base del teléfono y la caché de mapas y de la app
  try { (await idb()).close(); } catch {} _db = null;
  await new Promise(res => { const r = indexedDB.deleteDatabase('visor-traza'); r.onsuccess = r.onerror = r.onblocked = () => res(); });
  try { for (const k of await caches.keys()) await caches.delete(k); } catch {}
}
async function kvSet(k, v) { try { await dbPut('kv', k, v); } catch (e) { console.warn(e); } }

/* ---------- carga de datos ---------- */
async function iniciar() {
  if ('serviceWorker' in navigator) {
    // actualización automática: busca versión nueva al abrir y al volver a la app; cuando la nueva toma el control, recarga
    const habia = !!navigator.serviceWorker.controller; let recargando = false;
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
      setInterval(() => reg.update().catch(() => {}), 30 * 60e3);
    }).catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!habia || recargando) return; recargando = true;
      const ocupado = () => ['mParte', 'mObs', 'mElem', 'mCat', 'mNombre', 'mPE', 'mTraer', 'mImp', 'mPegar', 'mTramo', 'mCert', 'mTarea'].some(id => !$(id).hidden);
      const ir = () => { if (ocupado()) return setTimeout(ir, 5000); if ($('inicio').hidden) sessionStorage.setItem('entrar', '1'); location.reload(); };
      ir();
    });
  }
  let txt = await kvGet('obra');
  if (!txt) {
    try { const r = await fetch('data/obra.json', { cache: 'no-cache' }); if (r.ok) txt = await r.text(); } catch {}
  }
  const entrar = sessionStorage.getItem('entrar'); sessionStorage.removeItem('entrar');
  if (txt) {
    try { const o = JSON.parse(txt); await registrarObra(o.nombre, txt, false); usarObra(o); }
    catch (e) { window.__visor.onInicio?.('El archivo de datos no es válido: ' + e.message); return; }
  }
  if (txt && entrar) $('inicio').hidden = true; else window.__visor.onInicio?.();
}
/* varias obras en el teléfono: kv 'obras' = [{nombre, sub, t}], kv 'obra|<nombre>' = datos; kv 'obra' = la activa */
async function registrarObra(nombre, txt, guardar = true) {
  const l = (await kvGet('obras')) || []; let o = l.find(x => x.nombre === nombre);
  if (txt && (!o || guardar)) { const d = JSON.parse(txt); if (!o) l.push(o = { nombre }); o.sub = 'Eje ' + d.eje + ' · ' + fprog(d.staIni) + ' a ' + fprog(d.staFin); await kvSet('obra|' + nombre, txt); }
  if (o) { o.t = Date.now(); await kvSet('obras', l); }
}
async function guardarObra(txt) { // nueva o reemplazo; queda activa y se entra
  const o = JSON.parse(txt); if (!o.axis || !o.ras || !o.nombre) throw new Error('faltan eje, rasante o nombre');
  await registrarObra(o.nombre, txt); await kvSet('obra', txt); sessionStorage.setItem('entrar', '1'); location.reload();
}
async function abrirObra(nombre) {
  if (O && O.nombre === nombre) { await registrarObra(nombre, null, false); $('inicio').hidden = true; setTimeout(() => { map?.invalidateSize(); dibujarActivo(); }, 50); return; }
  const txt = await kvGet('obra|' + nombre); if (!txt) throw new Error('no está en este teléfono');
  await kvSet('obra', txt); await registrarObra(nombre, txt, false); sessionStorage.setItem('entrar', '1'); location.reload();
}
async function leerArchivo(ev) {
  const f = ev.target.files[0]; if (!f) return;
  try { await guardarObra(await f.text()); }
  catch (e) { alertar('Archivo no válido: ' + e.message); }
  ev.target.value = '';
}
function alertar(m) { $('menu').hidden = true; $('inicio').hidden = false; window.__visor.onInicio?.(m); }

function b64i16(s) { const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Int16Array(u.buffer); }

function usarObra(o) {
  O = o;
  proj4.defs('OBRA', o.crs);
  const tr = proj4('OBRA', 'EPSG:4326');
  toLL = (E, N) => { const p = tr.forward([E, N]); return [p[1], p[0]]; };
  toEN = (lat, lon) => tr.inverse([lon, lat]);
  NA = o.axis.length; AX = new Float64Array(NA * 3);
  o.axis.forEach((p, i) => { AX[i * 3] = p[0] + o.E0; AX[i * 3 + 1] = p[1] + o.N0; AX[i * 3 + 2] = p[2]; });
  // índice espacial: celdas de 100 m con los segmentos que las tocan
  BUCK = new Map(); const C = 100;
  for (let i = 0; i < NA - 1; i++) {
    const x1 = AX[i * 3], y1 = AX[i * 3 + 1], x2 = AX[i * 3 + 3], y2 = AX[i * 3 + 4];
    for (let cx = Math.floor(Math.min(x1, x2) / C); cx <= Math.floor(Math.max(x1, x2) / C); cx++)
      for (let cy = Math.floor(Math.min(y1, y2) / C); cy <= Math.floor(Math.max(y1, y2) / C); cy++) {
        const k = cx + ',' + cy; if (!BUCK.has(k)) BUCK.set(k, []); BUCK.get(k).push(i);
      }
  }
  const g = o.grid; G = { ...g, tn: b64i16(g.tn), top: b64i16(g.top) };
  // cunetas: completar offsets faltantes con el más cercano detectado (aprox.)
  G.cunF = [0, 1].map(side => {
    const a = g.cun.map(c => c[side]); const out = new Array(a.length);
    for (let i = 0; i < a.length; i++) {
      if (a[i] != null) { out[i] = [a[i], false]; continue; }
      let v = null; for (let d = 1; d <= 50 && v == null; d++) { if (a[i - d] != null) v = a[i - d]; else if (a[i + d] != null) v = a[i + d]; }
      out[i] = [v, true];
    }
    return out;
  });
  // elementos: asociar protecciones a su alcantarilla
  const prot = o.el.filter(e => e.k === 'pro');
  o.el.forEach(e => { if (e.k === 'alc' && e.lado == null) e.prot = prot.find(p => Math.abs(p.prog - e.prog) < 1); });
  O.elems = o.el.filter(e => e.k !== 'pro');
  $('mObra').textContent = o.nombre + ' · eje ' + o.eje + ' · ' + fprog(o.staIni) + ' a ' + fprog(o.staFin);
  $('cjObra').textContent = o.nombre; $('cjSub').textContent = 'Eje ' + o.eje + ' · ' + fprog(o.staIni) + ' a ' + fprog(o.staFin);
  $('mVer').textContent = 'Versión ' + VERSION;
  armarMapa(); armarListaElems(); arrancarGps();
  render(posDesdeProg(o.staIni + 100, 0));
  window.dispatchEvent(new Event('visor-listo'));
}

/* ---------- geometría ---------- */
function proyectar(E, N) {
  const C = 100, cx = Math.floor(E / C), cy = Math.floor(N / C);
  let cand = new Set();
  for (let r = 1; r <= 3 && cand.size === 0; r++)
    for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) { const b = BUCK.get((cx + dx) + ',' + (cy + dy)); if (b) b.forEach(i => cand.add(i)); }
  if (cand.size === 0) cand = { forEach: f => { for (let i = 0; i < NA - 1; i++) f(i); } };
  let best = null;
  cand.forEach(i => {
    const x1 = AX[i * 3], y1 = AX[i * 3 + 1], s1 = AX[i * 3 + 2], x2 = AX[i * 3 + 3], y2 = AX[i * 3 + 4], s2 = AX[i * 3 + 5];
    const dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy; if (!L2) return;
    let t = ((E - x1) * dx + (N - y1) * dy) / L2; const tc = Math.max(0, Math.min(1, t));
    const px = x1 + tc * dx, py = y1 + tc * dy, d = Math.hypot(E - px, N - py);
    if (!best || d < best.d) { const side = (dx * (N - y1) - dy * (E - x1)) > 0 ? 1 : -1; best = { d, s: s1 + tc * (s2 - s1), off: d * side, fuera: (i === 0 && t < 0) || (i === NA - 2 && t > 1) }; }
  });
  return best;
}
function puntoEje(s, off = 0) {
  let lo = 0, hi = NA - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (AX[m * 3 + 2] <= s) lo = m; else hi = m; }
  const i = Math.min(lo, NA - 2);
  const x1 = AX[i * 3], y1 = AX[i * 3 + 1], s1 = AX[i * 3 + 2], x2 = AX[i * 3 + 3], y2 = AX[i * 3 + 4], s2 = AX[i * 3 + 5];
  const f = (s - s1) / (s2 - s1), L = Math.hypot(x2 - x1, y2 - y1), nx = -(y2 - y1) / L, ny = (x2 - x1) / L;
  return [x1 + f * (x2 - x1) + off * nx, y1 + f * (y2 - y1) + off * ny];
}
function evPerfil(v, s) {
  if (!v || s < v[0][0] || s > v[v.length - 1][0]) return null;
  for (let i = 1; i < v.length - 1; i++) {
    const [st, z, L] = v[i];
    if (L && s >= st - L / 2 && s <= st + L / 2) {
      const g1 = (z - v[i - 1][1]) / (st - v[i - 1][0]), g2 = (v[i + 1][1] - z) / (v[i + 1][0] - st), x = s - (st - L / 2);
      return z - g1 * L / 2 + g1 * x + (g2 - g1) * x * x / (2 * L);
    }
  }
  for (let i = 0; i < v.length - 1; i++) if (v[i][0] <= s && s <= v[i + 1][0]) return v[i][1] + (s - v[i][0]) * (v[i + 1][1] - v[i][1]) / (v[i + 1][0] - v[i][0]);
  return null;
}
const pend = (v, s) => { const a = evPerfil(v, s - 5), b = evPerfil(v, s + 5); return a == null || b == null ? null : (b - a) / 10 * 100; };
// valor de grilla (cota absoluta) en progresiva s y offset off (+ izq)
function grilla(arr, s, off) {
  const fi = (s - G.s0) / G.ds, fj = (off - G.off0) / G.doff;
  const i0 = Math.floor(fi), j0 = Math.floor(fj);
  if (i0 < 0 || i0 >= G.n - 1 || j0 < 0 || j0 >= G.noff - 1) return null;
  const ti = fi - i0, tj = fj - j0; let acc = 0, w = 0;
  for (const [di, dj, ww] of [[0, 0, (1 - ti) * (1 - tj)], [1, 0, ti * (1 - tj)], [0, 1, (1 - ti) * tj], [1, 1, ti * tj]]) {
    const v = arr[(i0 + di) * G.noff + j0 + dj]; if (v === -32768 || ww === 0) continue;
    const zr = evPerfil(O.ras, G.s0 + (i0 + di) * G.ds); if (zr == null) continue;
    acc += ww * (zr + v / 100); w += ww;
  }
  return w > 0.5 ? acc / w : null;
}
function cunOff(side, s) { const i = Math.round((s - G.s0) / G.ds); const c = G.cunF[side][Math.max(0, Math.min(G.n - 1, i))]; return c; }

function posDesdeProg(s, off) { const [E, N] = puntoEje(s, off); return { E, N, s, off, d: Math.abs(off), fuera: false }; }

/* ---------- cálculo de la ficha ---------- */
function calcular(p) {
  const s = p.s, off = p.off;
  const r = { ...p };
  r.ras = evPerfil(O.ras, s); r.pend = pend(O.ras, s);
  r.cunI = evPerfil(O.cunI, s); r.cunD = evPerfil(O.cunD, s);
  r.cunIo = cunOff(0, s); r.cunDo = cunOff(1, s);
  r.tnPos = grilla(G.tn, s, off); r.topPos = grilla(G.top, s, off);
  r.tnEje = grilla(G.tn, s, 0);
  if (r.topPos != null && r.tnPos != null) { r.cr = r.topPos - r.tnPos; r.crDonde = 'en tu posición'; }
  else if (r.ras != null && r.tnEje != null) { r.cr = r.ras - r.tnEje; r.crDonde = 'en el eje'; }
  let pf = null;
  O.pf.forEach(q => { const d = Math.hypot(q.E - p.E, q.N - p.N); if (!pf || d < pf.d) pf = { ...q, d }; });
  r.pf = pf;
  r.prox = O.elems.map(e => ({ e, ds: e.prog - s })).filter(x => x.ds > -60).sort((a, b) => a.ds - b.ds).slice(0, 6);
  return r;
}

/* ---------- render ---------- */
function dato(l, v, u = '') { return `<div class="dato"><div class="l">${esc(l)}</div><div class="v">${v}${u ? ' <small>' + esc(u) + '</small>' : ''}</div></div>`; }
function render(p) {
  if (!O || !p) return;
  const r = calcular(p); ultimo = r;
  $('fProg').textContent = fprog(r.s);
  const lado = r.d < 0.3 ? 'Sobre el eje' : (r.off > 0 ? 'Izquierda ' : 'Derecha ') + f2(r.d, 1) + ' m del eje';
  let sub = lado;
  if (r.fuera) sub += ' · fuera del tramo';
  if (estado.sim == null && estado.gps) sub += ' · GPS ±' + Math.round(estado.gps.acc) + ' m';
  $('fLado').textContent = sub;
  const crb = $('fCR');
  if (r.cr != null && r.d < 40) {
    const c = r.cr; crb.className = 'cr ' + (Math.abs(c) < 0.02 ? '' : c > 0 ? 'terraplen' : 'desmonte');
    crb.title = (Math.abs(c) < 0.02 ? 'A nivel' : c > 0 ? 'Terraplén' : 'Desmonte') + ' ' + r.crDonde;
    crb.innerHTML = `<span class="crv">${Math.abs(c) < 0.02 ? '0.00' : (c > 0 ? 'T ' : 'D ') + f2(Math.abs(c))} m</span>`;
  } else { crb.className = 'cr'; crb.innerHTML = '<span class="crv">—</span>'; }
  const ci = r.cunIo, cd = r.cunDo;
  const cunTxt = (z, o) => z == null ? '—' : f2(z) + (o && o[0] != null ? ` <small>${o[1] ? '≈' : ''}${o[0]} m</small>` : '');
  $('fDatos').innerHTML =
    dato('Cota rasante', f2(r.ras, 3)) +
    dato('Cota terreno natural', f2(r.tnEje, 2)) +
    dato('Fondo cuneta izq.', cunTxt(r.cunI, ci)) +
    dato('Fondo cuneta der.', cunTxt(r.cunD, cd)) +
    dato('Pendiente rasante', r.pend == null ? '—' : (r.pend > 0 ? '+' : '') + f2(r.pend), '%');
  window.__visor.onPunto?.(r);
  // marcador
  const ll = toLL(p.E, p.N);
  if (estado.sim != null) { viewMk.setLatLng(ll).addTo(map); } else if (map.hasLayer(viewMk)) map.removeLayer(viewMk);
  if (estado.seguir || estado.sim != null) centrar(ll);
  dibujarActivo();
}
const secAlc = e => /^Rect\. tipo Z|^Rect\. premoldeada/.test(e.sec || '') ? 'Rect. premoldeada H°A°' : e.sec;
/* datos ordenados para la ficha del elemento: [rótulo, valor] */
function datosElem(e) {
  const m = v => v == null ? '—' : f2(v);
  if (e.k === 'alc') {
    const caño = (e.sec || '').startsWith('Caño'), d = [];
    d.push(['Tipo', e.tipo === 'Transversal' ? 'Transversal' : 'Longitudinal ' + (e.lado === 'I' ? 'izquierda' : 'derecha')]);
    d.push(['Estructura', e.estado === 'Existente' ? 'Existente' : caño ? e.sec : secAlc(e)]);
    if (!caño && e.L) d.push(['Sección', `${e.cant > 1 ? e.cant + ' × ' : ''}${f2(e.L)} × ${f2(e.H)} m`]); else if (e.cant > 1) d.push(['Cantidad', e.cant + ' bocas']);
    d.push(['Largo', e.lon != null ? e.lon + ' m' : '—']);
    if (e.ci != null) d.push(['Cota fondo entrada', m(e.ci)]);
    if (e.ce != null) d.push(['Cota fondo salida', m(e.ce)]);
    if (e.pend != null) d.push(['Pendiente', f2(e.pend * 100) + ' %']);
    if (e.prot) d.push(['Protección', `gaviones ${e.prot.gav?.vol ?? '—'} m³ · colchoneta ${e.prot.col?.sup ?? '—'} m²`]);
    return d;
  }
  if (e.k === 'sal') return [['Altura', f2(e.H) + ' m'], ['Ubicación', 'cuneta derecha'], ['Gaviones', (e.gav?.vol ?? '—') + ' m³'], ['Colchoneta', (e.col?.sup ?? '—') + ' m²']];
  return [];
}
function descElem(e) {
  if (e.k === 'alc') {
    const t = e.tipo === 'Transversal' ? 'Alcantarilla transversal' : 'Alcantarilla longitudinal ' + (e.lado === 'I' ? 'izq.' : 'der.');
    const dim = e.sec && e.sec.startsWith('Caño') ? e.sec : `${secAlc(e)}${e.L ? ' ' + e.L.toFixed(2) + (e.H ? '×' + e.H.toFixed(2) : '') : ''}`;
    let x = `${e.cant > 1 ? e.cant + ' × ' : ''}${dim} · L ${e.lon ?? '—'} m · ${e.estado}`;
    if (e.ci != null) x += ` · CD ${f2(e.ci)}${e.ce != null ? ' → ' + f2(e.ce) : ''}`;
    if (e.prot) x += ` · protección: gaviones ${e.prot.gav?.vol ?? '—'} m³, colchoneta ${e.prot.col?.sup ?? '—'} m²`;
    return { t: `${t} N° ${e.n}`, x, c: e.tipo === 'Transversal' ? '#e8590c' : '#7048e8' };
  }
  if (e.k === 'sal') return { t: `Salto H=${f2(e.H)} m · cuneta der.`, x: `Gaviones ${e.gav?.vol ?? '—'} m³ · colchoneta ${e.col?.sup ?? '—'} m²`, c: '#0c8599' };
  return { t: e.obra, x: '', c: '#666' };
}
const eid = e => e.k === 'alc' ? 'alc-' + e.n : e.k + '-' + e.prog;
const ESTADO = { pend: ['Pendiente', null], ejec: ['En ejecución', '#f59f00'], term: ['Terminado', '#2b8a3e'] };
const estadoDe = e => window.__visor?.estado?.(eid(e)) || 'pend';
const colorElem = e => ESTADO[estadoDe(e)][1] || descElem(e).c;
function itemElem(e, ds) {
  const d = descElem(e);
  const dd = ds == null ? fprog(e.prog) : (Math.abs(ds) < 5 ? 'aquí' : (ds > 0 ? '+' : '−') + fdist(Math.abs(ds)));
  const st = estadoDe(e);
  return `<li class="click" data-prog="${e.prog}" data-off="${offElem(e)}" data-eid="${esc(eid(e))}"><span class="d">${esc(dd)}</span><span class="t"><span class="tag" style="background:${colorElem(e)}"></span><b>${esc(d.t)}</b> · ${esc(fprog(e.prog))}${st !== 'pend' ? ` · <span class="est ${st}">${ESTADO[st][0]}</span>` : ''}<br>${esc(d.x)}</span></li>`;
}
function offElem(e) {
  if (e.k === 'sal') { const c = cunOff(1, e.prog); return -(c[0] ?? 11); }
  if (e.k === 'alc' && e.lado) { const c = cunOff(e.lado === 'I' ? 0 : 1, e.prog); return (e.lado === 'I' ? 1 : -1) * (c[0] ?? 11); }
  return 0;
}

/* ---------- mapa ---------- */
function armarMapa() {
  map = L.map('map', { zoomControl: false, attributionControl: true, maxZoom: 20 });
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 18, maxZoom: 20, attribution: 'Imágenes © Esri, Maxar, Earthstar Geographics' }).addTo(map);
  const lls = []; for (let i = 0; i < NA; i += 3) lls.push(toLL(AX[i * 3], AX[i * 3 + 1])); lls.push(toLL(AX[(NA - 1) * 3], AX[(NA - 1) * 3 + 1]));
  L.polyline(lls, { color: '#000', weight: 7, opacity: .45 }).addTo(map);
  ejeLayer = L.polyline(lls, { color: '#f2c230', weight: 3.5 }).addTo(map);
  // bordes de cuneta (aprox.) y km
  const km = L.layerGroup().addTo(map), hm = L.layerGroup();
  for (let s = Math.ceil(O.staIni / 100) * 100; s <= O.staFin; s += 100) {
    const k = s % 1000 === 0;
    const a = toLL(...puntoEje(s, 6)), b = toLL(...puntoEje(s, -6));
    L.polyline([a, b], { color: '#fff', weight: k ? 3 : 1.5, opacity: .9 }).addTo(k ? km : hm);
    if (k) L.marker(toLL(...puntoEje(s, 22)), { icon: L.divIcon({ className: 'kmlbl', html: `<span>${s / 1000}+000</span>`, iconSize: [0, 0] }), interactive: false }).addTo(km);
  }
  // estaciones cada 25 m (las de las secciones) y rótulo cada 100 m, al acercarse
  const est = L.layerGroup();
  for (let s = Math.ceil(O.staIni / 25) * 25; s <= O.staFin; s += 25) {
    if (s % 100) L.polyline([toLL(...puntoEje(s, 4)), toLL(...puntoEje(s, -4))], { color: '#fff', weight: 1.2, opacity: .85, interactive: false }).addTo(est);
    else if (s % 1000) L.marker(toLL(...puntoEje(s, 14)), { icon: L.divIcon({ className: 'kmlbl est', html: `<span>${fprog(s).replace(/\.0$/, '')}</span>`, iconSize: [0, 0] }), interactive: false }).addTo(est);
  }
  const zk = () => { if (map.getZoom() >= 17) est.addTo(map); else map.removeLayer(est); if (map.getZoom() >= 16) hm.addTo(map); else map.removeLayer(hm); if (map.getZoom() >= 13) km.addTo(map); else map.removeLayer(km); };
  map.on('zoomend', zk); setTimeout(zk, 0);
  // PF
  const triPF = L.divIcon({ className: 'pfTri', html: '<svg viewBox="0 0 20 18" width="20" height="18"><path d="M10 1.5 18.5 16.5H1.5Z" fill="#d23b2a" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>', iconSize: [20, 18], iconAnchor: [10, 12], popupAnchor: [0, -12] });
  O.pf.forEach(q => L.marker(toLL(q.E, q.N), { icon: triPF, keyboard: false })
    .bindPopup(`<div class="pfPop"><div class="pfTit"><svg viewBox="0 0 20 18" width="14" height="13"><path d="M10 1.5 18.5 16.5H1.5Z" fill="#d23b2a"/></svg>${esc(q.id)}</div>
      <div class="pfFila"><span>Elev.</span><b>${f2(q.Z, 3)} m</b></div>
      <div class="pfFila"><span>Pk</span><b>${esc(fprog(q.prog))}</b></div>
      <div class="pfFila"><span>Del eje</span><b>${q.off > 0 ? 'izq.' : 'der.'} ${f2(Math.abs(q.off), 1)} m</b></div></div>`, { className: 'pfPopup', closeButton: false }).addTo(map));
  // elementos
  elemLayer = L.layerGroup().addTo(map);
  O.elems.forEach(dibujarElem);
  accCircle = L.circle([0, 0], { radius: 1, color: '#1f6fd1', weight: 1, fillOpacity: .12, interactive: false });
  userMk = L.circleMarker([0, 0], { radius: 8, color: '#fff', weight: 3, fillColor: '#1f6fd1', fillOpacity: 1, interactive: false });
  viewMk = L.circleMarker([0, 0], { radius: 8, color: '#000', weight: 3, fillColor: '#f2c230', fillOpacity: 1, interactive: false });
  map.fitBounds(ejeLayer.getBounds(), { padding: [20, 20] });
  map.on('dragstart', () => { if (estado.seguir) setSeguir(false); });
  map.on('click', ev => {
    const [E, N] = toEN(ev.latlng.lat, ev.latlng.lng); const p = proyectar(E, N); if (!p) return;
    if (SEL === '25') { const s = Math.max(O.staIni, Math.min(O.staFin, Math.round(p.s / 25) * 25)); simular(posDesdeProg(s, 0), 'estación'); }
    else simular({ E, N, ...p }, 'punto tocado');
  });
}
const ELAY = new Map();
let elemLayer;
function dibujarElem(e) {
  const id = eid(e); (ELAY.get(id) || []).forEach(l => elemLayer.removeLayer(l));
  const c = colorElem(e), st = estadoDe(e), ls = [];
  const abrir = () => { irA(e.prog, offElem(e), 'elemento en'); window.__visor.onElem?.(e); };
  if (e.k === 'alc') {
    // alcantarilla: caño + cabezales (alas abiertas hacia afuera en cada extremo)
    let A, B;
    if (e.tipo === 'Transversal') { A = puntoEje(e.prog, e.ji ?? 8); B = puntoEje(e.prog, -(e.jd ?? 8)); }
    else { const o = offElem(e), l2 = (e.lon ?? 10) / 2; A = puntoEje(e.prog - l2, o); B = puntoEje(e.prog + l2, o); }
    const ex = e.estado === 'Existente' && st === 'pend', w = st === 'pend' ? 5 : 7, sty = { color: c, weight: w, opacity: ex ? .6 : 1, dashArray: ex ? '4 4' : null, lineCap: 'round', lineJoin: 'round' };
    const L_ = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, ux = (B[0] - A[0]) / L_, uy = (B[1] - A[1]) / L_, ala = Math.max(2, Math.min(5, L_ * 0.3));
    // vanos: un rectángulo por celda o caño (ancho real L, tabique 0,20 m); las alas abren desde los bordes exteriores
    const n = Math.max(1, e.cant || 1), lv = e.L || 1, sep = lv + 0.2, W = n * lv + (n - 1) * 0.2, px = -uy, py = ux;
    const alas = (P, sx, sy) => { const h = W / 2, I = [P[0] + px * h, P[1] + py * h], D = [P[0] - px * h, P[1] - py * h];
      return [[I[0] + ala * (sx * .7 + px * .7), I[1] + ala * (sy * .7 + py * .7)], I, D, [D[0] + ala * (sx * .7 - px * .7), D[1] + ala * (sy * .7 - py * .7)]]; };
    for (let i = 0; i < n; i++) {
      const ci = (i - (n - 1) / 2) * sep, h = lv / 2, q = (P, d) => toLL(P[0] + px * d, P[1] + py * d);
      ls.push(L.polygon([q(A, ci - h), q(B, ci - h), q(B, ci + h), q(A, ci + h)], { ...sty, weight: n > 1 ? 2.5 : w, fillColor: c, fillOpacity: ex ? .3 : .55 }));
    }
    const sa = window.__visor?.estado?.('alas-' + eid(e)) || 'pend', styA = { ...sty, color: ESTADO[sa][1] || descElem(e).c, weight: sa === 'pend' ? 5 : 7, opacity: ex && sa === 'pend' ? .6 : 1 };
    ls.push(L.polyline(alas(A, -ux, -uy).map(q => toLL(...q)), styA));
    ls.push(L.polyline(alas(B, ux, uy).map(q => toLL(...q)), styA));
    if (e.prot?.col?.L) { // colchoneta de protección a la salida, lado derecho: rectángulo L (sentido del agua) × A (ancho)
      const [S, sx, sy] = [B, ux, uy]; // siempre del lado derecho (Facundo)
      const cl = e.prot.col.L, ca = (e.prot.col.A || 4) / 2, px = -sy, py = sx;
      const R0 = [S[0] + sx * ala * .7, S[1] + sy * ala * .7], R1 = [R0[0] + sx * cl, R0[1] + sy * cl];
      const sp = window.__visor?.estado?.('pro-' + e.prot.prog) || 'pend';
      ls.push(L.polygon([[R0[0] + px * ca, R0[1] + py * ca], [R1[0] + px * ca, R1[1] + py * ca], [R1[0] - px * ca, R1[1] - py * ca], [R0[0] - px * ca, R0[1] - py * ca]].map(q => toLL(...q)),
        { color: ESTADO[sp][1] || '#6b5a3e', weight: sp === 'pend' ? 1.5 : 3, fillColor: sp === 'pend' ? '#b59a6d' : ESTADO[sp][1], fillOpacity: sp === 'pend' ? .55 : .5, dashArray: sp === 'pend' ? '3 2' : null }));
    }
    ls.push(L.polyline([toLL(...A), toLL(...B)], { color: '#000', weight: 22, opacity: 0, interactive: true })); // zona de toque más ancha
  } else if (e.k === 'sal') {
    // salto: rectángulo gris orientado según el eje; el borde toma el color del estado
    const o = offElem(e), P = puntoEje(e.prog, o), Q = puntoEje(e.prog + 2, o), lp = toLL(...P), lq = toLL(...Q);
    const ang = Math.atan2(-(lq[0] - lp[0]), (lq[1] - lp[1]) * Math.cos(lp[0] * Math.PI / 180)) * 180 / Math.PI;
    const borde = st === 'pend' ? '#495057' : c;
    ls.push(L.marker(lp, { icon: L.divIcon({ className: 'salto', html: `<i style="transform:rotate(${ang.toFixed(1)}deg);border-color:${borde}"></i>`, iconSize: [0, 0] }), keyboard: false }));
  } else {
    const o = offElem(e);
    ls.push(L.circleMarker(toLL(...puntoEje(e.prog, o)), { radius: st === 'pend' ? 5 : 7, color: '#fff', weight: 1.5, fillColor: c, fillOpacity: 1 }));
  }
  ls.forEach(l => { l.on('click', ev => { L.DomEvent.stopPropagation(ev); abrir(); }); elemLayer.addLayer(l); });
  ELAY.set(id, ls);
}
function refrescarElems() { if (!O) return; O.elems.forEach(dibujarElem); armarListaElems(); const p = estado.sim ?? estado.gps?.p; if (p) render(p); }
function setSeguir(v) { estado.seguir = v; $('btnGps').classList.toggle('on', v); }
function simular(p, txt) { estado.sim = p; setSeguir(false); $('modoTxt').textContent = txt + ' ' + fprog(p.s); render(p); }
function volverGps() { estado.sim = null; $('modo').hidden = true; setSeguir(true); if (estado.gps) render(estado.gps.p); }

/* ---------- GPS ---------- */
function arrancarGps() {
  if (!('geolocation' in navigator)) { $('fLado').textContent = 'Este navegador no da GPS.'; return; }
  navigator.geolocation.watchPosition(pos => {
    const { latitude, longitude, accuracy } = pos.coords;
    const [E, N] = toEN(latitude, longitude); const pr = proyectar(E, N);
    const p = { E, N, ...pr };
    estado.gps = { p, acc: accuracy, t: pos.timestamp };
    const ll = [latitude, longitude];
    userMk.setLatLng(ll).addTo(map); accCircle.setLatLng(ll).setRadius(accuracy).addTo(map);
    if (estado.sim == null) render(p);
  }, err => { if (estado.sim == null) $('fLado').textContent = err.code === 1 ? 'Permiso de ubicación denegado. Activalo en Ajustes › Privacidad › Localización › Safari.' : 'Sin señal GPS todavía…'; },
  { enableHighAccuracy: true, maximumAge: 1000, timeout: 30000 });
}

/* ---------- perfil y sección ---------- */
function canvas(cv) { const r = cv.getBoundingClientRect(), dpr = devicePixelRatio || 1; cv.width = r.width * dpr; cv.height = r.height * dpr; const c = cv.getContext('2d'); c.scale(dpr, dpr); return [c, r.width, r.height]; }
function dibujarActivo() {
  const t = SEC;
  if (t === 'perfil') dibujarPerfil(); else if (t === 'seccion') dibujarSeccion(); else if (t === 'registro' || t === 'clima') { window.__visor.onRegistro?.(); if (t === 'registro') window.__visor.onCapas?.(); } else if (t === 'partes') window.__visor.onPartes?.(); else if (t === 'equipo') window.__visor.onEquipo?.();
}
function ejes(c, W, H, x0, x1, z0, z1, pad, fx, fz) {
  c.font = '11px system-ui'; c.fillStyle = '#5a6670'; c.strokeStyle = '#e6eaed'; c.lineWidth = 1;
  const X = v => pad.l + (v - x0) / (x1 - x0) * (W - pad.l - pad.r), Y = z => H - pad.b - (z - z0) / (z1 - z0) * (H - pad.t - pad.b);
  const stepZ = niceStep((z1 - z0) / 4); for (let z = Math.ceil(z0 / stepZ) * stepZ; z <= z1; z += stepZ) { c.beginPath(); c.moveTo(pad.l, Y(z)); c.lineTo(W - pad.r, Y(z)); c.stroke(); c.fillText(fz(z), 2, Y(z) + 4); }
  const stepX = niceStep((x1 - x0) / 4); c.textAlign = 'center'; for (let x = Math.ceil(x0 / stepX) * stepX; x <= x1; x += stepX) { c.beginPath(); c.moveTo(X(x), pad.t); c.lineTo(X(x), H - pad.b); c.stroke(); c.fillText(fx(x), X(x), H - 4); } c.textAlign = 'start';
  return [X, Y];
}
function niceStep(r) { const p = Math.pow(10, Math.floor(Math.log10(r))), m = r / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; }
function linea(c, pts, X, Y, color, w = 2, dash = []) { c.strokeStyle = color; c.lineWidth = w; c.setLineDash(dash); c.beginPath(); let up = false; pts.forEach(([x, z]) => { if (z == null) { up = false; return; } up ? c.lineTo(X(x), Y(z)) : c.moveTo(X(x), Y(z)); up = true; }); c.stroke(); c.setLineDash([]); }
const CARMIN = '#960018';
let EXAG = +(localStorage.getItem('exagV') || 2), SECW = 30, SECC = 0;
function marcarExag() { $('exagTxt').textContent = 'V 1:' + EXAG; }
function dibujarPerfil() {
  if (!ultimo) return; const [c, W, H] = canvas($('cvPerfil'));
  const s = ultimo.s, v = estado.ventana, a = Math.max(O.staIni, s - v), b = Math.min(O.staFin, s + v), n = 160;
  const S = Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
  const ras = S.map(x => [x, evPerfil(O.ras, x)]), ci = S.map(x => [x, evPerfil(O.cunI, x)]), cd = S.map(x => [x, evPerfil(O.cunD, x)]), tn = S.map(x => [x, grilla(G.tn, x, 0)]);
  const zs = [...ras, ...ci, ...cd, ...tn].map(p => p[1]).filter(z => z != null); let z0 = Math.min(...zs), z1 = Math.max(...zs); const m = Math.max(.5, (z1 - z0) * .15); z0 -= m; z1 += m;
  const [X, Y] = ejes(c, W, H, a, b, z0, z1, { l: 40, r: 6, t: 8, b: 18 }, x => fprog(x).replace(/\.\d$/, ''), z => z.toFixed(z1 - z0 < 4 ? 1 : 0));
  linea(c, tn, X, Y, '#8a5a2b', 2); linea(c, ci, X, Y, '#1f6fd1', 1.5, [5, 3]); linea(c, cd, X, Y, '#1d8a4e', 1.5, [2, 3]); linea(c, ras, X, Y, CARMIN, 2.5);
  O.elems.forEach(e => { if (e.prog < a || e.prog > b) return; c.fillStyle = colorElem(e); const z = evPerfil(O.ras, e.prog); c.fillRect(X(e.prog) - 3, Y(z) - 3, 6, 6); });
  O.pf.forEach(q => { if (q.prog < a || q.prog > b || Math.abs(q.off) > 60) return; c.fillStyle = '#d23b2a'; c.beginPath(); c.moveTo(X(q.prog), Y(q.Z) - 6); c.lineTo(X(q.prog) + 5.5, Y(q.Z) + 4); c.lineTo(X(q.prog) - 5.5, Y(q.Z) + 4); c.closePath(); c.fill(); c.fillText(q.id, X(q.prog) + 5, Y(q.Z) - 4); });
  // pendiente de la rasante en cada tramo (entre vértices)
  c.font = '600 11px system-ui'; c.textAlign = 'center';
  for (let i = 0; i < O.ras.length - 1; i++) {
    const [s1, z1] = O.ras[i], [s2, z2] = O.ras[i + 1], xa = Math.max(a, s1), xb = Math.min(b, s2);
    if (xb - xa <= 0 || X(xb) - X(xa) < 58) continue;
    const g = (z2 - z1) / (s2 - s1) * 100, xm = (xa + xb) / 2, ym = Y(evPerfil(O.ras, xm)) - 8;
    const t = (g > 0 ? '+' : '') + g.toFixed(2) + ' %', w = c.measureText(t).width + 8;
    c.fillStyle = 'rgba(255,255,255,.85)'; c.fillRect(X(xm) - w / 2, ym - 10, w, 14);
    c.fillStyle = CARMIN; c.fillText(t, X(xm), ym + 1);
  }
  c.textAlign = 'start';
  c.strokeStyle = '#d23b2a'; c.lineWidth = 2; c.beginPath(); c.moveTo(X(s), 8); c.lineTo(X(s), H - 18); c.stroke();
  $('pVent').textContent = '±' + v + ' m';
}
function dibujarSeccion() {
  if (!ultimo) return; const [c, W, H] = canvas($('cvSeccion'));
  const s = ultimo.s, gmin = G.off0, gmax = G.off0 + (G.noff - 1) * G.doff;
  SECC = Math.max(-gmax + SECW, Math.min(-gmin - SECW, SECC)); if (SECW >= 30) SECC = 0; // centro de la vista (x dibujo = -offset)
  const o0 = Math.max(gmin, -(SECC + SECW)), o1 = Math.min(gmax, -(SECC - SECW));
  const O_ = Array.from({ length: G.noff * 2 - 1 }, (_, i) => G.off0 + i * G.doff / 2).filter(o => o >= o0 - 1e-6 && o <= o1 + 1e-6);
  const tn = O_.map(o => [-o, grilla(G.tn, s, o)]), top = O_.map(o => [-o, grilla(G.top, s, o)]);
  const zs = [...tn, ...top].map(p => p[1]).filter(z => z != null); if (!zs.length) { c.fillText('Sin datos de sección aquí', 20, 30); return; }
  // exageración vertical fija (1:1 o 1:2): misma escala en metros por píxel, multiplicada en vertical
  const pad = { l: 40, r: 6, t: 8, b: 18 }, sx = (W - pad.l - pad.r) / (o1 - o0), span = (H - pad.t - pad.b) / (sx * EXAG);
  const zc = (Math.min(...zs) + Math.max(...zs)) / 2; let z0 = zc - span / 2, z1 = zc + span / 2;
  // eje x: izquierda del camino a la izquierda del dibujo (x = -off)
  const [X, Y] = ejes(c, W, H, -o1, -o0, z0, z1, { l: 40, r: 6, t: 8, b: 18 }, x => (x < 0 ? 'I ' : x > 0 ? 'D ' : '') + Math.abs(x), z => z.toFixed(span < 8 ? 1 : 0));
  // relleno entre proyecto y terreno: terraplén verde, desmonte rojo
  for (let i = 0; i < O_.length - 1; i++) {
    const [xa, ta] = top[i], [xb, tb] = top[i + 1], na = tn[i][1], nb = tn[i + 1][1];
    if (ta == null || tb == null || na == null || nb == null) continue;
    c.fillStyle = (ta + tb) / 2 >= (na + nb) / 2 ? 'rgba(29,138,78,.35)' : 'rgba(210,59,42,.35)';
    c.beginPath(); c.moveTo(X(xa), Y(ta)); c.lineTo(X(xb), Y(tb)); c.lineTo(X(xb), Y(nb)); c.lineTo(X(xa), Y(na)); c.closePath(); c.fill();
  }
  linea(c, tn, X, Y, '#8a5a2b', 2); linea(c, top, X, Y, CARMIN, 2.5);
  c.strokeStyle = '#999'; c.setLineDash([3, 3]); c.beginPath(); c.moveTo(X(0), 8); c.lineTo(X(0), H - 18); c.stroke(); c.setLineDash([]);
  const off = ultimo.off; const zp = ultimo.topPos ?? ultimo.tnPos;
  if (Math.abs(off) <= o1 && zp != null) { c.fillStyle = '#d23b2a'; c.beginPath(); c.arc(X(-off), Y(zp), 6, 0, 7); c.fill(); }
}

/* ---------- lista y búsqueda ---------- */
let filtro = 'todos';
function armarListaElems() {
  const F = [['todos', 'Todos'], ['T', 'Transversales'], ['L', 'Longitudinales'], ['sal', 'Saltos'], ['pf', 'PF']];
  $('filtros').innerHTML = F.map(([k, t]) => `<button data-f="${k}" class="${k === filtro ? 'act' : ''}">${t}</button>`).join('');
  let items;
  if (filtro === 'pf') items = O.pf.map(q => `<li class="click" data-prog="${q.prog}" data-off="${q.off}"><span class="d">${esc(fprog(q.prog))}</span><span class="t"><span class="tag" style="background:#d23b2a"></span><b>${esc(q.id)}</b> · Z ${f2(q.Z, 3)} · ${q.off > 0 ? 'izq.' : 'der.'} ${f2(Math.abs(q.off), 1)} m</span></li>`).join('');
  else items = O.elems.filter(e => filtro === 'todos' || (filtro === 'sal' ? e.k === 'sal' : e.k === 'alc' && e.tipo[0] === filtro)).map(e => itemElem(e)).join('');
  $('fElems').innerHTML = items;
}
function buscar(q) {
  q = q.trim().toLowerCase(); if (!q) return;
  let m;
  if ((m = q.match(/^(-?\d+)\s*\+\s*(\d+(?:[.,]\d+)?)$/))) return irA(+m[1] * 1000 + +m[2].replace(',', '.'), 0, 'progresiva');
  if ((m = q.match(/^pf\s*(\w+)$/))) { const p = O.pf.find(x => x.id.toLowerCase() === 'pf' + m[1]); if (p) return irA(p.prog, p.off, p.id); }
  if ((m = q.match(/^(?:alc|n|#)\D*(\d+)$/))) { const e = O.elems.find(x => x.k === 'alc' && x.n === +m[1]); if (e) return irA(e.prog, offElem(e), 'alcantarilla N° ' + e.n); }
  if (q.startsWith('salto')) { const sigue = O.elems.filter(e => e.k === 'sal').find(e => e.prog > (ultimo?.s ?? -1e9) + 1) || O.elems.find(e => e.k === 'sal'); if (sigue) return irA(sigue.prog, offElem(sigue), 'salto'); }
  const p = O.pf.find(x => x.id.toLowerCase() === q); if (p) return irA(p.prog, p.off, p.id);
  if ((m = q.match(/^-?\d+(?:[.,]\d+)?$/))) return irA(+q.replace(',', '.'), 0, 'progresiva');
  window.__visor.reg?.avisar('Sin resultados para "' + q + '"');
}
/* centra un punto en la parte del mapa que no tapan la barra superior ni la ficha */
function centrar(ll, z = map.getZoom()) {
  const H = map.getSize().y, arriba = Math.max($('top').getBoundingClientRect().bottom, $('modo').hidden ? 0 : $('modo').getBoundingClientRect().bottom);
  const abajo = $('ficha').getBoundingClientRect().top, y = abajo > arriba + 40 ? (arriba + abajo) / 2 : H / 2;
  const c = map.unproject(map.project(ll, z).add([0, H / 2 - y]), z);
  if (z === map.getZoom()) map.panTo(c, { animate: true }); else map.setView(c, z);
}
function irA(s, off, txt) { s = Math.max(O.staIni, Math.min(O.staFin, s)); const p = posDesdeProg(s, off); simular(p, txt); centrar(toLL(p.E, p.N), Math.max(map.getZoom(), 17)); $('q').blur(); }

/* ---------- descarga de teselas ---------- */
function teselas() {
  const set = new Set(); const lat2y = (lat, z) => Math.floor((1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** z), lon2x = (lon, z) => Math.floor((lon + 180) / 360 * 2 ** z);
  for (let s = O.staIni; s <= O.staFin; s += 20) for (const off of [-120, -60, 0, 60, 120]) {
    const [la, lo] = toLL(...puntoEje(s, off));
    for (let z = 12; z <= 18; z++) set.add(`${z}/${lat2y(la, z)}/${lon2x(lo, z)}`);
  }
  return [...set];
}
async function bajarTeselas() {
  const T = teselas(); const btn = $('btnTiles'); btn.disabled = true; let ok = 0, err = 0;
  const cache = await caches.open('teselas-v1');
  const cola = T.slice(); const trab = async () => {
    while (cola.length) {
      const t = cola.shift(); const url = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/' + t;
      try { if (!(await cache.match(url))) { const r = await fetch(url, { mode: 'cors' }); if (r.ok) await cache.put(url, r); else err++; } ok++; } catch { err++; }
      $('tilesEstado').textContent = `Descargando ${ok + err} de ${T.length} imágenes…`;
    }
  };
  await Promise.all([trab(), trab(), trab(), trab()]);
  $('tilesEstado').textContent = `Listo: ${ok} imágenes guardadas${err ? ` (${err} con error, probá de nuevo)` : ''}. El mapa funciona sin señal en zoom 12 a 18.`;
  btn.disabled = false;
}

/* ---------- eventos ---------- */
$('fileObra').addEventListener('change', leerArchivo);
$('fileObra2').addEventListener('change', leerArchivo);
$('buscar').addEventListener('submit', e => { e.preventDefault(); buscar($('q').value); cerrarBuscar(); });
function cerrarBuscar() { $('buscar').hidden = true; $('top').classList.remove('buscando'); }
$('btnBuscar').addEventListener('click', () => { $('buscar').hidden = false; $('top').classList.add('buscando'); $('q').value = ''; $('q').focus(); });
$('qCerrar').addEventListener('click', cerrarBuscar);
$('btnCal').addEventListener('click', () => window.__visor.abrirCalendario?.());
$('btnGps').addEventListener('click', () => { if (estado.sim != null) volverGps(); else { setSeguir(!estado.seguir); if (estado.seguir && estado.gps) centrar(toLL(estado.gps.p.E, estado.gps.p.N), Math.max(map.getZoom(), 17)); } });
$('volverGps').addEventListener('click', volverGps);
const SECS = { datos: 'Datos del punto', perfil: 'Perfil longitudinal', seccion: 'Sección transversal', elem: 'Elementos', registro: 'Registro y avance de obra', clima: 'Clima y lluvias', partes: 'Partes diarios', equipo: 'Personal y equipos' };
let SEC = 'datos';
function irSeccion(t) {
  if (!SECS[t]) return; SEC = t;
  document.querySelectorAll('#nav [data-t]').forEach(x => x.classList.toggle('act', x.dataset.t === t));
  document.querySelectorAll('.tab').forEach(x => x.hidden = x.id !== 't-' + t);
  $('secTxt').textContent = SECS[t]; cerrarCajon();
  document.querySelector('#ficha .cab').hidden = !['datos', 'perfil', 'seccion'].includes(t); $('secVolver').hidden = t === 'datos'; // la cabecera del punto solo donde importa
  if (['equipo', 'partes', 'registro'].includes(t)) fijarHoja('full'); else if (HOJA.pos === 'min') fijarHoja('mid'); requestAnimationFrame(dibujarActivo);
}
function abrirCajon() { $('cajon').hidden = false; requestAnimationFrame(() => requestAnimationFrame(() => $('cajon').classList.add('abierto'))); window.__visor.onCajon?.(); }
function cerrarCajon() { $('cajon').classList.remove('abierto'); $('cajon').hidden = true; }
$('btnMenu').addEventListener('click', abrirCajon);
$('secBtn').addEventListener('click', abrirCajon);
$('secVolver').addEventListener('click', () => { irSeccion('datos'); fijarHoja('mid'); });
$('cajon').addEventListener('click', e => { if (e.target === $('cajon')) cerrarCajon(); });
$('nav').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) irSeccion(b.dataset.t); });
$('cjAjustes').addEventListener('click', () => { cerrarCajon(); $('menu').hidden = false; window.__visor.onAjustes?.(); });
$('cjInicio').addEventListener('click', () => { cerrarCajon(); $('inicio').hidden = false; window.__visor.onInicio?.(); });
$('cjCerrar').addEventListener('click', cerrarCajon);
$('cerrarMenu').addEventListener('click', () => $('menu').hidden = true);
$('btnTiles').addEventListener('click', bajarTeselas);
/* ---------- selección al tocar el mapa: estación cada 25 m o libre ---------- */
let SEL = localStorage.getItem('selModo') || '25';
function marcarSel() { const b = $('selModo'), l = SEL === 'libre'; b.classList.toggle('on', l); b.setAttribute('aria-pressed', l); b.title = l ? 'Selección libre (tocá para volver a estaciones cada 25 m)' : 'Estaciones cada 25 m (tocá para selección libre)'; }
$('selModo').addEventListener('click', () => { SEL = SEL === 'libre' ? '25' : 'libre'; localStorage.setItem('selModo', SEL); marcarSel(); window.__visor.reg?.avisar(SEL === 'libre' ? 'Selección libre' : 'Estaciones cada 25 m'); });
marcarSel();

/* ---------- ficha deslizable: tres alturas (mín., media, completa) ---------- */
const HOJA = { pos: 'mid', arr: null };
function alturasHoja() {
  const f = $('ficha'), pb = parseFloat(getComputedStyle(f).paddingBottom) || 0, sb = $('secBtn').parentElement;
  const min = Math.round(sb.offsetTop + sb.offsetHeight + 6 + pb);
  const full = Math.round(innerHeight - $('top').getBoundingClientRect().bottom - 6);
  return { min, mid: Math.max(min + 60, Math.min(full, Math.round(innerHeight * 0.5))), full };
}
function fijarHoja(pos) {
  const f = $('ficha'); HOJA.pos = pos; f.classList.remove('arrastrando');
  f.style.height = alturasHoja()[pos] + 'px'; f.classList.toggle('min', pos === 'min'); f.dataset.pos = pos;
}
function empezar(y, desdeContenido) { HOJA.arr = { y0: y, h0: $('ficha').getBoundingClientRect().height, y, t: performance.now(), v: 0, activo: !desdeContenido, cont: desdeContenido }; }
function mover(y, ev) {
  const a = HOJA.arr; if (!a) return;
  const dy = y - a.y0;
  if (!a.activo) { // desde el contenido: solo si se tira hacia abajo estando arriba de todo, o hacia arriba sin estar completa
    if (Math.abs(dy) < 8) return;
    const tab = a.cont; if ((dy > 0 && tab.scrollTop <= 0) || (dy < 0 && HOJA.pos !== 'full')) { a.activo = true; a.y0 = y; a.h0 = $('ficha').getBoundingClientRect().height; } else { HOJA.arr = null; return; }
  }
  ev?.cancelable && ev.preventDefault();
  const now = performance.now(); a.v = (y - a.y) / Math.max(1, now - a.t); a.y = y; a.t = now;
  const H = alturasHoja(); let h = a.h0 - (y - a.y0);
  if (h > H.full) h = H.full + (h - H.full) * 0.25; if (h < H.min) h = H.min - (H.min - h) * 0.25; // resistencia en los extremos
  const f = $('ficha'); f.classList.add('arrastrando'); f.style.height = h + 'px';
}
function soltar() {
  const a = HOJA.arr; HOJA.arr = null; if (!a?.activo) return;
  const H = alturasHoja(), h = $('ficha').getBoundingClientRect().height, orden = ['min', 'mid', 'full'];
  let pos;
  if (a.v < -0.4) pos = orden.find(k => H[k] > h + 4) || 'full';           // impulso hacia arriba: siguiente altura
  else if (a.v > 0.4) pos = [...orden].reverse().find(k => H[k] < h - 4) || 'min'; // impulso hacia abajo
  else pos = orden.reduce((m, k) => Math.abs(H[k] - h) < Math.abs(H[m] - h) ? k : m, 'min');
  fijarHoja(pos); HOJA.click = true;
}
{
  const f = $('ficha'), zona = e => !e.target.closest('.tab') && !e.target.closest('#secBtn');
  f.addEventListener('touchstart', e => { if (e.touches.length !== 1) return; const tab = e.target.closest('.tab'); if (e.target.closest('#secBtn')) return; empezar(e.touches[0].clientY, tab); }, { passive: true });
  f.addEventListener('touchmove', e => mover(e.touches[0].clientY, e), { passive: false });
  f.addEventListener('touchend', soltar); f.addEventListener('touchcancel', soltar);
  f.addEventListener('mousedown', e => { if (!zona(e)) return; empezar(e.clientY, null); const mm = ev => mover(ev.clientY, ev), mu = () => { removeEventListener('mousemove', mm); removeEventListener('mouseup', mu); soltar(); }; addEventListener('mousemove', mm); addEventListener('mouseup', mu); });
  $('tirador').addEventListener('click', () => { if (HOJA.click) { HOJA.click = false; return; } fijarHoja(HOJA.pos === 'min' ? 'mid' : 'min'); });
  f.addEventListener('click', () => { HOJA.click = false; }, true);
  addEventListener('resize', () => fijarHoja(HOJA.pos));
  requestAnimationFrame(() => fijarHoja('mid'));
}
$('filtros').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { filtro = b.dataset.f; armarListaElems(); } });
for (const id of ['fElems']) $(id).addEventListener('click', e => { const li = e.target.closest('li[data-prog]'); if (!li) return; irA(+li.dataset.prog, +li.dataset.off, 'elemento en'); if (li.dataset.eid) { const el = O.elems.find(x => eid(x) === li.dataset.eid); if (el) window.__visor.onElem?.(el); } });
/* perfil deslizable: arrastrar mueve la progresiva y el punto en el mapa */
{
  const cv = $('cvPerfil'); let d = null;
  cv.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
  const P = new Map(); let pinch = null;
  const dist = () => { const [p1, p2] = [...P.values()]; return Math.hypot(p1.x - p2.x, p1.y - p2.y) || 1; };
  cv.addEventListener('pointerdown', e => {
    if (!ultimo) return; P.set(e.pointerId, { x: e.clientX, y: e.clientY }); cv.setPointerCapture(e.pointerId);
    if (P.size === 2) { if (d?.s != null) simular(posDesdeProg(d.s, 0), 'perfil en'); d = null; pinch = { d0: dist(), v0: estado.ventana }; return; }
    d = { x: e.clientX, s0: ultimo.s, w: cv.getBoundingClientRect().width - 46, raf: 0 };
  });
  cv.addEventListener('pointermove', e => {
    if (P.has(e.pointerId)) Object.assign(P.get(e.pointerId), { x: e.clientX, y: e.clientY });
    if (pinch && P.size === 2) { estado.ventana = Math.round(Math.max(50, Math.min(4000, pinch.v0 * pinch.d0 / dist()))); dibujarPerfil(); return; }
    if (!d) return; const ds = -(e.clientX - d.x) * (2 * estado.ventana) / d.w;
    const s = Math.max(O.staIni, Math.min(O.staFin, d.s0 + ds)); d.s = s;
    if (!d.raf) d.raf = requestAnimationFrame(() => { d && (d.raf = 0); if (d?.s != null) simular(posDesdeProg(d.s, 0), 'perfil en'); });
  });
  const fin = e => { P.delete(e.pointerId); if (P.size < 2) pinch = null; if (d?.s != null) simular(posDesdeProg(Math.round(d.s * 10) / 10, 0), 'perfil en'); d = null; };
  cv.addEventListener('pointerup', fin); cv.addEventListener('pointercancel', fin);
}
$('exagBtn').addEventListener('click', () => { EXAG = EXAG === 2 ? 1 : 2; localStorage.setItem('exagV', EXAG); marcarExag(); dibujarSeccion(); });
marcarExag();
/* sección: un dedo desliza a la estación anterior o siguiente (cada 25 m);
   dos dedos: pellizco para el ancho y arrastre para mover la vista hacia los costados */
{
  const cv = $('cvSeccion'), P = new Map(); let pz = null, uno = null;
  cv.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
  const pts = () => [...P.values()], dist = () => { const [a, b] = pts(); return Math.hypot(a.x - b.x, a.y - b.y) || 1; }, medio = () => { const [a, b] = pts(); return (a.x + b.x) / 2; };
  cv.addEventListener('pointerdown', e => {
    P.set(e.pointerId, { x: e.clientX, y: e.clientY }); cv.setPointerCapture(e.pointerId);
    if (P.size === 1) uno = { x: e.clientX, y: e.clientY, t: performance.now() };
    if (P.size === 2) { uno = null; pz = { d0: dist(), w0: SECW, m0: medio(), c0: SECC, ancho: cv.getBoundingClientRect().width - 46 }; }
  });
  cv.addEventListener('pointermove', e => {
    if (!P.has(e.pointerId)) return; Object.assign(P.get(e.pointerId), { x: e.clientX, y: e.clientY });
    if (pz && P.size === 2) { SECW = Math.max(6, Math.min(30, pz.w0 * pz.d0 / dist())); SECC = pz.c0 - (medio() - pz.m0) * (2 * SECW / pz.ancho); dibujarSeccion(); }
  });
  const fin = e => {
    const p = P.get(e.pointerId); P.delete(e.pointerId);
    if (uno && p && e.type === 'pointerup') { const dx = p.x - uno.x, dy = p.y - uno.y;
      if (Math.abs(dx) > 40 && Math.abs(dx) > 1.5 * Math.abs(dy) && ultimo) {
        const s = ultimo.s, sig = dx < 0 ? Math.floor(s / 25 + 1e-6) * 25 + 25 : Math.ceil(s / 25 - 1e-6) * 25 - 25;
        if (sig >= O.staIni && sig <= O.staFin) simular(posDesdeProg(sig, 0), 'estación');
      } }
    if (P.size < 2) pz = null; if (!P.size) uno = null;
  };
  cv.addEventListener('pointerup', fin); cv.addEventListener('pointercancel', fin);
}
$('pMenos').addEventListener('click', () => { estado.ventana = Math.max(50, estado.ventana / 2); dibujarPerfil(); });
$('pMas').addEventListener('click', () => { estado.ventana = Math.min(4000, estado.ventana * 2); dibujarPerfil(); });
$('chkPant').addEventListener('change', async e => { try { if (e.target.checked) { wakeLock = await navigator.wakeLock.request('screen'); } else { await wakeLock?.release(); wakeLock = null; } } catch { e.target.checked = false; } });
document.addEventListener('visibilitychange', async () => { if (document.visibilityState === 'visible' && $('chkPant').checked) { try { wakeLock = await navigator.wakeLock.request('screen'); } catch {} } });
addEventListener('resize', () => requestAnimationFrame(dibujarActivo));

Object.defineProperties(window.__visor ||= {}, Object.getOwnPropertyDescriptors({ borrarTodo, calcular, datosElem, irSeccion, cerrarCajon, guardarObra, abrirObra, kvGet, VERSION, proyectar, posDesdeProg, evPerfil, puntoEje, descElem, offElem, eid, ESTADO, fprog, esc, f2, irA, refrescarElems, dbGet, dbPut, dbDel, dbAll, dibujarActivo,
  grilla: (k, s, o) => grilla(G[k], s, o), get O() { return O; }, get map() { return map; }, get toLL() { return toLL; }, get ultimo() { return ultimo; }, get gps() { return estado.gps; }, get sim() { return estado.sim; } }));
iniciar();
}
