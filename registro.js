/* Registro de obra: estado de elementos, observaciones con fotos, clima y respaldo. Todo se guarda primero en el teléfono. */
{
const V = window.__visor;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hoy = () => new Date().toLocaleDateString('sv');
const nuevoId = p => p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const fFecha = f => { if (!f) return ''; const [y, m, d] = f.split('-'); return `${d}/${m}/${y}`; };
const fHora = t => new Date(t).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

let EST = {};        // estados de elementos
let OBS = [];        // observaciones
let LLU = {};        // pluviómetro manual por fecha
let obsLayer = null;
const urls = new Map();

V.estado = id => EST[id]?.st;
// Cada registro se guarda con el prefijo de su obra, para poder manejar varias obras en el mismo teléfono.
const OB = () => (V.O?.id || V.O?.nombre || 'obra') + '|';
/* personal y equipos de la empresa: una sola lista para todas las obras (store 'cat', prefijo 'empresa|') */
const EMP = 'empresa|', OBRA_EMP = 'Empresa · personal y equipos';
const eAll = async () => (await V.dbAll('cat')).filter(([k]) => String(k).startsWith(EMP)).map(([k, v]) => [String(k).slice(EMP.length), v]);
const ePut = (id, v) => V.dbPut('cat', EMP + id, v);
async function migrarEmpresa() { // pasa a la lista de la empresa el personal y los equipos cargados antes en la obra
  const emp = Object.fromEntries(await eAll());
  for (const [k, v] of await kAll('cat')) if ((v.clase === 'pers' || v.clase === 'eq') && !emp[k]) { const { sincT, ...r } = v; await ePut(k, { obra: V.O?.nombre, ...r }); }
}
const kPut = (st, k, v) => V.dbPut(st, OB() + k, v);
const kDel = (st, k) => V.dbDel(st, OB() + k);
const kAll = async st => (await V.dbAll(st)).filter(([k]) => String(k).startsWith(OB())).map(([k, v]) => [String(k).slice(OB().length), v]);

/* ---------- fotos ---------- */
async function comprimir(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas'); cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    return await new Promise(res => cv.toBlob(res, 'image/jpeg', 0.8));
  } finally { URL.revokeObjectURL(url); }
}
async function guardarFotos(files) {
  const ids = [];
  for (const f of files) { const b = await comprimir(f); if (!b) continue; const id = nuevoId('foto'); await V.dbPut('fotos', id, b); ids.push(id); }
  return ids;
}
async function urlFoto(id) {
  if (urls.has(id)) return urls.get(id);
  let b = await V.dbGet('fotos', id);
  if (!b) {
    const url = await V.dbGet('kv', 'gasUrl'); if (!url || navigator.onLine === false) return null;
    try { const j = await post(url, { tipo: 'foto-get', obra: V.O?.nombre, id }); b = await (await fetch('data:image/jpeg;base64,' + j.b64)).blob(); await V.dbPut('fotos', id, b); } catch { return null; }
  }
  const u = URL.createObjectURL(b); urls.set(id, u); return u;
}
async function pintarFotos(cont, ids, onBorrar) {
  cont.innerHTML = '';
  for (const id of ids) {
    const u = await urlFoto(id); if (!u) continue;
    const d = document.createElement('div'); d.className = 'foto';
    const im = document.createElement('img'); im.src = u; im.alt = 'Foto'; im.addEventListener('click', () => verFoto(u));
    d.append(im);
    if (onBorrar) { const x = document.createElement('button'); x.type = 'button'; x.textContent = '×'; x.setAttribute('aria-label', 'Quitar foto'); x.addEventListener('click', () => onBorrar(id)); d.append(x); }
    cont.append(d);
  }
}
function verFoto(u) { $('visorFoto').hidden = false; $('imgGrande').src = u; }

