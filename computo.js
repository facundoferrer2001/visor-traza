/* Cómputo y avance: cantidades automáticas por progresiva y tablero de avance por ítem. */
{
const V = window.__visor;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v, d = 0) => v == null || isNaN(v) ? '—' : v.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
const pesos = v => '$ ' + fmt(v / 1e6, Math.abs(v) >= 1e9 ? 0 : 1) + ' M';
const corto = d => d.replace(/^PROVISIÓN Y COLOCACIÓN DE /i, '').replace(/^CONSTRUCCIÓN DE /i, '').replace(/^EJECUCIÓN DE /i, '').replace(/ INC GEOTEXTIL/i, '').toLowerCase().replace(/^./, c => c.toUpperCase());
let PRECIOS = null;

const C = () => V.O?.computo;
const item = n => C()?.items.find(i => i.n === +n);
V.computo = { item, items: () => C()?.items || [], corto, auto: cantidadAuto };

/* cantidad automática entre dos progresivas */
function cantidadAuto(n, desde, hasta) {
  const it = item(n); if (!it || desde == null || hasta == null) return null;
  const a = Math.min(desde, hasta), b = Math.max(desde, hasta);
  if (it.modo === 'lineal') return it.tramos.reduce((s, t) => s + Math.max(0, Math.min(b, t.hasta) - Math.max(a, t.desde)) * t.porM, 0);
  if (it.modo === 'terraplen') { const f = x => { const c = it.curva; if (x <= c[0][0]) return c[0][1]; if (x >= c[c.length - 1][0]) return c[c.length - 1][1]; let i = 1; while (c[i][0] < x) i++; const [s0, v0] = c[i - 1], [s1, v1] = c[i]; return v0 + (v1 - v0) * (x - s0) / (s1 - s0); }; return (f(b) - f(a)) * (it.coef || 1); }
  return null;
}

/* ítems que salen SOLO de lo marcado en el mapa (sin avance al 11/11): excavación, alcantarillas, H°A° de alas y cabezales, gaviones, colchonetas */
const MAPA = new Set([2, 3, 4, 5, 6, 16, 17]);
const FR = { pend: 0, ejec: .5, term: 1 }, FRX = { pend: 0, ejec: 1, term: 1 }; // en ejecución = mitad; la excavación ya está hecha al empezar
const HA = { 'T|1.5|1|1': 4.34, 'T|1.5|1|2': 5.32, 'T|1.5|0.8|1': 3.25, 'T|1.5|0.8|2': 3.99, 'L|0.8|-|1': 1.92, 'L|0.8|-|3': 3.1, 'L|1.5|1|2': 5.32 }; // m3 de H°A° por tipo (cómputo)
function qAlc(e) { // cantidades de proyecto de una alcantarilla: ítem, metros, excavación, H°A°
  if (e.k !== 'alc' || e.estado === 'Existente') return null;
  const t = C()?.alc?.[e.n]; if (t) return t;
  const H = e.H || 1, it = /caño/i.test(e.sec || '') ? 6 : H < 1 ? 4 : 3;
  return { it, m: (e.lon || 0) * (e.cant || 1), exc: Math.round((e.lon || 0) * (e.L || 0) * H * (e.cant || 1) * 100) / 100, ha: HA[[e.tipo?.[0], e.L, e.H ?? '-', e.cant].join('|')] || 0 };
}
function pasos(r) { // historial de estados → [[fecha, st]] en orden
  if (!r) return [];
  const h = (r.hist || []).slice().sort((a, b) => (a.t || 0) - (b.t || 0)).map(x => [x.fecha, x.st]);
  if (!h.length || h[h.length - 1][1] !== r.st) h.push([r.fecha, r.st]);
  return h;
}
function deltas(r, fr, q, n, desc, prog, out) { // cada cambio de estado suma (o resta) su parte en la fecha marcada
  let prev = 0; for (const [f, st] of pasos(r)) { const v = fr[st] ?? 0; if (v !== prev) { out.push({ fecha: f || '', n, q: q * (v - prev), desc, prog }); prev = v; } }
}
function delMapa(est = V.reg.EST) {
  const out = [], visto = new Set();
  for (const e of V.O.elems) {
    const q = qAlc(e);
    if (q) {
      const id = 'alc-' + e.n, nom = 'Alcantarilla N° ' + e.n;
      if (q.exc) deltas(est[id], FRX, q.exc, 2, nom + ' · excavación', e.prog, out);
      if (q.m) deltas(est[id], FR, q.m, q.it, nom, e.prog, out);
      if (q.ha) deltas(est['alas-' + id], FR, q.ha, 5, nom + ' · alas y cabezales', e.prog, out);
    }
    for (const [id, o, nom] of [[e.k === 'sal' ? 'sal-' + e.prog : null, e, 'Salto'], [e.prot ? 'pro-' + e.prot.prog : null, e.prot, 'Protección alcantarilla']]) {
      if (!id || !o || visto.has(id)) continue; visto.add(id); // una protección compartida por dos alcantarillas en la misma progresiva cuenta una vez
      if (o.gav?.vol) deltas(est[id], FR, o.gav.vol, 16, nom + ' · gaviones', e.prog, out);
      if (o.col?.sup) deltas(est[id], FR, o.col.sup, 17, nom + ' · colchonetas', e.prog, out);
    }
  }
  return out;
}
V.computo.mapa = delMapa; V.computo.esMapa = n => MAPA.has(+n);

