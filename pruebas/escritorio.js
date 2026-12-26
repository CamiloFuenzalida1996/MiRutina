// Interfaz de la app de escritorio: la misma index.html, adaptada (herramientas/sincronizar-escritorio.js),
// con un puente de Java simulado. Comprueba que las funciones nuevas usan el puente y no el navegador.
const fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require('playwright');
const { adaptar } = require('../herramientas/sincronizar-escritorio.js');
const RAIZ = path.join(__dirname, '..');

const PUENTE = `window.__MIRUTINA__ = { claves: {} };
(() => {
  const cuentas = {}, J = JSON.stringify, a64 = (t) => btoa(unescape(encodeURIComponent(t))), de64 = (t) => decodeURIComponent(escape(atob(t)));
  let sesion = null; window.__java = { guardados: 0, llamadas: [] };
  const nota = (n) => window.__java.llamadas.push(n);
  window.javaApp = {
    guardar: (t) => { window.__java.guardados++; window.__java.ultimo = t; return "ok"; },
    copiar: () => "ok", registrarError: (m) => { nota("error:" + m); },
    estadoClave: (id) => J({ tiene: !!cuentas[id], bloqueo: 0 }),
    crearClave: (id, clave) => { cuentas[id] = clave; sesion = id; return J({ ok: true, codigo: "ABCD-EFGH-JKLM" }); },
    entrar: (id, clave) => (cuentas[id] === clave ? (sesion = id, J({ ok: true })) : J({ ok: false, mensaje: "Contraseña incorrecta." })),
    recuperarClave: () => J({ ok: false, mensaje: "no" }), renombrarCuenta: () => J({ ok: true }), cambiarClave: () => J({ ok: true }),
    cifrar: (t) => (sesion ? "mr1:n:x:" + a64(t) : null),
    descifrar: (t) => (sesion ? de64(String(t).split(":")[3]) : null),
    verificarClave: (c) => J(cuentas[sesion] === c ? { ok: true } : { ok: false, mensaje: "Contraseña incorrecta." }),
    crearRespaldo: (clave, datos) => { nota("crearRespaldo");
      if (cuentas[sesion] !== clave) return J({ ok: false, mensaje: "Contraseña incorrecta." });
      window.__java.respaldo = J({ app: "Mi Rutina", tipo: "respaldo", version: 1, creado: "2026-11-13T12:00:00Z", cifrado: { vueltas: 600000, sal: "AAAAAAAAAAA=", iv: "AAAAAAAA" }, datos: a64(clave + "\\n" + datos) });
      return J({ ok: true, ruta: "C:\\\\Users\\\\Prueba\\\\Downloads\\\\respaldo_mirutina_2026-11-13_120000.json" }); },
    abrirRespaldo: (clave, texto) => { nota("abrirRespaldo"); const p = de64(JSON.parse(texto).datos), i = p.indexOf("\\n");
      return p.slice(0, i) === clave ? J({ ok: true, datos: p.slice(i + 1) }) : J({ ok: false, mensaje: "La contraseña no corresponde a este respaldo, o el archivo está dañado." }); },
    exportarDatos: () => J({ ok: true, ruta: "C:\\\\Users\\\\Prueba\\\\Downloads\\\\mis_datos.json" }),
    eliminarCuenta: () => J({ ok: true }), perfilEnSesion: () => sesion, salir: () => { sesion = null; nota("salir"); },
    estadoIA: () => J({ activa: false }), consultarIA: () => {},
  };
})();`;

