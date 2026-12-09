/* Avance por capas: tramos terminados (terraplén por capas, subrasante, base de asiento, estabilizado),
   perfil de avance con una línea por capa, pintado en el mapa y certificado por período.
   Cada tramo se guarda como un registro de estado 'tramo-<id>' (se sincroniza con la hoja Estados). */
{
const V = window.__visor;
const R = () => V.reg;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v, d = 0) => v == null || isNaN(v) ? '—' : v.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
const fp = s => V.fprog(s).replace(/\.0$/, '');

/* capas: de arriba hacia abajo en el gráfico. et = etapas donde existe (1, 2). item = ítem del cómputo que certifica. */
const CAPAS = [
  { k: 'estab', n: 'Estabilizado granular', c: '#1c7ed6', item: 10, et: [1, 2] },
  { k: 'subr', n: 'Subrasante', c: '#9c6644', item: 7, et: [1] },
  { k: 'terr', n: 'Terraplén (a cota de proyecto)', c: '#e8590c', item: 9, et: [1, 2] },
  { k: 'asiento', n: 'Base de asiento', c: '#868e96', item: 8, et: [2] },
];
const CAPA = Object.fromEntries(CAPAS.map(c => [c.k, c]));

/* etapas: de los tramos del cómputo (subrasante = etapa 1, base de asiento = etapa 2); si no hay, una sola */
function etapas() {
  const it = n => V.computo?.item(n), O = V.O;
  const e1 = it(7)?.tramos?.[0], e2 = it(8)?.tramos?.[0];
  if (e1 && e2) return [{ n: 1, a: O.staIni, b: e1.hasta }, { n: 2, a: e2.desde, b: O.staFin }];
  return [{ n: 1, a: O.staIni, b: O.staFin }];
}
const etapaDe = s => (etapas().find(e => s >= e.a - 1 && s <= e.b + 1) || etapas()[0]).n;
const aplica = (capa, a, b) => etapas().some(e => CAPA[capa].et.includes(e.n) && Math.min(b, e.b) > Math.max(a, e.a));

let T = [];   // tramos vigentes
async function leer() { T = (await R().kAll('estado')).filter(([k, v]) => String(k).startsWith('tramo-') && v.tipo === 'tramo' && !v.borrado).map(([k, v]) => ({ id: k, ...v })).sort((a, b) => a.desde - b.desde); }
const nombreCapa = t => CAPA[t.capa]?.n || t.capa;
function cantidad(t) { const it = CAPA[t.capa]?.item; if (!it) return null; let v = V.computo?.auto(it, t.desde, t.hasta); return v > 0 ? Math.round(v * 10) / 10 : null; }
/* cantidades netas: si dos tramos de la misma capa se superponen, la parte repetida cuenta una sola vez (la del primero) */
function netas() {
  const out = {}, cub = {};
  for (const t of [...T].sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)) || (a.t || 0) - (b.t || 0))) {
    const C = cub[t.capa] ||= []; let segs = [[t.desde, t.hasta]];
    for (const [x, y] of C) segs = segs.flatMap(([a, b]) => b <= x || a >= y ? [[a, b]] : [[a, Math.min(b, x)], [Math.max(a, y), b]].filter(([p, q]) => q - p > .5));
    const it = CAPA[t.capa]?.item; let q = 0; for (const [a, b] of segs) q += V.computo?.auto(it, a, b) || 0;
    out[t.id] = { q: Math.round(q * 10) / 10, m: segs.reduce((z, [a, b]) => z + b - a, 0) }; C.push([t.desde, t.hasta]);
  }
  return out;
}

/* filas del gráfico, de arriba hacia abajo */
function filas() {
  return [{ capa: 'estab' }, { capa: 'subr' }, { capa: 'terr' }, { capa: 'asiento' }].map(f => ({ ...f, n: f.capa === 'terr' ? 'Terraplén' : CAPA[f.capa].n, c: CAPA[f.capa].c }));
}

