/* Partes diarios: listas de frentes, personal y equipos, y un parte por día y por frente. */
{
const V = window.__visor;
const R = () => V.reg;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isNaN(n) ? null : n; };
const COND = ['Normal', 'Parcial por lluvia', 'Sin actividad por lluvia', 'Sin actividad (otro motivo)'];
const UNIDADES = ['m³', 'm²', 'm', 'ml', 'u', 't', 'h', 'gl', 'kg'];
const CLASES = { frente: 'Frentes', pers: 'Personal', eq: 'Equipos' };

let CAT = {};      // id -> registro de catálogo
let PARTES = {};   // id -> parte

function parseProg(t) {
  t = String(t ?? '').trim(); if (!t) return null;
  const m = t.match(/^(-?\d+)\s*\+\s*(\d+(?:[.,]\d+)?)$/); if (m) return +m[1] * 1000 + +m[2].replace(',', '.');
  return num(t);
}
const fp = s => s == null ? '' : V.fprog(s).replace(/\.0$/, '');
const activos = clase => { // personal y equipos: los asignados a esta obra (si todavía no hay ninguno, todos los activos)
  const L = Object.entries(CAT).filter(([, c]) => c.clase === clase && c.activo !== false), o = L.filter(([, c]) => c.obra === V.O?.nombre);
  return (clase === 'frente' || !o.length ? L : o).sort((a, b) => String(a[1].nombre || a[1].interno).localeCompare(String(b[1].nombre || b[1].interno))); };
const nombreCat = c => c.clase === 'eq' ? `${c.interno || ''} ${c.desc || ''}`.trim() : c.nombre;

async function cargar() {
  CAT = { ...Object.fromEntries(await R().kAll('cat')), ...Object.fromEntries(await R().eAll()) };
  PARTES = Object.fromEntries(await R().kAll('parte'));
  renderLista();
}

/* ---------- lista de partes (pestaña) ---------- */
function renderLista() {
  const el = $('ptLista'); if (!el) return;
  const L = Object.entries(PARTES).sort((a, b) => b[1].fecha.localeCompare(a[1].fecha) || String(a[1].frenteNombre).localeCompare(String(b[1].frenteNombre)));
  if (!L.length) { el.innerHTML = '<li><span class="t">Todavía no hay partes. Cargá primero los frentes, el personal y los equipos, y después tocá "Nuevo parte".</span></li>'; return; }
  el.innerHTML = L.slice(0, 80).map(([id, p]) => {
    const hh = (p.personal || []).reduce((s, x) => s + (+x.horas || 0), 0);
    return `<li class="click" data-parte="${esc(id)}"><span class="d">${esc(R().fFecha(p.fecha).slice(0, 5))}</span><span class="t"><b>${esc(p.frenteNombre || 'Sin frente')}</b>${p.cerrado ? '' : ' · <span class="est ejec">Borrador</span>'}<br>${(p.personal || []).length} personas (${hh} h) · ${(p.equipos || []).length} equipos · ${(p.tareas || []).length} tareas${p.cond && p.cond !== 'Normal' ? ' · ' + esc(p.cond) : ''}${p.autor ? ' · ' + esc(p.autor) : ''}</span></li>`;
  }).join('');
}

