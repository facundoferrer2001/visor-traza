/**
 * Visor de traza: sincronización con Google Drive y Sheets.
 * Se pega en un proyecto de Apps Script (script.new) y se implementa como aplicación web.
 * Guarda todo en tu Drive, en la carpeta "Visor de Traza / <obra>":
 *   - una planilla "Registro de obra" con pestañas Estados, Observaciones y Lluvias
 *   - una carpeta "Fotos" con las fotos
 *
 * Seguridad: cada pedido tiene que traer la clave del equipo. La clave se crea
 * ejecutando crearClave() desde el editor y queda guardada en las propiedades del
 * script (no en el código). Para cambiarla, volvé a ejecutar crearClave():
 * la anterior deja de funcionar y hay que pasarle la nueva al equipo.
 */
const RAIZ = 'Visor de Traza';
const HOJAS = {
  Estados: ['id', 'elemento', 'tipo', 'progresiva', 'estado', 'fecha', 'notas', 'fotos', 'actualizado', 'cargado por', 'datos app'],
  Observaciones: ['id', 'fecha', 'tipo', 'progresiva', 'lado', 'dist. eje (m)', 'descripción', 'latitud', 'longitud', 'precisión GPS (m)', 'fotos', 'creado', 'actualizado', 'cargado por', 'datos app'],
  Lluvias: ['fecha', 'mm', 'origen', 'actualizado', 'cargado por', 'datos app'],
  Partes: ['id', 'fecha', 'frente', 'condición', 'clima', 'lluvia (mm)', 'horas perdidas', 'personal (cant.)', 'horas hombre', 'equipos (cant.)', 'horas equipo', 'tareas', 'novedades', 'fotos', 'estado', 'cargado por', 'actualizado', 'datos app'],
  Partes_Tareas: ['parte', 'fecha', 'frente', 'tarea', 'prog. desde', 'prog. hasta', 'lado', 'cantidad', 'unidad', 'observación', 'ítem'],
  Partes_Personal: ['parte', 'fecha', 'frente', 'persona', 'función', 'empresa', 'horas'],
  Partes_Equipos: ['parte', 'fecha', 'frente', 'equipo', 'descripción', 'horas', 'estado'],
  Frentes: ['id', 'nombre', 'prog. desde', 'prog. hasta', 'responsable', 'activo', 'actualizado', 'cargado por', 'datos app'],
  Personal: ['id', 'nombre', 'función', 'empresa', 'activo', 'actualizado', 'cargado por', 'datos app'],
  Equipos: ['id', 'interno', 'descripción', 'propio / alquilado', 'activo', 'actualizado', 'cargado por', 'datos app'],
};

function doGet() {
  return json({ ok: true });
}

const limpiarClave = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
function claveOk(c) {
  const k = PropertiesService.getScriptProperties().getProperty('CLAVE');
  if (!k) return false; // sin clave configurada no atiende a nadie
  const a = limpiarClave(c), b = limpiarClave(k);
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
function nombreObraOk(n) { return typeof n === 'string' && n.length > 0 && n.length <= 80 && !/[\u0000-\u001f\/\\]/.test(n); }

function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json({ ok: false, error: 'pedido inválido' }); }
  if (!claveOk(req.clave)) { Utilities.sleep(1000); return json({ ok: false, error: 'clave' }); }
  if (req.tipo !== 'obras' && !nombreObraOk(req.obra || 'Obra')) return json({ ok: false, error: 'nombre de obra inválido' });
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    if (req.tipo === 'obras') return json({ ok: true, obras: listarObras() });
    const obra = carpetaObra(req.obra || 'Obra');
    if (req.tipo === 'obra-get') { const it = obra.getFilesByName('obra.json'); if (!it.hasNext()) return json({ ok: false, error: 'esa obra no tiene datos cargados' }); return json({ ok: true, obra: it.next().getBlob().getDataAsString('UTF-8') }); }
    if (req.tipo === 'obra-put') { const it = obra.getFilesByName('obra.json'); if (it.hasNext()) { const f = it.next(); f.makeCopy('obra ' + Utilities.formatDate(new Date(), 'America/Argentina/Buenos_Aires', 'yyyy-MM-dd HHmm') + '.json', subcarpeta(obra, 'Copias de obra.json')); f.setContent(req.contenido); } else obra.createFile('obra.json', req.contenido, 'application/json'); return json({ ok: true }); }
    if (req.tipo === 'foto-get') { const it = subcarpeta(obra, 'Fotos').getFilesByName(req.id + '.jpg'); if (!it.hasNext()) return json({ ok: false, error: 'foto no encontrada' }); return json({ ok: true, b64: Utilities.base64Encode(it.next().getBlob().getBytes()) }); }
    if (req.tipo === 'ping') return json({ ok: true, carpeta: obra.getUrl() });
    if (req.tipo === 'foto') return json(guardarFoto(obra, req));
    const ss = planilla(obra);
    if (req.tipo === 'pull') return json({ ok: true, estado: leerJson(ss, 'Estados'), obs: leerJson(ss, 'Observaciones'), lluvia: leerJson(ss, 'Lluvias'), cat: leerJson(ss, 'Frentes').concat(leerJson(ss, 'Personal'), leerJson(ss, 'Equipos')), parte: leerJson(ss, 'Partes'), ahora: Date.now() });
    if (req.tipo === 'estado') upsert(ss, 'Estados', req.id, filaEstado(req));
    else if (req.tipo === 'obs') upsert(ss, 'Observaciones', req.id, filaObs(req));
    else if (req.tipo === 'obs-borrar') borrar(ss, 'Observaciones', req.id);
    else if (req.tipo === 'lluvia') upsert(ss, 'Lluvias', req.id, [req.id, req.data.mm, 'pluviómetro', new Date(), req.data.autor || '', JSON.stringify(req.data.rec || {})]);
    else if (req.tipo === 'cat') guardarCat(ss, req);
    else if (req.tipo === 'parte') guardarParte(ss, req);
    else return json({ ok: false, error: 'tipo desconocido' });
    return json({ ok: true, planilla: ss.getUrl() });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function subcarpeta(padre, nombre) {
  const it = padre ? padre.getFoldersByName(nombre) : DriveApp.getFoldersByName(nombre);
  if (it.hasNext()) return it.next();
  return padre ? padre.createFolder(nombre) : DriveApp.createFolder(nombre);
}
function carpetaObra(nombre) { return subcarpeta(subcarpeta(null, RAIZ), nombre); }