/* ---------- gráfico de avance ---------- */
let VW = null; // ventana visible [a, b]
function pintar() {
  const O = V.O; if (!O) return;
  const sv = $('capSvg'), W = sv.clientWidth || 340, F = filas(), RH = 22, top = 18, izq = 0, H = top + F.length * RH + 34;
  if (!VW) { const s = V.ultimo?.s ?? O.staIni; VW = [Math.max(O.staIni, s - 1500), Math.min(O.staFin, s + 1500)]; }
  const [a, b] = VW, X = s => izq + (s - a) / (b - a) * (W - izq);
  let h = '';
  const E = etapas();
  F.forEach((f, i) => {
    const y = top + i * RH;
    h += `<rect x="0" y="${y + 3}" width="${W}" height="${RH - 6}" fill="#f1f3f5"/>`;
    for (const e of E) if (!CAPA[f.capa].et.includes(e.n)) { const x0 = Math.max(0, X(e.a)), x1 = Math.min(W, X(e.b)); if (x1 > x0) h += `<rect x="${x0}" y="${y + 3}" width="${x1 - x0}" height="${RH - 6}" fill="url(#rayado)"/>`; }
    for (const t of T.filter(t => t.capa === f.capa)) {
      const x0 = Math.max(0, X(t.desde)), x1 = Math.min(W, X(t.hasta)); if (x1 <= 0 || x0 >= W) continue;
      h += `<rect class="tr" data-id="${esc(t.id)}" x="${x0}" y="${y + 3}" width="${Math.max(2, x1 - x0)}" height="${RH - 6}" rx="2" fill="${f.c}"/>`;
    }
    h += `<text x="4" y="${y + RH / 2 + 4}" font-size="11" fill="#14191c" stroke="#fff" stroke-width="3" paint-order="stroke">${esc(f.n)}</text>`;
  });
  // alcantarillas transversales
  const ya = top + F.length * RH + 2;
  for (const e of O.elems.filter(e => e.k === 'alc' && e.tipo === 'Transversal' && e.prog >= a && e.prog <= b)) {
    const st = V.estado?.(V.eid(e)) || 'pend', c = V.ESTADO[st][1] || '#adb5bd';
    h += `<rect x="${X(e.prog) - 3}" y="${ya}" width="6" height="8" fill="${c}"/>`;
  }
  // límites de etapa, posición actual y escala
  for (const e of E.slice(1)) if (e.a > a && e.a < b) h += `<line x1="${X(e.a)}" x2="${X(e.a)}" y1="${top - 4}" y2="${ya + 8}" stroke="#495057" stroke-dasharray="3 3"/><text x="${X(e.a) + 3}" y="${top - 6}" font-size="10" fill="#495057">Etapa ${e.n}</text>`;
  const s = V.ultimo?.s; if (s != null && s > a && s < b) h += `<line x1="${X(s)}" x2="${X(s)}" y1="${top - 2}" y2="${ya + 8}" stroke="#960018" stroke-width="1.5"/>`;
  const paso = [100, 200, 500, 1000, 2000, 5000].find(p => (b - a) / p <= 6) || 5000;
  for (let x = Math.ceil(a / paso) * paso; x <= b; x += paso) h += `<line x1="${X(x)}" x2="${X(x)}" y1="${ya + 10}" y2="${ya + 14}" stroke="#868e96"/><text x="${X(x)}" y="${ya + 26}" font-size="10" text-anchor="middle" fill="#5a6670">${fp(x)}</text>`;
  sv.setAttribute('viewBox', `0 0 ${W} ${H}`); sv.setAttribute('height', H);
  sv.innerHTML = `<defs><pattern id="rayado" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#dee2e6" stroke-width="3"/></pattern></defs>${h}`;
  $('capRango').textContent = `${fp(a)} a ${fp(b)}`;
  resumen(); lista();
}
function resumen() {
  // metros terminados por capa sobre el largo donde aplica, como barras
  const E = etapas(), largo = c => E.filter(e => CAPA[c].et.includes(e.n)).reduce((s, e) => s + e.b - e.a, 0);
  const metros = c => union(T.filter(t => t.capa === c)).reduce((s, [x, y]) => s + y - x, 0);
  $('capRes').innerHTML = ['estab', 'subr', 'terr', 'asiento'].map(c => {
    const m = metros(c), L = largo(c), p = L ? Math.min(100, m / L * 100) : 0;
    return `<div class="cbar"><div class="cbn"><span><i style="background:${CAPA[c].c}"></i>${esc(c === 'terr' ? 'Terraplén' : CAPA[c].n)}</span><b>${fmt(p, 0)} %</b></div>
      <div class="avb"><i class="t" style="width:${p}%;background:${CAPA[c].c}"></i></div><span class="nota">${fmt(m / 1000, 2)} de ${fmt(L / 1000, 2)} km${CAPA[c].et.length < 2 ? ` · solo etapa ${CAPA[c].et[0]}` : ''}</span></div>`;
  }).join('');
}
function union(L) { const s = L.map(t => [t.desde, t.hasta]).sort((p, q) => p[0] - q[0]), o = []; for (const [x, y] of s) { if (o.length && x <= o[o.length - 1][1]) o[o.length - 1][1] = Math.max(o[o.length - 1][1], y); else o.push([x, y]); } return o; }
function lista() {
  const [a, b] = VW;
  const L = T.filter(t => t.hasta >= a && t.desde <= b).sort((p, q) => String(q.fecha).localeCompare(String(p.fecha)) || p.desde - q.desde);
  $('capLista').innerHTML = L.map(t => { const q = cantidad(t); return `<li class="click" data-id="${esc(t.id)}"><span class="d" style="border-left:4px solid ${CAPA[t.capa].c};padding-left:6px">${esc(R().fFecha(t.fecha))}</span><span class="t"><b>${esc(nombreCapa(t))}</b> ${esc(fp(t.desde))} a ${esc(fp(t.hasta))}<br><span class="nota">${fmt(t.hasta - t.desde)} m${q != null ? ` · ${fmt(q, 1)} ${esc(V.computo.item(CAPA[t.capa].item)?.un || '')}` : ''}${t.nota ? ' · ' + esc(t.nota) : ''}${t.fotos?.length ? ' · 📷 ' + t.fotos.length : ''}</span></span></li>`; }).join('')
    || '<li><span class="t nota">No hay tramos terminados en esta parte de la obra. Tocá "Registrar tramo terminado" cuando se termine una capa.</span></li>';
}