/* ---------- catálogos ---------- */
let claseCat = 'frente', catEdit = null;
function abrirCat(clase) { if (clase) claseCat = clase; catEdit = null; renderCat(); $('mCat').hidden = false; }
function renderCat() {
  document.querySelectorAll('#catSeg button').forEach(b => b.classList.toggle('act', b.dataset.c === claseCat));
  const L = Object.entries(CAT).filter(([, c]) => c.clase === claseCat).sort((a, b) => (a[1].activo === false) - (b[1].activo === false) || String(nombreCat(a[1])).localeCompare(String(nombreCat(b[1]))));
  $('catLista').innerHTML = L.map(([id, c]) => `<li class="click${c.activo === false ? ' inactivo' : ''}" data-cat="${esc(id)}"><span class="t"><b>${esc(nombreCat(c))}</b>${c.activo === false ? ' (inactivo)' : ''}<br><span class="nota">${esc(claseCat === 'frente' ? [c.desde != null ? fp(c.desde) + ' a ' + fp(c.hasta) : '', c.resp].filter(Boolean).join(' · ') : claseCat === 'pers' ? [c.funcion, c.empresa].filter(Boolean).join(' · ') : c.prop || '')}</span></span></li>`).join('') || `<li><span class="t">No hay ${CLASES[claseCat].toLowerCase()} cargados todavía.</span></li>`;
  formCat();
}
function formCat() {
  const c = catEdit ? CAT[catEdit] : {};
  const campos = {
    frente: [['nombre', 'Nombre del frente', 'Ej.: Frente 1 – Terraplén'], ['desde', 'Prog. desde', '0+000'], ['hasta', 'Prog. hasta', '5+000'], ['resp', 'Responsable', '']],
    pers: [['nombre', 'Nombre y apellido', ''], ['funcion', 'Función', 'Ej.: Oficial, Ayudante, Maquinista'], ['empresa', 'Empresa', 'Propia o subcontrato']],
    eq: [['interno', 'Interno / patente', 'Ej.: MN-12'], ['desc', 'Descripción', 'Ej.: Motoniveladora CAT 140'], ['prop', 'Propio o alquilado', 'Propio']],
  }[claseCat];
  $('catForm').innerHTML = `<h4>${catEdit ? 'Editar' : 'Agregar'}</h4>` + campos.map(([k, l, ph]) => `<label class="lbl">${esc(l)} <input data-k="${k}" value="${esc(k === 'desde' || k === 'hasta' ? fp(c[k]) : c[k] ?? '')}" placeholder="${esc(ph)}" ${k === 'desde' || k === 'hasta' ? 'inputmode="decimal"' : ''}></label>`).join('')
    + (catEdit ? `<label class="chk"><input type="checkbox" id="catActivo" ${c.activo === false ? '' : 'checked'}> Activo</label>` : '')
    + `<div class="botones"><button type="button" class="ancho sec" id="catNuevo">${catEdit ? 'Cancelar' : 'Limpiar'}</button><button type="button" class="ancho" id="catGuardar">Guardar</button></div>`;
}
async function guardarCat() {
  if (!(await R().pedirNombre())) return;
  const v = {}; $('catForm').querySelectorAll('input[data-k]').forEach(i => v[i.dataset.k] = i.value.trim());
  if (!(v.nombre || v.interno)) { R().avisar('Completá el nombre'); return; }
  if ('desde' in v) { v.desde = parseProg(v.desde); v.hasta = parseProg(v.hasta); }
  const id = catEdit || R().nuevoId(claseCat);
  const rec = { ...(CAT[id] || {}), ...v, clase: claseCat, activo: catEdit ? $('catActivo').checked : true, t: Date.now(), autor: R().usuario };
  if (claseCat === 'frente') await R().kPut('cat', id, rec); else await R().ePut(id, rec); CAT[id] = rec; catEdit = null; renderCat(); R().sincronizar(); R().avisar('Guardado');
}

/* ---------- parte ---------- */
let P = null, pFotos = [];
function nuevoParte(base) {
  const fecha = R().hoy();
  P = { id: null, fecha, frente: '', frenteNombre: '', cond: 'Normal', lluvia: null, hPerdidas: null, personal: [], equipos: [], tareas: [], novedades: '', fotos: [], cerrado: false };
  if (base) { P.frente = base.frente; P.frenteNombre = base.frenteNombre; P.personal = (base.personal || []).map(x => ({ ...x })); P.equipos = (base.equipos || []).map(x => ({ ...x })); P.tareas = (base.tareas || []).map(t => ({ ...t, cant: null })); }
  abrirParte();
}
/* ---------- parte desde texto pegado (WhatsApp, notas): fecha, tareas con progresivas y cantidades ---------- */
/* ---------- parte desde texto pegado (WhatsApp, notas) ----------
   Uno o varios días ("Día 8/12"). Cada renglón se parte en tareas con su tramo; quedan como registro (no se miden:
   lo que se certifica son los tramos terminados por capa). Las alcantarillas transversales pasan a "en ejecución"
   con media alcantarilla y a "terminada" con la otra mitad. */
