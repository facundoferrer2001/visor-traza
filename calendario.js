/* Calendario de la obra: tareas a futuro con fecha, responsable y progresiva opcional.
   Cada tarea es un registro de estado 'tarea-<id>' (se comparte con el equipo por la hoja Estados). */
{
const V = window.__visor;
const R = () => V.reg;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const fp = s => V.fprog(s).replace(/\.0$/, '');
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

let TA = [], mes = null, dia = null, edit = null, PERS = [];
async function leer() { TA = (await R().kAll('estado')).filter(([k, v]) => String(k).startsWith('tarea-') && v.tipo === 'tarea' && !v.borrado).map(([k, v]) => ({ id: k, ...v })); }
const hecha = t => t.st === 'term';
const vencidas = () => TA.filter(t => !hecha(t) && t.fecha < R().hoy());

function pintar() {
  const hoy = R().hoy(); if (!mes) mes = hoy.slice(0, 7); if (!dia) dia = hoy;
  const [y, m] = mes.split('-').map(Number), d1 = new Date(y, m - 1, 1), off = (d1.getDay() + 6) % 7, n = new Date(y, m, 0).getDate();
  $('calMes').textContent = `${MESES[m - 1]} ${y}`;
  const porDia = {}; for (const t of TA) (porDia[t.fecha] ||= []).push(t);
  let h = ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(x => `<span class="cd">${x}</span>`).join('') + '<span></span>'.repeat(off);
  for (let i = 1; i <= n; i++) {
    const f = `${mes}-${String(i).padStart(2, '0')}`, L = porDia[f] || [], pend = L.filter(t => !hecha(t)).length;
    const conParte = V.partes?.delDia(f).length;
    h += `<button type="button" class="cdia${f === hoy ? ' hoy' : ''}${f === dia ? ' sel' : ''}${conParte ? ' cpar' : ''}" data-f="${f}">${i}${L.length ? `<i class="${pend ? (f < hoy ? 'venc' : 'pend') : 'ok'}"></i>` : ''}</button>`;
  }
  $('calGrid').innerHTML = h;
  const item = t => `<li class="click${hecha(t) ? ' hecha' : ''}" data-id="${esc(t.id)}"><button type="button" class="tchk${hecha(t) ? ' on' : ''}" data-hecha="${esc(t.id)}" aria-label="Marcar hecha">${hecha(t) ? '✓' : ''}</button><span class="t"><b>${esc(t.desc)}</b><br><span class="nota">${[t.fecha !== dia ? R().fFecha(t.fecha) : '', t.resp, t.prog != null ? fp(t.prog) : '', t.nota].filter(Boolean).map(esc).join(' · ')}</span></span></li>`;
  const delDia = (porDia[dia] || []).sort((a, b) => hecha(a) - hecha(b));
  $('calDiaTit').textContent = dia === hoy ? 'Hoy' : R().fFecha(dia);
  const partes = (V.partes?.delDia(dia) || []).map(([id, p]) => `<li class="click" data-parte="${esc(id)}"><span class="d">📋</span><span class="t"><b>Parte diario</b><br><span class="nota">${(p.tareas || []).length} tareas · ${(p.personal || []).length} personas · ${(p.equipos || []).length} equipos</span></span></li>`).join('');
  $('calDia').innerHTML = partes + (delDia.map(item).join('') || (partes ? '' : '<li><span class="t nota">Sin tareas ni parte para este día.</span></li>'));
  const V_ = vencidas().sort((a, b) => a.fecha.localeCompare(b.fecha)), prox = TA.filter(t => !hecha(t) && t.fecha > dia).sort((a, b) => a.fecha.localeCompare(b.fecha)).slice(0, 8);
  $('calVencT').hidden = !V_.length; $('calVenc').innerHTML = V_.map(item).join('');
  $('calProxT').hidden = !prox.length; $('calProx').innerHTML = prox.map(item).join('');
}

async function abrir(id) {
  edit = id ? TA.find(t => t.id === id) : null; const t = edit || {};
  PERS = (await R().eAll()).map(([, c]) => c).filter(c => c.clase === 'pers' && c.activo !== false && (!V.O || c.obra === V.O.nombre)).map(c => c.nombre).sort();
  $('taTit').textContent = edit ? 'Tarea' : 'Nueva tarea';
  $('taFecha').value = t.fecha || dia || R().hoy(); $('taDesc').value = t.desc || ''; $('taNota').value = t.nota || '';
  $('taResp').innerHTML = '<option value="">Sin responsable</option>' + [...new Set([...PERS, t.resp].filter(Boolean))].map(p => `<option${p === t.resp ? ' selected' : ''}>${esc(p)}</option>`).join('');
  $('taProg').value = t.prog != null ? fp(t.prog) : ''; $('taHecha').checked = hecha(t); $('taHechaFila').hidden = !edit;
  $('taBorrar').hidden = !edit; $('taIr').hidden = !(edit && t.prog != null);
  $('mTarea').hidden = false; if (!edit) $('taDesc').focus();
}
function parseProg(t) { t = String(t ?? '').trim().replace(',', '.'); if (!t) return null; let m = t.match(/^(\d+)\s*\+\s*(\d+(?:\.\d+)?)$/); if (m) return +m[1] * 1000 + +m[2]; m = t.match(/^(\d{1,2})\.(\d{3})$/); if (m) return +m[1] * 1000 + +m[2]; return isNaN(+t) ? null : +t; }
async function guardar() {
  const desc = $('taDesc').value.trim(); if (!desc) { R().avisar('Escribí la tarea'); return; }
  if (!(await R().pedirNombre())) return;
  const id = edit?.id || 'tarea-' + R().nuevoId('ta'), fecha = $('taFecha').value || R().hoy();
  await R().marcarElem(id, edit && $('taHecha').checked ? 'term' : (edit && !$('taHecha').checked ? 'pend' : 'pend'), fecha, $('taNota').value.trim(),
    { tipo: 'tarea', desc, resp: $('taResp').value, prog: parseProg($('taProg').value), creadaPor: edit?.creadaPor || R().usuario, borrado: false });
  $('mTarea').hidden = true; dia = fecha; mes = fecha.slice(0, 7); await leer(); pintar(); badges(); R().avisar('Tarea guardada'); R().sincronizar(); V.onTareas?.();
}
async function marcar(id) {
  const t = TA.find(x => x.id === id); if (!t || !(await R().pedirNombre())) return;
  await R().marcarElem(id, hecha(t) ? 'pend' : 'term', t.fecha, t.nota, { tipo: 'tarea', hechaEl: hecha(t) ? null : R().hoy() });
  await leer(); pintar(); R().sincronizar(); badges();
}
async function borrar() {
  if (!edit || !(await R().pedirNombre())) return;
  await R().marcarElem(edit.id, 'pend', edit.fecha, edit.nota, { tipo: 'tarea', borrado: true });
  $('mTarea').hidden = true; await leer(); pintar(); R().avisar('Tarea borrada'); R().sincronizar();
}

/* al abrir la obra: aviso de tareas de hoy y vencidas */
function badges() { const hoy = TA.filter(t => !hecha(t) && t.fecha === R().hoy()).length, v = vencidas().length; for (const b of [$('calBadge'), $('calBadge2')]) if (b) { b.textContent = hoy + v || ''; b.hidden = !(hoy + v); } return [hoy, v]; }
async function avisoInicial() {
  await leer(); const [hoy, v] = badges();
  if (hoy || v) setTimeout(() => R().avisar([hoy && `${hoy} tarea${hoy > 1 ? 's' : ''} para hoy`, v && `${v} vencida${v > 1 ? 's' : ''}`].filter(Boolean).join(' · ')), 1200);
}

V.nuevaTarea = async () => { await leer(); dia = R().hoy(); abrir(null); };
V.abrirCalendario = async () => { $('pagCal').hidden = false; $('pagCal').scrollTop = 0; await leer(); pintar(); };
$('calVolver').addEventListener('click', () => $('pagCal').hidden = true);
window.addEventListener('visor-listo', () => setTimeout(avisoInicial, 600));
const prevPull = V.onPull; V.onPull = async () => { prevPull?.(); await leer(); if (!$('pagCal').hidden) pintar(); };
$('calPrev').addEventListener('click', () => { const [y, m] = mes.split('-').map(Number); mes = iso(new Date(y, m - 2, 1)).slice(0, 7); pintar(); });
$('calSig').addEventListener('click', () => { const [y, m] = mes.split('-').map(Number); mes = iso(new Date(y, m, 1)).slice(0, 7); pintar(); });
$('calHoy').addEventListener('click', () => { dia = R().hoy(); mes = dia.slice(0, 7); pintar(); });
$('calGrid').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b) { dia = b.dataset.f; pintar(); } });
for (const L of ['calDia', 'calVenc', 'calProx']) $(L).addEventListener('click', e => { const lp = e.target.closest('[data-parte]'); if (lp) { $('pagCal').hidden = true; V.partes.abrir(lp.dataset.parte); return; } const h = e.target.closest('[data-hecha]'); if (h) { e.stopPropagation(); marcar(h.dataset.hecha); return; } const li = e.target.closest('[data-id]'); if (li) abrir(li.dataset.id); });
$('calNueva').addEventListener('click', () => abrir(null));
$('taGuardar').addEventListener('click', guardar);
$('taCancelar').addEventListener('click', () => $('mTarea').hidden = true);
$('taBorrar').addEventListener('click', borrar);
$('taAqui').addEventListener('click', () => { const s = V.ultimo?.s; if (s != null) $('taProg').value = fp(Math.round(s)); });
$('taIr').addEventListener('click', () => { const s = parseProg($('taProg').value); if (s == null) return; $('mTarea').hidden = true; $('pagCal').hidden = true; V.irA(s, 0, 'tarea en'); V.irSeccion('datos'); });
}
