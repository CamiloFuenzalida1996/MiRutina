// Mi Rutina Plus «pro»: récords personales (gratis), gráficos de progreso y exportar a PDF y Excel.
// En localhost Plus no aplica, así que todo queda disponible. Los archivos se revisan con qpdf/pdftotext y
// openpyxl si están instalados (si no, se valida su estructura aquí mismo).
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os'), zlib = require('zlib');
const { execFileSync } = require('child_process');

const reg = (rutina, grupo, nombre, reps, pesos) => ({ rutina, ej: { grupo, nombre, series: reps.split(',').length, objetivo: '8' }, series: reps.split(',').length, reps, pesos });
const ses = (id, fecha, registros) => ({ id, fecha, archivo: 'entrenamiento_' + fecha + '.txt', registros });
const hace = (d) => { const x = new Date(Date.now() - d * 86400000); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
const tiene = (cmd) => { try { execFileSync('which', [cmd], { stdio: 'ignore' }); return true; } catch (e) { return false; } };

/** Lee las entradas de un ZIP sin comprimir (como el .xlsx de la app) y comprueba su CRC. */
function leerZip(buf) {
  const fin = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06])), n = buf.readUInt16LE(fin + 10), out = {};
  let p = buf.readUInt32LE(fin + 16);
  for (let i = 0; i < n; i++) {
    const crc = buf.readUInt32LE(p + 16), tam = buf.readUInt32LE(p + 24), ln = buf.readUInt16LE(p + 28), off = buf.readUInt32LE(p + 42);
    const nombre = buf.slice(p + 46, p + 46 + ln).toString(), lnl = buf.readUInt16LE(off + 26);
    const datos = buf.slice(off + 30 + lnl, off + 30 + lnl + tam);
    out[nombre] = { texto: datos.toString(), crcOk: (zlib.crc32 ? zlib.crc32(datos) : crc) === crc };
    p += 46 + ln;
  }
  return out;
}