/* ---------- elemento: estado ---------- */
let elemActual = null, fotosElem = [], fotosNuevasElem = [];
function abrirElem(e) {
  elemActual = e; const d = V.descElem(e); const id = V.eid(e); const r = EST[id] || {};
  $('meTit').textContent = 'Pk ' + V.fprog(e.prog);
  $('meSub').textContent = e.k === 'alc' ? (e.tipo === 'Transversal' ? 'Alcantarilla transversal' : 'Alcantarilla longitudinal') + ' N° ' + e.n : d.t;
  $('meDatos').innerHTML = V.datosElem(e).map(([l, v]) => `<div class="dato"><div class="l">${esc(l)}</div><div class="v">${esc(v)}</div></div>`).join('');
  $('meEstLbl').textContent = e.k === 'alc' ? 'Alcantarilla (cuerpo)' : e.k === 'sal' ? 'Salto' : 'Estado';
  $('meAlas').hidden = e.k !== 'alc';
  if (e.k === 'alc') marcarEstado('meEstAlas', EST['alas-' + id]?.st || 'pend');
  marcarEstado('meEst', r.st || 'pend');
  $('meFecha').value = r.fecha || hoy();
  $('meNota').value = r.nota || '';
  fotosElem = [...(r.fotos || [])]; fotosNuevasElem = [];
  pintarFotos($('meFotos'), fotosElem, quitarFotoElem);
  const pro = e.prot ? 'pro-' + e.prot.prog : null;
  $('meProt').hidden = !pro;
  if (pro) marcarEstado('meEstPro', EST[pro]?.st || 'pend');
  $('meHist').innerHTML = (r.hist || []).slice(-6).reverse().map(h => `<li>${esc(fFecha(h.fecha))} · ${esc(V.ESTADO[h.st][0])}${h.autor ? ' · ' + esc(h.autor) : ''}</li>`).join('');
  $('mElem').hidden = false;
}
function quitarFotoElem(id) { fotosElem = fotosElem.filter(x => x !== id); pintarFotos($('meFotos'), fotosElem, quitarFotoElem); }
function marcarEstado(grp, st) { document.querySelectorAll(`#${grp} button`).forEach(b => b.classList.toggle('act', b.dataset.st === st)); }
const leerEstado = grp => document.querySelector(`#${grp} button.act`)?.dataset.st || 'pend';
async function guardarElem() {
  const e = elemActual; if (!e) return;
  if (!(await pedirNombre())) return;
  const id = V.eid(e), prev = EST[id] || {}, st = leerEstado('meEst'), fecha = $('meFecha').value || hoy();
  const hist = [...(prev.hist || [])]; if (st !== (prev.st || 'pend') || fecha !== prev.fecha) hist.push({ st, fecha, t: Date.now(), autor: USUARIO });
  const rec = { st, fecha, nota: $('meNota').value.trim(), fotos: fotosElem, hist, t: Date.now(), prog: e.prog, tipo: e.k, autor: USUARIO };
  await kPut('estado', id, rec); EST[id] = rec;
  if (e.k === 'alc') {
    const aid = 'alas-' + id, ast = leerEstado('meEstAlas'), pa = EST[aid] || {};
    if (ast !== (pa.st || 'pend')) { const ar = { ...pa, autor: USUARIO, st: ast, fecha, hist: [...(pa.hist || []), { st: ast, fecha, t: Date.now(), autor: USUARIO }], t: Date.now(), prog: e.prog, tipo: 'alas' }; await kPut('estado', aid, ar); EST[aid] = ar; }
  }
  if (e.prot) {
    const pid = 'pro-' + e.prot.prog, pst = leerEstado('meEstPro'), pp = EST[pid] || {};
    if (pst !== (pp.st || 'pend')) { const pr = { ...pp, autor: USUARIO, st: pst, fecha, hist: [...(pp.hist || []), { st: pst, fecha, t: Date.now() }], t: Date.now(), prog: e.prot.prog, tipo: 'pro' }; await kPut('estado', pid, pr); EST[pid] = pr; }
  }
  (prev.fotos || []).filter(f => !fotosElem.includes(f)).forEach(f => V.dbDel('fotos', f));
  $('mElem').hidden = true; V.refrescarElems(); renderRegistro(); avisar('Guardado'); sincronizar();
}
async function cerrarElem() { // descarta las fotos agregadas que no se guardaron
  const r = EST[V.eid(elemActual)] || {}; for (const f of fotosNuevasElem) if (!(r.fotos || []).includes(f)) await V.dbDel('fotos', f);
  $('mElem').hidden = true; }

