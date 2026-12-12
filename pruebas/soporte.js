// Correo de soporte (mirutina344@gmail.com): pantalla de acceso, Perfil, textos legales y páginas públicas.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const CORREO = 'mirutina344@gmail.com';

module.exports = async (BASE) => {
  const r = [];
  const ok = (n, c, d) => r.push((c ? 'OK    ' : 'FALLA ') + n + (d !== undefined ? '  [' + d + ']' : ''));
  const b = await chromium.launch(); const errores = [];
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  p.on('pageerror', (e) => errores.push(e.message));
  await p.goto(BASE + '/'); await p.waitForSelector('#vista > *');
  await p.click('[data-action=ir-acceso]').catch(() => {});
  ok('La pantalla de acceso tiene el enlace a soporte', await p.evaluate((c) => [...document.querySelectorAll('a[href^="mailto:"]')].some((a) => a.href.startsWith('mailto:' + c)), CORREO));
  await p.fill('#acceso', 'soporte.prueba@correo.cl'); await p.click('#formAcceso button[type=submit]');
  await p.fill('#clave', 'Ayuda2026Gimnasio'); await p.fill('#clave2', 'Ayuda2026Gimnasio');
  for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await p.check(c);
  await p.click('#formCrear button[type=submit]'); await p.waitForSelector('#codigoMostrado');
  await p.click('[data-action=codigo-listo]'); await p.locator('.aviso-sesion #mSi').click({ timeout: 4000 }).catch(() => {});
  await p.locator('[data-tour=saltar]').click({ timeout: 4000 }).catch(() => {});
  await p.evaluate(() => { location.hash = 'perfil'; render(); });
  const tarjeta = await p.locator('#tarjetaSoporte').innerText().catch(() => '');
  ok('Perfil tiene «Ayuda y soporte» con el correo', /ayuda y soporte/i.test(tarjeta) && tarjeta.includes(CORREO), tarjeta.slice(0, 80));
  ok('El botón Escribir a soporte existe y el correo se puede copiar', await p.evaluate(() => !!document.querySelector('[data-action=soporte]') && !!document.querySelector('[data-action=copiar-soporte]')));
  ok('Los textos legales de la app usan el correo (sin «completar»)', await p.evaluate((c) => LEGAL.privacidad.html.includes(c) && LEGAL.terminos.html.includes(c) && !/completar/.test(LEGAL.privacidad.html + LEGAL.terminos.html), CORREO));
  ok('En celular Perfil no desborda', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  for (const f of ['privacidad.html', 'terminos.html', 'eliminar-datos.html']) {
    const t = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    ok(f + ' muestra el correo de soporte', t.includes('mailto:' + CORREO) && !/completar: correo/.test(t));
  }
  ok('Sin errores de JavaScript', !errores.length, errores.join(' | '));
  await b.close();
  console.log(r.join('\n'));
  return r.filter((x) => x.startsWith('FALLA')).length;
};