/* gestos: un dedo desplaza, dos dedos acercan/alejan; toque corto = ir a esa progresiva o abrir el tramo */
function gestos() {
  const sv = $('capSvg'), P = new Map(); let g = null;
  const sDeX = x => { const r = sv.getBoundingClientRect(); return VW[0] + (x - r.left) / r.width * (VW[1] - VW[0]); };
  const lim = (a, b) => { const O = V.O, w = Math.max(100, Math.min(O.staFin - O.staIni, b - a)); a = Math.max(O.staIni, Math.min(O.staFin - w, a)); return [a, a + w]; };
  sv.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
  sv.addEventListener('pointerdown', e => { sv.setPointerCapture(e.pointerId); P.set(e.pointerId, e.clientX); g = { v: [...VW], p: new Map(P), t: Date.now(), x: e.clientX, mov: false, tgt: e.target }; });
  sv.addEventListener('pointermove', e => {
    if (!P.has(e.pointerId) || !g) return; P.set(e.pointerId, e.clientX);
    const r = sv.getBoundingClientRect(), k = (g.v[1] - g.v[0]) / r.width;
    if (P.size === 1 && g.p.size === 1) { const dx = e.clientX - g.x; if (Math.abs(dx) > 4) g.mov = true; VW = lim(g.v[0] - dx * k, g.v[1] - dx * k); }
    else if (P.size === 2 && g.p.size === 2) {
      const [x0, x1] = [...g.p.values()], [y0, y1] = [...P.values()], d0 = Math.abs(x1 - x0) || 1, d1 = Math.abs(y1 - y0) || 1;
      const c0 = g.v[0] + ((x0 + x1) / 2 - r.left) * k, w = (g.v[1] - g.v[0]) * d0 / d1, f = ((y0 + y1) / 2 - r.left) / r.width; g.mov = true;
      VW = lim(c0 - f * w, c0 - f * w + w);
    }
    pintar();
  });
  const fin = e => {
    if (!P.has(e.pointerId)) return; P.delete(e.pointerId);
    if (g && !g.mov && P.size === 0 && Date.now() - g.t < 400) {
      const id = g.tgt?.dataset?.id; if (id) abrir(id); else { const s = sDeX(e.clientX); V.irA(Math.round(s / 25) * 25, 0, 'estación'); pintar(); }
    }
    if (P.size === 0) g = null; else g = { v: [...VW], p: new Map(P), t: 0, x: [...P.values()][0], mov: true };
  };
  sv.addEventListener('pointerup', fin); sv.addEventListener('pointercancel', fin);
}