/* avance ejecutado por ítem */
async function calcular() {
  const R = V.reg; const partes = (await R.kAll('parte')).map(x => x[1]); const est = Object.fromEntries(await R.kAll('estado'));
  const ej = {}, eventos = [], B = C().base, desdeB = f => !B || String(f || '') > B.fecha;
  if (B) for (const [n, q] of Object.entries(B.cant)) if (q && !MAPA.has(+n)) { ej[n] = q; eventos.push([B.fecha, +n, q]); }
  for (const p of partes) for (const t of p.tareas || []) if (t.item && !MAPA.has(+t.item) && t.cant != null && desdeB(p.fecha)) { ej[t.item] = (ej[t.item] || 0) + t.cant; eventos.push([p.fecha, t.item, t.cant]); }
  for (const [f, n, q] of (await V.tramos?.cantidadesDesde(B?.fecha)) || []) { ej[n] = (ej[n] || 0) + q; eventos.push([f, n, q]); }
  for (const d of delMapa(est)) { ej[d.n] = (ej[d.n] || 0) + d.q; eventos.push([d.fecha, d.n, d.q]); }
  const nuevo = {}; for (const [f, n, q] of eventos) if (!B || f !== B.fecha || !B.cant[n] || MAPA.has(+n)) nuevo[n] = (nuevo[n] || 0) + q;
  return { ej, nuevo, eventos: eventos.sort((a, b) => String(a[0]).localeCompare(String(b[0]))) };
}
async function abrir() {
  if (!C()) { V.reg.avisar('Esta obra no tiene cómputo cargado'); return; }
  PRECIOS = (await V.dbGet('kv', 'precios|' + V.O.nombre)) || (C().precios ? { precios: C().precios } : null);
  const { ej, nuevo, eventos } = await calcular(); const P = PRECIOS?.precios;
  const filas = C().items.map(it => { const e = ej[it.n] || 0, base = it.proy || it.contr, pct = base ? e / base : 0; return { it, e, pct, nv: nuevo[it.n] || 0, monto: P?.[it.n] ? Math.min(e, base) * P[it.n] : null, montoP: P?.[it.n] ? base * P[it.n] : null }; }); // el total no suma más que lo proyectado de cada ítem
  let cab = '';
  if (P) {
    const tot = filas.reduce((s, f) => s + (f.monto || 0), 0), totP = filas.reduce((s, f) => s + (f.montoP || 0), 0);
    cab = `<div class="kpi"><div><span class="nota">Avance de la obra</span><b>${fmt(tot / totP * 100, 1)} %</b></div><div><span class="nota">Ejecutado</span><b>${pesos(tot)}</b></div><div><span class="nota">Proyección total</span><b>${pesos(totP)}</b></div></div>`;
    cab += curva(eventos, P, totP, PRECIOS.plan);
  } else cab = '<p class="nota">Los montos y el avance total en pesos se ven solo en el teléfono que tenga cargados los precios.</p>';
  if (C().base) cab += `<p class="nota">Incluye lo ejecutado hasta el ${esc(V.reg.fFecha(C().base.fecha))} (${esc(C().base.fuente)}). Los tramos cargados se suman desde el día siguiente. Alcantarillas, excavación, alas y cabezales, gaviones y colchonetas salen solo de lo marcado en el mapa (en ejecución = mitad, terminada = completa).</p>`;
  $('avCab').innerHTML = cab;
  $('avItems').innerHTML = filas.map(f => `<div class="avi"><div class="avn"><span><b>${f.it.n}.</b> ${esc(corto(f.it.desc))}</span><b>${fmt(f.pct * 100, 1)} %</b></div>
    <div class="avb"><i class="t" style="width:${Math.min(100, f.pct * 100)}%"></i></div>
    <div class="nota">${fmt(f.e, f.it.un === 'Ha' ? 2 : 1)} de ${fmt(f.it.proy || f.it.contr, 1)} ${esc(f.it.un)} (contractual ${fmt(f.it.contr, 1)})${C().base && f.nv && !MAPA.has(f.it.n) ? ` · al ${esc(V.reg.fFecha(C().base.fecha))}: ${fmt(f.e - f.nv, 1)} + cargado después: ${fmt(f.nv, 1)}` : ''}${f.pct > 1.005 ? ' · <b class="rojo">⚠ supera lo proyectado: ' + (MAPA.has(f.it.n) ? 'revisá lo marcado en el mapa' : 'revisá los tramos cargados después del ' + esc(V.reg.fFecha(C().base?.fecha || ''))) + '</b>' : ''}${f.monto != null ? ' · ' + pesos(f.monto) : ''}${MAPA.has(f.it.n) ? ' · según lo marcado en el mapa' : f.it.modo === 'manual' ? '' : ' · se mide con los tramos terminados'}</div></div>`).join('');
  $('mAvance').hidden = false;
}
function curva(eventos, P, totP, plan) {
  const pts = [], cum = {}; let acc = 0;
  for (const [f, n, q] of eventos) { const it = item(n), tope = it ? (it.proy || it.contr) : Infinity, antes = Math.min(cum[n] || 0, tope); cum[n] = (cum[n] || 0) + q; acc += (P[n] || 0) * (Math.min(cum[n], tope) - antes); if (pts.length && pts[pts.length - 1][0] === f) pts[pts.length - 1][1] = acc; else pts.push([f, acc]); }
  const pl = plan?.length ? plan.map(([f, v]) => [f, v / plan[plan.length - 1][1]]) : [];
  const ej = pts.map(([f, v]) => [f, v / totP]);
  if (ej.length < 2 && !pl.length) return '<p class="nota">La curva de avance aparece cuando haya registros de al menos dos días.</p>';
  const hoy = V.reg.hoy(), todas = [...pl, ...ej].map(p => p[0]).concat(hoy).sort();
  const W = 320, H = 130, t0 = new Date(todas[0]).getTime(), t1 = Math.max(t0 + 864e5, new Date(todas[todas.length - 1]).getTime());
  const X = f => 30 + (new Date(f).getTime() - t0) / (t1 - t0) * (W - 40), Y = v => H - 18 - Math.min(1, v) * (H - 30);
  const linea = a => a.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join(' ');
  const u = ej[ej.length - 1];
  return `<h4>Avance acumulado en el tiempo</h4><svg viewBox="0 0 ${W} ${H}" class="curva" role="img" aria-label="Curva de avance"><line x1="30" y1="${H - 18}" x2="${W - 10}" y2="${H - 18}" stroke="#ccd"/><line x1="30" y1="${Y(1)}" x2="${W - 10}" y2="${Y(1)}" stroke="#eef"/>
    <text x="26" y="${Y(1) + 3}" font-size="9" fill="#5a6670" text-anchor="end">100</text><text x="26" y="${Y(0.5) + 3}" font-size="9" fill="#5a6670" text-anchor="end">50</text>
    ${pl.length ? `<path d="${linea(pl)}" fill="none" stroke="#868e96" stroke-width="1.5" stroke-dasharray="4 3"/>` : ''}
    ${ej.length > 1 ? `<path d="${linea(ej)}" fill="none" stroke="#2b8a3e" stroke-width="2.5"/>` : ''}
    ${u ? `<circle cx="${X(u[0])}" cy="${Y(u[1])}" r="3.5" fill="#2b8a3e"/><text x="${X(u[0]) - 6}" y="${Y(u[1]) - 6}" font-size="11" font-weight="600" text-anchor="end" fill="#14191c">${fmt(u[1] * 100, 1)} %</text>` : ''}
    <text x="30" y="${H - 4}" font-size="10" fill="#5a6670">${esc(V.reg.fFecha(todas[0]))}</text><text x="${W - 10}" y="${H - 4}" font-size="10" fill="#5a6670" text-anchor="end">${esc(V.reg.fFecha(todas[todas.length - 1]))}</text></svg>
    ${pl.length ? '<p class="nota"><span style="color:#2b8a3e">━</span> ejecutado · <span style="color:#868e96">┅</span> plan de trabajos</p>' : ''}`;
}
async function cargarPrecios(ev) {
  const f = ev.target.files[0]; if (!f) return;
  try { const d = JSON.parse(await f.text()); if (d.tipo !== 'precios-visor-traza') throw new Error('no es un archivo de precios'); await V.dbPut('kv', 'precios|' + V.O.nombre, d); V.reg.avisar('Precios cargados en este teléfono'); }
  catch (e) { V.reg.avisar('No se pudo: ' + e.message); }
  ev.target.value = '';
}

$('btnAvance').addEventListener('click', abrir);
$('btnAvance2').addEventListener('click', abrir);
$('cjAvance').addEventListener('click', () => { V.cerrarCajon(); abrir(); });
$('avCerrar').addEventListener('click', () => $('mAvance').hidden = true);
$('filePrecios').addEventListener('change', cargarPrecios);
}