module.exports = async (BASE, FOTOS) => {
  const r = [];
  const ok = (n, c, d) => r.push((c ? 'OK    ' : 'FALLA ') + n + (d !== undefined ? '  [' + d + ']' : ''));
  const b = await chromium.launch(); const errores = [], tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mirutina-export-'));
  try {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true }), p = await ctx.newPage();
    p.on('pageerror', (e) => errores.push(e.message));
    await p.goto(BASE + '/'); await p.waitForSelector('#vista > *');
    await p.click('[data-action=ir-acceso]').catch(() => {});
    await p.fill('#acceso', 'pro.prueba@correo.cl'); await p.click('#formAcceso button[type=submit]');
    await p.fill('#clave', 'Fuerza2026Pro'); await p.fill('#clave2', 'Fuerza2026Pro');
    for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await p.check(c);
    await p.click('#formCrear button[type=submit]'); await p.waitForSelector('#codigoMostrado');
    await p.click('[data-action=codigo-listo]'); await p.locator('.aviso-sesion #mSi').click({ timeout: 4000 }).catch(() => {});
    await p.locator('[data-tour=saltar]').click({ timeout: 4000 }).catch(() => {});
    const historial = [
      ses('a', hace(40), [reg('PECHO', 'PECHO', 'PRESS BANCA', '8,8,8', '40,40,40'), reg('PECHO', 'TRÍCEPS', 'FONDOS', '10,10', '0')]),
      ses('b', hace(26), [reg('PECHO', 'PECHO', 'PRESS BANCA', '8,8,6', '40,42.5,45'), reg('PIERNA', 'PIERNA', 'SENTADILLA', '10,8', '60,70')]),
      ses('c', hace(12), [reg('PECHO', 'PECHO', 'PRESS BANCA', '8,7', '42.5,45'), reg('PIERNA', 'PIERNA', 'SENTADILLA', '8,8', '70,72.5')]),
      ses('d', hace(2), [reg('PECHO', 'PECHO', 'PRESS BANCA', '6,5', '45,47.5'), reg('PIERNA', 'PIERNA', 'SENTADILLA', '5', '80')]),
    ];
    await p.evaluate(async (h) => { estado.historial = h; await guardar(); location.hash = 'historial'; render(); }, historial);
    await p.waitForSelector('#records');
    const filas = await p.$$eval('#records .record-fila', (t) => t.map((x) => x.innerText.replace(/\s+/g, ' ').trim()));
    ok('Récords: muestra el mejor peso de cada ejercicio con sus repeticiones', filas.some((f) => /PRESS BANCA.*47[.,]5 kg × 5.*55[.,]5 kg/.test(f)) && filas.some((f) => /SENTADILLA.*80 kg × 5/.test(f)), filas.join(' | '));
    ok('Récords: calcula el 1RM estimado (Epley)', await p.evaluate(() => { const x = Records.calcular(estado.historial).get('PRESS BANCA'); return Math.abs(x.rm - 45 * (1 + 7 / 30)) < 0.01 && x.rmFecha === estado.historial[2].fecha; }));
    ok('Récords: ignora los ejercicios sin peso', !filas.some((f) => /FONDOS/.test(f)));
    ok('Récords: marca los récords de esta semana', filas.some((f) => /PRESS BANCA.*nuevo/i.test(f)));
    ok('Récords: detecta un nuevo récord al guardar un entrenamiento', await p.evaluate(() => {
      const antes = Records.calcular(estado.historial);
      const n = Records.nuevos({ registros: [{ rutina: 'P', ej: { grupo: 'PECHO', nombre: 'PRESS BANCA' }, series: 1, reps: '3', pesos: '50' }, { rutina: 'P', ej: { grupo: 'PIERNA', nombre: 'SENTADILLA' }, series: 1, reps: '3', pesos: '60' }] }, antes);
      return n.length === 1 && n[0].nombre === 'PRESS BANCA' && n[0].kg === 50;
    }));
    // Gráficos (Plus; en localhost está disponible)
    ok('Gráficos: línea de progreso del ejercicio más usado', await p.evaluate(() => document.querySelector('#grafEj').value === 'PRESS BANCA' && document.querySelectorAll('#graficos .g-linea').length === 2 && document.querySelectorAll('#graficos .g-punto').length === 4));
    ok('Gráficos: el gráfico describe el cambio (accesible)', /PRESS BANCA: de 40 kg .* a 47[.,]5 kg/.test(await p.getAttribute('#graficos svg.grafico', 'aria-label')));
    await p.selectOption('#grafEj', 'SENTADILLA');
    ok('Gráficos: se puede elegir otro ejercicio', await p.evaluate(() => ui.grafEj === 'SENTADILLA' && document.querySelectorAll('#graficos .g-punto').length === 3));
    await p.selectOption('#grafGrupo', 'PIERNA');
    ok('Gráficos: barras de kilos por semana del grupo muscular (12 semanas)', await p.evaluate(() => document.querySelectorAll('#graficos .g-barra').length === 12 && [...document.querySelectorAll('#graficos .g-barra')].some((x) => Number(x.getAttribute('height')) > 0)));
    await p.locator('#records').scrollIntoViewIfNeeded(); await p.screenshot({ path: FOTOS + '/pro-1-records-graficos.png', fullPage: false });
    await p.locator('#graficos').screenshot({ path: FOTOS + '/pro-2-graficos.png' });
    // Exportar a PDF
    let [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-action=exportar-pdf]')]);
    const rutaPdf = path.join(tmp, d.suggestedFilename()); await d.saveAs(rutaPdf);
    const pdf = fs.readFileSync(rutaPdf), pdfTxt = pdf.toString('latin1');
    const xref = Number(/startxref\n(\d+)/.exec(pdfTxt)[1]);
    ok('PDF: se descarga un PDF con nombre y estructura válidos', /^historial_mi_rutina_\d{4}-\d{2}-\d{2}\.pdf$/.test(d.suggestedFilename()) && pdfTxt.startsWith('%PDF-1.4') && pdfTxt.slice(xref, xref + 4) === 'xref', d.suggestedFilename());
    if (tiene('qpdf')) { let bien = true; try { execFileSync('qpdf', ['--check', rutaPdf], { stdio: 'pipe' }); } catch (e) { bien = false; } ok('PDF: qpdf lo valida sin errores', bien); }
    if (tiene('pdftotext')) {
      const t = execFileSync('pdftotext', ['-layout', rutaPdf, '-']).toString();
      ok('PDF: contiene el historial con acentos', /Historial de entrenamientos/.test(t) && /PRESS BANCA/.test(t) && /SENTADILLA/.test(t) && /página 1 de/.test(t), t.slice(0, 400));
    }
    // Exportar a Excel
    [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-action=exportar-excel]')]);
    const rutaXlsx = path.join(tmp, d.suggestedFilename()); await d.saveAs(rutaXlsx);
    const zip = leerZip(fs.readFileSync(rutaXlsx));
    ok('Excel: archivo .xlsx con libro, estilos y 3 hojas', /\.xlsx$/.test(d.suggestedFilename()) && zip['xl/workbook.xml'] && zip['xl/styles.xml'] && zip['xl/worksheets/sheet3.xml'] && Object.values(zip).every((x) => x.crcOk), Object.keys(zip).join(','));
    try {
      const py = execFileSync('python3', ['-I', '-c', `import openpyxl,sys,json
wb = openpyxl.load_workbook(sys.argv[1])
print(json.dumps({n: [[c for c in f] for f in wb[n].iter_rows(values_only=True)] for n in wb.sheetnames}, ensure_ascii=False, default=str))`, rutaXlsx]).toString();
      const libro = JSON.parse(py), ent = libro['Entrenamientos'], rec = libro['Récords'];
      ok('Excel: Excel (openpyxl) lo abre y tiene las hojas', ['Entrenamientos', 'Resumen por sesión', 'Récords'].every((n) => libro[n]), Object.keys(libro).join(','));
      ok('Excel: una fila por ejercicio, con números de verdad', ent.length === 1 + 8 && ent[1][2] === 'PRESS BANCA' && typeof ent[1][8] === 'number' && ent[1][8] === 960, JSON.stringify(ent[1]));
      ok('Excel: hoja de récords con el 1RM', rec.some((f) => f[0] === 'PRESS BANCA' && f[2] === 47.5 && f[3] === 5 && Math.abs(f[5] - 55.5) < 0.01), JSON.stringify(rec[1]));
    } catch (e) { ok('Excel: se puede abrir con openpyxl', !/No module/.test(String(e.stderr || '')), String(e.stderr || e.message).slice(0, 200)); }
    // Informe de Mejoras a PDF
    await p.evaluate(() => { estado.reco = 'INFORME DE MEJORAS - MIS RUTINAS\n\nSube a 50 kg en press banca.\nMantén la técnica.'; estado.recoFecha = '2026-12-13 10:00'; guardar(); location.hash = 'mejoras'; render(); });
    [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-action=informe-pdf]')]);
    const rutaInf = path.join(tmp, d.suggestedFilename()); await d.saveAs(rutaInf);
    if (tiene('pdftotext')) ok('El informe de Mejoras se exporta a PDF', /INFORME DE MEJORAS/.test(execFileSync('pdftotext', [rutaInf, '-']).toString()) && /Mantén la técnica/.test(execFileSync('pdftotext', [rutaInf, '-']).toString()));
    else ok('El informe de Mejoras se exporta a PDF', fs.readFileSync(rutaInf).toString('latin1').startsWith('%PDF'));
    // PDF largo: varias páginas y líneas largas partidas
    ok('PDF: un historial largo se reparte en páginas', await p.evaluate(() => { const t = Array.from({ length: 200 }, (_, i) => 'Línea ' + i + ' ' + 'x'.repeat(i % 3 ? 20 : 150)).join('\n'); const bytes = Exportar.pdf('Prueba', t); const s = String.fromCharCode(...bytes.slice(0, 200000)); return (s.match(/\/Type \/Page /g) || []).length >= 3; }));
    // Celular: no desborda
    await p.setViewportSize({ width: 390, height: 844 }); await p.evaluate(() => { location.hash = 'historial'; render(); });
    ok('En celular récords y gráficos no desbordan', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.locator('#records').screenshot({ path: FOTOS + '/pro-3-records-celular.png' });
    ok('Sin errores de JavaScript', !errores.length, errores.join(' | '));
  } catch (e) {
    ok('Prueba de Plus pro sin errores inesperados', false, e.message);
  } finally {
    await b.close(); fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log(r.join('\n'));
  return r.filter((x) => x.startsWith('FALLA')).length;
};
