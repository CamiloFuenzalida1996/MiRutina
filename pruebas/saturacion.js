// Prueba de saturación de Mi Rutina web: miles de entrenamientos, almacenamiento lleno,
// textos extremos, XSS, celular, dos pestañas, doble toque y navegador sin almacenamiento.
const { chromium, devices } = require('playwright');
let BASE, FOTOS;
const r = [];
const ok = (n, c, d) => { r.push((c ? 'OK    ' : 'FALLA ') + n + (d !== undefined ? '  [' + d + ']' : '')); };

async function crearPerfil(p, contacto, clave) {
  await p.goto(BASE + '/'); await p.waitForSelector('#vista > *');
  await p.fill('#acceso', contacto); await p.click('#formAcceso button[type=submit]');
  await p.waitForSelector('#formCrear');
  await p.fill('#clave', clave); await p.fill('#clave2', clave);
  for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await p.check(c);
  await p.click('#formCrear button[type=submit]'); await p.waitForSelector('#codigoMostrado');
  await p.click('[data-action=codigo-listo]'); await p.waitForFunction(() => estado !== null); await p.locator('.aviso-sesion #mSi').click({ timeout: 4000 }).catch(() => {}); await p.waitForSelector('[data-tour=saltar]'); await p.click('[data-tour=saltar]');
}
// Lee lo que quedó guardado en el navegador (los datos están cifrados: se descifran con la sesión abierta).
const LEER_GUARDADO = async (id) => {
  const a = JSON.parse(localStorage.getItem('mirutina-web-v3'));
  const pf = a.perfiles[id || almacen.activo];
  return JSON.parse(await Seguridad.descifrar(pf.cifrado));
};
async function medir(p, fn) { const t = Date.now(); await fn(); return Date.now() - t; }

// Genera N entrenamientos con R rutinas grandes (en la página, para usar su modelo).
const GENERAR = ({ sesiones, rutinas, ejercicios }) => {
  const G = ['PECHO', 'ESPALDA', 'PIERNAS', 'HOMBROS', 'BÍCEPS', 'TRÍCEPS', 'CORE', 'GLÚTEOS'];
  estado.rutinas = Array.from({ length: rutinas }, (_, i) => ({
    nombre: 'RUTINA ' + (i + 1) + ' ' + G[i % G.length], objetivo: i % 2 ? 'FUERZA' : 'HIPERTROFIA',
    ejercicios: Array.from({ length: ejercicios }, (_, j) => ({ grupo: G[(i + j) % G.length], nombre: 'EJERCICIO ' + (j + 1) + ' DE R' + (i + 1), series: 3 + (j % 3), objetivo: j % 5 === 4 ? 'FALLO' : (j % 2 ? '8-12' : '10') })),
  }));
  const inicio = new Date(); inicio.setDate(inicio.getDate() - sesiones);
  estado.historial = Array.from({ length: sesiones }, (_, k) => {
    const d = new Date(inicio); d.setDate(d.getDate() + k);
    const fecha = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const usadas = [estado.rutinas[k % rutinas], estado.rutinas[(k + 1) % rutinas]];
    const registros = usadas.flatMap((ru) => ru.ejercicios.map((e, j) => {
      if ((k + j) % 17 === 0) return { rutina: ru.nombre, ej: { ...e }, series: 0, reps: '-', pesos: '-' };
      const s = e.series, peso = 20 + j * 5 + Math.floor(k / 10) * 2.5;
      return { rutina: ru.nombre, ej: { ...e }, series: s, reps: Array(s).fill(10 - (k % 3)).join(','), pesos: Array(s).fill(peso).join(',') };
    }));
    return { id: 'q' + k, fecha, archivo: 'entrenamiento_' + fecha + '.txt', registros };
  });
  return guardar();
};