function progsDe(s) {
  const out = [], q = []; let m;
  const re = /(\d{1,2})\s*\+\s*(\d{1,3})(?!\d)|\b(\d{1,2})\.(\d{3})\b(?![.,]?\d)|\b(\d{4,5})\b(?!\s*(?:viajes?|m3|m³|m2|tn|hs))|\b(?:prog(?:resiva)?|prg)\.?\s*(\d{1,2})\b(?![\d.+])|(\d+(?:[.,]\d+)?)\s*(viajes?|m3|m³|m2|m²|tn)\b/gi;
  while ((m = re.exec(s))) {
    if (m[1]) out.push(+m[1] * 1000 + +m[2]);
    else if (m[3]) out.push(+m[3] * 1000 + +m[4]);
    else if (m[5]) { const v = +m[5]; if (v >= 100 && v <= 30000) out.push(v); }
    else if (m[6]) out.push(+m[6] * 1000);
    else if (m[7]) q.push([+m[7].replace(',', '.'), m[8].toLowerCase().replace(/^viaje$/, 'viajes').replace('m3', 'm³').replace('m2', 'm²')]);
  }
  return { p: out, q };
}
function clasificar(s) {
  const t = s.toLowerCase();
  if (/alcantarilla/.test(t)) return { alc: /otra mitad|termin|complet/.test(t) ? 'term' : 'ejec' };
  if (/secad|secando|listo para|estaque|estaca|replante/.test(t)) return { info: true };
  if (/recicl|reclam|\bbase\b(?! de asiento)|estabiliz/.test(t)) return { capa: 'base' };
  if (/terrapl/.test(t)) return { capa: 'terraplen' };
  if (/piedra|base de asiento/.test(t)) return { capa: 'asiento' };
  if (/su[bv]?r+asante|surrasante/.test(t)) return { capa: 'subrasante' };
  if (/arena|suelo|material/.test(t)) return { info: true };
  return null;
}
function parteDeTexto(txt) {
  const dias = []; let dia = null;
  const nuevoDia = f => (dia = { fecha: f, tareas: [], texto: [] }, dias.push(dia), dia);
  for (let l of String(txt).split(/\r?\n/)) {
    l = l.replace(/^[\s•*·-]+/, '').trim(); if (!l) continue;
    const f = l.match(/^(?:d[ií]a|fecha)?\s*:?\s*(\d{1,2})\s*[\/.-]\s*(\d{1,2})(?:\s*[\/.-]\s*(\d{2,4}))?\s*:?\s*(.*)$/i);
    if (f && (/^(d[ií]a|fecha)/i.test(l) || !f[4])) {
      const a = f[3] ? (f[3].length === 2 ? '20' + f[3] : f[3]) : R().hoy().slice(0, 4); nuevoDia(`${a}-${f[2].padStart(2, '0')}-${f[1].padStart(2, '0')}`);
      l = f[4].trim(); if (!l) continue;
    }
    if (!dia) nuevoDia(R().hoy());
    dia.texto.push(l);
    // partir el renglón en tareas: comas, espacios dobles, "y también", "y se"
    const seg = l.split(/\s*,\s*(?=[a-záéíóúñ])|\s{2,}(?=(?:se|tan?bi[eé]n|y)\b)|\s+(?:y\s+)?tan?bi[eé]n\s+|\s+(?:y\s+)?(?=se\s+(?:cort|carg|coloc|recicl|reclam|cubr|trabaj|termin|hizo|est[aá]|sec|estaque|realiz)\w*)/i).map(x => x.trim()).filter(Boolean);
    const T = seg.map(s => ({ s, ...progsDe(s), c: clasificar(s) }));
    T.forEach((x, i) => { // sin progresivas: toma las del siguiente (o anterior); sin verbo reconocible: hereda la clase del anterior
      if (!x.p.length) x.p = (T.slice(i + 1).find(y => y.p.length) || T.slice(0, i).reverse().find(y => y.p.length) || { p: [] }).p;
      if (!x.c) x.c = T[i - 1]?.c || { info: true };
    });
    for (const x of T) {
      const [a, b] = x.p.length > 1 ? [Math.min(x.p[0], x.p[1]), Math.max(x.p[0], x.p[1])] : [x.p[0] ?? null, null];
      const t = { desc: x.s.replace(/^./, c => c.toUpperCase()), desde: a, hasta: b, lado: 'Ambos', cant: null, unidad: '', obs: '', item: null };
      if (x.q.length) [t.cant, t.unidad] = x.q[0];
      if (x.c.capa) t.capa = x.c.capa;
      if (x.c.alc && a != null) {
        const e = V.O.elems.filter(e => e.k === 'alc' && e.tipo === 'Transversal').sort((p, q) => Math.abs(p.prog - a) - Math.abs(q.prog - a))[0];
        if (e && Math.abs(e.prog - a) <= 40) { t.alc = { id: V.eid(e), st: x.c.alc, n: e.n }; t.obs = `Alcantarilla N° ${e.n} → ${x.c.alc === 'term' ? 'terminada' : 'en ejecución'}`; }
        else t.obs = 'No hay alcantarilla transversal en esa progresiva';
      }
      dia.tareas.push(t);
    }
  }
  return dias;
}
function pegarParte() { $('ppTxt').value = ''; $('mPegar').hidden = false; $('ppTxt').focus(); }
const orden = { pend: 0, ejec: 1, term: 2 };
async function aplicarAlcantarillas(p) { // sube el estado de las alcantarillas nombradas en el parte (nunca lo baja)
  let n = 0;
  for (const t of p.tareas || []) if (t.alc) {
    const cur = V.estado?.(t.alc.id) || 'pend', prevF = R().EST[t.alc.id]?.fecha;
    if (t.alc.st === 'ejec' && cur === 'ejec' && prevF && prevF < p.fecha) t.alc.st = 'term', t.obs = `Alcantarilla N° ${t.alc.n} → terminada (segunda mitad)`; // la segunda "media" la completa
    if (orden[t.alc.st] > orden[cur]) { await R().marcarElem(t.alc.id, t.alc.st, p.fecha, 'Parte diario ' + R().fFecha(p.fecha)); n++; }
  }
  if (n) V.refrescarElems(); return n;
}
async function usarPegado() {
  const t = $('ppTxt').value.trim(); if (!t) { $('mPegar').hidden = true; return; }
  const dias = parteDeTexto(t).filter(d => d.tareas.length); $('mPegar').hidden = true;
  if (!dias.length) { R().avisar('No encontré tareas en el texto'); return; }
  if (dias.length === 1) {
    const d = dias[0]; nuevoParte(); P.fecha = d.fecha; P.tareas = d.tareas; P.novedades = d.texto.join('\n'); abrirParte();
    $('ptTareas').querySelectorAll('.tarea').forEach(recalcular);
    R().avisar(`${d.tareas.length} tarea${d.tareas.length === 1 ? '' : 's'} del ${R().fFecha(d.fecha)}: revisá y guardá`); return;
  }
  // varios días: se guardan como borradores, uno por día
  if (!(await R().pedirNombre())) return;
  let creados = 0, salt = 0;
  for (const d of dias) {
    let id = `${d.fecha}-general`; if (PARTES[id]) { salt++; id = `${d.fecha}-whatsapp`; if (PARTES[id]) continue; }
    const tareas = d.tareas;
    const rec = { fecha: d.fecha, frente: '', frenteNombre: '', cond: 'Normal', lluvia: null, hPerdidas: null, personal: [], equipos: [], tareas, novedades: d.texto.join('\n'), fotos: [], cerrado: false, autor: R().usuario, editadoPor: R().usuario, t: Date.now(), tMod: Date.now() };
    await R().kPut('parte', id, rec); PARTES[id] = rec; await aplicarAlcantarillas(rec); creados++;
  }
  renderLista(); R().sincronizar(); R().avisar(`${creados} partes cargados como borrador${salt ? ' (algunos días ya tenían parte: se agregaron aparte)' : ''}`);
}

