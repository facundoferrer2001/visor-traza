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

/* avance ejecutado por ítem */
async function calcular() {
  const R = V.reg; const partes = (await R.kAll('parte')).map(x => x[1]); const est = Object.fromEntries(await R.kAll('estado'));
  const ej = {}, eventos = [];
  for (const p of partes) for (const t of p.tareas || []) if (t.item && t.cant != null) { ej[t.item] = (ej[t.item] || 0) + t.cant; eventos.push([p.fecha, t.item, t.cant]); }
  for (const it of C().items.filter(i => i.modo === 'elementos')) {
    for (const e of V.O.elems) {
      if (e.k === 'sal' && est['sal-' + e.prog]?.st === 'term') { const v = e[it.campo]?.[it.campo === 'gav' ? 'vol' : 'sup'] || 0; ej[it.n] = (ej[it.n] || 0) + v; eventos.push([est['sal-' + e.prog].fecha, it.n, v]); }
      if (e.prot && est['pro-' + e.prot.prog]?.st === 'term') { const v = e.prot[it.campo]?.[it.campo === 'gav' ? 'vol' : 'sup'] || 0; ej[it.n] = (ej[it.n] || 0) + v; eventos.push([est['pro-' + e.prot.prog].fecha, it.n, v]); }
    }
  }
  return { ej, eventos: eventos.sort((a, b) => String(a[0]).localeCompare(String(b[0]))) };
}
async function abrir() {
  if (!C()) { V.reg.avisar('Esta obra no tiene cómputo cargado'); return; }
  PRECIOS = (await V.dbGet('kv', 'precios|' + V.O.nombre)) || (C().precios ? { precios: C().precios } : null);
  const { ej, eventos } = await calcular(); const P = PRECIOS?.precios;
  const filas = C().items.map(it => { const e = ej[it.n] || 0, base = it.proy || it.contr, pct = base ? e / base : 0; return { it, e, pct, monto: P?.[it.n] ? e * P[it.n] : null, montoP: P?.[it.n] ? base * P[it.n] : null }; });
  let cab = '';
  if (P) {
    const tot = filas.reduce((s, f) => s + (f.monto || 0), 0), totP = filas.reduce((s, f) => s + (f.montoP || 0), 0);
    cab = `<div class="kpi"><div><span class="nota">Avance de la obra</span><b>${fmt(tot / totP * 100, 1)} %</b></div><div><span class="nota">Ejecutado</span><b>${pesos(tot)}</b></div><div><span class="nota">Proyección total</span><b>${pesos(totP)}</b></div></div>`;
    cab += curva(eventos, P, totP);
  } else cab = '<p class="nota">Los montos y el avance total en pesos se ven solo en el teléfono que tenga cargados los precios.</p>';
  $('avCab').innerHTML = cab;
  $('avItems').innerHTML = filas.map(f => `<div class="avi"><div class="avn"><span><b>${f.it.n}.</b> ${esc(corto(f.it.desc))}</span><b>${fmt(f.pct * 100, 1)} %</b></div>
    <div class="avb"><i class="t" style="width:${Math.min(100, f.pct * 100)}%"></i></div>
    <div class="nota">${fmt(f.e, f.it.un === 'Ha' ? 2 : 1)} de ${fmt(f.it.proy || f.it.contr, 1)} ${esc(f.it.un)} (contractual ${fmt(f.it.contr, 1)})${f.monto != null ? ' · ' + pesos(f.monto) : ''}${f.it.modo === 'elementos' ? ' · según saltos y protecciones terminados' : f.it.modo === 'manual' ? '' : ' · se carga en los partes'}</div></div>`).join('');
  $('mAvance').hidden = false;
}
function curva(eventos, P, totP) {
  if (new Set(eventos.map(e => e[0])).size < 2) return '<p class="nota">La curva de avance aparece cuando haya registros de al menos dos días.</p>';
  const pts = []; let acc = 0;
  for (const [f, n, q] of eventos) { acc += (P[n] || 0) * q; if (pts.length && pts[pts.length - 1][0] === f) pts[pts.length - 1][1] = acc; else pts.push([f, acc]); }
  const W = 320, H = 120, t0 = new Date(pts[0][0]).getTime(), t1 = Math.max(t0 + 864e5, new Date(pts[pts.length - 1][0]).getTime());
  const ymax = Math.max(...pts.map(p => p[1])) || 1;
  const X = f => 30 + (new Date(f).getTime() - t0) / (t1 - t0) * (W - 40), Y = v => H - 18 - v / ymax * (H - 30);
  const d = pts.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join(' ');
  return `<h4>Avance acumulado en el tiempo</h4><svg viewBox="0 0 ${W} ${H}" class="curva" role="img" aria-label="Curva de avance"><line x1="30" y1="${H - 18}" x2="${W - 10}" y2="${H - 18}" stroke="#ccd"/><path d="${d}" fill="none" stroke="#2b8a3e" stroke-width="2.5"/>
    <text x="30" y="${H - 4}" font-size="10" fill="#5a6670">${esc(V.reg.fFecha(pts[0][0]))}</text><text x="${W - 10}" y="${H - 4}" font-size="10" fill="#5a6670" text-anchor="end">${esc(V.reg.fFecha(pts[pts.length - 1][0]))}</text>
    <text x="${X(pts[pts.length - 1][0]) - 4}" y="${Y(ymax) - 4}" font-size="11" font-weight="600" text-anchor="end" fill="#14191c">${fmt(ymax / totP * 100, 1)} %</text></svg>`;
}
async function cargarPrecios(ev) {
  const f = ev.target.files[0]; if (!f) return;
  try { const d = JSON.parse(await f.text()); if (d.tipo !== 'precios-visor-traza') throw new Error('no es un archivo de precios'); await V.dbPut('kv', 'precios|' + V.O.nombre, d); V.reg.avisar('Precios cargados en este teléfono'); }
  catch (e) { V.reg.avisar('No se pudo: ' + e.message); }
  ev.target.value = '';
}

$('btnAvance').addEventListener('click', abrir);
$('btnAvance2').addEventListener('click', abrir);
$('avCerrar').addEventListener('click', () => $('mAvance').hidden = true);
$('filePrecios').addEventListener('change', cargarPrecios);
}