const entrarCon = async (pg, contacto) => { await pg.fill('#acceso', contacto); await pg.click('#formAcceso button[type=submit]'); await pg.waitForSelector('#formEntrar'); };
module.exports = async (base, fotos) => {
  BASE = base; FOTOS = fotos; r.length = 0;
  const b = await chromium.launch();

  // ---------------------------------------------------------------- 1. Carga extrema
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } });
  const p = await ctx.newPage(); const errores = [];
  p.on('pageerror', (e) => errores.push(e.message));
  await crearPerfil(p, 'usuario.prueba@correo.cl', 'Pesas2026x');
  await p.evaluate(() => { window.__xss = 0; });

  // 1a. Volumen normal-alto: 3 años de entrenamientos
  let resultado = await p.evaluate(GENERAR, { sesiones: 1100, rutinas: 12, ejercicios: 10 });
  let tam = await p.evaluate(() => localStorage.getItem('mirutina-web-v3').length);
  await p.reload(); await p.waitForFunction(() => estado !== null, null, { timeout: 20000 }); // la sesión queda abierta al recargar
  ok('1.100 entrenamientos (3 años) se guardan y sobreviven a recargar', await p.evaluate(() => estado.historial.length === 1100), (tam / 1e6).toFixed(2) + ' M caracteres');
  for (const [sec, lim] of [['inicio', 500], ['entrenar', 500], ['rutinas', 500], ['historial', 1500], ['mejoras', 1500], ['perfil', 500]]) {
    const t = await medir(p, () => p.evaluate((s) => { location.hash = s; render(); }, sec));
    ok('Abrir ' + sec + ' con 1.100 entrenamientos en menos de ' + lim + ' ms', t < lim, t + ' ms');
  }
  await p.evaluate(() => { location.hash = 'historial'; });
  const items = await p.evaluate(() => document.querySelectorAll('.sesion-item').length);
  ok('Historial no dibuja miles de tarjetas a la vez', items <= 100, items + ' tarjetas');
  await p.evaluate(() => { ui.filtroFecha = '1999-01-01'; render(); });
  const largo = await p.evaluate(() => (document.querySelector('#vista .card p.muted') || {}).textContent?.length || 0);
  ok('Buscar una fecha sin entrenamientos no muestra una lista gigante de fechas', largo < 600, largo + ' caracteres');
  await p.evaluate(() => { ui.filtroFecha = ''; location.hash = 'mejoras'; render(); });
  const t2 = await medir(p, () => p.evaluate(() => { ui.tipoInforme = 'completo'; document.querySelector('#formInforme').requestSubmit(); }));
  ok('Informe completo de 1.100 entrenamientos en menos de 3 s', t2 < 3000 && await p.evaluate(() => estado.reco && estado.reco.includes('ANÁLISIS DE MI COACH')), t2 + ' ms');
  const checks = await p.evaluate(() => document.querySelectorAll('.lista-check input').length);
  ok('Mejoras no dibuja miles de casillas a la vez', checks <= 120, checks + ' casillas');
  await p.screenshot({ path: FOTOS + '/30-mejoras-saturada.png' });

  // 1b. Hasta llenar el almacenamiento del navegador
  resultado = await p.evaluate(GENERAR, { sesiones: 9000, rutinas: 30, ejercicios: 15 });
  const guardado = await p.evaluate(async (f) => { try { return (await eval('(' + f + ')')()).historial.length; } catch (e) { return -1; } }, LEER_GUARDADO.toString());
  const avisoLleno = await p.evaluate(() => document.body.textContent);
  ok('Almacenamiento lleno: la app avisa en vez de perder datos en silencio', guardado === 9000 || /almacenamiento de este navegador está lleno/.test(avisoLleno), 'guardados ' + guardado + ' de 9000');
  ok('Almacenamiento lleno: guardar() informa el fallo', resultado === false || guardado === 9000, String(resultado));
  await p.evaluate(GENERAR, { sesiones: 300, rutinas: 6, ejercicios: 8 });

  // ---------------------------------------------------------------- 2. Textos extremos y XSS
  await p.evaluate(() => { window.__xss = 0; location.hash = 'rutinas'; render(); });
  await p.click('[data-action=nueva-rutina]');
  await p.fill('#rNombre', '<img src=x onerror=window.__xss=1>');
  await p.fill('#rObjetivo', '"><svg onload=window.__xss=2>');
  await p.fill('#eg0', '<b>GRUPO</b>'); await p.fill('#en0', 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
  await p.click('#formRutina button[type=submit]');
  await p.evaluate(() => { location.hash = 'entrenar'; render(); });
  await p.waitForTimeout(300);
  ok('Nombres con HTML no ejecutan código (XSS)', await p.evaluate(() => window.__xss === 0 && !document.querySelector('#vista img[src="x"]')));

  // ---------------------------------------------------------------- 3. Celular Android con datos
  const movil = await b.newContext({ ...devices['Pixel 7'] });
  const pm = await movil.newPage(); pm.on('pageerror', (e) => errores.push('móvil: ' + e.message));
  await crearPerfil(pm, '9 8765 4321', 'Movil2026x');
  await pm.evaluate(GENERAR, { sesiones: 400, rutinas: 8, ejercicios: 12 });
  await pm.evaluate(() => { estado.rutinas[0].nombre = 'RUTINA_CON_UN_NOMBRE_LARGUISIMO_SIN_ESPACI'; estado.rutinas[0].ejercicios[0].nombre = 'EJERCICIOCONNOMBREMUYLARGOSINESPACIOSPARAROMPERELDISENO123'; guardar(); });
  let desborde = [];
  for (const sec of ['inicio', 'entrenar', 'rutinas', 'historial', 'mejoras', 'perfil']) {
    await pm.evaluate((s) => { location.hash = s; render(); }, sec);
    if (sec === 'entrenar') { await pm.evaluate(() => { if (!estado.borrador) document.querySelector('#formInicioSesion').requestSubmit(); }); await pm.evaluate(() => { ui.rutinaActiva = estado.rutinas[0].nombre; render(); }); }
    if (sec === 'historial') await pm.evaluate(() => { const b = document.querySelector('[data-action=alternar]'); if (b) b.click(); });
    const ancho = await pm.evaluate(() => Math.max(document.documentElement.scrollWidth, innerWidth) - screen.width);
    if (ancho > 1) desborde.push(sec + ' +' + ancho + 'px');
  }
  ok('Celular: ninguna sección se sale de la pantalla, aun con nombres larguísimos', !desborde.length, desborde.join(', ') || 'sin desborde');
  await pm.evaluate(() => { location.hash = 'entrenar'; render(); });
  await pm.screenshot({ path: FOTOS + '/31-android-entrenar.png' });
  await pm.evaluate(() => { location.hash = 'perfil'; render(); });
  ok('Android: enlace para descargar la app siempre visible en Perfil', await pm.evaluate(() => !!document.querySelector('[data-action=instalar-app], .instalar a, .instalar button')));
  await pm.screenshot({ path: FOTOS + '/32-android-perfil.png', fullPage: false });

  // ---------------------------------------------------------------- 4. Dos pestañas a la vez
  const t1 = await b.newContext(); const a1 = await t1.newPage(); await crearPerfil(a1, 'pestanas@correo.cl', 'Pestana2026');
  await a1.evaluate(() => { estado.rutinas.push({ nombre: 'BASE', objetivo: 'X', ejercicios: [{ grupo: 'G', nombre: 'E', series: 3, objetivo: '10' }] }); guardar(); });
  const a2 = await t1.newPage(); await a2.goto(BASE + '/'); await a2.waitForSelector('#vista > *'); await a2.waitForFunction(() => estado !== null); // entra sola: sesión recordada
  ok('Otra pestaña del mismo navegador entra sola con la sesión abierta', await a2.evaluate(() => estado.rutinas.some((r) => r.nombre === 'BASE')));
  await a2.evaluate(async () => { estado.rutinas.push({ nombre: 'DESDE PESTAÑA 2', objetivo: 'X', ejercicios: [{ grupo: 'G', nombre: 'E', series: 3, objetivo: '10' }] }); await guardar(); });
  await a1.waitForTimeout(400);
  await a1.evaluate(async () => { estado.rutinas.push({ nombre: 'DESDE PESTAÑA 1', objetivo: 'X', ejercicios: [{ grupo: 'G', nombre: 'E', series: 3, objetivo: '10' }] }); await guardar(); });
  const finales = await a1.evaluate(async (f) => (await eval('(' + f + ')')()).rutinas.map((x) => x.nombre).join(', '), LEER_GUARDADO.toString());
  ok('Dos pestañas abiertas: ninguna borra lo que guardó la otra', finales.includes('DESDE PESTAÑA 2') && finales.includes('DESDE PESTAÑA 1'), finales);

  // ---------------------------------------------------------------- 5. Doble toque con contraseña equivocada
  const d1 = await b.newContext(); const dp = await d1.newPage(); await crearPerfil(dp, 'dobletoque@correo.cl', 'Toque2026x');
  await dp.evaluate(() => cerrarSesion()); await entrarCon(dp, 'dobletoque@correo.cl');
  await dp.fill('#clave', 'Mala2026x');
  await dp.evaluate(() => { const f = document.querySelector('#formEntrar'); f.requestSubmit(); f.requestSubmit(); });
  await dp.waitForTimeout(1500);
  const fallidos = await dp.evaluate(() => JSON.parse(localStorage.getItem('mirutina-credenciales'))[idPerfil('correo', 'dobletoque@correo.cl')].fallidos);
  ok('Doble toque en "Entrar" cuenta un solo intento fallido', fallidos === 1, fallidos + ' intento(s)');

  // ---------------------------------------------------------------- 6. Navegador que bloquea el almacenamiento
  const bl = await b.newContext(); await bl.addInitScript(() => {
    Storage.prototype.setItem = function () { throw new DOMException('bloqueado', 'SecurityError'); };
  });
  const bp = await bl.newPage(); const errBl = []; bp.on('pageerror', (e) => errBl.push(e.message));
  await bp.goto(BASE + '/'); await bp.waitForSelector('#vista > *'); await bp.fill('#acceso', 'bloqueado@correo.cl'); await bp.click('#formAcceso button[type=submit]');
  await bp.fill('#clave', 'Bloqueo2026'); await bp.fill('#clave2', 'Bloqueo2026'); for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await bp.check(c);
  await bp.click('#formCrear button[type=submit]'); await bp.waitForTimeout(1500);
  const txt = await bp.evaluate(() => document.body.textContent);
  ok('Navegador sin almacenamiento: avisa que no se guardarán los datos (no queda colgada)', /no (se )?(puede|pueden|podrán) guardar|bloquea el almacenamiento/i.test(txt) && !errBl.length, errBl.join(' | ') || 'sin errores');

  ok('Sin errores de JavaScript en toda la prueba', !errores.length, errores.slice(0, 3).join(' | '));
  console.log(r.join('\n'));
  await b.close();
  return r.filter((x) => x.startsWith('FALLA')).length;
};