/* ---------- observaciones ---------- */
let obsActual = null, fotosObs = [], fotosNuevasObs = [];
function posActual() {
  const u = V.ultimo; if (!u) return null;
  const ll = V.toLL(u.E, u.N);
  return { s: u.s, off: u.off, E: u.E, N: u.N, lat: ll[0], lon: ll[1], acc: V.sim ? null : V.gps?.acc ?? null, origen: V.sim ? 'punto elegido en el mapa' : 'GPS' };
}
function txtPos(p) { if (!p) return 'Sin ubicación'; const lado = Math.abs(p.off) < 0.3 ? 'sobre el eje' : (p.off > 0 ? 'izq. ' : 'der. ') + Math.abs(p.off).toFixed(1) + ' m'; return `${V.fprog(p.s)} · ${lado} · ${p.origen}${p.acc ? ' ±' + Math.round(p.acc) + ' m' : ''}`; }
function abrirObs(o) {
  obsActual = o || { id: nuevoId('obs'), t: Date.now(), fecha: hoy(), pos: posActual(), cat: 'Avance', texto: '', fotos: [] };
  $('moTit').textContent = o ? 'Observación' : 'Nueva observación';
  $('moPos').textContent = txtPos(obsActual.pos) + (obsActual.autor ? ' · cargó ' + obsActual.autor : '');
  $('moFecha').value = obsActual.fecha; $('moCat').value = obsActual.cat; $('moTxt').value = obsActual.texto;
  fotosObs = [...obsActual.fotos]; fotosNuevasObs = [];
  pintarFotos($('moFotos'), fotosObs, quitarFotoObs);
  $('moBorrar').hidden = !o; $('mObs').hidden = false;
}
function quitarFotoObs(id) { fotosObs = fotosObs.filter(x => x !== id); pintarFotos($('moFotos'), fotosObs, quitarFotoObs); }
async function guardarObs() {
  const o = obsActual; const prevFotos = OBS.find(x => x.id === o.id)?.fotos || [];
  Object.assign(o, { fecha: $('moFecha').value || hoy(), cat: $('moCat').value, texto: $('moTxt').value.trim(), fotos: fotosObs, tMod: Date.now() });
  if (!o.texto && !o.fotos.length) { avisar('Escribí algo o agregá una foto'); return; }
  if (!(await pedirNombre())) return;
  if (!o.autor) o.autor = USUARIO;
  await kPut('obs', o.id, o);
  OBS = OBS.filter(x => x.id !== o.id); OBS.push(o); OBS.sort((a, b) => b.t - a.t);
  prevFotos.filter(f => !fotosObs.includes(f)).forEach(f => V.dbDel('fotos', f));
  $('mObs').hidden = true; dibujarObs(); renderRegistro(); avisar('Observación guardada'); sincronizar();
}
async function borrarObs() {
  const o = obsActual; if (!$('moBorrar').dataset.confirma) { $('moBorrar').dataset.confirma = '1'; $('moBorrar').textContent = 'Tocá de nuevo para borrar'; return; }
  delete $('moBorrar').dataset.confirma; $('moBorrar').textContent = 'Borrar';
  await kDel('obs', o.id); for (const f of o.fotos) await V.dbDel('fotos', f);
  if (o.sincT) { const b = (await V.dbGet('kv', OB() + 'borrados')) || []; b.push(o.id); await V.dbPut('kv', OB() + 'borrados', b); }
  sincronizar();
  OBS = OBS.filter(x => x.id !== o.id); $('mObs').hidden = true; dibujarObs(); renderRegistro();
}
async function cerrarObs() { const prev = OBS.find(x => x.id === obsActual.id)?.fotos || []; for (const f of fotosNuevasObs) if (!prev.includes(f)) await V.dbDel('fotos', f); $('mObs').hidden = true; }
function dibujarObs() {
  const map = V.map; if (!map) return;
  if (!obsLayer) obsLayer = L.layerGroup().addTo(map);
  obsLayer.clearLayers();
  OBS.forEach(o => { if (!o.pos) return; L.circleMarker([o.pos.lat, o.pos.lon], { radius: 7, color: '#fff', weight: 2, fillColor: '#1f6fd1', fillOpacity: 1 }).on('click', ev => { L.DomEvent.stopPropagation(ev); abrirObs(o); }).addTo(obsLayer); });
}