function planilla(obra) {
  const it = obra.getFilesByName('Registro de obra');
  let ss;
  if (it.hasNext()) ss = SpreadsheetApp.open(it.next());
  else {
    ss = SpreadsheetApp.create('Registro de obra');
    DriveApp.getFileById(ss.getId()).moveTo(obra);
  }
  Object.keys(HOJAS).forEach(n => {
    let sh = ss.getSheetByName(n);
    if (!sh) { sh = ss.insertSheet(n); sh.appendRow(HOJAS[n]); sh.setFrozenRows(1); }
    sh.getRange(1, 1, 1, HOJAS[n].length).setValues([HOJAS[n]]).setFontWeight('bold');
    if (HOJAS[n][HOJAS[n].length - 1] === 'datos app') sh.hideColumns(HOJAS[n].length);
  });
  const h1 = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1');
  if (h1 && ss.getSheets().length > 1) ss.deleteSheet(h1);
  return ss;
}

function upsert(ss, hoja, id, fila) {
  const sh = ss.getSheetByName(hoja);
  const n = sh.getLastRow();
  if (n > 1) {
    const ids = sh.getRange(2, 1, n - 1, 1).getValues().map(r => String(r[0]));
    const i = ids.indexOf(String(id));
    if (i >= 0) { sh.getRange(i + 2, 1, 1, fila.length).setValues([fila]); return; }
  }
  sh.appendRow(fila);
}
function borrar(ss, hoja, id) {
  const sh = ss.getSheetByName(hoja); const n = sh.getLastRow(); if (n < 2) return;
  const ids = sh.getRange(2, 1, n - 1, 1).getValues().map(r => String(r[0]));
  const i = ids.indexOf(String(id)); if (i >= 0) sh.deleteRow(i + 2);
}