module.exports = async (BASE) => {
  const r = [];
  const ok = (n, c, d) => r.push((c ? 'OK    ' : 'FALLA ') + n + (d !== undefined ? '  [' + d + ']' : ''));
  const adaptada = adaptar(fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8'));
  ok('La copia de escritorio carga datos.js antes del programa y no lleva la política del sitio', adaptada.indexOf('<script src="datos.js"></script>') > 0 && adaptada.indexOf('<script src="datos.js"></script>') < adaptada.indexOf('"use strict"') && !/Content-Security-Policy/.test(adaptada));
  const copia = path.join(RAIZ, '..', 'mirutina-app', 'src', 'main', 'resources', 'web', 'index.html');
  if (fs.existsSync(copia)) ok('La app de escritorio tiene la interfaz al día (si falla: npm run escritorio)', fs.readFileSync(copia, 'utf8') === adaptada);

  const b = await chromium.launch(); const errores = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 840 } }); const p = await ctx.newPage();
  p.on('pageerror', (e) => errores.push(e.message));
  await ctx.route(BASE + '/', (ruta) => ruta.fulfill({ contentType: 'text/html; charset=utf-8', body: adaptada }));
  await ctx.route(BASE + '/datos.js', (ruta) => ruta.fulfill({ contentType: 'text/javascript', body: PUENTE }));
  await p.clock.install();
  await p.goto(BASE + '/'); await p.waitForSelector('#vista > *');

  ok('Se reconoce como app de escritorio y no ofrece instalar ni registra service worker', await p.evaluate(async () => Disco.escritorio && !document.querySelector('#descargaMovil:not([hidden])') && (!navigator.serviceWorker || (await navigator.serviceWorker.getRegistrations()).length === 0)));
  ok('Muestra la portada con el tutorial', await p.evaluate(() => /tutorial/i.test(document.body.innerText) && !!document.querySelector('#acceso')));

  await p.fill('#acceso', 'pc@correo.cl'); await p.click('#formAcceso button[type=submit]');
  await p.fill('#clave', 'Escritorio2026A'); await p.fill('#clave2', 'Escritorio2026A');
  for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await p.check(c);
  await p.click('#formCrear button[type=submit]'); await p.waitForSelector('#codigoMostrado');
  await p.click('[data-action=codigo-listo]'); await p.waitForSelector('[data-tour=saltar]');
  ok('No aparece el aviso de «sesión abierta» (en el computador la sesión no se recuerda)', !(await p.isVisible('.aviso-sesion')));
  await p.click('[data-tour=saltar]');
  ok('Los datos se guardan cifrados a través de Java', await p.evaluate(() => window.__java.guardados > 0 && /mr1:/.test(window.__java.ultimo) && localStorage.length === 0));

  // Rutina con pesas y cardio, y entrenamiento libre
  await p.evaluate(() => { location.hash = 'rutinas'; render(); }); await p.click('[data-action=nueva-rutina]').catch(() => {});
  ok('El formulario de rutina ofrece Pesas / Cardio', await p.evaluate(() => { const t = [...document.querySelectorAll('[data-action=tipo-ej]')].map((x) => x.textContent.trim()); return t.includes('Pesas') && t.includes('Cardio'); }));
  await p.evaluate(() => { ui.rutinaEditando = null; location.hash = 'entrenar'; render(); });
  await p.click('#formInicioSesion button[type=submit]');
  ok('Entrenar ofrece el entrenamiento libre', await p.evaluate(() => /qué ejercicio estás haciendo|entrenamiento libre/i.test(document.body.innerText)));
  await p.evaluate(() => { estado.borrador = null; estado.rutinas = [{ nombre: 'PC A', objetivo: 'X', ejercicios: [] }]; return guardar(); });

  // Enlaces para compartir: cifra Java, sube el puente y la dirección es la del sitio público
  const enlace = await p.evaluate(async () => {
    const antes = { nube: window.javaApp.nube, plus: estado.plus }, pedidos = [];
    window.javaApp.nube = (id, m, ruta, cuerpo) => { pedidos.push(m + ' ' + ruta + ' ' + cuerpo); setTimeout(() => window.__respuestaNube(id, 201, JSON.stringify({ id: 'AbCdEfGh12345678' })), 0); };
    window.javaApp.cifrarEnlace = (t, c) => JSON.stringify({ ok: true, clave: c || 'k'.repeat(43), datos: 'mr1:n:AAAAAAAAAAAAAAAA:QUJD' });
    estado.plus = { token: 'prueba', correo: '' }; almacen.perfiles[almacen.activo].nube = true;
    estado.rutinas[0].ejercicios = [{ grupo: 'PECHO', nombre: 'PRESS', series: 3, objetivo: '10' }];
    const url = Enlaces.url(await Enlaces.publicar('rutina:PC A', false));
    // Y al revés: se pega un enlace y Java lo abre
    window.javaApp.nube = (id, m, ruta) => { pedidos.push(m + ' ' + ruta); setTimeout(() => window.__respuestaNube(id, 200, JSON.stringify({ datos: 'mr1:n:x:y' })), 0); };
    window.javaApp.abrirEnlace = (c, d) => JSON.stringify(c === 'q'.repeat(43) && d === 'mr1:n:x:y' ? { ok: true, texto: JSON.stringify({ v: 1, q: 'rutina', de: 'Ana', titulo: 'EMPUJE', objetivo: 'FUERZA', ejercicios: [{ grupo: 'PECHO', nombre: 'FONDOS', series: 3, objetivo: 'FALLO' }] }) } : { ok: false });
    ui.creando = false; ir('rutinas'); render(); await new Promise((o) => setTimeout(o, 50)); const boton = !!document.querySelector('[data-action=usar-enlace]');
    acciones['usar-enlace'](); document.querySelector('#uEnlace').value = 'https://mirutinaapp.cl/ver/#AbCdEfGh1234_-78.' + 'q'.repeat(43); document.querySelector('#mSi').click();
    await new Promise((o) => setTimeout(o, 50)); const visto = document.querySelector('.usar-lista')?.innerText || ''; document.querySelector('#mNo')?.click();
    if (antes.nube) window.javaApp.nube = antes.nube; else delete window.javaApp.nube;
    estado.plus = antes.plus; estado.enlaces = []; delete almacen.perfiles[almacen.activo].nube; await guardar();
    return { det: [boton, visto, pedidos.join(' | '), document.querySelector('#capaModal').innerText, document.querySelector('#capaAviso').innerText].join(' ## '), usa: boton && /FONDOS/.test(visto) && pedidos.includes('GET /api/enlace?id=AbCdEfGh1234_-78'), url, pedido: pedidos.find((x) => /enlace/.test(x)) || '' };
  });
  ok('Compartir con enlace: cifra Java y la dirección es la del sitio', enlace.url === 'https://mirutinaapp.cl/ver/#AbCdEfGh12345678.' + 'k'.repeat(43) && /^POST \/api\/enlace \{"datos":"mr1:n:/.test(enlace.pedido), enlace.pedido.slice(0, 50));

  ok('En la app de escritorio se pega el enlace y Java lo abre', enlace.usa, enlace.usa ? undefined : enlace.det);

  // Respaldo por el puente de Java
  await p.evaluate(() => { location.hash = 'perfil'; render(); });
  ok('La tarjeta de respaldo habla de la carpeta Descargas', /Descargas/.test(await p.textContent('#tarjetaRespaldo')));
  await p.click('[data-action=crear-respaldo]'); await p.fill('#mClave', 'NoEsEsta2026'); await p.click('#formModalClave #mSi');
  await p.waitForFunction(() => /Contraseña incorrecta/.test(document.body.innerText));
  ok('Con contraseña incorrecta Java rechaza el respaldo', await p.evaluate(() => !window.__java.respaldo && !estado.ultimoRespaldo));
  await p.click('[data-action=crear-respaldo]'); await p.fill('#mClave', 'Escritorio2026A'); await p.click('#formModalClave #mSi');
  await p.waitForFunction(() => /Respaldo guardado en C:/.test(document.body.innerText));
  ok('El respaldo lo crea Java y se informa dónde quedó', await p.evaluate(() => !!window.__java.respaldo && !!estado.ultimoRespaldo && !/ultimoRespaldo/.test(window.__java.respaldo)));

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mr-esc-')), archivo = path.join(tmp, 'respaldo.json');
  fs.writeFileSync(archivo, await p.evaluate(() => window.__java.respaldo));
  await p.evaluate(() => { estado.rutinas = [{ nombre: 'OTRA', objetivo: '', ejercicios: [] }]; return guardar(); });
  await p.evaluate(() => { location.hash = 'perfil'; render(); });
  await p.setInputFiles('#archivoRespaldo', archivo); await p.fill('#mClave', 'Escritorio2026A'); await p.click('#formModalClave #mSi');
  await p.waitForSelector('#mSi:has-text("Restaurar")'); await p.click('#mSi');
  await p.waitForFunction(() => estado.rutinas[0].nombre === 'PC A');
  ok('Restaurar abre el archivo con Java y recupera los datos', await p.evaluate(() => window.__java.llamadas.includes('abrirRespaldo')));

  // Política y cierre por inactividad
  await p.click('[data-action=ver-legal][data-doc=privacidad]');
  ok('La política describe el cierre automático de sesión del computador', await p.evaluate(() => /20 minutos sin uso/.test(document.body.innerText) && !/La sesión queda abierta en tu dispositivo/.test(document.body.innerText)));
  await p.keyboard.press('Escape'); await p.evaluate(() => { document.querySelector('#capaModal').innerHTML = ''; });
  await p.clock.fastForward('19:00'); 
  ok('A los 19 minutos sin uso la sesión sigue abierta', await p.evaluate(() => estado !== null));
  await p.clock.runFor('02:00'); // runFor ejecuta cada revisión de 30 s (fastForward dispara cada temporizador una sola vez)
  await p.waitForFunction(() => estado === null, null, { timeout: 15000 }).catch(() => {});
  ok('A los 20 minutos sin uso la sesión se cierra sola', await p.evaluate(() => estado === null && window.__java.llamadas.includes('salir')));
  ok('Sin errores de JavaScript', !errores.length && !(await p.evaluate(() => window.__java.llamadas.filter((x) => x.startsWith('error:')).join(' | '))), errores.join(' | '));

  await b.close(); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(r.join('\n'));
  return r.filter((x) => x.startsWith('FALLA')).length;
};
