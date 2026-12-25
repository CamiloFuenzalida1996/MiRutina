// Temporizador de descanso, meta semanal y racha, recordatorio, peso corporal y compartir como imagen.
const { chromium } = require('playwright');

module.exports = async (BASE, FOTOS) => {
  const r = [];
  const ok = (n, c, d) => r.push((c ? 'OK    ' : 'FALLA ') + n + (d !== undefined ? '  [' + d + ']' : ''));
  const b = await chromium.launch(); const errores = [];
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, acceptDownloads: true });
  await ctx.addInitScript(() => { window.__vibro = []; navigator.vibrate = (p) => { window.__vibro.push(p); return true; }; });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errores.push(e.message));
  await p.goto(BASE + '/'); await p.waitForSelector('#vista > *');
  await p.fill('#acceso', 'mejoras@correo.cl'); await p.click('#formAcceso button[type=submit]');
  await p.fill('#clave', 'Entrena2026Qwz'); await p.fill('#clave2', 'Entrena2026Qwz');
  for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await p.check(c);
  await p.click('#formCrear button[type=submit]'); await p.waitForSelector('#codigoMostrado');
  await p.click('[data-action=codigo-listo]'); await p.locator('.aviso-sesion #mSi').click({ timeout: 4000 }).catch(() => {});
  await p.click('[data-tour=saltar]');
  const ir = (s) => p.evaluate((s) => { location.hash = s; render(); }, s);
  const dentro = (sel) => p.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return false; const q = e.getBoundingClientRect(); return q.left >= 0 && q.right <= innerWidth && q.bottom <= innerHeight; }, sel);

  // ---------- 1. Temporizador de descanso
  await ir('inicio');
  ok('Sin entrenamiento en curso no aparece el temporizador', await p.evaluate(() => document.getElementById('descanso')?.hidden !== false));
  await ir('entrenar'); await p.click('#formInicioSesion button[type=submit]'); await p.waitForSelector('#formEjercicio');
  ok('Durante el entrenamiento aparece el temporizador de descanso (1:30 por defecto)', await p.evaluate(() => { const d = document.getElementById('descanso'); return !d.hidden && /1:30/.test(d.innerText); }));
  ok('El temporizador cabe en la pantalla del celular, sobre el menú', await dentro('#descanso') && await p.evaluate(() => document.getElementById('descanso').getBoundingClientRect().bottom <= document.querySelector('#nav').getBoundingClientRect().top + 1));
  await p.click('[data-action=descanso-mas]');
  ok('Con + se ajusta el descanso y queda guardado', await p.evaluate(() => estado.usuario.descanso.seg === 105 && /1:45/.test(document.getElementById('descanso').innerText)));
  await p.click('[data-action=descanso-menos]'); await p.click('[data-action=descanso-menos]');
  ok('Con − se acorta', await p.evaluate(() => estado.usuario.descanso.seg === 75));
  ok('Cada serie (menos la última) tiene su botón de descanso', await p.evaluate(() => { const n = document.querySelectorAll('#series .serie').length; return n >= 2 && document.querySelectorAll('#series .btn-descanso').length === n - 1; }));
  await p.click('#series .btn-descanso');
  ok('Al tocar «Descanso» en una serie empieza la cuenta regresiva', await p.evaluate(() => Descanso.fin > 0 && document.getElementById('descanso').classList.contains('corriendo') && /1:1[45]/.test(document.getElementById('dTiempo').textContent)));
  await p.click('[data-action=descanso-sumar]');
  ok('«+15 s» suma tiempo al descanso en curso', await p.evaluate(() => Descanso.total === 90));
  await p.evaluate(() => { Descanso.fin = Date.now() + 300; });
  await p.waitForFunction(() => document.getElementById('descanso').classList.contains('listo'), null, { timeout: 4000 });
  ok('Al terminar avisa «¡A la siguiente serie!» y vibra', await p.evaluate(() => /siguiente serie/.test(document.getElementById('descanso').innerText) && window.__vibro.length === 1));
  await p.click('[data-action=descanso-saltar]');
  ok('Se puede cerrar el aviso', await p.evaluate(() => document.getElementById('descanso').classList.contains('espera')));
  await p.fill('#libreGrupo', 'Pecho'); await p.fill('#libreNombre', 'Press banca'); await p.fill('#pesoUnico', '40');
  for (const i of [0, 1, 2]) await p.locator('[data-reps]').nth(i).fill('10');
  await p.click('#formEjercicio button[type=submit]'); await p.waitForFunction(() => estado.borrador.registros.length === 1);
  ok('Al guardar un ejercicio el descanso empieza solo (modo Auto)', await p.evaluate(() => Descanso.fin > 0));
  await p.click('[data-action=descanso-saltar]');
  await p.uncheck('#descansoAuto');
  ok('Se puede desactivar el inicio automático', await p.evaluate(() => estado.usuario.descanso.auto === false));
  await p.screenshot({ path: FOTOS + '/mejoras-1-descanso.png' });
  await p.evaluate(() => { estado.borrador = null; guardar(); location.hash = 'inicio'; render(); });

  // ---------- 2. Meta semanal y racha
  ok('El inicio pregunta cuántos días quieres entrenar por semana', await p.evaluate(() => document.querySelectorAll('#metaSemanal .meta-opciones button').length === 7));
  await p.click('#metaSemanal [data-n="3"]');
  ok('Al elegir, queda guardada la meta', await p.evaluate(() => estado.usuario.meta === 3 && /Meta semanal · 3 días/.test(document.querySelector('#metaSemanal').textContent)));
  const racha = await p.evaluate(() => {
    const ej = { grupo: 'PECHO', nombre: 'PRESS BANCA', series: '3', objetivo: '10' };
    const ses = (f, kg = 40) => ({ id: 'm' + f, fecha: f, archivo: 'x', registros: [{ rutina: '__libre__', ej: { ...ej }, series: 3, reps: '10,10,10', pesos: String(kg) }] });
    const fechas = ['2026-11-09', '2026-11-10', '2026-11-11', '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-23', '2026-11-24', '2026-11-25',
      '2026-12-01', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-21', '2026-12-22'];
    estado.historial = fechas.map((f, i) => ses(f, 40 + i));
    const a = Meta.calcular(new Date('2026-12-24T12:00:00'));
    estado.historial.push(ses('2026-12-23', 70));
    const c = Meta.calcular(new Date('2026-12-24T12:00:00'));
    return { a: [a.hechos, a.racha, a.mejor, a.quedan, a.dias.filter((d) => d.hecho).length].join(), c: [c.hechos, c.racha, c.mejor].join() };
  });
  ok('Calcula la semana, la racha de semanas cumplidas y la mejor racha', racha.a === '2,2,3,4,2', racha.a);
  ok('Al cumplir la meta esta semana, la racha sube', racha.c === '3,3,3', racha.c);
  await p.evaluate(() => { guardar(); render(); });
  ok('El inicio muestra los 7 días de la semana y la racha', await p.evaluate(() => document.querySelectorAll('#metaSemanal .semana-dias span').length === 7 && !!document.querySelector('#metaSemanal .racha')));
  await p.click('[data-action=meta-cambiar]'); await p.click('#metaSemanal [data-n="4"]');
  ok('Se puede cambiar la meta', await p.evaluate(() => estado.usuario.meta === 4));
  await p.screenshot({ path: FOTOS + '/mejoras-2-meta.png', fullPage: false });

  // ---------- 3. Recordatorio
  await ir('perfil');
  ok('Perfil tiene el recordatorio para entrenar', await p.evaluate(() => !!document.querySelector('#formRecordatorio') && document.querySelectorAll('#formRecordatorio [name=recDia]').length === 7));
  await p.click('#formRecordatorio button[type=submit]');
  ok('Sin días elegidos avisa el error', await p.evaluate(() => /al menos un día/.test(document.querySelector('#errRec').textContent) && !estado.usuario.recordatorio));
  await p.click('#formRecordatorio label[title="Lunes"]'); await p.click('#formRecordatorio label[title="Miércoles"]'); await p.fill('#recHora', '07:30');
  await p.click('#formRecordatorio button[type=submit]');
  ok('Guarda los días y la hora', await p.evaluate(() => JSON.stringify(estado.usuario.recordatorio) === '{"dias":[0,2],"hora":"07:30"}'));
  const ics = await p.evaluate(() => Recordatorio.ics(estado.usuario.recordatorio, new Date('2026-12-24T10:00:00')));
  ok('El evento del calendario se repite cada lunes y miércoles a las 7:30, con aviso', /DTSTART:20261228T073000/.test(ics) && /RRULE:FREQ=WEEKLY;BYDAY=MO,WE/.test(ics) && /BEGIN:VALARM[\s\S]*TRIGGER:PT0M/.test(ics) && ics.includes('\r\n'), ics.split('\r\n').filter((l) => /DTSTART|RRULE/.test(l)).join(' '));
  const [descarga] = await Promise.all([p.waitForEvent('download', { timeout: 5000 }).catch(() => null), p.click('[data-action=recordatorio-calendario]')]);
  ok('«Agregar a mi calendario» descarga el archivo .ics', !!descarga && descarga.suggestedFilename() === 'recordatorio_mi_rutina.ics');
  await p.evaluate(() => { estado.usuario.recordatorio = { dias: [0, 1, 2, 3, 4, 5, 6], hora: '23:59' }; estado.historial = estado.historial.filter((x) => x.fecha !== hoy()); location.hash = 'inicio'; render(); });
  ok('En tus días de entrenamiento el inicio te lo recuerda', await p.evaluate(() => /Hoy toca entrenar/.test(document.querySelector('#tarjetaHoy').textContent) && /23:59/.test(document.querySelector('#tarjetaHoy').innerText)));
  ok('Un recordatorio alterado se descarta', await p.evaluate(() => [{ dias: [9], hora: '07:00' }, { dias: [1], hora: '25:00' }, { dias: [], hora: '07:00' }, 'x']
    .every((rec) => normalizar({ usuario: { recordatorio: rec }, rutinas: [], historial: [] }).usuario.recordatorio === undefined)));

  // ---------- 4. Peso corporal
  await ir('historial');
  ok('El Historial tiene la tarjeta de peso corporal', await p.isVisible('#pesoCorporal #formPeso'));
  await p.fill('#pesoHoy', 'abc'); await p.click('#formPeso button[type=submit]');
  ok('Un peso no válido avisa el error', await p.evaluate(() => /peso/i.test(document.querySelector('#errPeso').textContent) && !estado.usuario.pesos));
  await p.fill('#pesoHoy', '72,5'); await p.click('#formPeso button[type=submit]');
  ok('Guarda el peso de hoy y actualiza el peso del perfil', await p.evaluate(() => estado.usuario.pesos.length === 1 && estado.usuario.pesos[0].kg === 72.5 && estado.usuario.peso === 72.5));
  await p.fill('#pesoHoy', '72,1'); await p.click('#formPeso button[type=submit]');
  ok('Un solo registro por día (se actualiza)', await p.evaluate(() => estado.usuario.pesos.length === 1 && estado.usuario.pesos[0].kg === 72.1));
  await p.evaluate(() => { PesoCorporal.registrar(75, '2026-10-01'); PesoCorporal.registrar(74, '2026-11-01'); guardar(); render(); });
  await p.evaluate(() => { window.__activo = Plus.activo; Plus.activo = () => false; render(); });
  ok('Sin Plus, el gráfico del peso invita a Plus', await p.evaluate(() => !document.querySelector('#pesoCorporal svg.grafico') && !!document.querySelector('#pesoCorporal [data-action=ver-plus]')));
  await p.evaluate(() => { Plus.activo = () => true; render(); });
  ok('Con Plus se ve el gráfico de tu peso corporal', await p.evaluate(() => !!document.querySelector('#pesoCorporal svg.grafico') && /▼ -2[.,]9 kg/.test(document.querySelector('#pesoCorporal').innerText)), await p.evaluate(() => document.querySelector('#pesoCorporal .g-leyenda')?.innerText));
  await p.screenshot({ path: FOTOS + '/mejoras-3-peso.png' });
  await p.evaluate(() => { Plus.activo = window.__activo; render(); });
  await ir('perfil'); await p.fill('#pPeso', '71'); await p.click('#formPerfil button[type=submit]');
  ok('El peso guardado en el perfil también queda en el historial de peso', await p.evaluate(() => estado.usuario.pesos.find((x) => x.f === hoy())?.kg === 71));
  ok('Pesos alterados se descartan', await p.evaluate(() => JSON.stringify(normalizar({ usuario: { pesos: [{ f: '2026-01-01', kg: 5 }, { f: 'x', kg: 70 }, { f: '2026-02-01', kg: 70.04 }, null] }, rutinas: [], historial: [] }).usuario.pesos) === '[{"f":"2026-02-01","kg":70}]'));
  ok('El respaldo lleva tu peso, tu meta y tus preferencias', await p.evaluate(() => { const d = Respaldo.sanear({ usuario: estado.usuario, rutinas: [], historial: [] }).usuario;
    return d.pesos.length === 3 && d.meta === 4 && d.descanso.seg === 75 && d.recordatorio.hora === '23:59'; }));

  // ---------- 5. Compartir como imagen
  await ir('inicio');
  await p.click('#vista [data-action=compartir-sesion]');
  await p.waitForSelector('#imgCompartir');
  const img = await p.evaluate(() => new Promise((res) => { const i = document.querySelector('#imgCompartir'); const f = () => res([i.naturalWidth, i.naturalHeight]); i.complete ? f() : (i.onload = f); }));
  ok('Compartir el entrenamiento crea una imagen vertical para historias (1080×1920)', img[0] === 1080 && img[1] === 1920, img.join('x'));
  await p.screenshot({ path: FOTOS + '/mejoras-4-compartir.png' });
  const [png] = await Promise.all([p.waitForEvent('download', { timeout: 5000 }).catch(() => null), p.click('#mSi')]);
  ok('La imagen se descarga (o se comparte en el celular)', !!png && /^mi_rutina_\d{4}-\d{2}-\d{2}\.png$/.test(png.suggestedFilename()), png && png.suggestedFilename());
  if (png) { const fs = require('fs'); const ruta = await png.path(); fs.copyFileSync(ruta, FOTOS + '/mejoras-5-tarjeta.png'); }
  await ir('historial');
  ok('Cada récord se puede compartir', await p.evaluate(() => document.querySelectorAll('#records [data-action=compartir-record]').length > 0));
  await p.click('#records [data-action=compartir-record]'); await p.waitForSelector('#imgCompartir');
  ok('El récord abre su tarjeta para compartir', await p.evaluate(() => /Comparte tu logro/.test(document.querySelector('.modal').textContent)));
  // 1RM estimado: indica de qué serie sale, y los decimales van con coma
  const rm = await p.evaluate(() => {
    const ej = { grupo: 'PECHO', nombre: 'PRESS BANCA EN MAQUINA', series: '2', objetivo: '10' };
    const h = [{ id: 'r1', fecha: '2026-12-20', archivo: 'x', registros: [{ rutina: 'X', ej, series: 1, reps: '12', pesos: '52' }] },
      { id: 'r2', fecha: '2026-12-24', archivo: 'x', registros: [{ rutina: 'X', ej, series: 1, reps: '9', pesos: '54' }] }];
    const x = Records.calcular(h).get('PRESS BANCA EN MAQUINA');
    const solo = Records.calcular([h[1]]).get('PRESS BANCA EN MAQUINA');
    return { kg: x.kg, reps: x.reps, rm: Math.round(x.rm * 10) / 10, origen: Records.origenRm(x), sinOrigen: Records.origenRm(solo), html: Records.html(h) };
  });
  ok('El récord es el peso máximo (54 kg × 9) y el 1RM sale de la mejor serie (52 kg × 12)', rm.kg === 54 && rm.reps === 9 && rm.rm === 72.8 && rm.origen === 'de tu serie de 52 kg × 12', JSON.stringify([rm.kg, rm.reps, rm.rm, rm.origen]));
  ok('Si el 1RM sale de la misma serie del récord, no se repite', rm.sinOrigen === '');
  ok('La lista de récords explica de qué serie sale el 1RM, con coma decimal', /1RM est\. 72,8 kg \(de tu serie de 52 kg × 12\)/.test(rm.html));
  ok('Los decimales se muestran con coma (72,8) y los datos se guardan con punto', await p.evaluate(() => num(72.8) === '72,8' && num(70) === '70' && V.pesos(['40,5'], 2) === '40.5,40.5' && kg(62.5) === '62,5 kg'));
  await p.keyboard.press('Escape');
  ok('Escape cierra la ventana de compartir', await p.evaluate(() => !document.querySelector('#imgCompartir')));
  // Un nombre de ejercicio con código no se ejecuta en los récords ni en la tarjeta
  await p.evaluate(() => { const x = '"><img src=x onerror="window.__xss=1">'; estado.historial[0].registros[0].ej.nombre = x; estado.historial[0].registros[0].pesos = '200'; render(); });
  ok('Un nombre con código no se ejecuta en los récords', await p.evaluate(() => !window.__xss && !document.querySelector('#records img[src=x]')));
  await p.click('#records [data-action=compartir-record]'); await p.waitForSelector('#imgCompartir');
  ok('Ni al compartir ese récord', await p.evaluate(() => !window.__xss));
  await p.click('#mNo');
  await p.evaluate(() => { ui.abiertos.add(estado.historial[0].id); render(); });
  ok('El historial ofrece compartir cada entrenamiento', await p.evaluate(() => !!document.querySelector('#vista [data-action=compartir-sesion]')));
  // ---------- Sin Plus: temporizador, meta y compartir son gratis; recordatorio y peso corporal son de Plus
  await p.evaluate(() => { window.__activo = Plus.activo; Plus.activo = () => false; location.hash = 'inicio'; render(); });
  ok('Sin Plus, la meta semanal y la racha son gratis', await p.evaluate(() => !document.querySelector('#metaSemanal').classList.contains('plus-teaser') && !!document.querySelector('#metaSemanal .racha')));
  ok('Sin Plus, el inicio no muestra el recordatorio', await p.evaluate(() => !/Hoy toca entrenar/.test(document.querySelector('#tarjetaHoy').textContent)));
  await p.click('#vista [data-action=compartir-sesion]'); await p.waitForSelector('#imgCompartir');
  ok('Sin Plus, compartir como imagen es gratis', await p.evaluate(() => !!document.querySelector('#imgCompartir')));
  await p.click('#mNo');
  await ir('perfil');
  ok('Sin Plus, el recordatorio invita a Plus', await p.evaluate(() => document.querySelector('#formRecordatorio').classList.contains('plus-teaser') && !document.querySelector('[name=recDia]')));
  await ir('historial');
  ok('Sin Plus, el peso corporal invita a Plus', await p.evaluate(() => document.querySelector('#pesoCorporal').classList.contains('plus-teaser') && !document.querySelector('#formPeso')));
  await p.evaluate(() => { estado.borrador = { id: 'b1', fecha: hoy(), archivo: null, registros: [] }; ui.rutinaActiva = 'ENTRENAMIENTO LIBRE'; location.hash = 'entrenar'; render(); });
  ok('Sin Plus, el temporizador de descanso es gratis', await p.evaluate(() => !document.getElementById('descanso').hidden && !!document.querySelector('[data-action=descanso-iniciar]') && !!document.querySelector('.btn-descanso')));
  ok('La tarjeta de Plus menciona el recordatorio y el peso corporal (y no lo gratis)', await p.evaluate(() => { const h = htmlPlus.toString(); return h.includes('Recordatorio para entrenar') && h.includes('Peso corporal') && !h.includes('Temporizador de descanso:') && !h.includes('Compartir como imagen:'); }));
  ok('Los términos indican qué es gratis y qué es de Plus', await p.evaluate(() => /recordatorio para entrenar, y registro y gráfico del peso corporal/.test(LEGAL.terminos.html) && /meta semanal y racha, compartir/.test(LEGAL.terminos.html)));
  await p.evaluate(() => { Plus.activo = window.__activo; estado.borrador = null; render(); });
  ok('En celular nada desborda la pantalla', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  ok('Sin errores de JavaScript', !errores.length, errores.join(' | '));
  await b.close();
  console.log(r.join('\n'));
  return r.filter((x) => x.startsWith('FALLA')).length;
};
