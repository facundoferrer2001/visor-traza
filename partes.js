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
  if (!L.length) { el.innerHTML = '<li><span class="t">Todavía no hay partes. Pegá el mensaje del capataz o cargalo a mano.</span></li>'; return; }
  el.innerHTML = L.slice(0, 80).map(([id, p]) => {
    const hh = (p.personal || []).reduce((s, x) => s + (+x.horas || 0), 0);
    const pc = porConfirmar(p);
    return `<li class="click" data-parte="${esc(id)}"><span class="d">${esc(R().fFecha(p.fecha).slice(0, 5))}</span><span class="t"><b>${esc(diaSem(p.fecha))}</b>${p.frenteNombre ? ' · ' + esc(p.frenteNombre) : ''}${pc ? ` · <span class="est ejec">${pc} por confirmar</span>` : ''}<br>${(p.personal || []).length} personas (${hh} h) · ${(p.equipos || []).length} equipos · ${(p.tareas || []).length} tareas${p.cond && p.cond !== 'Normal' ? ' · ' + esc(p.cond) : ''}${p.autor ? ' · ' + esc(p.autor) : ''}</span></li>`;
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
const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const diaSem = f => DIAS[new Date(f + 'T12:00').getDay()] || '';
const ultimoAntes = f => Object.values(PARTES).filter(p => p.fecha < f && ((p.personal || []).length || (p.equipos || []).length)).sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
const porConfirmar = p => (p.tareas || []).filter(t => t.prop && t.prop.ok == null).length;
function nuevoParte(base) {
  const fecha = R().hoy();
  P = { id: null, fecha, frente: '', frenteNombre: '', cond: 'Normal', lluvia: null, hPerdidas: null, personal: [], equipos: [], tareas: [], novedades: '', fotos: [], cerrado: false };
  const prev = ultimoAntes(fecha); if (prev) { P.personal = (prev.personal || []).map(x => ({ ...x })); P.equipos = (prev.equipos || []).map(x => ({ ...x })); P.desde = prev.fecha; }
  if (base?.abrir !== false) abrirParte();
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
      const t = { desc: x.s.replace(/^./, c => c.toUpperCase()), desde: a, hasta: b, lado: 'Ambos', obs: '' };
      if (x.c.capa) t.capa = x.c.capa;
      if (x.c.alc && a != null) {
        const e = V.O.elems.filter(e => e.k === 'alc' && e.tipo === 'Transversal').sort((p, q) => Math.abs(p.prog - a) - Math.abs(q.prog - a))[0];
        if (e && Math.abs(e.prog - a) <= 40) t.prop = { k: 'alc', id: V.eid(e), st: x.c.alc, n: e.n, prog: e.prog, ok: null };
        else t.obs = 'No hay alcantarilla transversal en esa progresiva';
      }
      const ck = { base: 'estab', terraplen: 'terr', asiento: 'asiento', subrasante: 'subr' }[x.c.capa];
      if (ck && a != null && b != null && b - a >= 1 && /termin|finaliz|complet|cota de proyecto/i.test(x.s)) t.prop = { k: 'tramo', capa: ck, desde: a, hasta: b, ok: null };
      dia.tareas.push(t);
    }
  }
  return dias;
}
function pegarParte() { $('ppTxt').value = ''; $('mPegar').hidden = false; $('ppTxt').focus(); }
const orden = { pend: 0, ejec: 1, term: 2 };
const NOMEST = { ejec: 'en ejecución', term: 'terminada' };
function textoProp(pr) {
  if (pr.k === 'alc') return `Alcantarilla N° ${pr.n} (${fp(pr.prog)}) → ${NOMEST[stAlc(pr)]}`;
  const c = (V.tramos?.capas || []).find(c => c.k === pr.capa); return `${c ? c.n.replace(/ \(.*\)/, '') : pr.capa} ${/subr|asiento/.test(pr.capa) ? 'terminada' : 'terminado'} ${fp(pr.desde)} a ${fp(pr.hasta)}`;
}
function stAlc(pr) { // la segunda "media" alcantarilla la termina
  const cur = V.estado?.(pr.id) || 'pend';
  return pr.st === 'ejec' && cur === 'ejec' && !pr.ok ? 'term' : pr.st;
}
function renderProps() {
  const L = P.tareas.map((t, i) => [t, i]).filter(([t]) => t.prop);
  $('ptProps').innerHTML = L.length ? '<h3>Para registrar</h3>' + L.map(([t, i]) => {
    const pr = t.prop, est = pr.ok === true ? '<span class="est term">Registrado</span>' : pr.ok === false ? '<span class="nota">Solo comentario</span>' : `<span class="botones chico"><button type="button" data-ok="${i}">✓ Registrar</button><button type="button" class="sec" data-no="${i}">✕ Solo comentario</button></span>`;
    return `<div class="prop${pr.ok == null ? ' pend' : ''}"><b>${esc(textoProp(pr))}</b><span class="nota">${esc(t.desc)}</span>${est}</div>`;
  }).join('') : '';
}
async function confirmar(i, ok) {
  P.tareas = leerTareas(); const t = P.tareas[i]; if (!t?.prop) return;
  if (!ok) { t.prop.ok = false; renderProps(); return; }
  if (!(await R().pedirNombre())) return;
  const pr = t.prop, fecha = $('ptFecha').value || P.fecha, nota = 'Parte diario ' + R().fFecha(fecha) + ': ' + t.desc;
  if (pr.k === 'alc') {
    const st = stAlc(pr), cur = V.estado?.(pr.id) || 'pend';
    if (orden[st] > orden[cur]) await R().marcarElem(pr.id, st, fecha, nota);
    pr.st = st; V.refrescarElems?.();
  } else pr.tramo = await V.tramos.registrar(pr, fecha, nota);
  pr.ok = true; renderProps(); R().avisar('Registrado: ' + textoProp(pr));
  if (P.id) { leerForm(); const rec = { ...PARTES[P.id], ...P, tMod: Date.now() }; delete rec.id; await R().kPut('parte', P.id, rec); PARTES[P.id] = rec; renderLista(); }
  R().sincronizar();
}
async function usarPegado() {
  const t = $('ppTxt').value.trim(); if (!t) { $('mPegar').hidden = true; return; }
  const dias = parteDeTexto(t).filter(d => d.tareas.length); $('mPegar').hidden = true;
  if (!dias.length) { R().avisar('No encontré tareas en el texto'); return; }
  if (dias.length === 1) {
    const d = dias[0], id = `${d.fecha}-general`;
    if (PARTES[id]) { abrirParte(id); P.tareas.push(...d.tareas); P.novedades = [P.novedades, d.texto.join('\n')].filter(Boolean).join('\n'); renderTareas(); renderProps(); $('ptNov').value = P.novedades; }
    else { nuevoParte({ abrir: false }); P.fecha = d.fecha; P.tareas = d.tareas; P.novedades = d.texto.join('\n'); const prev = ultimoAntes(d.fecha); P.personal = (prev?.personal || []).map(x => ({ ...x })); P.equipos = (prev?.equipos || []).map(x => ({ ...x })); P.desde = prev?.fecha; abrirParte(); }
    const n = d.tareas.filter(x => x.prop).length;
    R().avisar(`${d.tareas.length} tarea${d.tareas.length === 1 ? '' : 's'} del ${R().fFecha(d.fecha)}${n ? ` · ${n} para registrar` : ''}: revisá y guardá`); return;
  }
  // varios días: se guarda un parte por día (o se suman al que ya existe); las propuestas quedan para confirmar en cada uno
  if (!(await R().pedirNombre())) return;
  let creados = 0, sum = 0, props = 0;
  for (const d of dias) {
    const id = `${d.fecha}-general`, ya = PARTES[id], prev = ultimoAntes(d.fecha);
    const rec = ya ? { ...ya, tareas: [...(ya.tareas || []), ...d.tareas], novedades: [ya.novedades, d.texto.join('\n')].filter(Boolean).join('\n'), editadoPor: R().usuario, tMod: Date.now() }
      : { fecha: d.fecha, frente: '', frenteNombre: '', cond: 'Normal', lluvia: R().lluvias?.[d.fecha]?.mm ?? null, hPerdidas: null, personal: (prev?.personal || []).map(x => ({ ...x })), equipos: (prev?.equipos || []).map(x => ({ ...x })), tareas: d.tareas, novedades: d.texto.join('\n'), fotos: [], autor: R().usuario, editadoPor: R().usuario, t: Date.now(), tMod: Date.now() };
    await R().kPut('parte', id, rec); PARTES[id] = rec; ya ? sum++ : creados++; props += d.tareas.filter(x => x.prop).length;
  }
  renderLista(); R().sincronizar(); R().avisar(`${creados} partes nuevos${sum ? `, ${sum} sumados a partes existentes` : ''}${props ? `. ${props} cosas para registrar: abrí cada parte para confirmarlas` : ''}`);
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
  $('ptBorrar').hidden = !P.id;
  $('ptPersNota').textContent = !P.id && P.desde ? `Vienen los del parte del ${R().fFecha(P.desde)}: destildá los que faltaron.` : '';
  climaParte(); renderPers(); renderEq(); renderTareas(); renderProps();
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
  $('ptTareas').innerHTML = P.tareas.map((t, i) => `<div class="tarea" data-i="${i}">
    <input data-f="desc" list="ptTareasDL" value="${esc(t.desc || '')}" placeholder="Qué se hizo (ej.: subrasante y piedra)">
    <div class="g4"><input data-f="desde" inputmode="decimal" value="${esc(fp(t.desde))}" placeholder="Desde"><input data-f="hasta" inputmode="decimal" value="${esc(fp(t.hasta))}" placeholder="Hasta"><select data-f="lado">${['Ambos', 'Izq', 'Der', 'Eje'].map(o => `<option ${t.lado === o ? 'selected' : ''}>${o}</option>`).join('')}</select><button type="button" class="aqui" title="Usar mi progresiva">aquí</button></div>
    <div class="g2"><input data-f="obs" value="${esc(t.obs || '')}" placeholder="Comentario"><button type="button" class="quitar" aria-label="Quitar tarea">×</button></div></div>`).join('') || '<p class="nota">Sin tareas cargadas.</p>';
}
function leerTareas() {
  return [...$('ptTareas').querySelectorAll('.tarea')].map(d => ({ ...(P.tareas[+d.dataset.i] || {}), ...leer1(d) })).filter(t => t.desc || t.prop);
}
function leer1(d) { const g = f => d.querySelector(`[data-f=${f}]`).value.trim(); return { desc: g('desc'), desde: parseProg(g('desde')), hasta: parseProg(g('hasta')), lado: g('lado'), obs: g('obs') }; }
function leerForm() {
  P.fecha = $('ptFecha').value || R().hoy(); P.frente = $('ptFrente').value; P.frenteNombre = P.frente ? (CAT[P.frente]?.nombre || P.frenteNombre) : '';
  P.cond = $('ptCond').value; P.lluvia = num($('ptLluvia').value); P.hPerdidas = num($('ptHPerd').value);
  P.personal = leerChecks($('ptPers'), P.personal, 'pers'); P.equipos = leerChecks($('ptEq'), P.equipos, 'eq'); P.tareas = leerTareas();
  P.novedades = $('ptNov').value.trim(); P.fotos = pFotos;
}
async function guardarParte() {
  leerForm(); if (!(await R().pedirNombre())) return;
  const id = P.id || `${P.fecha}-${P.frente || 'general'}`;
  if (!P.id && PARTES[id]) { R().avisar('Ya hay un parte de ese día: abrilo desde la lista.'); return; }
  const prev = PARTES[id];
  const rec = { ...P, id: undefined, autor: prev?.autor || R().usuario, editadoPor: R().usuario, t: prev?.t || Date.now(), tMod: Date.now() };
  delete rec.id;
  await R().kPut('parte', id, rec); PARTES[id] = rec; P.id = id;
  (prev?.fotos || []).filter(f => !pFotos.includes(f)).forEach(f => V.dbDel('fotos', f));
  $('mParte').hidden = true; renderLista(); R().sincronizar(); const pc = porConfirmar(rec); R().avisar(pc ? `Parte guardado · quedan ${pc} para registrar` : 'Parte guardado');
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
  if (p.tareas.length) { L.push('', '*Tareas*'); p.tareas.forEach(t => L.push(`• ${t.desc}${t.desde != null ? ' ' + fp(t.desde) + (t.hasta != null ? ' a ' + fp(t.hasta) : '') : ''}${t.lado && t.lado !== 'Ambos' ? ' ' + t.lado.toLowerCase() : ''}${t.obs ? ' (' + t.obs + ')' : ''}${t.prop?.ok ? ' ✓ ' + textoProp(t.prop) : ''}`)); }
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
V.onPartes = cargar; V.partes = { cargar, parteDeTexto, abrir: id => { V.irSeccion?.('partes'); abrirParte(id); }, delDia: f => Object.entries(PARTES).filter(([, p]) => p.fecha === f) };
/* en Datos del punto: partes que mencionan esta progresiva (±50 m) */
let ultS = null;
V.onPunto = r => {
  const el = $('dpPartes'); if (!el || r?.s == null) return; if (ultS != null && Math.abs(r.s - ultS) < 10 && el.dataset.n == Object.keys(PARTES).length) return;
  ultS = r.s; el.dataset.n = Object.keys(PARTES).length; const s = r.s;
  const L = Object.entries(PARTES).map(([id, p]) => [id, p, (p.tareas || []).filter(t => t.desde != null && s >= Math.min(t.desde, t.hasta ?? t.desde) - 50 && s <= Math.max(t.desde, t.hasta ?? t.desde) + 50)]).filter(x => x[2].length).sort((a, b) => b[1].fecha.localeCompare(a[1].fecha));
  el.innerHTML = L.length ? `<h3>Partes en esta progresiva</h3><ul class="lista">${L.slice(0, 5).map(([id, p, T]) => `<li class="click" data-parte="${esc(id)}"><span class="d">${esc(R().fFecha(p.fecha).slice(0, 5))}</span><span class="t">${T.map(t => esc(t.desc)).join(' · ')}</span></li>`).join('')}</ul>${L.length > 5 ? `<p class="nota">y ${L.length - 5} más</p>` : ''}` : '';
};
const prevPull = V.onPull; V.onPull = () => { prevPull?.(); cargar(); };
window.addEventListener('visor-listo', () => setTimeout(cargar, 300));
$('ptNuevo').addEventListener('click', () => nuevoParte());
$('ptPegar').addEventListener('click', pegarParte);
$('ppListo').addEventListener('click', usarPegado);
$('ppCancelar').addEventListener('click', () => $('mPegar').hidden = true);
$('ptCat').addEventListener('click', () => abrirCat());
$('dpPartes')?.addEventListener('click', e => { const li = e.target.closest('[data-parte]'); if (li) V.partes.abrir(li.dataset.parte); });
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
function recalcular() {}
$('ptFile').addEventListener('change', async e => { const ids = await R().guardarFotos(e.target.files); pFotos.push(...ids); R().pintarFotos($('ptFotos'), pFotos, quitarFoto); e.target.value = ''; });
$('ptGuardar').addEventListener('click', () => guardarParte());
$('ptProps').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.ok != null) confirmar(+b.dataset.ok, true); else if (b.dataset.no != null) confirmar(+b.dataset.no, false); });
$('ptCancelar').addEventListener('click', () => { $('mParte').hidden = true; });
$('ptCompartir').addEventListener('click', compartir);
$('ptBorrar').addEventListener('click', borrarParte);
}