function abrirParte(id) {
  if (id) P = JSON.parse(JSON.stringify(PARTES[id])), P.id = id;
  pFotos = [...(P.fotos || [])];
  $('ptTit').textContent = P.id ? 'Parte diario' : 'Nuevo parte diario';
  $('ptFecha').value = P.fecha;
  $('ptFrente').innerHTML = '<option value="">Sin frente</option>' + activos('frente').map(([k, c]) => `<option value="${esc(k)}">${esc(c.nombre)}</option>`).join('') + (P.frente && !CAT[P.frente] ? `<option value="${esc(P.frente)}">${esc(P.frenteNombre)}</option>` : '');
  $('ptFrente').value = P.frente || '';
  $('ptCond').innerHTML = COND.map(c => `<option>${esc(c)}</option>`).join(''); $('ptCond').value = P.cond || 'Normal';
  $('ptLluvia').value = P.lluvia ?? ''; $('ptHPerd').value = P.hPerdidas ?? '';
  $('ptNov').value = P.novedades || '';
  $('ptCopiar').hidden = !!P.id; $('ptBorrar').hidden = !P.id;
  climaParte(); renderPers(); renderEq(); renderTareas();
  R().pintarFotos($('ptFotos'), pFotos, quitarFoto);
  $('mParte').hidden = false; $('mParte').scrollTop = 0;
}
function quitarFoto(id) { pFotos = pFotos.filter(x => x !== id); R().pintarFotos($('ptFotos'), pFotos, quitarFoto); }
function climaParte() {
  const f = $('ptFecha').value, C = R().clima?.d, LL = R().lluvias;
  let txt = '';
  if (C) { const i = C.daily.time.indexOf(f); if (i >= 0) { txt = `${R().WMO[C.daily.weather_code[i]] || ''}, ${Math.round(C.daily.temperature_2m_min[i])}° / ${Math.round(C.daily.temperature_2m_max[i])}°, lluvia estimada ${(C.daily.precipitation_sum[i] ?? 0).toFixed(1)} mm`; if ($('ptLluvia').value === '' && !P.id) $('ptLluvia').value = LL[f]?.mm ?? (C.daily.precipitation_sum[i] ?? 0).toFixed(1); } }
  if (LL[f] && $('ptLluvia').value === '') $('ptLluvia').value = LL[f].mm;
  P.climaTxt = txt || P.climaTxt || '';
  $('ptClima').textContent = P.climaTxt ? 'Clima: ' + P.climaTxt + (LL[f] ? ` · pluviómetro ${LL[f].mm} mm` : '') : 'Sin datos de clima para esa fecha (se completan con señal).';
}
function renderPers() {
  const sel = new Map(P.personal.map(x => [x.id, x]));
  const L = activos('pers'); P.personal.forEach(x => { if (!L.find(([k]) => k === x.id)) L.push([x.id, { nombre: x.nombre, funcion: x.funcion, empresa: x.empresa }]); });
  $('ptPers').innerHTML = L.map(([k, c]) => { const s = sel.get(k); return `<div class="chkfila"><label><input type="checkbox" data-id="${esc(k)}" ${s ? 'checked' : ''}> <span>${esc(c.nombre)} <span class="nota">${esc(c.funcion || '')}</span></span></label><input class="h" data-h="${esc(k)}" inputmode="decimal" value="${s ? esc(s.horas ?? '') : ''}" placeholder="h" aria-label="Horas"></div>`; }).join('') || '<p class="nota">No hay personal cargado. Agregalo en "Frentes, personal y equipos".</p>';
  $('ptPersN').textContent = `${P.personal.length} · ${P.personal.reduce((s, x) => s + (+x.horas || 0), 0)} h`;
}
function renderEq() {
  const sel = new Map(P.equipos.map(x => [x.id, x]));
  const L = activos('eq'); P.equipos.forEach(x => { if (!L.find(([k]) => k === x.id)) L.push([x.id, { interno: x.interno, desc: x.desc }]); });
  $('ptEq').innerHTML = L.map(([k, c]) => { const s = sel.get(k); return `<div class="chkfila"><label><input type="checkbox" data-id="${esc(k)}" ${s ? 'checked' : ''}> <span>${esc(c.interno || '')} <span class="nota">${esc(c.desc || '')}</span></span></label><select data-e="${esc(k)}" aria-label="Estado">${['Operativo', 'Parado', 'En reparación'].map(o => `<option ${s?.estado === o ? 'selected' : ''}>${o}</option>`).join('')}</select><input class="h" data-h="${esc(k)}" inputmode="decimal" value="${s ? esc(s.horas ?? '') : ''}" placeholder="h" aria-label="Horas"></div>`; }).join('') || '<p class="nota">No hay equipos cargados. Agregalos en "Frentes, personal y equipos".</p>';
  $('ptEqN').textContent = `${P.equipos.length} · ${P.equipos.reduce((s, x) => s + (+x.horas || 0), 0)} h`;
}
function leerChecks(cont, lista, clase) {
  const out = [];
  cont.querySelectorAll('input[type=checkbox][data-id]').forEach(cb => {
    if (!cb.checked) return; const id = cb.dataset.id; const prev = lista.find(x => x.id === id) || {}; const c = CAT[id] || prev;
    const h = cont.querySelector(`input[data-h="${CSS.escape(id)}"]`).value; const e = cont.querySelector(`select[data-e="${CSS.escape(id)}"]`);
    out.push(clase === 'pers' ? { id, nombre: c.nombre, funcion: c.funcion || '', empresa: c.empresa || '', horas: num(h) } : { id, interno: c.interno || '', desc: c.desc || '', horas: num(h), estado: e ? e.value : 'Operativo' });
  });
  return out;
}
function renderTareas() {
  const hist = [...new Set(Object.values(PARTES).flatMap(p => (p.tareas || []).map(t => t.desc)).filter(Boolean))].slice(0, 60);
  $('ptTareasDL').innerHTML = hist.map(t => `<option value="${esc(t)}">`).join('');
  const its = V.computo?.items() || [];
  $('ptTareas').innerHTML = P.tareas.map((t, i) => `<div class="tarea" data-i="${i}">
    ${its.length ? `<select data-f="item" aria-label="Ítem del cómputo"><option value="">Ítem del cómputo (opcional)</option>${its.map(it => `<option value="${it.n}" ${+t.item === it.n ? 'selected' : ''}>${it.n}. ${esc(V.computo.corto(it.desc))} (${esc(it.un)})</option>`).join('')}</select>` : ''}
    <input data-f="desc" list="ptTareasDL" value="${esc(t.desc || '')}" placeholder="Tarea (ej.: Terraplén, Alcantarilla N° 12)">
    <div class="g4"><input data-f="desde" inputmode="decimal" value="${esc(fp(t.desde))}" placeholder="Desde"><input data-f="hasta" inputmode="decimal" value="${esc(fp(t.hasta))}" placeholder="Hasta"><select data-f="lado">${['Ambos', 'Izq', 'Der', 'Eje'].map(o => `<option ${t.lado === o ? 'selected' : ''}>${o}</option>`).join('')}</select><button type="button" class="aqui" title="Usar mi progresiva">aquí</button></div>
    <div class="g4"><input data-f="cant" inputmode="decimal" value="${esc(t.cant ?? '')}" placeholder="Cantidad" ${t.auto ? 'data-auto="1"' : ''}><input data-f="unidad" list="ptUniDL" value="${esc(t.unidad || '')}" placeholder="Unidad"><input data-f="obs" value="${esc(t.obs || '')}" placeholder="Obs."><button type="button" class="quitar" aria-label="Quitar tarea">×</button></div></div>`).join('') || '<p class="nota">Sin tareas cargadas.</p>';
  $('ptUniDL').innerHTML = UNIDADES.map(u => `<option value="${u}">`).join('');
}
function leerTareas() {
  return [...$('ptTareas').querySelectorAll('.tarea')].map(d => ({ ...(P.tareas[+d.dataset.i] || {}), ...leer1(d) })).filter(t => t.desc || t.cant != null || t.item);
}
function leer1(d) { return (d => { const g = f => d.querySelector(`[data-f=${f}]`).value.trim(); const it = d.querySelector('[data-f=item]'); return { item: it && it.value ? +it.value : null, desc: g('desc'), desde: parseProg(g('desde')), hasta: parseProg(g('hasta')), lado: g('lado'), cant: num(g('cant')), auto: !!d.querySelector('[data-f=cant]').dataset.auto, unidad: g('unidad'), obs: g('obs') }; })(d); }
function leerForm() {
  P.fecha = $('ptFecha').value || R().hoy(); P.frente = $('ptFrente').value; P.frenteNombre = P.frente ? (CAT[P.frente]?.nombre || P.frenteNombre) : '';
  P.cond = $('ptCond').value; P.lluvia = num($('ptLluvia').value); P.hPerdidas = num($('ptHPerd').value);
  P.personal = leerChecks($('ptPers'), P.personal, 'pers'); P.equipos = leerChecks($('ptEq'), P.equipos, 'eq'); P.tareas = leerTareas();
  P.novedades = $('ptNov').value.trim(); P.fotos = pFotos;
}
async function guardarParte(cerrar) {
  leerForm(); if (!(await R().pedirNombre())) return;
  const id = P.id || `${P.fecha}-${P.frente || 'general'}`;
  if (!P.id && PARTES[id]) { R().avisar('Ya hay un parte de ese día para ese frente. Abrilo desde la lista.'); return; }
  const prev = PARTES[id];
  const rec = { ...P, id: undefined, cerrado: cerrar || P.cerrado, autor: prev?.autor || R().usuario, editadoPor: R().usuario, t: prev?.t || Date.now(), tMod: Date.now() };
  delete rec.id;
  await R().kPut('parte', id, rec); PARTES[id] = rec; P.id = id; await aplicarAlcantarillas(rec);
  (prev?.fotos || []).filter(f => !pFotos.includes(f)).forEach(f => V.dbDel('fotos', f));
  $('mParte').hidden = true; renderLista(); R().sincronizar(); R().avisar(cerrar ? 'Parte cerrado' : 'Parte guardado');
}
async function borrarParte() {
  const b = $('ptBorrar'); if (!b.dataset.ok) { b.dataset.ok = 1; b.textContent = 'Tocá de nuevo para borrar'; return; }
  delete b.dataset.ok; b.textContent = 'Borrar';
  await R().kDel('parte', P.id); delete PARTES[P.id]; $('mParte').hidden = true; renderLista();
  R().avisar('Parte borrado en este teléfono. Si ya estaba en Drive, borralo también de la planilla.');
}
function copiarAnterior() {
  leerForm();
  const prev = Object.values(PARTES).filter(p => p.fecha < P.fecha && (!P.frente || p.frente === P.frente)).sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
  if (!prev) { R().avisar('No hay un parte anterior para copiar'); return; }
  const f = P.fecha; nuevoParte(prev); P.fecha = f; $('ptFecha').value = f; climaParte(); R().avisar('Copiado del ' + R().fFecha(prev.fecha) + '. Revisá horas y cantidades.');
}
function resumen(p) {
  const hh = p.personal.reduce((s, x) => s + (+x.horas || 0), 0);
  const L = [`*Parte diario* – ${V.O?.nombre || ''}`, `${R().fFecha(p.fecha)}${p.frenteNombre ? ' – ' + p.frenteNombre : ''}`, ''];
  if (p.climaTxt) L.push(`Clima: ${p.climaTxt}`);
  L.push(`Condición: ${p.cond}${p.lluvia != null ? ` · lluvia ${p.lluvia} mm` : ''}${p.hPerdidas ? ` · ${p.hPerdidas} h perdidas` : ''}`);
  L.push(`Personal: ${p.personal.length} (${hh} h)`);
  if (p.equipos.length) L.push(`Equipos: ${p.equipos.map(e => `${e.interno}${e.horas ? ' ' + e.horas + ' h' : ''}${e.estado !== 'Operativo' ? ' (' + e.estado.toLowerCase() + ')' : ''}`).join(', ')}`);
  if (p.tareas.length) { L.push('', '*Tareas*'); p.tareas.forEach(t => L.push(`• ${t.item ? '(ít. ' + t.item + ') ' : ''}${t.desc}${t.desde != null ? ' ' + fp(t.desde) + (t.hasta != null ? ' a ' + fp(t.hasta) : '') : ''}${t.lado && t.lado !== 'Ambos' ? ' ' + t.lado.toLowerCase() : ''}${t.cant != null ? ': ' + t.cant + ' ' + (t.unidad || '') : ''}${t.obs ? ' (' + t.obs + ')' : ''}`)); }
  if (p.novedades) L.push('', '*Novedades*', p.novedades);
  L.push('', `Cargó: ${p.autor || R().usuario || ''}`);
  return L.join('\n');
}
async function compartir() {
  leerForm(); const txt = resumen({ ...P, autor: PARTES[P.id]?.autor });
  try { if (navigator.share) await navigator.share({ text: txt }); else { await navigator.clipboard.writeText(txt); R().avisar('Resumen copiado'); } }
  catch (e) { if (e.name !== 'AbortError') { try { await navigator.clipboard.writeText(txt); R().avisar('Resumen copiado'); } catch { R().avisar('No se pudo compartir'); } } }
}
function aquiProg(btn) {
  const u = V.ultimo; if (!u) return; const d = btn.closest('.tarea');
  const a = d.querySelector('[data-f=desde]'), b = d.querySelector('[data-f=hasta]');
  if (!a.value) a.value = fp(Math.round(u.s)); else b.value = fp(Math.round(u.s));
  recalcular(d);
}

