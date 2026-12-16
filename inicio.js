/* Pantalla de inicio: mi usuario, obras del teléfono y del equipo, conexión con Google Drive. */
{
const V = window.__visor;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const URL_OK = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
const iniciales = n => (n || '?').trim().split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase();
const hace = t => { if (!t) return ''; const d = Math.floor((Date.now() - t) / 864e5); return d <= 0 ? 'abierta hoy' : d === 1 ? 'abierta ayer' : `abierta hace ${d} días`; };
let equipo = null; // obras compartidas en el Drive del equipo

V.onUsuario = n => { $('iniNombre').textContent = n || 'Sin nombre'; $('iniAvatar').textContent = iniciales(n); $('iniCambiarNombre').textContent = n ? 'Cambiar' : 'Poner mi nombre'; };

async function pintar(msg) {
  $('iniMsg').textContent = msg || '';
  $('iniVer').textContent = 'Versión ' + V.VERSION;
  const url = await V.dbGet('kv', 'gasUrl');
  $('iniConf').hidden = !!url; $('btnDesconectar').hidden = !url;
  $('iniEquipo').textContent = url ? 'Conectado al equipo' : 'Sin conectar: los registros quedan solo en este teléfono';
  $('iniSync').textContent = url ? 'Los registros, fotos y partes se comparten con el equipo.' : 'Con el link y la clave que te pasó quien administra la obra, ves las obras del equipo y compartís lo que cargás.';
  const locales = ((await V.dbGet('kv', 'obras')) || []).sort((a, b) => (b.t || 0) - (a.t || 0));
  const activa = V.O?.nombre;
  let h = locales.map(o => `<button type="button" class="obra${o.nombre === activa ? ' activa' : ''}" data-local="${esc(o.nombre)}">
      <span class="oi">${esc(iniciales(o.nombre.replace(/[^\wÁÉÍÓÚÑáéíóúñ ]/g, ' ')))}</span>
      <span class="ot"><b>${esc(o.nombre)}</b><span class="nota">${esc(o.sub || '')}${o.t ? ' · ' + hace(o.t) : ''}</span></span><span class="ir">›</span></button>`).join('');
  if (equipo) h += equipo.filter(n => !locales.some(o => o.nombre === n)).map(n => `<button type="button" class="obra nube" data-equipo="${esc(n)}">
      <span class="oi">☁</span><span class="ot"><b>${esc(n)}</b><span class="nota">Compartida por el equipo · tocá para descargarla</span></span><span class="ir">↓</span></button>`).join('');
  $('iniObras').innerHTML = h || '<p class="nota">Todavía no hay obras en este teléfono. Conectate con el equipo o agregá el archivo de la obra.</p>';
  if (url && !equipo && navigator.onLine) buscarEquipo(url);
  pendientes(locales.map(o => o.nombre));
  const n = await V.equipo?.contar?.(); if (n) { $('iniPersN').textContent = n.pers ? `${n.pers} personas` : 'Cargá o importá la lista del personal'; $('iniEqN').textContent = n.eq ? `${n.eq} equipos` : 'Cargá o importá la lista de equipos'; }
}
async function buscarEquipo(url) {
  try { equipo = (await V.reg.post(url, { tipo: 'obras' })).obras || []; pintar($('iniMsg').textContent); }
  catch { equipo = []; }
}
async function conectar() {
  const url = $('cargaUrl').value.trim(), clave = $('cargaClave').value.trim();
  if (!URL_OK.test(url)) { pintar('El link tiene que terminar en /exec. Pedíselo a quien administra la obra.'); return; }
  if (!clave) { pintar('Falta la clave del equipo. Pedísela a quien administra la obra.'); return; }
  $('iniMsg').textContent = 'Conectando…';
  try {
    equipo = (await V.reg.post(url, { tipo: 'obras', clave })).obras || [];
    await V.dbPut('kv', 'gasUrl', url); await V.dbPut('kv', 'gasClave', clave); $('cargaUrl').value = ''; $('cargaClave').value = '';
    pintar(equipo.length ? 'Conectado. Elegí la obra.' : 'Conectado. Todavía no hay obras compartidas en ese Drive.');
  } catch (e) { pintar('No se pudo conectar: ' + e.message); }
}
/* pendientes de todas las obras del teléfono: tareas del calendario de hoy y vencidas, partes que faltan, service y vencimientos de equipos */
const fC = f => f ? f.slice(8, 10) + '/' + f.slice(5, 7) : '';
let OBRAS_PEND = [];
V.onTareas = () => pendientes(OBRAS_PEND);
async function pendientes(obras) {
  OBRAS_PEND = obras;
  const hoy = V.reg.hoy(), L = [];
  const d = new Date(hoy + 'T12:00'); d.setDate(d.getDate() - (d.getDay() === 1 ? 2 : 1)); const ayer = d.toISOString().slice(0, 10); // el lunes mira el sábado
  const est = await V.dbAll('estado'), partes = (await V.dbAll('parte')).map(([k]) => String(k));
  for (const [k, v] of est) {
    if (v?.tipo !== 'tarea' || v.borrado || v.st === 'term' || !v.fecha || v.fecha > hoy) continue;
    const obra = String(k).split('|')[0];
    L.push({ o: v.fecha, html: `<span class="d">${v.fecha === hoy ? 'Hoy' : `<b class="rojo">${fC(v.fecha)}</b>`}</span><span class="t">${esc(v.desc || 'Tarea')}<br><span class="nota">${v.fecha < hoy ? 'Vencida · ' : ''}${esc(obra)}${v.resp ? ' · ' + esc(v.resp) : ''}</span></span>`, obra, ir: 'cal' });
  }
  for (const obra of obras) {
    const P = partes.filter(k => k.startsWith(obra + '|')); if (!P.length) continue; // obras sin partes todavía: no reclama
    if (!P.some(k => k.startsWith(obra + '|' + ayer))) L.push({ o: ayer, html: `<span class="d">📋</span><span class="t">Falta el parte del ${fC(ayer)}<br><span class="nota">${esc(obra)}</span></span>`, obra, ir: 'partes' });
  }
  const eq = (await V.reg.eAll()).map(([, c]) => c).filter(c => c.clase === 'eq' && c.activo !== false);
  let pronto = 0;
  for (const c of eq) for (const a of V.equipo?.alertas?.(c) || []) {
    if (a.c === 'vencido') L.push({ o: 'y', html: `<span class="d">🔧</span><span class="t">${esc(c.interno || '')} ${esc(c.desc || '')}<br><span class="nota rojo">${esc(a.t)}</span>${c.obra ? ` <span class="nota">· ${esc(c.obra)}</span>` : ''}</span>`, ir: 'eq' });
    else if (a.c === 'pronto') pronto++;
  }
  if (pronto) L.push({ o: 'z', html: `<span class="d">🔧</span><span class="t">${pronto} aviso${pronto === 1 ? '' : 's'} de equipos para los próximos días<br><span class="nota">Service, VTV o seguro por vencer</span></span>`, ir: 'eq' });
  L.sort((a, b) => String(a.o).localeCompare(String(b.o)));
  $('iniPend').innerHTML = L.length ? L.slice(0, 12).map((x, i) => `<li class="click" data-i="${i}">${x.html}</li>`).join('') + (L.length > 12 ? `<li><span class="t nota">y ${L.length - 12} más</span></li>` : '') : '<li><span class="t nota">Nada pendiente.</span></li>';
  if (V.O) $('iniPend').innerHTML += `<li><button type="button" class="ancho sec" id="iniPendNuevo">+ Agregar pendiente</button><span class="nota">Se guarda en el calendario de ${esc(V.O.nombre)}</span></li>`;
  pendientes.L = L.slice(0, 12);
  $('iniPendN').hidden = !L.length; $('iniPendN').textContent = L.length; $('iniPendBtn').classList.toggle('vacio', !L.length);
}
async function tocarPend(e) {
  if (e.target.id === 'iniPendNuevo') { V.nuevaTarea?.(); return; }
  const li = e.target.closest('[data-i]'); if (!li) return; const x = pendientes.L?.[+li.dataset.i]; if (!x) return;
  if (x.ir === 'eq') { V.equipo.abrirEmpresa('eq'); return; }
  sessionStorage.setItem('ir', x.ir);
  try { await V.abrirObra(x.obra); irPendiente(); } catch (err) { pintar('No se pudo: ' + err.message); }
}
function irPendiente() { // después de abrir la obra (o al recargar con otra obra)
  const ir = sessionStorage.getItem('ir'); if (!ir) return; sessionStorage.removeItem('ir');
  setTimeout(() => { if (ir === 'cal') V.abrirCalendario?.(); else if (ir === 'partes') V.irSeccion('partes'); }, 300);
}
window.addEventListener('visor-listo', () => setTimeout(irPendiente, 800));
$('iniPend').addEventListener('click', tocarPend);
$('iniPendBtn').addEventListener('click', () => { const ab = $('iniPend').hidden; $('iniPend').hidden = !ab; $('iniPendBtn').setAttribute('aria-expanded', ab); $('iniPendIr').textContent = ab ? '⌄' : '›'; });
async function tocarObra(e) {
  const b = e.target.closest('button.obra'); if (!b) return;
  try {
    if (b.dataset.local) { $('iniMsg').textContent = 'Abriendo ' + b.dataset.local + '…'; await V.abrirObra(b.dataset.local); }
    else { $('iniMsg').textContent = 'Descargando ' + b.dataset.equipo + '…'; await V.reg.elegirObra(await V.dbGet('kv', 'gasUrl'), b.dataset.equipo); }
  } catch (err) { pintar('No se pudo: ' + err.message); }
}

V.onInicio = msg => { equipo = msg ? equipo : null; pintar(msg); };
$('iniObras').addEventListener('click', tocarObra);
document.querySelectorAll('[data-emp]').forEach(b => b.addEventListener('click', () => V.equipo?.abrirEmpresa(b.dataset.emp)));
$('btnCargaUrl').addEventListener('click', conectar);
/* iconos del menú de la obra (trazo simple, se ven igual en iPhone y Android) */
const IC = {
  pin: 'M12 21s-6-5.3-6-10a6 6 0 0 1 12 0c0 4.7-6 10-6 10zM12 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  perfil: 'M3 17l5-6 4 3 5-7 4 4M3 21h18',
  seccion: 'M2 15h4l3-4h6l3 4h4M2 19h20',
  lista: 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01',
  libro: 'M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2zM4 19V5M8 7h6',
  parte: 'M9 3h6v3H9zM6 5H5v16h14V5h-1M8 11h8M8 15h5',
  avance: 'M4 20V10M10 20V4M16 20v-7M2 20h20',
  sync: 'M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4',
  ajustes: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4',
  clima: 'M7 18a4 4 0 0 1-.6-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9zM9 21l1-2M13 21l1-2',
  gente: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.5-3.5 3.2-6 6.5-6s6 2.5 6.5 6M16 4.3a3.5 3.5 0 0 1 0 6.4M18.5 14.5c1.7.9 2.8 2.9 3 5.5',
  capas: 'M3 7h18M3 12h18M3 17h18M7 5v4M15 10v4M10 15v4',
  cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2',
  inicio: 'M3 11l9-7 9 7M5 9.5V20h5v-6h4v6h5V9.5'
};
for (const b of document.querySelectorAll('#cajon [data-i]')) b.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${IC[b.dataset.i]}"/></svg>`);
$('iniCambiarNombre').addEventListener('click', async () => { $('nomInput').value = V.reg.usuario || ''; $('mNombre').hidden = false; $('nomInput').focus(); });
V.dbGet('kv', 'usuario').then(V.onUsuario);
if (!$('inicio').hidden) pintar();
$('iniPersIc').innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${IC.gente}"/></svg>`;
$('iniEqIc').innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17h2m4 0h6M3 17V9h7l2 4h6a2 2 0 0 1 2 2v2h-2M10 9V5h4l2 4"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/></svg>`;
}
