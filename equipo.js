/* Personal y equipos de la empresa: fichas, estado, vencimientos y horas tomadas de los partes de todas las obras del teléfono. */
{
const V = window.__visor;
const R = () => V.reg;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fh = h => (Math.round(h * 10) / 10).toLocaleString('es-AR') + ' h';
const ESTADOS_EQ = ['Operativo', 'Poco uso', 'En reparación', 'Fuera de servicio'];

const CAMPOS = {
  pers: [
    ['nombre', 'Nombre y apellido', 'text', ''],
    ['funcion', 'Función', 'text', 'Oficial, ayudante, maquinista, capataz…'],
    ['empresa', 'Empresa', 'text', 'Propia o nombre del subcontratista'],
    ['tel', 'Teléfono', 'tel', ''],
    ['dni', 'DNI / CUIL', 'text', ''],
    ['ingreso', 'Fecha de ingreso', 'date', ''],
    ['obra', 'Obra asignada', 'obra', ''],
    ['notas', 'Notas', 'area', 'Carnet, capacitaciones, talle de ropa…'],
  ],
  eq: [
    ['interno', 'Interno', 'text', 'Ej.: MN-12'],
    ['desc', 'Descripción', 'text', 'Ej.: Motoniveladora'],
    ['marca', 'Marca y modelo', 'text', 'Ej.: CAT 140K'],
    ['patente', 'Patente / dominio', 'text', ''],
    ['anio', 'Año', 'num', ''],
    ['prop', 'Propio o alquilado', 'sel:Propio|Alquilado', ''],
    ['proveedor', 'Proveedor (si es alquilado)', 'text', ''],
    ['estadoEq', 'Estado', 'sel:' + ESTADOS_EQ.join('|'), ''],
    ['chofer', 'Chofer / operador habitual', 'text', ''],
    ['combustible', 'Combustible', 'sel:Gasoil|Nafta|—', ''],
    ['unidad', 'Mide en', 'sel:HS|KM', ''],
    ['horometro', 'Horómetro / km actual', 'num', ''],
    ['srvUlt', 'Último service (hs/km)', 'num', ''],
    ['srvFecha', 'Fecha último service', 'date', ''],
    ['srvInt', 'Intervalo de service', 'num', '250 hs · 10.000 / 15.000 km'],
    ['ultCarga', 'Última carga de combustible', 'date', ''],
    ['vencVTV', 'Vencimiento VTV / RTO', 'date', ''],
    ['vtvObs', 'Observación VTV', 'text', 'Condicional, sin VTV…'],
    ['vencSeguro', 'Vencimiento del seguro', 'date', ''],
    ['obra', 'Obra asignada', 'obra', ''],
    ['notas', 'Notas', 'area', 'Servicios, roturas, chofer habitual…'],
  ],
};

let clase = 'pers', ambito = 'obra', EMP = {}, USO = {}, OBRAS = [], editId = null;
const enObra = c => c.obra && c.obra === V.O?.nombre;

/* horas por persona y equipo, de los partes de todas las obras guardadas en el teléfono */
async function calcularUso() {
  USO = {};
  for (const [k, p] of await V.dbAll('parte')) {
    const obra = String(k).split('|')[0];
    for (const [lista, tipo] of [[p.personal, 'pers'], [p.equipos, 'eq']]) for (const x of lista || []) {
      const u = USO[x.id] ||= { total: 0, mes: 0, dias: new Set(), hist: [] };
      const h = +x.horas || 0; u.total += h; if (String(p.fecha).slice(0, 7) === R().hoy().slice(0, 7)) u.mes += h;
      u.dias.add(p.fecha); u.hist.push({ fecha: p.fecha, obra, frente: p.frenteNombre || '', h, estado: x.estado, tipo });
    }
  }
  for (const u of Object.values(USO)) u.hist.sort((a, b) => b.fecha.localeCompare(a.fecha));
}
function venc(f) {
  if (!f) return null; const d = Math.round((new Date(f + 'T12:00') - new Date(R().hoy() + 'T12:00')) / 864e5);
  return d < 0 ? { c: 'vencido', t: 'vencido' } : d <= 30 ? { c: 'pronto', t: `vence en ${d} día${d === 1 ? '' : 's'}` } : null;
}
function alertas(c) {
  const a = [], s = servicio(c); if (s?.c) a.push(s);
  for (const [k, n] of [['vencVTV', 'VTV'], ['vencSeguro', 'Seguro']]) { const v = venc(c[k]); if (v) a.push({ ...v, t: `${n} ${v.t}` }); }
  if (c.vtvObs && !/^al d[ií]a/i.test(c.vtvObs)) a.push({ c: 'pronto', t: 'VTV: ' + c.vtvObs.split(':')[0] });
  return a;
}
/* service por horas o km: próximo = último + intervalo; aviso con 50 hs o 1.000 km */
const nf = v => Math.round(+v).toLocaleString('es-AR');
function servicio(c) {
  const int = +c.srvInt, act = +c.horometro, km = c.unidad === 'KM', u = km ? 'km' : 'hs';
  if (!int || c.estadoEq === 'Fuera de servicio') return null;
  if (c.srvUlt === undefined || c.srvUlt === '' || isNaN(+c.srvUlt)) return { c: 'pronto', t: 'Falta cargar el último service', prox: null };
  const prox = +c.srvUlt + int; if (!act) return { prox, u };
  const f = prox - act;
  return { prox, u, falta: f, c: f < 0 ? 'vencido' : f <= (km ? 1000 : 50) ? 'pronto' : '', t: f < 0 ? `Service vencido hace ${nf(-f)} ${u}` : `Service en ${nf(f)} ${u}` };
}
const nombre = c => clase === 'eq' || c.clase === 'eq' ? `${c.interno || ''} ${c.desc || ''}`.trim() : c.nombre || '';

async function cargar() {
  EMP = Object.fromEntries(await R().eAll());
  OBRAS = ((await V.dbGet('kv', 'obras')) || []).map(o => o.nombre);
  await calcularUso(); pintar();
}
function pintar() {
  document.querySelectorAll('#eqSeg button').forEach(b => b.classList.toggle('act', b.dataset.c === clase));
  document.querySelectorAll('#eqAmb button').forEach(b => b.classList.toggle('act', b.dataset.a === ambito));
  const q = $('eqBuscar').value.trim().toLowerCase();
  const todos = Object.entries(EMP).filter(([, c]) => c.clase === clase && (ambito === 'base' || enObra(c)));
  const L = todos.filter(([, c]) => !q || JSON.stringify(c).toLowerCase().includes(q))
    .sort((a, b) => (a[1].activo === false) - (b[1].activo === false) || nombre(a[1]).localeCompare(nombre(b[1])));
  const act = todos.filter(([, c]) => c.activo !== false), hm = act.reduce((s, [id]) => s + (USO[id]?.mes || 0), 0);
  const extra = clase === 'eq'
    ? [['Service vencido', act.filter(([, c]) => servicio(c)?.c === 'vencido').length], ['VTV o seguro a revisar', act.filter(([, c]) => alertas(c).some(a => /VTV|Seguro/.test(a.t))).length]]
    : ambito === 'base' ? [['Asignadas a esta obra', act.filter(([, c]) => enObra(c)).length]] : [];
  $('eqResumen').innerHTML = [[clase === 'eq' ? 'Equipos activos' : 'Personas activas', act.length], [(clase === 'eq' ? 'Horas equipo' : 'Horas hombre') + ' este mes', fh(hm)], ...extra]
    .map(([l, v]) => `<div><span class="nota">${esc(l)}</span><b>${esc(v)}</b></div>`).join('');
  $('eqImportar').hidden = ambito !== 'base'; $('eqImportar').textContent = clase === 'eq' ? 'Importar lista de equipos' : 'Importar lista de personal';
  $('eqNuevo').textContent = ambito === 'obra' ? (clase === 'eq' ? '+ Traer equipos de la base' : '+ Traer personal de la base') : clase === 'eq' ? '+ Agregar equipo a la base' : '+ Agregar persona a la base';
  $('eqLista').innerHTML = L.map(([id, c]) => {
    const u = USO[id], al = clase === 'eq' ? alertas(c) : [];
    const sub = clase === 'eq' ? [c.marca, c.chofer, ambito === 'base' && c.obra].filter(Boolean).join(' · ') : [c.funcion, c.empresa, ambito === 'base' && c.obra].filter(Boolean).join(' · ');
    const est = clase === 'eq' && c.estadoEq && c.estadoEq !== 'Operativo' ? `<span class="chip ${({ 'En reparación': 'pronto', 'Poco uso': 'gris' })[c.estadoEq] || 'vencido'}">${esc(c.estadoEq)}</span>` : '';
    return `<li class="click pe${c.activo === false ? ' inactivo' : ''}" data-pe="${esc(id)}">
      <span class="peIc ${clase}">${esc(clase === 'eq' ? (c.interno || '?').slice(0, 6) : (c.nombre || '?').split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase())}</span>
      <span class="t"><b>${esc(clase === 'eq' ? c.desc || c.interno : c.nombre)}</b>${c.activo === false ? ' <span class="nota">(inactivo)</span>' : ''} ${est}<br>
        <span class="nota">${esc(sub)}</span>${al.map(a => ` <span class="chip ${a.c}">${esc(a.t)}</span>`).join('')}<br>
        <span class="nota">${u ? `Este mes ${fh(u.mes)} · total ${fh(u.total)} · último día ${esc(R().fFecha(u.hist[0].fecha))}` : 'Sin partes cargados todavía'}</span></span>
      ${clase === 'pers' && c.tel ? `<a class="tel" href="tel:${esc(c.tel.replace(/[^\d+]/g, ''))}" aria-label="Llamar">📞</a>` : ''}</li>`;
  }).join('') || `<li><span class="t">${q ? 'Nada coincide con la búsqueda.' : ambito === 'obra' ? `Esta obra no tiene ${clase === 'eq' ? 'equipos' : 'personal'} asignado. Tocá "Traer" para sumarlos desde la base de la empresa.` : clase === 'eq' ? 'Todavía no hay equipos en la base.' : 'Todavía no hay personal en la base.'}</span></li>`;
}

/* ---------- ficha ---------- */
function abrir(id) {
  editId = id; const c = id ? EMP[id] : { clase, obra: V.O?.nombre, prop: 'Propio', estadoEq: 'Operativo', empresa: 'Propia' };
  const cl = c.clase || clase;
  $('peTit').textContent = id ? nombre(c) : cl === 'eq' ? 'Nuevo equipo' : 'Nueva persona';
  $('peForm').innerHTML = CAMPOS[cl].map(([k, l, t, ph]) => {
    const v = c[k] ?? '';
    if (t === 'area') return `<label class="lbl ancho2">${esc(l)} <textarea data-k="${k}" rows="2" placeholder="${esc(ph)}">${esc(v)}</textarea></label>`;
    if (t === 'obra') return `<label class="lbl">${esc(l)} <select data-k="${k}"><option value="">Sin asignar</option>${[...new Set([...OBRAS, v].filter(Boolean))].map(o => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
    if (t.startsWith('sel:')) return `<label class="lbl">${esc(l)} <select data-k="${k}">${t.slice(4).split('|').map(o => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
    return `<label class="lbl">${esc(l)} <input data-k="${k}" type="${t === 'num' ? 'text' : t}" ${t === 'num' ? 'inputmode="decimal"' : ''} value="${esc(v)}" placeholder="${esc(ph)}"></label>`;
  }).join('');
  $('peActivoFila').hidden = !id; $('peActivo').checked = c.activo !== false;
  $('peQuitar').hidden = !(id && enObra(c)); $('peQuitar').textContent = 'Quitar de ' + (V.O?.nombre || 'la obra');
  const u = id && USO[id], s = id && cl === 'eq' && servicio(c);
  $('peUso').innerHTML = (s && s.prox ? `<h4>Service</h4><div class="kpi"><div><span class="nota">Próximo service</span><b>${nf(s.prox)} ${s.u}</b></div><div><span class="nota">${s.falta < 0 ? 'Pasado por' : 'Faltan'}</span><b class="${s.c === 'vencido' ? 'rojo' : ''}">${s.falta === undefined ? '—' : nf(Math.abs(s.falta)) + ' ' + s.u}</b></div></div>` : '') + (!id ? '' : u ? `<h4>Horas en los partes</h4>
    <div class="kpi"><div><span class="nota">Este mes</span><b>${fh(u.mes)}</b></div><div><span class="nota">Total</span><b>${fh(u.total)}</b></div><div><span class="nota">Días trabajados</span><b>${u.dias.size}</b></div></div>
    <ul class="lista chica">${u.hist.slice(0, 10).map(h => `<li><span class="d">${esc(R().fFecha(h.fecha))}</span><span class="t">${esc(fh(h.h))} · ${esc(h.frente || 'sin frente')}${h.obra !== V.O?.nombre ? ' · ' + esc(h.obra) : ''}${h.estado && h.estado !== 'Operativo' ? ' · ' + esc(h.estado) : ''}</span></li>`).join('')}</ul>`
    : '<p class="nota">Todavía no aparece en ningún parte diario.</p>');
  $('mPE').hidden = false;
}
async function guardar() {
  if (!(await R().pedirNombre())) return;
  const v = {}; $('peForm').querySelectorAll('[data-k]').forEach(i => v[i.dataset.k] = i.value.trim());
  const cl = editId ? EMP[editId].clase : clase;
  if (!(cl === 'eq' ? v.interno || v.desc : v.nombre)) { R().avisar(cl === 'eq' ? 'Completá el interno o la descripción' : 'Completá el nombre'); return; }
  const id = editId || R().nuevoId(cl), prev = EMP[id] || {};
  const rec = { ...prev, ...v, clase: cl, activo: editId ? $('peActivo').checked : true, t: Date.now(), autor: R().usuario };
  await R().ePut(id, rec); EMP[id] = rec; $('mPE').hidden = true; pintar(); R().avisar('Guardado'); R().sincronizar(); V.partes?.cargar();
}

/* ---------- importar una lista pegada (una línea por persona o equipo) ---------- */
function abrirImp() {
  $('impTit').textContent = clase === 'eq' ? 'Importar equipos' : 'Importar personal';
  $('impTxt').placeholder = clase === 'eq' ? 'Una línea por equipo:\nInterno; Descripción; Marca y modelo; Patente\nMN-12; Motoniveladora; CAT 140K; AB123CD' : 'Una línea por persona:\nApellido y nombre; Función\nRodriguez Rodrigo; Chofer batea';
  $('impObra').textContent = V.O?.nombre || 'esta obra'; $('impAsig').checked = !enEmp && !!V.O; $('impAsig').parentElement.hidden = enEmp || !V.O; $('mImp').hidden = false;
}
async function importarArchivo(f) {
  let L; try { L = JSON.parse(await f.text()); } catch { R().avisar('El archivo no es una lista válida'); return; }
  if (!Array.isArray(L)) { R().avisar('El archivo no es una lista válida'); return; }
  if (!(await R().pedirNombre())) return;
  const key = c => (c.clase === 'eq' ? c.interno || c.desc : c.nombre || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const ya = new Map(Object.entries(EMP).map(([id, c]) => [c.clase + '|' + key(c), id]));
  const asig = $('impAsig').checked; let nuevos = 0, act = 0;
  for (const v of L) {
    if (!v || !['eq', 'pers'].includes(v.clase) || !key(v)) continue;
    const id = ya.get(v.clase + '|' + key(v)) || R().nuevoId(v.clase), prev = EMP[id];
    const rec = { ...(prev || { activo: true }), ...v, ...(asig ? { obra: V.O?.nombre } : {}), t: Date.now(), autor: R().usuario };
    await R().ePut(id, rec); EMP[id] = rec; ya.set(v.clase + '|' + key(v), id); prev ? act++ : nuevos++;
  }
  $('mImp').hidden = true; pintar();
  R().avisar([nuevos && `${nuevos} nuevo${nuevos === 1 ? '' : 's'}`, act && `${act} actualizado${act === 1 ? '' : 's'}`].filter(Boolean).join(', ') || 'Nada para importar'); R().sincronizar(); V.partes?.cargar();
}
async function importar() {
  const lin = $('impTxt').value.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (!lin.length) { $('mImp').hidden = true; return; }
  if (!(await R().pedirNombre())) return;
  const k = c => (clase === 'eq' ? (c.interno || c.desc) : c.nombre || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const ya = new Map(Object.entries(EMP).filter(([, c]) => c.clase === clase).map(([id, c]) => [k(c), id]));
  const asig = $('impAsig').checked; let nuevos = 0, act = 0;
  for (const l of lin) {
    const p = l.replace(/^\d+[\s.)-]+/, '').split(/\t|;|\s{2,}/).map(x => x.trim());
    const v = clase === 'eq' ? { interno: p[0] || '', desc: p[1] || '', marca: p[2] || '', patente: p[3] || '' } : { nombre: p[0] || '', funcion: p[1] || '' };
    if (!k(v)) continue;
    for (const c in v) if (!v[c]) delete v[c];
    const id = ya.get(k(v)) || R().nuevoId(clase), prev = EMP[id];
    const rec = { ...(prev || { activo: true }), ...v, clase, ...(asig ? { obra: V.O?.nombre } : {}), t: Date.now(), autor: R().usuario };
    await R().ePut(id, rec); EMP[id] = rec; ya.set(k(v), id); prev ? act++ : nuevos++;
  }
  $('mImp').hidden = true; $('impTxt').value = ''; pintar();
  R().avisar([nuevos && `${nuevos} nuevo${nuevos === 1 ? '' : 's'}`, act && `${act} actualizado${act === 1 ? '' : 's'}`].filter(Boolean).join(', ') || 'Nada para importar'); R().sincronizar(); V.partes?.cargar();
}

/* ---------- traer desde la base a esta obra ---------- */
function abrirTraer() {
  const q = ($('trBuscar').value || '').trim().toLowerCase();
  const L = Object.entries(EMP).filter(([, c]) => c.clase === clase && c.activo !== false && !enObra(c) && (!q || JSON.stringify(c).toLowerCase().includes(q)))
    .sort((a, b) => !!a[1].obra - !!b[1].obra || nombre(a[1]).localeCompare(nombre(b[1])));
  $('trTit').textContent = clase === 'eq' ? 'Traer equipos a esta obra' : 'Traer personal a esta obra';
  $('trLista').innerHTML = L.map(([id, c]) => `<div class="chkfila"><label><input type="checkbox" data-tr="${esc(id)}"> <span>${esc(clase === 'eq' ? `${c.interno || ''} ${c.desc || ''}` : c.nombre)} <span class="nota">${esc(clase === 'eq' ? c.marca || '' : c.funcion || '')}${c.obra ? ' · hoy en ' + esc(c.obra) : ''}</span></span></label></div>`).join('')
    || `<p class="nota" style="padding:8px">${q ? 'Nada coincide.' : 'No hay más en la base. Agregalos desde "Base de la empresa".'}</p>`;
  $('mTraer').hidden = false;
}
async function traer() {
  const ids = [...$('trLista').querySelectorAll('input[data-tr]:checked')].map(i => i.dataset.tr); if (!ids.length) { $('mTraer').hidden = true; return; }
  if (!(await R().pedirNombre())) return;
  for (const id of ids) { const rec = { ...EMP[id], obra: V.O?.nombre, t: Date.now(), autor: R().usuario }; await R().ePut(id, rec); EMP[id] = rec; }
  $('mTraer').hidden = true; $('trBuscar').value = ''; pintar(); R().avisar(`${ids.length} sumado${ids.length > 1 ? 's' : ''} a la obra`); R().sincronizar(); V.partes?.cargar();
}
async function quitar() {
  if (!editId || !(await R().pedirNombre())) return;
  const rec = { ...EMP[editId], obra: '', t: Date.now(), autor: R().usuario }; await R().ePut(editId, rec); EMP[editId] = rec;
  $('mPE').hidden = true; pintar(); R().avisar('Quitado de la obra (sigue en la base)'); R().sincronizar(); V.partes?.cargar();
}

V.onEquipo = cargar;

/* ---------- página de la empresa desde Inicio (sin entrar a una obra) ---------- */
let enEmp = false;
const casa = document.createComment('t-equipo');
async function abrirEmpresa(c) {
  const t = $('t-equipo'); if (!enEmp) { t.replaceWith(casa); $('empCuerpo').append(t); }
  enEmp = true; t.hidden = false; clase = c; ambito = 'base'; $('eqAmb').hidden = true; $('eqBuscar').value = '';
  $('empTit').textContent = 'Personal y equipos'; $('pagEmp').hidden = false; $('pagEmp').scrollTop = 0; await cargar();
}
function cerrarEmpresa() {
  const t = $('t-equipo'); casa.replaceWith(t); t.hidden = true; enEmp = false; $('eqAmb').hidden = false; ambito = 'obra';
  $('pagEmp').hidden = true; V.onInicio?.();
}
$('empVolver').addEventListener('click', cerrarEmpresa);
V.equipo = { abrirEmpresa, alertas, async contar() { const L = (await R().eAll()).map(([, c]) => c).filter(c => c.activo !== false); return { pers: L.filter(c => c.clase === 'pers').length, eq: L.filter(c => c.clase === 'eq').length }; } };
const prevPull = V.onPull; V.onPull = () => { prevPull?.(); if (!$('t-equipo').hidden) cargar(); };
$('eqSeg').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (b) { clase = b.dataset.c; pintar(); } });
$('eqBuscar').addEventListener('input', pintar);
$('eqNuevo').addEventListener('click', () => ambito === 'obra' ? abrirTraer() : abrir(null));
$('eqAmb').addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) { ambito = b.dataset.a; pintar(); } });
$('trBuscar').addEventListener('input', abrirTraer);
$('trListo').addEventListener('click', traer);
$('trCancelar').addEventListener('click', () => $('mTraer').hidden = true);
$('peQuitar').addEventListener('click', quitar);
$('eqImportar').addEventListener('click', abrirImp);
$('impListo').addEventListener('click', importar);
$('impArchivo').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) importarArchivo(f); });
$('impCancelar').addEventListener('click', () => $('mImp').hidden = true);
$('eqLista').addEventListener('click', e => { if (e.target.closest('a.tel')) return; const li = e.target.closest('[data-pe]'); if (li) abrir(li.dataset.pe); });
$('peGuardar').addEventListener('click', guardar);
$('peCancelar').addEventListener('click', () => $('mPE').hidden = true);
}