function guardarCat(ss, req) {
  const r = req.data.rec || {}, a = req.data.autor || '', j = JSON.stringify(r), act = r.activo === false ? 'no' : 'sí';
  if (r.clase === 'frente') upsert(ss, 'Frentes', req.id, [req.id, r.nombre || '', progresiva(r.desde), progresiva(r.hasta), r.resp || '', act, new Date(), a, j]);
  else if (r.clase === 'pers') upsert(ss, 'Personal', req.id, [req.id, r.nombre || '', r.funcion || '', r.empresa || '', act, new Date(), a, j]);
  else if (r.clase === 'eq') upsert(ss, 'Equipos', req.id, [req.id, r.interno || '', r.desc || '', r.prop || '', act, new Date(), a, j]);
}
function guardarParte(ss, req) {
  const p = req.data.rec || {}, a = req.data.autor || '', fr = p.frenteNombre || '';
  const pers = p.personal || [], eqs = p.equipos || [], tar = p.tareas || [];
  const hh = pers.reduce((s, x) => s + (+x.horas || 0), 0), he = eqs.reduce((s, x) => s + (+x.horas || 0), 0);
  upsert(ss, 'Partes', req.id, [req.id, p.fecha, fr, p.cond || '', p.climaTxt || '', p.lluvia ?? '', p.hPerdidas || '', pers.length, hh, eqs.length, he,
    tar.map(t => `${t.desc} ${progresiva(t.desde)}${t.hasta != null ? ' a ' + progresiva(t.hasta) : ''} ${t.cant ?? ''} ${t.unidad || ''}`.trim()).join('\n'),
    p.novedades || '', (req.data.fotosUrl || []).join('\n'), p.cerrado ? 'cerrado' : 'borrador', a, new Date(), JSON.stringify(p)]);
  reemplazar(ss, 'Partes_Tareas', req.id, tar.map(t => [req.id, p.fecha, fr, t.desc || '', progresiva(t.desde), progresiva(t.hasta), t.lado || '', t.cant ?? '', t.unidad || '', t.obs || '', t.item || '']));
  reemplazar(ss, 'Partes_Personal', req.id, pers.map(x => [req.id, p.fecha, fr, x.nombre || '', x.funcion || '', x.empresa || '', x.horas ?? '']));
  reemplazar(ss, 'Partes_Equipos', req.id, eqs.map(x => [req.id, p.fecha, fr, x.interno || '', x.desc || '', x.horas ?? '', x.estado || '']));
}
function reemplazar(ss, hoja, id, filas) {
  const sh = ss.getSheetByName(hoja); const n = sh.getLastRow();
  if (n > 1) { const ids = sh.getRange(2, 1, n - 1, 1).getValues(); for (let i = ids.length - 1; i >= 0; i--) if (String(ids[i][0]) === String(id)) sh.deleteRow(i + 2); }
  if (filas.length) sh.getRange(sh.getLastRow() + 1, 1, filas.length, filas[0].length).setValues(filas);
}

function listarObras() {
  const out = []; const it = subcarpeta(null, RAIZ).getFolders();
  while (it.hasNext()) { const f = it.next(); if (f.getFilesByName('obra.json').hasNext()) out.push(f.getName()); }
  return out.sort();
}
function leerJson(ss, hoja) {
  const sh = ss.getSheetByName(hoja); const n = sh.getLastRow(), c = HOJAS[hoja].length; if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, c).getValues().map(r => { try { return r[c - 1] ? [String(r[0]), JSON.parse(r[c - 1])] : null; } catch (e) { return null; } }).filter(Boolean);
}

function guardarFoto(obra, req) {
  const fotos = subcarpeta(obra, 'Fotos');
  const nombre = req.nombre || (req.id + '.jpg');
  const it = fotos.getFilesByName(nombre);
  const f = it.hasNext() ? it.next() : fotos.createFile(Utilities.newBlob(Utilities.base64Decode(req.b64), 'image/jpeg', nombre));
  return { ok: true, id: req.id, url: f.getUrl() };
}

const ESTADOS = { pend: 'Pendiente', ejec: 'En ejecución', term: 'Terminado' };
function progresiva(s) { if (s == null || s === '' || isNaN(s)) return ''; const km = Math.floor(s / 1000); const m = s - km * 1000; return km + '+' + ('000' + m.toFixed(1)).slice(-5); }
function filaEstado(r) {
  const d = r.data;
  return [r.id, d.titulo || r.id, d.tipo || '', progresiva(d.prog), ESTADOS[d.st] || d.st, d.fecha || '', d.nota || '', (d.fotosUrl || []).join('\n'), new Date(), d.autor || '', JSON.stringify(d.rec || {})];
}
function filaObs(r) {
  const d = r.data, p = d.pos || {};
  const lado = p.off == null ? '' : Math.abs(p.off) < 0.3 ? 'eje' : (p.off > 0 ? 'izq.' : 'der.');
  return [r.id, d.fecha, d.cat, progresiva(p.s), lado, p.off == null ? '' : Math.abs(p.off).toFixed(1), d.texto, p.lat || '', p.lon || '', p.acc ? Math.round(p.acc) : '', (d.fotosUrl || []).join('\n'), new Date(d.t), new Date(), d.autor || '', JSON.stringify(d.rec || {})];
}

/** Ejecutalo desde el editor para crear (o cambiar) la clave del equipo. La clave aparece en el registro de ejecución. */
function crearClave() {
  const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin letras que se confunden (I, O, 0, 1)
  const b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid() + Date.now());
  let c = ''; for (let i = 0; i < 16; i++) c += L[(b[i] + 256) % 32];
  c = c.match(/.{4}/g).join('-');
  PropertiesService.getScriptProperties().setProperty('CLAVE', c);
  Logger.log('Clave del equipo: ' + c + '  (pasala a cada integrante; la anterior ya no sirve)');
}

/** Ejecutalo una vez desde el editor para darle permisos a Drive y Sheets. */
function autorizar() { DriveApp.getRootFolder().getName(); SpreadsheetApp.getActiveSpreadsheet(); Logger.log('Listo: permisos otorgados.'); }
