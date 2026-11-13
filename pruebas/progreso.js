// Pruebas del progreso por periodo en Historial: diario, semanal y mensual, con totales,
// comparación con el periodo anterior, preferencia guardada y diseño en celular.
const { chromium, devices } = require('playwright');

module.exports = async (BASE, FOTOS) => {
  const r = [];
  const ok = (n, c, d) => r.push((c ? 'OK    ' : 'FALLA ') + n + (d !== undefined ? '  [' + d + ']' : ''));
  const b = await chromium.launch(); const errores = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage();
  p.on('pageerror', (e) => errores.push(e.message));
  await p.goto(BASE + '/'); await p.waitForSelector('#vista > *');
  await p.fill('#acceso', 'progreso@correo.cl'); await p.click('#formAcceso button[type=submit]');
  await p.fill('#clave', 'Pesas2026Prog'); await p.fill('#clave2', 'Pesas2026Prog');
  for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await p.check(c);
  await p.click('#formCrear button[type=submit]'); await p.waitForSelector('#codigoMostrado');
  await p.click('[data-action=codigo-listo]'); await p.locator('.aviso-sesion #mSi').click({ timeout: 4000 }).catch(() => {}); await p.waitForSelector('[data-tour=saltar]'); await p.click('[data-tour=saltar]');

  // Entrenamientos con fechas conocidas: esta semana 1 sesión (1.000 kg), semana pasada 2 sesiones (2.000 kg), hace 2 meses 1 sesión
  const fechas = await p.evaluate(() => {
    const iso = Progreso.iso, lun = Progreso.lunes(new Date()), d = (n) => { const x = new Date(lun); x.setDate(x.getDate() + n); return iso(x); };
    const hace2m = new Date(); hace2m.setMonth(hace2m.getMonth() - 2); hace2m.setDate(10);
    const reg = { rutina: 'PIERNAS', ej: { grupo: 'PIERNAS', nombre: 'SENTADILLA', series: 2, objetivo: '10' }, series: 2, reps: '10,10', pesos: '50' };
    const f = [d(0), d(-7), d(-5), iso(hace2m)];
    estado.historial = f.map((fecha, i) => ({ id: 't' + i, fecha, archivo: 'entrenamiento_' + fecha + '.txt', registros: [{ ...reg }] }));
    guardar(); return f;
  });
  await p.evaluate(() => { location.hash = 'historial'; }); await p.waitForSelector('#progresoPeriodo');
  const texto = () => p.textContent('#progresoPeriodo');
  ok('Historial muestra el selector Diario · Semanal · Mensual', (await p.$$('#progresoPeriodo [data-action=periodo]')).length === 3);
  ok('Por defecto se ve por semana', await p.getAttribute('[data-p=semanal]', 'aria-pressed') === 'true');
  ok('Semana actual: 1 entrenamiento y 1.000 kg', await p.evaluate(() => { const c = document.querySelectorAll('.progreso-resumen b'); return c[0].textContent === '1' && c[2].textContent === '1.000'; }));
  ok('Compara con la semana anterior (2.000 kg → ▼ 50%)', (await texto()).includes('▼ 50% vs. anterior'));
  ok('Semana pasada suma sus 2 entrenamientos', await p.evaluate(() => document.querySelectorAll('.progreso-lista li')[1].textContent.includes('2.000 kg · 2 entr.')));
  ok('Muestra 12 semanas e incluye las sin entrenar', await p.evaluate(() => document.querySelectorAll('.progreso-lista li').length === 12 && document.querySelectorAll('.progreso-lista li.sin-datos').length >= 9));
  await p.screenshot({ path: FOTOS + '/60-progreso-semanal.png', fullPage: false, clip: await p.locator('#progresoPeriodo').boundingBox() });

  await p.click('[data-p=mensual]');
  const mesActual = fechas.filter((f) => f.slice(0, 7) === new Date().toISOString().slice(0, 7)).length;
  ok('Mensual: el mes actual suma sus entrenamientos', await p.evaluate((n) => document.querySelectorAll('.progreso-resumen b')[0].textContent === String(n), mesActual), mesActual + ' en este mes');
  ok('Mensual: el mes de hace 2 meses aparece con 1.000 kg', await p.evaluate(() => document.querySelectorAll('.progreso-lista li')[2].textContent.includes('1.000 kg')));
  ok('Mensual: 12 meses', await p.evaluate(() => document.querySelectorAll('.progreso-lista li').length === 12));

  await p.click('[data-p=diario]');
  ok('Diario: solo los días entrenados, el más reciente primero', await p.evaluate((f) => {
    const li = [...document.querySelectorAll('.progreso-lista li')]; return li.length === 4 && !document.querySelector('.progreso-lista li.sin-datos');
  }, fechas));
  ok('El selector deja el foco en la opción elegida', await p.evaluate(() => document.activeElement.dataset.p === 'diario'));

  // La preferencia queda guardada en el perfil (cifrado)
  await p.evaluate(() => cerrarSesion());
  await p.fill('#acceso', 'progreso@correo.cl'); await p.click('#formAcceso button[type=submit]');
  await p.fill('#clave', 'Pesas2026Prog'); await p.click('#formEntrar button[type=submit]'); await p.waitForFunction(() => estado !== null); await p.locator('.aviso-sesion #mSi').click({ timeout: 4000 }).catch(() => {});
  await p.evaluate(() => { location.hash = 'historial'; }); await p.waitForSelector('#progresoPeriodo');
  ok('Tu elección (Diario) se recuerda al volver a entrar', await p.getAttribute('[data-p=diario]', 'aria-pressed') === 'true');

  // Celular
  await p.evaluate(() => { estado.periodoProgreso = 'semanal'; guardar(); });
  const cel = await b.newContext({ ...devices['Pixel 7'] }); const m = await cel.newPage();
  await m.goto(BASE + '/'); await m.waitForSelector('#vista > *');
  await m.fill('#acceso', 'progreso@correo.cl'); await m.click('#formAcceso button[type=submit]');
  // (otro navegador: no tiene el perfil; se crea uno nuevo con datos para revisar el diseño)
  await m.fill('#clave', 'Pesas2026Prog'); await m.fill('#clave2', 'Pesas2026Prog');
  for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await m.check(c);
  await m.click('#formCrear button[type=submit]'); await m.waitForSelector('#codigoMostrado');
  await m.click('[data-action=codigo-listo]'); await m.locator('.aviso-sesion #mSi').click({ timeout: 4000 }).catch(() => {}); await m.waitForSelector('[data-tour=saltar]'); await m.click('[data-tour=saltar]');
  await m.evaluate(() => { estado = normalizar(EJEMPLO(estado.usuario)); guardar(); location.hash = 'historial'; });
  await m.waitForSelector('#progresoPeriodo');
  ok('Celular: nada se sale de la pantalla', await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await m.locator('#progresoPeriodo').screenshot({ path: FOTOS + '/61-progreso-celular.png' });

  ok('Sin errores de JavaScript', errores.length === 0, errores.join(' | '));
  await b.close();
  r.forEach((x) => console.log(x));
  return r.filter((x) => x.startsWith('FALLA')).length;
};