/* ---------- eventos ---------- */
V.onPartes = cargar; V.partes = { cargar, parteDeTexto };
const prevPull = V.onPull; V.onPull = () => { prevPull?.(); cargar(); };
window.addEventListener('visor-listo', () => setTimeout(cargar, 300));
$('ptNuevo').addEventListener('click', () => nuevoParte());
$('ptPegar').addEventListener('click', pegarParte);
$('ppListo').addEventListener('click', usarPegado);
$('ppCancelar').addEventListener('click', () => $('mPegar').hidden = true);
$('ptCat').addEventListener('click', () => abrirCat());
$('ptLista').addEventListener('click', e => { const li = e.target.closest('[data-parte]'); if (li) abrirParte(li.dataset.parte); });
$('catSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { claseCat = b.dataset.c; catEdit = null; renderCat(); } });
$('catLista').addEventListener('click', e => { const li = e.target.closest('[data-cat]'); if (li) { catEdit = li.dataset.cat; formCat(); $('catForm').scrollIntoView({ behavior: 'smooth' }); } });
$('catForm').addEventListener('click', e => { if (e.target.id === 'catGuardar') guardarCat(); else if (e.target.id === 'catNuevo') { catEdit = null; formCat(); } });
$('catCerrar').addEventListener('click', () => { $('mCat').hidden = true; if (!$('mParte').hidden && P) abrirParte(); });
$('ptCerrarCat').addEventListener('click', () => { leerForm(); abrirCat(); });
$('ptFecha').addEventListener('change', climaParte);
$('ptPers').addEventListener('change', e => { if (e.target.matches('input[type=checkbox]')) { const h = $('ptPers').querySelector(`input[data-h="${CSS.escape(e.target.dataset.id)}"]`); if (e.target.checked && !h.value) h.value = 9; P.personal = leerChecks($('ptPers'), P.personal, 'pers'); renderPers(); } else if (e.target.dataset.h) { P.personal = leerChecks($('ptPers'), P.personal, 'pers'); $('ptPersN').textContent = `${P.personal.length} · ${P.personal.reduce((s, x) => s + (+x.horas || 0), 0)} h`; } });
$('ptEq').addEventListener('change', e => { if (e.target.matches('input[type=checkbox]')) { const h = $('ptEq').querySelector(`input[data-h="${CSS.escape(e.target.dataset.id)}"]`); if (e.target.checked && !h.value) h.value = 8; } P.equipos = leerChecks($('ptEq'), P.equipos, 'eq'); $('ptEqN').textContent = `${P.equipos.length} · ${P.equipos.reduce((s, x) => s + (+x.horas || 0), 0)} h`; });
$('ptTodosPers').addEventListener('click', () => { $('ptPers').querySelectorAll('input[type=checkbox]').forEach(c => { if (!c.checked) { c.checked = true; const h = $('ptPers').querySelector(`input[data-h="${CSS.escape(c.dataset.id)}"]`); if (!h.value) h.value = 9; } }); P.personal = leerChecks($('ptPers'), P.personal, 'pers'); renderPers(); });
$('ptAddTarea').addEventListener('click', () => { P.tareas = leerTareas(); P.tareas.push({ desc: '', lado: 'Ambos' }); renderTareas(); $('ptTareas').lastElementChild?.querySelector('input')?.focus(); });
$('ptTareas').addEventListener('click', e => { if (e.target.classList.contains('quitar')) { e.target.closest('.tarea').remove(); P.tareas = leerTareas(); renderTareas(); } else if (e.target.classList.contains('aqui')) aquiProg(e.target); });
function recalcular(d) {
  const sel = d.querySelector('[data-f=item]'); if (!sel || !sel.value) return;
  const it = V.computo.item(sel.value), q = d.querySelector('[data-f=cant]'), g = f => d.querySelector(`[data-f=${f}]`);
  if (!g('desc').value) g('desc').value = V.computo.corto(it.desc);
  g('unidad').value = it.un;
  const v = V.computo.auto(it.n, parseProg(g('desde').value), parseProg(g('hasta').value));
  if (v != null && v > 0 && (q.value === '' || q.dataset.auto)) { q.value = (Math.round(v * (it.un === 'Ha' ? 100 : 10)) / (it.un === 'Ha' ? 100 : 10)).toString(); q.dataset.auto = '1'; }
}
$('ptTareas').addEventListener('change', e => { const f = e.target.dataset.f, d = e.target.closest('.tarea'); if (!d) return; if (f === 'cant') delete e.target.dataset.auto; if (['item', 'desde', 'hasta'].includes(f)) recalcular(d); });
$('ptTareas').addEventListener('input', e => { if (e.target.dataset.f === 'cant') delete e.target.dataset.auto; });
$('ptFile').addEventListener('change', async e => { const ids = await R().guardarFotos(e.target.files); pFotos.push(...ids); R().pintarFotos($('ptFotos'), pFotos, quitarFoto); e.target.value = ''; });
$('ptGuardar').addEventListener('click', () => guardarParte(false));
$('ptCerrarParte').addEventListener('click', () => guardarParte(true));
$('ptCancelar').addEventListener('click', () => { $('mParte').hidden = true; });
$('ptCopiar').addEventListener('click', copiarAnterior);
$('ptCompartir').addEventListener('click', compartir);
$('ptBorrar').addEventListener('click', borrarParte);
}
