// Respaldo: copia de seguridad cifrada en un archivo y su restauración (también en otro dispositivo).
const fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require('playwright');

module.exports = async (BASE) => {
  const r = [];
  const ok = (n, c, d) => r.push((c ? 'OK    ' : 'FALLA ') + n + (d !== undefined ? '  [' + d + ']' : ''));
  const b = await chromium.launch(); const errores = [];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mr-respaldo-'));

  const crearPerfil = async (ctx, correo, clave) => {
    const p = await ctx.newPage(); p.on('pageerror', (e) => errores.push(e.message));
    await p.goto(BASE + '/'); await p.waitForSelector('#vista > *');
    await p.fill('#acceso', correo); await p.click('#formAcceso button[type=submit]');
    await p.fill('#clave', clave); await p.fill('#clave2', clave);
    for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await p.check(c);
    await p.click('#formCrear button[type=submit]'); await p.waitForSelector('#codigoMostrado');
    await p.click('[data-action=codigo-listo]'); await p.locator('.aviso-sesion #mSi').click({ timeout: 4000 }).catch(() => {});
    await p.click('[data-tour=saltar]');
    return p;
  };
  const irPerfil = (p) => p.evaluate(() => { location.hash = 'perfil'; render(); });
  const restaurar = async (p, archivo, clave) => {
    await irPerfil(p); await p.setInputFiles('#archivoRespaldo', archivo);
    if (clave !== undefined) { await p.waitForSelector('#formModalClave'); await p.fill('#mClave', clave); await p.click('#formModalClave #mSi'); }
  };
  const textoAviso = async (p) => { await p.waitForSelector('.toast, #aviso, [role=status]', { timeout: 15000 }).catch(() => {}); return p.evaluate(() => document.body.innerText); };

  // 1. Teléfono A: datos y respaldo
  const A = await b.newContext({ acceptDownloads: true }); const p = await crearPerfil(A, 'primero@correo.cl', 'Origen2026Gym');
  await p.evaluate(() => {
    Object.assign(estado.usuario, { nombre: 'Camila', apellido: 'Soto', peso: 64.5, altura: 168 });
    estado.rutinas = [{ nombre: 'TORSO A', objetivo: 'FUERZA', ejercicios: [{ grupo: 'PECHO', nombre: 'PRESS BANCA', series: 3, objetivo: '8' }, { tipo: 'cardio', grupo: 'Cardio', nombre: 'TROTADORA', series: 0, objetivo: '-', minutos: 15 }] }];
    estado.historial = ['2026-11-01', '2026-11-03', '2026-11-05'].map((f, i) => ({ id: 's' + i, fecha: f, archivo: 'entrenamiento_' + f + '.txt', registros: [
      { rutina: 'TORSO A', ej: estado.rutinas[0].ejercicios[0], series: 3, reps: '8,8,7', pesos: '50' },
      { rutina: 'TORSO A', ej: estado.rutinas[0].ejercicios[1], series: 0, reps: '-', pesos: '-', cardio: { min: 15, km: 2.5, int: 'Media' } }] }));
    return guardar();
  });
  await p.evaluate(() => { location.hash = 'inicio'; render(); });
  ok('Inicio recuerda hacer un respaldo cuando hay entrenamientos y ninguno guardado', await p.isVisible('#recordatorioRespaldo'));
  await irPerfil(p);
  ok('Perfil muestra la tarjeta de respaldo y que aún no hay ninguno', (await p.textContent('#estadoRespaldo')).includes('Aún no has guardado'));

  await p.click('[data-action=crear-respaldo]'); await p.fill('#mClave', 'ClaveEquivocada1'); await p.click('#formModalClave #mSi');
  await p.waitForTimeout(2500);
  ok('Con una contraseña incorrecta no se crea el respaldo', (await p.textContent('#estadoRespaldo')).includes('Aún no has guardado'));

  await p.click('[data-action=crear-respaldo]'); await p.fill('#mClave', 'Origen2026Gym');
  const [descarga] = await Promise.all([p.waitForEvent('download'), p.click('#formModalClave #mSi')]);
  const archivo = path.join(tmp, descarga.suggestedFilename()); await descarga.saveAs(archivo);
  const crudo = fs.readFileSync(archivo, 'utf8'), sobre = JSON.parse(crudo);
  ok('Se descarga un archivo respaldo_mirutina_FECHA.json', /^respaldo_mirutina_\d{4}-\d{2}-\d{2}\.json$/.test(descarga.suggestedFilename()));
  ok('El archivo va cifrado: no se lee ningún dato', sobre.tipo === 'respaldo' && sobre.cifrado.vueltas === 600000 && !/Camila|Soto|TORSO|PRESS|primero@correo|64\.5/.test(crudo));
  await p.waitForFunction(() => !!estado.ultimoRespaldo);
  ok('Queda anotada la fecha del último respaldo', (await p.textContent('#estadoRespaldo')).includes('Último respaldo'));
  await p.evaluate(() => { location.hash = 'inicio'; render(); });
  ok('Con un respaldo reciente, Inicio ya no lo recuerda', !(await p.isVisible('#recordatorioRespaldo')));

  // 2. Teléfono B: perfil nuevo (otro correo y otra contraseña) y restauración
  const B = await b.newContext({ acceptDownloads: true }); const q = await crearPerfil(B, 'segundo@correo.cl', 'Destino2026Gym');
  await q.evaluate(() => { estado.rutinas = [{ nombre: 'MIA', objetivo: 'X', ejercicios: [] }]; estado.historial = []; return guardar(); });
  await restaurar(q, archivo, 'NoEsLaClave99');
  await q.waitForFunction(() => /no corresponde/.test(document.body.innerText), null, { timeout: 20000 }).catch(() => {});
  ok('Con otra contraseña el respaldo no se abre y no cambia nada', await q.evaluate(() => /no corresponde/.test(document.body.innerText) && estado.rutinas[0].nombre === 'MIA'));

  await restaurar(q, archivo, 'Origen2026Gym');
  await q.waitForSelector('#mSi:has-text("Restaurar")');
  ok('Antes de reemplazar muestra qué trae el respaldo y qué hay ahora', await q.evaluate(() => /trae 1 rutina\(s\) y 3 entrenamiento\(s\)/.test(document.body.innerText) && /1 rutina\(s\) y 0 entrenamiento\(s\)/.test(document.body.innerText)));
  await q.click('#mSi'); await q.waitForFunction(() => estado.historial.length === 3);
  ok('Se restauran rutinas, entrenamientos y cardio', await q.evaluate(() => estado.rutinas[0].nombre === 'TORSO A' && estado.rutinas[0].ejercicios[1].tipo === 'cardio' && estado.historial[2].registros[1].cardio.km === 2.5 && estado.historial[0].registros[0].reps === '8,8,7'));
  ok('Se restauran nombre, peso y altura, pero el correo sigue siendo el del perfil', await q.evaluate(() => estado.usuario.nombre === 'Camila' && estado.usuario.peso === 64.5 && estado.usuario.correo === 'segundo@correo.cl'));
  await q.evaluate(() => colaGuardado); await q.reload(); await q.waitForSelector('#vista > *'); await q.waitForFunction(() => typeof estado !== 'undefined' && estado !== null);
  ok('Lo restaurado queda guardado (sigue ahí al reabrir la app)', await q.evaluate(() => estado.historial.length === 3 && estado.rutinas[0].nombre === 'TORSO A'));
  await q.evaluate(() => { location.hash = 'historial'; render(); });
  ok('El historial restaurado se dibuja sin errores', await q.evaluate(() => document.querySelector('#vista').innerText.length > 100) && !errores.length, errores.join(' | '));

  // 3. Deshacer
  await q.evaluate(() => { estado.rutinas.push({ nombre: 'EXTRA', objetivo: '', ejercicios: [] }); return guardar(); });
  await restaurar(q, archivo, 'Origen2026Gym'); await q.waitForSelector('#mSi:has-text("Restaurar")'); await q.click('#mSi');
  await q.waitForSelector('[data-action=deshacer-restauracion]');
  await q.click('[data-action=deshacer-restauracion]'); await q.click('#mSi'); await q.waitForFunction(() => estado.rutinas.length === 2);
  await q.waitForFunction(() => /recuperaste tus datos/.test(document.body.innerText));
  ok('«Deshacer la restauración» devuelve los datos anteriores', await q.evaluate(() => estado.rutinas[1].nombre === 'EXTRA' && !ui.antesDeRestaurar));

  // 4. Archivos alterados o ajenos
  const escribir = (n, t) => { const f = path.join(tmp, n); fs.writeFileSync(f, t); return f; };
  const intenta = async (f, patron) => { const antes = await q.evaluate(() => JSON.stringify(estado.rutinas)); await restaurar(q, f); await q.waitForFunction((x) => new RegExp(x).test(document.body.innerText), patron, { timeout: 8000 }).catch(() => {}); return (await q.evaluate((x) => new RegExp(x).test(document.body.innerText), patron)) && antes === await q.evaluate(() => JSON.stringify(estado.rutinas)); };
  ok('Un archivo que no es JSON se rechaza', await intenta(escribir('nada.json', 'hola <script>'), 'no es un respaldo'));
  ok('Un JSON de otra app se rechaza', await intenta(escribir('otra.json', JSON.stringify({ app: 'Otra', datos: {} })), 'no es un respaldo'));
  const roto = { ...sobre, datos: sobre.datos.slice(0, -8) + 'AAAAAAA=' };
  await restaurar(q, escribir('roto.json', JSON.stringify(roto)), 'Origen2026Gym');
  await q.waitForFunction(() => /no corresponde a este respaldo, o el archivo está dañado/.test(document.body.innerText), null, { timeout: 20000 }).catch(() => {});
  ok('Un respaldo alterado no se abre', await q.evaluate(() => /archivo está dañado/.test(document.body.innerText) && estado.rutinas.length === 2));

  // 5. Copia sin cifrar ("Descargar mis datos") con contenido malicioso: se limpia al restaurar
  const malo = { app: 'Mi Rutina', exportado: '2026-11-10T00:00:00Z', datos: { __proto__: { admin: true }, usuario: { nombre: '<img src=x onerror=window.__xss=1>', peso: 'abc', altura: 99999, correo: 'ajeno@x.cl', rol: 'admin' },
    rutinas: [{ nombre: '<script>window.__xss=1</script>R', objetivo: 'O', extra: 1, ejercicios: [{ grupo: 'G', nombre: 'E"><svg onload=window.__xss=1>', series: 9999, objetivo: 'javascript:1' }, { nombre: '' }, 'x', null] }, { nombre: 'r' }, { nombre: 'R' }],
    historial: [{ id: '"><b>', fecha: '2026-11-09', registros: [{ rutina: 'R', ej: { grupo: 'G', nombre: 'E', series: 3, objetivo: '8' }, series: 3, reps: '<i>8</i>', pesos: '50,50,50' }, { rutina: 'R', ej: { tipo: 'cardio', nombre: 'BICI' }, cardio: { min: -5 } }] }, { fecha: 'ayer' }, 7],
    reco: 'informe', agente: true, borrador: { fecha: 'x' }, tour: 'pendiente', otraCosa: { a: 1 } } };
  await restaurar(q, escribir('mis_datos.json', JSON.stringify(malo)));
  await q.waitForSelector('#mSi:has-text("Restaurar")'); await q.click('#mSi'); await q.waitForFunction(() => estado.historial.length === 1);
  for (const s of ['rutinas', 'historial', 'inicio', 'entrenar', 'perfil']) { await q.evaluate((x) => { location.hash = x; render(); }, s); await q.waitForTimeout(150); }
  const e = await q.evaluate(() => ({ xss: window.__xss, u: estado.usuario, r: estado.rutinas, h: estado.historial, otra: estado.otraCosa, admin: ({}).admin, tags: document.querySelectorAll('#vista img[src=x], #vista svg[onload], #vista script').length }));
  ok('Restaurar una copia sin cifrar funciona (no pide contraseña)', e.h.length === 1 && e.h[0].registros.length === 1);
  ok('No se ejecuta ni se inserta código del archivo', !e.xss && e.tags === 0 && !/[<>]/.test(JSON.stringify([e.u, e.r, e.h])));
  ok('Los valores inválidos se descartan o se corrigen', e.u.peso === 64.5 && e.u.altura === 168 && e.r[0].ejercicios.length === 1 && e.r[0].ejercicios[0].series === 1 && e.r[0].ejercicios[0].objetivo === '10' && e.h[0].registros[0].reps === '-' && e.h[0].registros[0].pesos === '50,50,50', JSON.stringify([e.u.peso, e.u.altura, e.r[0].ejercicios]));
  ok('No entran campos desconocidos, rutinas repetidas ni cambia el correo', e.otra === undefined && !e.admin && e.u.correo === 'segundo@correo.cl' && !e.u.rol && e.r.length === 2 && e.r[0].extra === undefined);

  // 6. En el celular se ofrece compartir el archivo (para guardarlo fuera del teléfono)
  const M = await b.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true }); const m = await crearPerfil(M, 'tercero@correo.cl', 'Movil2026Gym1');
  await m.evaluate(() => { window.__compartido = null; navigator.canShare = () => true; navigator.share = async (d) => { window.__compartido = d.files[0].name; }; });
  await irPerfil(m); await m.click('[data-action=crear-respaldo]'); await m.fill('#mClave', 'Movil2026Gym1'); await m.click('#formModalClave #mSi');
  await m.waitForFunction(() => !!window.__compartido, null, { timeout: 20000 }).catch(() => {});
  ok('En el celular el respaldo se entrega por «Compartir»', /^respaldo_mirutina_/.test(await m.evaluate(() => window.__compartido || '')));
  ok('En celular la tarjeta de respaldo no desborda la pantalla', await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  ok('Sin errores de JavaScript', !errores.length, errores.join(' | '));
  await b.close(); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(r.join('\n'));
  return r.filter((x) => x.startsWith('FALLA')).length;
};