/* ---------- clima (Open-Meteo, sin clave) ---------- */
const WMO = { 0: 'Despejado', 1: 'Mayormente despejado', 2: 'Parcialmente nublado', 3: 'Nublado', 45: 'Niebla', 48: 'Niebla', 51: 'Llovizna', 53: 'Llovizna', 55: 'Llovizna intensa', 61: 'Lluvia débil', 63: 'Lluvia', 65: 'Lluvia fuerte', 66: 'Lluvia helada', 67: 'Lluvia helada', 71: 'Nieve', 73: 'Nieve', 75: 'Nieve', 80: 'Chaparrones', 81: 'Chaparrones', 82: 'Chaparrones fuertes', 95: 'Tormenta', 96: 'Tormenta con granizo', 99: 'Tormenta con granizo' };
let CLIMA = null;
function centroObra() { const O = V.O; const m = (O.staIni + O.staFin) / 2; return V.toLL(...V.puntoEje(m, 0)); }
async function cargarClima(forzar) {
  if (!CLIMA) CLIMA = await V.dbGet('kv', 'clima');
  const viejo = !CLIMA || Date.now() - CLIMA.t > 30 * 60e3;
  if ((viejo || forzar) && navigator.onLine !== false) {
    const g = V.gps?.p ? V.toLL(V.gps.p.E, V.gps.p.N) : centroObra();
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${g[0].toFixed(4)}&longitude=${g[1].toFixed(4)}&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_gusts_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max&past_days=31&forecast_days=4&timezone=America%2FArgentina%2FBuenos_Aires&wind_speed_unit=kmh`;
    try { const r = await fetch(u); if (r.ok) { CLIMA = { t: Date.now(), d: await r.json() }; await V.dbPut('kv', 'clima', CLIMA); } } catch {}
  }
  renderClima();
}
function renderClima() {
  const el = $('rgClima'); if (!el) return;
  if (!CLIMA) { el.innerHTML = '<p class="nota">Sin datos de clima todavía. Se actualiza solo cuando hay señal.</p>'; return; }
  const d = CLIMA.d, c = d.current, D = d.daily, h = hoy();
  const iHoy = D.time.indexOf(h);
  const fut = D.time.map((t, i) => ({ t, i })).filter(x => x.t >= h).slice(0, 4);
  const pas = D.time.map((t, i) => ({ t, mm: D.precipitation_sum[i] ?? 0, man: LLU[t]?.mm })).filter(x => x.t < h).slice(-30);
  const tot = (n, campo = 'mm') => pas.slice(-n).reduce((a, x) => a + (x.man ?? x[campo] ?? 0), 0);
  const max = Math.max(5, ...pas.map(x => x.man ?? x.mm));
  const dia = t => new Date(t + 'T12:00').toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric' });
  el.innerHTML = `
    <div class="climaHoy"><div class="t">${Math.round(c.temperature_2m)}°</div><div><b>${esc(WMO[c.weather_code] || '')}</b><br><span class="nota">Humedad ${c.relative_humidity_2m}% · viento ${Math.round(c.wind_speed_10m)} km/h (ráfagas ${Math.round(c.wind_gusts_10m)}) · actualizado ${esc(fHora(CLIMA.t))}</span></div></div>
    <div class="pron">${fut.map(({ t, i }) => `<div><b>${esc(t === h ? 'Hoy' : dia(t))}</b><span>${esc(WMO[D.weather_code[i]] || '')}</span><span>${Math.round(D.temperature_2m_min[i])}° / ${Math.round(D.temperature_2m_max[i])}°</span><span class="mm">${(D.precipitation_sum[i] ?? 0).toFixed(1)} mm · ${D.precipitation_probability_max[i] ?? 0}%</span></div>`).join('')}</div>
    <h4>Lluvia de los últimos 30 días</h4>
    <div class="barras">${pas.map(x => { const v = x.man ?? x.mm; return `<div class="b${x.man != null ? ' man' : ''}" title="${esc(fFecha(x.t))}: ${v.toFixed(1)} mm"><i style="height:${Math.max(v > 0 ? 3 : 0, v / max * 100)}%"></i></div>`; }).join('')}</div>
    <p class="nota">Últimos 7 días: <b>${tot(7).toFixed(1)} mm</b> · 30 días: <b>${tot(30).toFixed(1)} mm</b>. Estimación satelital y de modelos (Open-Meteo). Las barras oscuras son registros de tu pluviómetro.</p>`;
}
async function guardarLluvia(ev) {
  ev.preventDefault(); const f = $('plFecha').value, mm = parseFloat($('plMm').value.replace(',', '.'));
  if (!f || isNaN(mm)) return; if (!(await pedirNombre())) return; LLU[f] = { mm, t: Date.now(), autor: USUARIO }; await kPut('lluvia', f, LLU[f]);
  $('plMm').value = ''; renderClima(); avisar('Lluvia registrada'); sincronizar();
}

/* ---------- pestaña Registro ---------- */
function renderAvance() {
  const O = V.O; if (!O) return '';
  const grupos = [
    ['Alcantarillas transversales', e => e.k === 'alc' && e.tipo === 'Transversal' && e.estado !== 'Existente'],
    ['Alcantarillas longitudinales', e => e.k === 'alc' && e.tipo !== 'Transversal'],
    ['Saltos', e => e.k === 'sal'],
  ];
  const filas = grupos.map(([n, f]) => { const L_ = O.elems.filter(f); const t = L_.filter(e => EST[V.eid(e)]?.st === 'term').length, j = L_.filter(e => EST[V.eid(e)]?.st === 'ejec').length; return [n, t, j, L_.length]; });
  const alas = O.elems.filter(e => e.k === 'alc' && e.estado !== 'Existente').map(e => 'alas-' + V.eid(e));
  filas.push(['Alas y cabezales de alcantarillas', alas.filter(p => EST[p]?.st === 'term').length, alas.filter(p => EST[p]?.st === 'ejec').length, alas.length]);
  const pro = O.elems.filter(e => e.prot).map(e => 'pro-' + e.prot.prog);
  filas.push(['Protecciones de alcantarillas', pro.filter(p => EST[p]?.st === 'term').length, pro.filter(p => EST[p]?.st === 'ejec').length, pro.length]);
  return filas.map(([n, t, j, tot]) => `<div class="av"><div class="avn"><span>${esc(n)}</span><b>${t} de ${tot}</b></div><div class="avb"><i class="t" style="width:${tot ? t / tot * 100 : 0}%"></i><i class="j" style="width:${tot ? j / tot * 100 : 0}%"></i></div>${j ? `<span class="nota">${j} en ejecución</span>` : ''}</div>`).join('');
}
async function renderRegistro() {
  if (!$('rgAvance')) return;
  $('rgAvance').innerHTML = renderAvance();
  const L_ = $('rgObs');
  if (!OBS.length) { L_.innerHTML = '<li><span class="t">Todavía no hay observaciones. Tocá + arriba para registrar la primera.</span></li>'; }
  else {
    L_.innerHTML = OBS.slice(0, 60).map(o => `<li class="click" data-obs="${esc(o.id)}"><span class="mini" data-foto="${esc(o.fotos[0] || '')}"></span><span class="t"><b>${esc(o.cat)}</b> · ${esc(fFecha(o.fecha))}${o.pos ? ' · ' + esc(V.fprog(o.pos.s)) : ''}${o.autor ? ' · ' + esc(o.autor) : ''}<br>${esc(o.texto.slice(0, 140))}${o.fotos.length ? ` <span class="nota">(${o.fotos.length} foto${o.fotos.length > 1 ? 's' : ''})</span>` : ''}</span></li>`).join('');
    for (const sp of L_.querySelectorAll('.mini[data-foto]')) { const id = sp.dataset.foto; if (id) { const u = await urlFoto(id); if (u) sp.style.backgroundImage = `url(${u})`; } }
  }
  renderClima();
}
V.onRegistro = () => { renderRegistro(); cargarClima(); };
/* marcar estado de un elemento o guardar un registro de estado (tramos) desde otros módulos */
async function marcarElem(id, st, fecha, nota, extra = {}) {
  const prev = EST[id] || {}, e = V.O.elems.find(x => V.eid(x) === id);
  const rec = { ...prev, ...extra, st, fecha, nota: nota ?? prev.nota ?? '', hist: [...(prev.hist || []), { st, fecha, t: Date.now(), autor: USUARIO }], t: Date.now(), prog: extra.prog ?? e?.prog ?? prev.prog, tipo: extra.tipo || e?.k || prev.tipo, autor: USUARIO };
  await kPut('estado', id, rec); EST[id] = rec; return rec;
}
V.reg = { marcarElem, get EST() { return EST; }, eAll, ePut, post, elegirObra, desconectar, kPut, kDel, kAll, pedirNombre, sincronizar, avisar, guardarFotos, pintarFotos, urlFoto, hoy, fFecha, nuevoId, WMO, get usuario() { return USUARIO; }, get clima() { return CLIMA; }, get lluvias() { return LLU; }, cargarClima };
V.onElem = abrirElem;

/* ---------- respaldo ---------- */
const b2d = b => new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); });
async function exportar() {
  const btn = $('btnExport'); btn.disabled = true; btn.textContent = 'Preparando respaldo…';
  try {
    const fotos = {}; for (const [k, b] of await V.dbAll('fotos')) fotos[k] = await b2d(b);
    const data = { tipo: 'respaldo-visor-traza', v: 1, creado: new Date().toISOString(), obra: V.O?.nombre, estado: Object.fromEntries(await kAll('estado')), obs: Object.fromEntries(await kAll('obs')), lluvia: Object.fromEntries(await kAll('lluvia')), fotos };
    const nombre = `respaldo-obra-${hoy()}.json`;
    const file = new File([JSON.stringify(data)], nombre, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: nombre }); } catch (e) { if (e.name !== 'AbortError') throw e; } }
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
    await V.dbPut('kv', 'ultimoRespaldo', Date.now()); estadoRespaldo();
  } catch (e) { avisar('No se pudo exportar: ' + e.message); }
  btn.disabled = false; btn.textContent = 'Exportar respaldo';
}
async function importar(ev) {
  const f = ev.target.files[0]; if (!f) return;
  try {
    const d = JSON.parse(await f.text()); if (d.tipo !== 'respaldo-visor-traza') throw new Error('no es un respaldo de esta app');
    for (const [k, u] of Object.entries(d.fotos || {})) { const b = await (await fetch(u)).blob(); await V.dbPut('fotos', k, b); }
    for (const [k, v] of Object.entries(d.estado || {})) if (!EST[k] || (v.t || 0) > (EST[k].t || 0)) await kPut('estado', k, v);
    for (const [k, v] of Object.entries(d.obs || {})) await kPut('obs', k, v);
    for (const [k, v] of Object.entries(d.lluvia || {})) await kPut('lluvia', k, v);
    await cargarTodo(); avisar('Respaldo importado');
  } catch (e) { avisar('No se pudo importar: ' + e.message); }
  ev.target.value = '';
}
async function estadoRespaldo() {
  const t = await V.dbGet('kv', 'ultimoRespaldo'); const n = OBS.length + Object.keys(EST).length;
  $('respEstado').textContent = (t ? 'Último respaldo: ' + fHora(t) + '. ' : 'Todavía no hiciste ningún respaldo. ') + `Hay ${OBS.length} observaciones y ${Object.keys(EST).length} estados de elementos guardados solo en este teléfono.`;
  return n;
}


/* ---------- sincronización con Google Drive (Apps Script) ---------- */
let sincronizando = false;
const marcaT = r => r.tMod || r.t || 0;
async function post(url, body) {
  const clave = body.clave ?? await V.dbGet('kv', 'gasClave');
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...body, clave }), redirect: 'follow' });
  const j = await r.json();
  if (j.error === 'clave') { // clave incorrecta o cambiada: se desconecta para volver a pedirla (lo cargado queda en el teléfono)
    if (body.clave == null) { await V.dbDel('kv', 'gasUrl'); await V.dbDel('kv', 'gasClave'); V.onInicio?.('La clave del equipo cambió o falta. Volvé a conectar con el link y la clave nueva.'); }
    throw new Error('la clave del equipo no es correcta');
  }
  if (!j.ok) throw new Error(j.error || 'error del servidor'); return j;
}
async function pendientes() {
  const out = [];
  for (const [k, v] of await kAll('estado')) if (!v.sincT || marcaT(v) > v.sincT) out.push(['estado', k, v]);
  for (const [k, v] of await kAll('obs')) if (!v.sincT || marcaT(v) > v.sincT) out.push(['obs', k, v]);
  for (const st of ['lluvia', 'cat', 'parte']) for (const [k, v] of await kAll(st)) if (!v.sincT || marcaT(v) > v.sincT) out.push([st, k, v]);
  for (const [k, v] of await eAll()) if (!v.sincT || marcaT(v) > v.sincT) out.push(['emp', k, v]);
  const bor = (await V.dbGet('kv', OB() + 'borrados')) || [];
  return [out, bor];
}
async function sincronizar(manual) {
  const url = await V.dbGet('kv', 'gasUrl');
  if (!url || sincronizando) { estadoSync(); return; }
  if (navigator.onLine === false) { estadoSync('Sin señal. Se sincroniza solo cuando vuelva.'); return; }
  sincronizando = true; estadoSync('Sincronizando…');
  const obra = V.O?.nombre || 'Obra';
  try {
    const [pend, bor] = await pendientes();
    const FS = (await V.dbGet('kv', 'fotosSubidas')) || {};
    for (const [tipo, id, rec] of pend) {
      if (tipo === 'emp') { const { sincT, ...limpio } = rec; await post(url, { tipo: 'cat', obra: OBRA_EMP, id, data: { autor: rec.autor, rec: limpio } }); rec.sincT = Date.now(); await ePut(id, rec); continue; }
      const fotosUrl = [];
      for (const f of rec.fotos || []) {
        if (!FS[f]) { const b = await V.dbGet('fotos', f); if (!b) continue; const b64 = (await b2d(b)).split(',')[1]; const j = await post(url, { tipo: 'foto', obra, id: f, nombre: f + '.jpg', b64 }); FS[f] = j.url; await V.dbPut('kv', 'fotosSubidas', FS); }
        fotosUrl.push(FS[f]);
      }
      let data;
      if (tipo === 'estado' && rec.tipo === 'tarea') data = { titulo: rec.desc, tipo: 'Tarea' + (rec.borrado ? ' (borrada)' : ''), prog: rec.prog, st: rec.st === 'term' ? 'hecha' : 'pendiente', fecha: rec.fecha, nota: [rec.resp && 'Resp.: ' + rec.resp, rec.nota].filter(Boolean).join(' · '), fotosUrl, autor: rec.autor };
      else if (tipo === 'estado' && rec.tipo === 'tramo') data = { titulo: `${rec.capaNom} ${V.fprog(rec.desde)} a ${V.fprog(rec.hasta)}`, tipo: 'Tramo terminado', prog: rec.desde, st: rec.borrado ? 'anulado' : rec.st, fecha: rec.fecha, nota: [`${Math.round(rec.hasta - rec.desde)} m`, rec.cant != null ? `${rec.cant} ${rec.un || ''}` : '', rec.nota].filter(Boolean).join(' · '), fotosUrl, autor: rec.autor };
      else if (tipo === 'estado') { const e = V.O.elems.find(x => V.eid(x) === id); const pro = id.startsWith('pro-'); data = { titulo: pro ? 'Protección alcantarilla ' + V.fprog(rec.prog) : e ? V.descElem(e).t : id, tipo: pro ? 'Protección' : e?.k === 'sal' ? 'Salto' : e?.tipo ? 'Alcantarilla ' + e.tipo.toLowerCase() : '', prog: rec.prog, st: rec.st, fecha: rec.fecha, nota: rec.nota, fotosUrl, autor: rec.autor }; }
      else if (tipo === 'obs') data = { ...rec, fotosUrl };
      else data = { mm: rec.mm, autor: rec.autor, titulo: rec.titulo, fotosUrl };
      const { sincT, ...limpio } = rec; data.rec = limpio;
      await post(url, { tipo, obra, id, data });
      rec.sincT = Date.now(); await kPut(tipo, id, rec);
    }
    for (const id of bor) await post(url, { tipo: 'obs-borrar', obra, id });
    if (bor.length) await V.dbPut('kv', OB() + 'borrados', []);
    await bajar(url, obra);
    try { await bajarEmpresa(url); } catch (e) { console.warn('empresa', e); }
    await V.dbPut('kv', OB() + 'ultimaSinc', Date.now());
    if (manual) avisar(pend.length ? `Sincronizados ${pend.length} registros` : 'Todo al día');
  } catch (e) { const m = 'No se pudo sincronizar: ' + (e.message === 'Load failed' || e.message === 'Failed to fetch' ? 'sin conexión con Google' : e.message); estadoSync(m); if (manual) avisar(m); sincronizando = false; indicador(); return; }
  sincronizando = false; estadoSync(); indicador();
}
async function indicador() {
  const url = await V.dbGet('kv', 'gasUrl'); const [p, b] = url ? await pendientes() : [[], []];
  $('btnMenu').classList.toggle('pend', p.length + b.length > 0);
}
async function bajarEmpresa(url) {
  const j = await post(url, { tipo: 'pull', obra: OBRA_EMP }); const loc = Object.fromEntries(await eAll()); let n = 0;
  for (const [id, r] of j.cat || []) { const l = loc[id]; if (!l || marcaT(r) > marcaT(l)) { r.sincT = marcaT(r); await ePut(id, r); n++; } }
  if (n) V.onPull?.();
}
async function bajar(url, obra) {
  const j = await post(url, { tipo: 'pull', obra });
  let cambios = 0;
  for (const tipo of ['estado', 'obs', 'lluvia', 'cat', 'parte']) {
    const loc = Object.fromEntries(await kAll(tipo)); const srv = new Set();
    for (const [id, r] of j[tipo] || []) {
      srv.add(id); const l = loc[id];
      if (!l || marcaT(r) > marcaT(l)) { r.sincT = marcaT(r); await kPut(tipo, id, r); cambios++; }
    }
    if (tipo === 'obs') for (const [id, l] of Object.entries(loc)) if (l.sincT && !srv.has(id) && marcaT(l) <= l.sincT) { await kDel('obs', id); cambios++; }
  }
  if (cambios) { V.onPull?.(); EST = Object.fromEntries(await kAll('estado')); OBS = (await kAll('obs')).map(x => x[1]).sort((a, b) => b.t - a.t); LLU = Object.fromEntries(await kAll('lluvia')); V.refrescarElems(); dibujarObs(); renderRegistro(); }
}

/* ---------- usuario y equipo ---------- */
let USUARIO = null;
async function pedirNombre() {
  if (USUARIO) return true;
  USUARIO = await V.dbGet('kv', 'usuario'); if (USUARIO) return true;
  $('mNombre').hidden = false; $('nomInput').focus();
  return new Promise(res => { pedirNombre._res = res; });
}
async function guardarNombre(ev) {
  ev?.preventDefault(); const n = $('nomInput').value.trim(); if (!n) return;
  USUARIO = n; await V.dbPut('kv', 'usuario', n); $('mNombre').hidden = true; V.onUsuario?.(n);
  pedirNombre._res?.(true); pedirNombre._res = null;
}
async function elegirObra(url, nombre) { // descarga una obra compartida por el equipo y entra
  const j = await post(url, { tipo: 'obra-get', obra: nombre }); if (!j.obra) throw new Error('la obra no tiene datos compartidos');
  await V.dbPut('kv', 'gasUrl', url); await V.guardarObra(j.obra);
}
async function compartirObra() {
  const url = await V.dbGet('kv', 'gasUrl'); const txt = await V.dbGet('kv', 'obra'); if (!url || !txt) return;
  $('btnCompartirObra').disabled = true; estadoSync('Subiendo datos de la obra…');
  try { await post(url, { tipo: 'obra-put', obra: V.O.nombre, contenido: txt }); avisar('Datos de la obra compartidos con el equipo'); estadoSync(); }
  catch (e) { estadoSync('No se pudo compartir: ' + e.message); }
  $('btnCompartirObra').disabled = false;
}
async function estadoSync(msg) {
  const el = $('syncEstado'); if (!el) return;
  const url = await V.dbGet('kv', 'gasUrl');
  $('syncConf').hidden = !!url; $('syncOk').hidden = !url;
  if (msg) { el.textContent = msg; return; }
  if (!url) { el.textContent = 'Sin conectar: los registros están solo en este teléfono.'; return; }
  const [pend, bor] = await pendientes(); const t = await V.dbGet('kv', OB() + 'ultimaSinc');
  el.textContent = (pend.length + bor.length ? `${pend.length + bor.length} registros sin subir. ` : 'Todo sincronizado. ') + (t ? 'Última vez: ' + fHora(t) : '');
}
async function conectar() {
  const url = $('gasUrl').value.trim(), clave = $('gasClave').value.trim();
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) { estadoSync('El link tiene que ser el de la aplicación web, terminado en /exec.'); return; }
  if (!clave) { estadoSync('Falta la clave del equipo.'); return; }
  estadoSync('Probando conexión…');
  try { const j = await post(url, { tipo: 'ping', obra: V.O?.nombre || 'Obra', clave }); await V.dbPut('kv', 'gasUrl', url); await V.dbPut('kv', 'gasClave', clave); $('gasUrl').value = ''; $('gasClave').value = ''; avisar('Conectado a tu Google Drive'); if (j.carpeta) $('syncCarpeta').href = j.carpeta; await V.dbPut('kv', 'gasCarpeta', j.carpeta); sincronizar(true); }
  catch (e) { estadoSync('No se pudo conectar: ' + e.message); }
}
async function desconectar() { await V.dbDel('kv', 'gasUrl'); await V.dbDel('kv', 'gasClave'); estadoSync(); V.onInicio?.(); }
async function borrarTelefono() { // borra todo lo guardado en este teléfono: obras, registros, fotos, link y clave
  const [p, b] = await pendientes().catch(() => [[], []]); const n = p.length + b.length;
  if (!confirm((n ? `Hay ${n} registros que todavía no se subieron y se van a perder.\n\n` : '') + 'Se borran de este teléfono las obras, registros, fotos, el link y la clave del equipo. Lo que ya está en Google Drive no se toca. ¿Seguir?')) return;
  await V.borrarTodo(); location.reload();
}

/* ---------- utilidades ---------- */
let tAviso;
function avisar(m) { const a = $('aviso'); a.textContent = m; a.hidden = false; clearTimeout(tAviso); tAviso = setTimeout(() => a.hidden = true, 2500); }
async function cargarTodo() {
  EST = Object.fromEntries(await kAll('estado'));
  OBS = (await kAll('obs')).map(x => x[1]).sort((a, b) => b.t - a.t);
  LLU = Object.fromEntries(await kAll('lluvia'));
  V.refrescarElems(); dibujarObs(); renderRegistro(); estadoRespaldo();
}

/* ---------- eventos ---------- */
window.addEventListener('visor-listo', async () => { await migrarEmpresa(); await cargarTodo(); cargarClima(); sincronizar(); const c = await V.dbGet('kv', 'gasCarpeta'); if (c) $('syncCarpeta').href = c; });
window.addEventListener('online', () => sincronizar());
setInterval(() => { if (document.visibilityState === 'visible') sincronizar(); }, 120e3);
$('btnConectar').addEventListener('click', conectar);
$('btnSync').addEventListener('click', () => sincronizar(true));
$('btnDesconectar').addEventListener('click', desconectar);
$('btnBorrarTel').addEventListener('click', borrarTelefono);
$('formNombre').addEventListener('submit', guardarNombre);
$('btnCompartirObra').addEventListener('click', compartirObra);
V.dbGet('kv', 'usuario').then(n => { USUARIO = n || null; V.onUsuario?.(USUARIO); });
$('btnNueva').addEventListener('click', () => abrirObs());
$('meGuardar').addEventListener('click', guardarElem);
$('meCerrar').addEventListener('click', cerrarElem);
for (const g of ['meEst', 'meEstPro', 'meEstAlas']) $(g).addEventListener('click', e => { const b = e.target.closest('button'); if (b) marcarEstado(g, b.dataset.st); });
$('meFile').addEventListener('change', async e => { const ids = await guardarFotos(e.target.files); fotosElem.push(...ids); fotosNuevasElem.push(...ids); pintarFotos($('meFotos'), fotosElem, quitarFotoElem); e.target.value = ''; });
$('moFile').addEventListener('change', async e => { const ids = await guardarFotos(e.target.files); fotosObs.push(...ids); fotosNuevasObs.push(...ids); pintarFotos($('moFotos'), fotosObs, quitarFotoObs); e.target.value = ''; });
$('moGuardar').addEventListener('click', guardarObs);
$('moCerrar').addEventListener('click', cerrarObs);
$('moBorrar').addEventListener('click', borrarObs);
$('moIr').addEventListener('click', () => { const p = obsActual?.pos; if (p) { $('mObs').hidden = true; V.irA(p.s, p.off, 'observación en'); } });
$('rgObs').addEventListener('click', e => { const li = e.target.closest('li[data-obs]'); if (li) { const o = OBS.find(x => x.id === li.dataset.obs); if (o) abrirObs(o); } });
$('formLluvia').addEventListener('submit', guardarLluvia);
$('plFecha').value = hoy();
$('btnClima').addEventListener('click', () => cargarClima(true));
$('btnExport').addEventListener('click', exportar);
$('fileResp').addEventListener('change', importar);
$('visorFoto').addEventListener('click', () => $('visorFoto').hidden = true);
V.onAjustes = () => { estadoRespaldo(); estadoSync(); };
V.onCajon = async () => { const [p, b] = await pendientes(); const u = await V.dbGet('kv', 'gasUrl'); $('cjSyncTxt').textContent = !u ? '· sin conectar' : p.length + b.length ? `· ${p.length + b.length} sin subir` : '· al día'; };
$('cjSync').addEventListener('click', async () => { V.cerrarCajon(); if (await V.dbGet('kv', 'gasUrl')) sincronizar(true); else avisar('Conectá el equipo desde Inicio'); });
}