/* ---------- registrar / editar tramo ---------- */
let edit = null, fotos = [];
function opcionesCapa(sel, nro) {
  const o = [];
  for (const c of CAPAS) {
    o.push([c.k + '|', c.n]);
  }
  const v = sel ? `${sel}|` : '';
  $('trCapa').innerHTML = o.map(([k, n]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${esc(n)}</option>`).join('');
}
function abrir(id) {
  edit = id ? T.find(t => t.id === id) : null; const t = edit || {};
  const s = V.ultimo?.s;
  $('trTitulo').textContent = edit ? nombreCapa(edit) : 'Tramo terminado';
  opcionesCapa(t.capa || (s != null && etapaDe(s) === 2 ? 'asiento' : 'terr'), t.nro || '1');
  $('trDesde').value = t.desde != null ? fp(t.desde) : s != null ? fp(Math.round(s / 25) * 25) : '';
  $('trHasta').value = t.hasta != null ? fp(t.hasta) : '';
  $('trFechaT').value = t.fecha || R().hoy(); $('trNota').value = t.nota || '';
  fotos = [...(t.fotos || [])]; R().pintarFotos($('trFotos'), fotos, quitarFoto);
  $('trBorrar').hidden = !edit; calc(); $('mTramo').hidden = false;
}
function quitarFoto(id) { fotos = fotos.filter(x => x !== id); R().pintarFotos($('trFotos'), fotos, quitarFoto); }
function parseProg(t) { t = String(t ?? '').trim().replace(',', '.'); if (!t) return null; let m = t.match(/^(\d+)\s*\+\s*(\d+(?:\.\d+)?)$/); if (m) return +m[1] * 1000 + +m[2]; m = t.match(/^(\d{1,2})\.(\d{3})$/); if (m) return +m[1] * 1000 + +m[2]; return isNaN(+t) ? null : +t; }
function leerForm() { const [capa, nro] = $('trCapa').value.split('|'); let a = parseProg($('trDesde').value), b = parseProg($('trHasta').value); if (a != null && b != null && a > b) [a, b] = [b, a]; return { capa, nro: capa === 'terr' ? nro : '', desde: a, hasta: b }; }
function notaFecha() { const B = V.O?.computo?.base, f = $('trFechaT').value; $('trFechaNota').textContent = !B ? '' : f && f <= B.fecha ? `Terminado hasta el ${R().fFecha(B.fecha)}: ya está incluido en el avance a esa fecha; se dibuja pero no se vuelve a sumar.` : `Si este tramo se terminó antes del ${R().fFecha(B.fecha)}, poné esa fecha para que no se sume dos veces.`; }
function calc() { notaFecha();
  const f = leerForm(), it = V.computo?.item(CAPA[f.capa]?.item);
  if (f.desde == null || f.hasta == null) { $('trCalc').textContent = 'Indicá desde y hasta (podés usar tu posición con "aquí").'; return; }
  const q = cantidad(f), m = f.hasta - f.desde;
  $('trCalc').innerHTML = !aplica(f.capa, f.desde, f.hasta) ? `⚠ ${esc(CAPA[f.capa].n)} no corresponde a la etapa de ese tramo.`
    : `${fmt(m)} m${q != null ? ` · <b>${fmt(q, 1)} ${esc(it?.un || '')}</b> según el cómputo (ítem ${it?.n})` : ''}`;
}
async function guardar() {
  const f = leerForm(); if (f.desde == null || f.hasta == null || f.hasta - f.desde < 1) { R().avisar('Revisá desde y hasta'); return; }
  if (!(await R().pedirNombre())) return;
  const id = edit?.id || 'tramo-' + R().nuevoId('t'), q = cantidad(f), it = V.computo?.item(CAPA[f.capa]?.item);
  await R().marcarElem(id, 'term', $('trFechaT').value || R().hoy(), $('trNota').value.trim(), { tipo: 'tramo', ...f, capaNom: CAPA[f.capa].n, prog: f.desde, cant: q, un: it?.un || '', item: CAPA[f.capa].item, fotos, borrado: false });
  $('mTramo').hidden = true; await refrescar(); R().avisar('Tramo guardado'); R().sincronizar();
}
async function borrar() {
  if (!edit) return; if (!(await R().pedirNombre())) return;
  await R().marcarElem(edit.id, 'pend', edit.fecha, edit.nota, { tipo: 'tramo', borrado: true });
  $('mTramo').hidden = true; await refrescar(); R().avisar('Tramo anulado'); R().sincronizar();
}
function aqui(campo) { const s = V.ultimo?.s; if (s == null) return; $(campo).value = fp(Math.round(s)); calc(); }

/* ---------- en el mapa: el eje se pinta con la capa más alta terminada ---------- */
let capaMapa = null;
function dibujarMapa() {
  const map = V.map; if (!map || !V.O) return;
  if (!map.getPane('capas')) { map.createPane('capas'); map.getPane('capas').style.zIndex = 390; }
  if (!capaMapa) capaMapa = L.layerGroup().addTo(map); capaMapa.clearLayers();
  const orden = { asiento: 1, terr: 2, subr: 3, estab: 4 }, paso = 10, O = V.O;
  const top = s => { let best = null; for (const t of T) if (s >= t.desde && s < t.hasta) { const r = orden[t.capa]; if (!best || r > best.r) best = { r, t }; } return best; };
  let cur = null, pts = [];
  const cerrar = () => { if (cur && pts.length > 1) capaMapa.addLayer(L.polyline(pts, { pane: 'capas', color: CAPA[cur.capa].c, weight: 14, opacity: .55, lineCap: 'butt', interactive: false })); };
  const a0 = Math.max(O.staIni, Math.min(...T.map(t => t.desde))), b0 = Math.min(O.staFin, Math.max(...T.map(t => t.hasta)));
  for (let s = a0; s <= b0 + paso; s += paso) {
    const x = top(Math.min(s, b0 - .01)), k = x ? x.t.capa + '|' + '' : null;
    if (k !== (cur ? cur.capa + '|' + '' : null)) { if (cur) pts.push(V.toLL(...V.puntoEje(Math.min(s, b0), 0))); cerrar(); cur = x?.t || null; pts = []; }
    if (cur) pts.push(V.toLL(...V.puntoEje(Math.min(s, b0), 0)));
  }
  cerrar();
}

/* ---------- certificado por período ---------- */
async function certificado() {
  const d = $('ceDesde').value, h = $('ceHasta').value; if (!d || !h) return;
  const P = (await V.dbGet('kv', 'precios|' + V.O.nombre))?.precios;
  const L = T.filter(t => t.fecha >= d && t.fecha <= h);
  const mapa = (V.computo.mapa?.() || []).filter(x => x.q && x.fecha >= d && x.fecha <= h);
  const filasC = [];
  for (const c of CAPAS) {
    const tr = L.filter(t => t.capa === c.k); if (!tr.length) continue;
    const it = V.computo.item(c.item); let tot = 0;
    const N = netas(); for (const t of tr.sort((p, q) => p.desde - q.desde)) { const q = N[t.id]?.q || 0; if (!q) continue; tot += q; filasC.push([it.n, c.n, fp(t.desde), fp(t.hasta), Math.round(N[t.id].m), q, it.un, t.fecha]); }
    filasC.push([it.n, `Subtotal ítem ${it.n}`, '', '', '', tot, it.un, '', true]);
  }
  for (const n of [...new Set(mapa.map(x => x.n))].sort((p, q) => p - q)) { // alcantarillas, excavación, alas, gaviones y colchonetas: lo marcado en el mapa
    const it = V.computo.item(n); if (!it) continue; let tot = 0;
    for (const x of mapa.filter(x => x.n === n).sort((p, q) => p.prog - q.prog)) { tot += x.q; filasC.push([n, x.desc + (x.q < 0 ? ' (corrección)' : ''), fp(x.prog), '', '', x.q, it.un, x.fecha]); }
    if (tot) filasC.push([n, `Subtotal ítem ${n}`, '', '', '', tot, it.un, '', true]);
  }
  let monto = 0;
  $('ceTabla').innerHTML = filasC.length ? `<table class="tabla"><tr><th>Ítem</th><th>Tramo</th><th>m</th><th>Cant.</th>${P ? '<th>$</th>' : ''}</tr>${filasC.map(f => {
    const $m = P?.[f[0]] ? f[5] * P[f[0]] : null; if (f[8] && $m) monto += $m;
    return `<tr class="${f[8] ? 'sub' : ''}"><td>${f[8] ? '' : f[0]}</td><td>${esc(f[1])}${f[2] ? `<br><span class="nota">${esc(f[2])}${f[3] ? ' a ' + esc(f[3]) : ''} · ${esc(R().fFecha(f[7]))}</span>` : ''}</td><td>${f[4] === '' ? '' : fmt(f[4])}</td><td>${fmt(f[5], 1)} ${esc(f[6])}</td>${P ? `<td>${$m != null && f[8] ? fmt($m / 1e6, 2) + ' M' : ''}</td>` : ''}</tr>`;
  }).join('')}</table>${P ? `<p><b>Total del período: $ ${fmt(monto / 1e6, 2)} M</b></p>` : ''}` : '<p class="nota">No hay tramos ni elementos terminados en ese período.</p>';
  $('ceExportar').hidden = !filasC.length; certificado.filas = filasC; certificado.P = P;
}
async function exportar() {
  const F = certificado.filas || [], P = certificado.P, d = $('ceDesde').value, h = $('ceHasta').value;
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`, n = v => v === '' || v == null ? '' : String(Math.round(v * 100) / 100).replace('.', ',');
  const csv = '﻿' + [['Ítem', 'Descripción', 'Desde', 'Hasta', 'Metros', 'Cantidad', 'Unidad', 'Fecha terminado', ...(P ? ['Precio unit.', 'Monto'] : [])].map(q).join(';'),
    ...F.map(f => [f[0], f[1], f[2], f[3], n(f[4]), n(f[5]), f[6], f[7], ...(P ? [n(P[f[0]]), f[8] ? n(f[5] * (P[f[0]] || 0)) : ''] : [])].map(q).join(';'))].join('\r\n');
  const nombre = `certificado ${V.O.nombre.split('·')[0].trim()} ${d} a ${h}.csv`, file = new File([csv], nombre, { type: 'text/csv' });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: nombre }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function abrirCert() {
  const hoy = R().hoy(); if (!$('ceDesde').value) { $('ceDesde').value = hoy.slice(0, 8) + '01'; $('ceHasta').value = hoy; }
  $('mCert').hidden = false; certificado();
}

/* ---------- avance: cantidades certificables después del estado base ---------- */
async function cantidadesDesde(fechaBase) {
  await leer(); const out = [];
  const N = netas(); for (const t of T) if (!fechaBase || t.fecha > fechaBase) { const q = N[t.id]?.q; if (q) out.push([t.fecha, CAPA[t.capa].item, q]); }
  return out;
}

async function refrescar() { await leer(); if (!$('t-registro').hidden) pintar(); dibujarMapa(); }
async function registrar(f, fecha, nota) { // desde el parte diario, cuando se confirma la propuesta
  if (!CAPA[f.capa] || f.desde == null || f.hasta == null) return null;
  const id = 'tramo-' + R().nuevoId('t'), q = cantidad(f), it = V.computo?.item(CAPA[f.capa].item);
  await R().marcarElem(id, 'term', fecha, nota || '', { tipo: 'tramo', capa: f.capa, nro: '', desde: f.desde, hasta: f.hasta, capaNom: CAPA[f.capa].n, prog: f.desde, cant: q, un: it?.un || '', item: CAPA[f.capa].item, fotos: [], borrado: false });
  await refrescar(); return id;
}
V.tramos = { refrescar, cantidadesDesde, abrir, registrar, capas: CAPAS, etapaDe };
V.onCapas = async () => { await leer(); VW = null; pintar(); };
window.addEventListener('visor-listo', () => setTimeout(refrescar, 400));
const prevPull = V.onPull; V.onPull = () => { prevPull?.(); refrescar(); };
gestos();
$('capNuevo').addEventListener('click', () => abrir(null));
$('capCert').addEventListener('click', abrirCert);
$('capLista').addEventListener('click', e => { const li = e.target.closest('[data-id]'); if (li) abrir(li.dataset.id); });
$('capZoom').addEventListener('click', () => { const O = V.O; VW = [O.staIni, O.staFin]; pintar(); });
$('capAqui').addEventListener('click', () => { VW = null; pintar(); });
['trCapa', 'trDesde', 'trHasta', 'trFechaT'].forEach(i => $(i).addEventListener('input', calc));
$('trAquiD').addEventListener('click', () => aqui('trDesde'));
$('trAquiH').addEventListener('click', () => aqui('trHasta'));
$('trFotoIn').addEventListener('change', async e => { const ids = await R().guardarFotos(e.target.files); fotos.push(...ids); R().pintarFotos($('trFotos'), fotos, quitarFoto); e.target.value = ''; });
$('trGuardarT').addEventListener('click', guardar);
$('trCancelarT').addEventListener('click', () => $('mTramo').hidden = true);
$('trBorrar').addEventListener('click', borrar);
['ceDesde', 'ceHasta'].forEach(i => $(i).addEventListener('change', certificado));
$('ceExportar').addEventListener('click', exportar);
$('ceCerrar').addEventListener('click', () => $('mCert').hidden = true);
}
