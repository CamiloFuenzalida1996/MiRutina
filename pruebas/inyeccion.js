// Inyección de código (XSS): pone textos maliciosos en todos los campos que escribe la persona
// (nombre, rutinas, ejercicios, entrenamiento libre, informes, respaldos) y revisa cada pantalla:
// ninguno debe convertirse en etiquetas o atributos HTML reales.
const { chromium } = require('playwright');

const MALO = '"><img src=x id=xss1 onerror="window.__xss=1"><svg onload="window.__xss=2" id=xss2></svg><script id=xss3>window.__xss=3</script>\'><a href="javascript:window.__xss=4" id=xss4>x</a>';

module.exports = async (BASE, FOTOS) => {
  const r = [];
  const ok = (n, c, d) => r.push((c ? 'OK    ' : 'FALLA ') + n + (d !== undefined ? '  [' + d + ']' : ''));
  const b = await chromium.launch(); const errores = [];
  try {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    p.on('pageerror', (e) => errores.push(e.message));
    p.on('dialog', (d) => { errores.push('diálogo inesperado: ' + d.message()); d.dismiss(); });
    await p.goto(BASE + '/'); await p.waitForSelector('#vista > *');
    ok('La página declara una política de seguridad de contenido (CSP) sin scripts en línea libres',
      await p.evaluate(() => { const m = document.querySelector('meta[http-equiv="Content-Security-Policy"]'); return !!m && /script-src 'self' 'sha256-/.test(m.content) && !/script-src[^;]*'unsafe-inline'/.test(m.content) && /object-src 'none'/.test(m.content); }));
    await p.click('[data-action=ir-acceso]').catch(() => {});
    await p.fill('#acceso', 'xss.prueba@correo.cl'); await p.click('#formAcceso button[type=submit]');
    await p.fill('#clave', 'Segura2026Xss'); await p.fill('#clave2', 'Segura2026Xss');
    for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await p.check(c);
    await p.click('#formCrear button[type=submit]'); await p.waitForSelector('#codigoMostrado');
    await p.click('[data-action=codigo-listo]'); await p.locator('.aviso-sesion #mSi').click({ timeout: 4000 }).catch(() => {});
    await p.locator('[data-tour=saltar]').click({ timeout: 4000 }).catch(() => {});
    await p.evaluate(async (m) => {
      estado.usuario.nombre = m; estado.usuario.apellido = m;
      estado.rutinas.push({ nombre: m.slice(0, 60), objetivo: m, ejercicios: [{ grupo: m.slice(0, 40), nombre: m.slice(0, 60), series: 3, objetivo: '8' }] });
      const reg = { rutina: m.slice(0, 60), ej: { grupo: m.slice(0, 40), nombre: m.slice(0, 60), series: 2, objetivo: '8' }, series: 2, reps: '8,8', pesos: '40,40' };
      estado.historial.push({ id: 'x1', fecha: '2026-12-01', archivo: 'entrenamiento_2026-12-01.txt', nombreLibre: m, registros: [reg, { ...reg, rutina: LIBRE }] });
      estado.historial.push({ id: 'x2', fecha: '2026-12-08', archivo: 'entrenamiento_2026-12-08.txt', registros: [{ ...reg, pesos: '45,45' }] });
      estado.reco = 'INFORME ' + m + '\n\n' + m; estado.recoFecha = m; estado.agente = true;
      await guardar();
    }, MALO);
    const revisar = () => p.evaluate(() => ({ xss: window.__xss || 0, elementos: document.querySelectorAll('#xss1,#xss2,#xss3,#xss4,img[src="x"]').length,
      atributos: [...document.querySelectorAll('*')].filter((e) => [...e.attributes].some((a) => /^on/i.test(a.name) || /^javascript:/i.test(a.value))).length }));
    const fallas = [];
    for (const s of ['inicio', 'entrenar', 'rutinas', 'historial', 'mejoras', 'perfil']) {
      await p.evaluate((x) => { ui.abiertos = new Set(['x1', 'x2']); location.hash = x; render(); }, s);
      await p.waitForTimeout(150);
      const v = await revisar(); if (v.xss || v.elementos || v.atributos) fallas.push(s + ':' + JSON.stringify(v));
    }
    ok('Ninguna pantalla convierte los textos en HTML (inicio, entrenar, rutinas, historial, mejoras, perfil)', !fallas.length, fallas.join(' | '));
    // Gráficos y récords con el nombre malicioso
    await p.evaluate(() => { location.hash = 'historial'; render(); });
    const v2 = await revisar();
    ok('Récords y gráficos escapan los nombres de ejercicios', !v2.xss && !v2.elementos && !v2.atributos && await p.locator('#records').count() === 1, JSON.stringify(v2));
    // Entrenar con la rutina maliciosa
    await p.evaluate(() => { location.hash = 'entrenar'; render(); });
    await p.locator('#formInicioSesion button[type=submit]').click({ timeout: 3000 }).catch(() => {});
    await p.waitForTimeout(300);
    const v3 = await revisar();
    ok('Al entrenar, el ejercicio con nombre malicioso se muestra como texto', !v3.xss && !v3.elementos && !v3.atributos, JSON.stringify(v3));
    // Ventanas (modales) con textos del usuario
    await p.evaluate((m) => { confirmar({ titulo: m, texto: m }); }, MALO);
    const v4 = await revisar(); await p.keyboard.press('Escape');
    ok('Las ventanas de confirmación escapan el texto', !v4.xss && !v4.elementos && !v4.atributos, JSON.stringify(v4));
    // Avisos
    await p.evaluate((m) => aviso(m), MALO);
    const v5 = await revisar();
    ok('Los avisos muestran el texto sin interpretarlo', !v5.xss && !v5.elementos && !v5.atributos, JSON.stringify(v5));
    // Exportar: el Excel y el PDF escapan los textos
    const sano = await p.evaluate(() => { const z = Exportar.xlsx(Exportar.hojasHistorial(estado.historial)); const t = new TextDecoder().decode(z); return !/<img|<script|<svg/.test(t) && /&lt;img/.test(t); });
    ok('El Excel escapa los textos (no lleva etiquetas)', sano);
    ok('Sin errores ni diálogos inesperados', !errores.length, errores.join(' | '));
    await p.screenshot({ path: FOTOS + '/inyeccion.png' });
  } catch (e) {
    ok('Prueba de inyección sin errores inesperados', false, e.message);
  } finally { await b.close(); }
  console.log(r.join('\n'));
  return r.filter((x) => x.startsWith('FALLA')).length;
};
