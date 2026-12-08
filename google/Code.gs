/**
 * Visor de traza: sincronización con Google Drive y Sheets.
 * Se pega en un proyecto de Apps Script (script.new) y se implementa como aplicación web.
 * Guarda todo en tu Drive, en la carpeta "Visor de Traza / <obra>":
 *   - una planilla "Registro de obra" con pestañas Estados, Observaciones y Lluvias
 *   - una carpeta "Fotos" con las fotos
 */
const RAIZ = 'Visor de Traza';
const HOJAS = {
  Estados: ['id', 'elemento', 'tipo', 'progresiva', 'estado', 'fecha', 'notas', 'fotos', 'actualizado'],
  Observaciones: ['id', 'fecha', 'tipo', 'progresiva', 'lado', 'dist. eje (m)', 'descripción', 'latitud', 'longitud', 'precisión GPS (m)', 'fotos', 'creado', 'actualizado'],
  Lluvias: ['fecha', 'mm', 'origen', 'actualizado'],
};

function doGet() {
  return json({ ok: true, app: 'visor-traza', version: 1 });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const req = JSON.parse(e.postData.contents);
    const obra = carpetaObra(req.obra || 'Obra');
    if (req.tipo === 'ping') return json({ ok: true, carpeta: obra.getUrl() });
    if (req.tipo === 'foto') return json(guardarFoto(obra, req));
    const ss = planilla(obra);
    if (req.tipo === 'estado') upsert(ss, 'Estados', req.id, filaEstado(req));
    else if (req.tipo === 'obs') upsert(ss, 'Observaciones', req.id, filaObs(req));
    else if (req.tipo === 'obs-borrar') borrar(ss, 'Observaciones', req.id);
    else if (req.tipo === 'lluvia') upsert(ss, 'Lluvias', req.id, [req.id, req.data.mm, 'pluviómetro', new Date()]);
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
    if (!sh) { sh = ss.insertSheet(n); sh.appendRow(HOJAS[n]); sh.setFrozenRows(1); sh.getRange(1, 1, 1, HOJAS[n].length).setFontWeight('bold'); }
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

function guardarFoto(obra, req) {
  const fotos = subcarpeta(obra, 'Fotos');
  const nombre = req.nombre || (req.id + '.jpg');
  const it = fotos.getFilesByName(nombre);
  const f = it.hasNext() ? it.next() : fotos.createFile(Utilities.newBlob(Utilities.base64Decode(req.b64), 'image/jpeg', nombre));
  return { ok: true, id: req.id, url: f.getUrl() };
}

const ESTADOS = { pend: 'Pendiente', ejec: 'En ejecución', term: 'Terminado' };
function progresiva(s) { if (s == null || s === '') return ''; const km = Math.floor(s / 1000); const m = s - km * 1000; return km + '+' + ('000' + m.toFixed(1)).slice(-5); }
function filaEstado(r) {
  const d = r.data;
  return [r.id, d.titulo || r.id, d.tipo || '', progresiva(d.prog), ESTADOS[d.st] || d.st, d.fecha || '', d.nota || '', (d.fotosUrl || []).join('\n'), new Date()];
}
function filaObs(r) {
  const d = r.data, p = d.pos || {};
  const lado = p.off == null ? '' : Math.abs(p.off) < 0.3 ? 'eje' : (p.off > 0 ? 'izq.' : 'der.');
  return [r.id, d.fecha, d.cat, progresiva(p.s), lado, p.off == null ? '' : Math.abs(p.off).toFixed(1), d.texto, p.lat || '', p.lon || '', p.acc ? Math.round(p.acc) : '', (d.fotosUrl || []).join('\n'), new Date(d.t), new Date()];
}

/** Ejecutalo una vez desde el editor para darle permisos a Drive y Sheets. */
function autorizar() { DriveApp.getRootFolder().getName(); SpreadsheetApp.getActiveSpreadsheet(); Logger.log('Listo: permisos otorgados.'); }
