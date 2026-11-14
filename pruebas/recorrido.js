// Pruebas del recorrido guiado (product tour): aparece solo en la primera entrada de un perfil nuevo,
// resalta lo correcto en cada sección, se maneja con botones y teclado, y no vuelve a aparecer.
const { chromium, devices } = require('playwright');

module.exports = async (BASE, FOTOS) => {
  const r = [];
  const ok = (n, c, d) => r.push((c ? 'OK    ' : 'FALLA ') + n + (d !== undefined ? '  [' + d + ']' : ''));
  const b = await chromium.launch(); const errores = [];
  const crear = async (p, contacto, clave) => {
    await p.goto(BASE + '/'); await p.waitForSelector('#vista > *');
    await p.fill('#acceso', contacto); await p.click('#formAcceso button[type=submit]');
    await p.fill('#clave', clave); await p.fill('#clave2', clave);
    for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await p.check(c);
    await p.click('#formCrear button[type=submit]'); await p.waitForSelector('#codigoMostrado');
    await p.click('[data-action=codigo-listo]'); await p.waitForFunction(() => estado !== null); await p.locator('.aviso-sesion #mSi').click({ timeout: 4000 }).catch(() => {});
  };
  // ¿El foco amarillo está sobre el elemento esperado?
  const enfoca = (p, sel) => p.evaluate((sel) => {
    const f = document.querySelector('.tour-foco').getBoundingClientRect(), e = document.querySelector(sel)?.getBoundingClientRect();
    return !!e && Math.abs(f.left + 6 - e.left) < 3 && Math.abs(f.top + 6 - e.top) < 3 && Math.abs(f.width - 12 - e.width) < 3;
  }, sel);
  const esperaFoco = async (p, sel) => { for (let k = 0; k < 20; k++) { if (await enfoca(p, sel)) return true; await p.waitForTimeout(60); } return false; };
  const globoVisible = (p) => p.evaluate(() => { const g = document.querySelector('.tour-globo').getBoundingClientRect(); return g.top >= 0 && g.left >= 0 && g.bottom <= innerHeight && g.right <= innerWidth; });

  const ctx = await b.newContext({ viewport: { width: 1366, height: 860 } }); const p = await ctx.newPage();
  p.on('pageerror', (e) => errores.push(e.message));
  await crear(p, 'recorrido@correo.cl', 'Pesas2026Tour');
  await p.waitForSelector('.tour-globo');
  ok('Al entrar por primera vez aparece el recorrido', (await p.textContent('#tourPaso')) === 'Paso 1 de 5');
  ok('Paso 1 resalta el resumen de Inicio', await esperaFoco(p, '#resumenInicio') && await p.evaluate(() => location.hash === '#inicio'));
  ok('El globo queda dentro de la pantalla', await globoVisible(p));
  ok('El foco del teclado queda en «Siguiente»', await p.evaluate(() => document.activeElement.dataset.tour === 'siguiente'));
  await p.screenshot({ path: FOTOS + '/50-recorrido-1.png' });
  ok('Mientras dura, el resto de la app no recibe clics', await p.evaluate(() => document.elementFromPoint(120, 300)?.closest('.tour') !== null));

  await p.click('[data-tour=siguiente]');
  ok('Paso 2 lleva a Rutinas y resalta «Nueva rutina»', await esperaFoco(p, '[data-action=nueva-rutina]') && await p.evaluate(() => location.hash === '#rutinas'));
  await p.screenshot({ path: FOTOS + '/51-recorrido-2.png' });
  await p.keyboard.press('ArrowRight');
  ok('Con la flecha → avanza a Entrenar', await esperaFoco(p, '#formInicioSesion') && (await p.textContent('#tourTitulo')).includes('Entrena'));
  await p.keyboard.press('ArrowLeft');
  ok('Con la flecha ← vuelve atrás', await esperaFoco(p, '[data-action=nueva-rutina]'));
  await p.click('[data-tour=siguiente]'); await p.click('[data-tour=siguiente]');
  ok('Paso 4 presenta a Mi Coach en Mejoras', await esperaFoco(p, '#vista .card') && await p.evaluate(() => location.hash === '#mejoras') && (await p.textContent('#tourTitulo')).includes('Mi Coach'));
  await p.click('[data-tour=siguiente]');
  ok('Paso 5 resalta tus datos en Perfil', await esperaFoco(p, '#formPerfil') && (await p.textContent('#tourPaso')) === 'Paso 5 de 5');
  ok('El globo sigue dentro de la pantalla en el último paso', await globoVisible(p));
  await p.screenshot({ path: FOTOS + '/52-recorrido-5.png' });
  await p.click('[data-tour=fin]');
  ok('Al terminar te deja en Rutinas para crear la primera', await p.evaluate(() => location.hash === '#rutinas') && !(await p.$('.tour')));
  ok('Queda marcado como visto (dentro de los datos cifrados)', await p.evaluate(() => estado.tour === 'visto'));

  // Volver a entrar: no aparece
  await p.evaluate(() => cerrarSesion());
  await p.fill('#acceso', 'recorrido@correo.cl'); await p.click('#formAcceso button[type=submit]');
  await p.fill('#clave', 'Pesas2026Tour'); await p.click('#formEntrar button[type=submit]'); await p.waitForFunction(() => estado !== null); await p.locator('.aviso-sesion #mSi').click({ timeout: 4000 }).catch(() => {});
  await p.waitForTimeout(400);
  ok('Al volver a entrar ya no aparece', !(await p.$('.tour')));

  // Repetirlo desde Perfil y saltarlo con Esc
  await p.evaluate(() => { location.hash = 'perfil'; }); await p.waitForSelector('[data-action=ver-recorrido]');
  await p.click('[data-action=ver-recorrido]'); await p.waitForSelector('.tour-globo');
  ok('Se puede repetir desde Perfil', (await p.textContent('#tourPaso')) === 'Paso 1 de 5');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(300);
  ok('Esc cierra el recorrido y vuelves a Perfil', !(await p.$('.tour')) && await p.evaluate(() => location.hash === '#perfil'));

  // Cierre de sesión con el recorrido abierto
  await p.click('[data-action=ver-recorrido]'); await p.waitForSelector('.tour-globo');
  await p.evaluate(() => cerrarSesion()); await p.waitForTimeout(200);
  ok('Si se cierra la sesión, el recorrido desaparece', !(await p.$('.tour')) && await p.isVisible('#formAcceso'));

  // Celular
  const cel = await b.newContext({ ...devices['Pixel 7'] }); const m = await cel.newPage();
  m.on('pageerror', (e) => errores.push('celular: ' + e.message));
  await crear(m, '+56 9 8765 4321', 'Celular2026x'); await m.waitForSelector('.tour-globo');
  ok('Celular: el globo va abajo y cabe en la pantalla', await globoVisible(m) && await m.evaluate(() => document.querySelector('.tour-globo').getBoundingClientRect().bottom > innerHeight - 40));
  await m.click('[data-tour=siguiente]');
  ok('Celular: el elemento resaltado queda a la vista sobre el globo', await esperaFoco(m, '[data-action=nueva-rutina]') &&
    await m.evaluate(() => document.querySelector('[data-action=nueva-rutina]').getBoundingClientRect().bottom < document.querySelector('.tour-globo').getBoundingClientRect().top));
  await m.screenshot({ path: FOTOS + '/53-recorrido-celular.png' });
  ok('Celular: nada se sale de la pantalla', await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  ok('Sin errores de JavaScript', errores.length === 0, errores.join(' | '));
  await b.close();
  r.forEach((x) => console.log(x));
  return r.filter((x) => x.startsWith('FALLA')).length;
};
