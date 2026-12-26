// Enlaces para compartir, de punta a punta: servidor real (Pages Functions con Wrangler y base D1 local), una persona que
// comparte desde el celular y otra que abre el enlace sin cuenta y guarda la rutina.
const { chromium } = require('playwright');
const http = require('http'), path = require('path'), fs = require('fs'), os = require('os'), crypto = require('crypto');
const { spawn } = require('child_process');
const RAIZ = path.join(__dirname, '..');
const libre = () => new Promise((ok) => { const s = http.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));

module.exports = async (_BASE, FOTOS) => {
  const r = [];
  const ok = (n, c, d) => r.push((c ? 'OK    ' : 'FALLA ') + n + (d !== undefined ? '  [' + d + ']' : ''));
  const pApp = await libre(), datos = fs.mkdtempSync(path.join(os.tmpdir(), 'mirutina-d1-'));
  const wr = spawn('npx', ['-y', 'wrangler@4.173.1', 'pages', 'dev', '.', '--port', String(pApp), '--ip', '0.0.0.0', '--d1', 'DB', '--persist-to', datos,
    '--binding', 'MP_ACCESS_TOKEN=APP_USR-prueba', 'MP_API=http://127.0.0.1:9', '--show-interactive-dev-session=false'],
  { cwd: RAIZ, detached: true, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' } });
  let salida = ''; wr.stdout.on('data', (x) => { salida += x; }); wr.stderr.on('data', (x) => { salida += x; });
  const ORIGEN = 'http://127.0.0.2:' + pApp, LOCAL = 'http://127.0.0.1:' + pApp;
  const api = (metodo, ruta, d, token, extra = {}) => fetch(LOCAL + ruta, { method: metodo, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...extra },
    body: d ? JSON.stringify(d) : undefined }).then(async (x) => ({ s: x.status, j: await x.json().catch(() => ({})) }));
  const sobre = (n = 4) => 'mr1:n:AAAAAAAAAAAAAAAA:' + 'A'.repeat(n);
  let b;
  try {
    for (let i = 0; i < 120; i++) { try { if ((await fetch(LOCAL + '/api/estado')).status === 401) break; } catch (e) { /* aún no */ } await esperar(1000); }

    // ------------------------------------------------------------ Servidor
    const nueva = async (correo) => (await api('POST', '/api/registro', { correo, clave: 'ClaveDePrueba2026', acepta: true })).j.token;
    const a = await nueva('uno@correo.cl'), c = await nueva('dos@correo.cl');
    ok('Sin cuenta no se crean enlaces', (await api('POST', '/api/enlace', { datos: sobre() })).s === 401);
    let x = await api('POST', '/api/enlace', { datos: sobre() }, a); const id = x.j.id;
    ok('Con cuenta gratis se crea un enlace', x.s === 201 && /^[\w-]{16}$/.test(id), x.s);
    x = await api('GET', '/api/enlace?id=' + id);
    ok('Cualquiera con el enlace recibe la copia cifrada, y nada de la cuenta', x.s === 200 && x.j.datos === sobre() && Object.keys(x.j).join() === 'datos');
    ok('Rechaza lo que no viene cifrado o tiene otra forma', (await Promise.all([{ datos: '{"rutina":"PECHO"}' }, { datos: 5 }, {}, { datos: sobre(), id: '../x' }, { datos: sobre(), id: 7 }].map((d) => api('POST', '/api/enlace', d, a)))).every((y) => y.s === 400));
    ok('Rechaza copias demasiado grandes', [400, 413].includes((await api('POST', '/api/enlace', { datos: sobre(250000) }, a)).s));
    ok('Otra cuenta no puede cambiar ni desactivar un enlace ajeno', (await api('POST', '/api/enlace', { id, datos: sobre(8) }, c)).s === 404 && (await api('POST', '/api/enlace/borrar', { id }, c)).s === 200
      && (await api('GET', '/api/enlace?id=' + id)).j.datos === sobre());
    ok('Su dueño sí lo actualiza', (await api('POST', '/api/enlace', { id, datos: sobre(8) }, a)).s === 200 && (await api('GET', '/api/enlace?id=' + id)).j.datos === sobre(8));
    ok('Otro sitio web no puede crear enlaces con tu sesión', (await api('POST', '/api/enlace', { datos: sobre() }, a, { Origin: 'https://otro.com' })).s === 403);
    ok('Un enlace mal escrito o inexistente responde claro', (await api('GET', '/api/enlace?id=corto')).s === 400 && (await api('GET', '/api/enlace')).s === 400 && (await api('GET', '/api/enlace?id=' + 'z'.repeat(16))).s === 404);
    const muchos = await Promise.all(Array.from({ length: 60 }, () => api('POST', '/api/enlace', { datos: sobre() }, c)));
    ok('60 enlaces a la vez: quedan 50 activos y el resto avisa', muchos.filter((y) => y.s === 201).length === 50 && muchos.filter((y) => y.s === 409).length === 10, muchos.filter((y) => y.s === 201).length);
    ok('Desactivarlo lo borra', (await api('POST', '/api/enlace/borrar', { id }, a)).s === 200 && (await api('GET', '/api/enlace?id=' + id)).s === 404);
    const otro = muchos.find((y) => y.s === 201).j.id; await api('POST', '/api/borrar', { clave: 'ClaveDePrueba2026' }, c);
    ok('Al eliminar la cuenta, sus enlaces dejan de funcionar', (await api('GET', '/api/enlace?id=' + otro)).s === 404);

    // ------------------------------------------------------------ La persona que comparte (celular)
    b = await chromium.launch(); const errores = [];
    const abrir = async (movil, url = '/') => {
      const ctx = await b.newContext(movil ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 900 } });
      await ctx.addInitScript(() => { window.__comp = []; navigator.share = async (d) => { window.__comp.push(d); }; navigator.canShare = () => true; });
      const p = await ctx.newPage(); p.on('pageerror', (e) => errores.push(e.message)); p.on('dialog', (d) => { errores.push('diálogo ' + d.message()); d.dismiss(); });
      await p.goto(ORIGEN + url); return p;
    };
    const crear = async (p, correo) => {
      await p.fill('#acceso', correo); await p.click('#formAcceso button[type=submit]'); await p.waitForSelector('#formCrear');
      await p.fill('#clave', 'Pesas2026Fuerte'); await p.fill('#clave2', 'Pesas2026Fuerte'); for (const k of ['#cEdad', '#cTerminos', '#cSalud']) await p.check(k);
      await p.click('#formCrear button[type=submit]'); await p.waitForSelector('#codigoMostrado'); await p.click('[data-action=codigo-listo]');
      await p.locator('.aviso-sesion #mSi').click({ timeout: 4000 }).catch(() => {}); await p.locator('[data-tour=saltar]').click({ timeout: 3000 }).catch(() => {});
      await p.waitForFunction(() => Nube.vinculado(), null, { timeout: 20000 });
    };
    const cel = await abrir(true); await cel.waitForSelector('#vista > *'); await crear(cel, 'comparte@correo.cl');
    await cel.evaluate(async () => { const e = EJEMPLO(estado.usuario); estado.rutinas = e.rutinas; estado.historial = e.historial; estado.usuario.nombre = 'Camila <b>'; estado.usuario.peso = 81.4;
      estado.rutinas[0].ejercicios.push({ tipo: 'cardio', grupo: 'Cardio', nombre: 'TROTADORA', series: 0, objetivo: '-', minutos: 15 }, { grupo: 'PECHO', nombre: '<img src=x onerror=alert(1)>', series: 2, objetivo: '8-12' }); await guardar(); location.hash = 'rutinas'; render(); });
    await cel.waitForTimeout(300); await cel.screenshot({ path: FOTOS + '/compartir-1-rutinas.png' });
    ok('Sin enlaces, Perfil no muestra nada nuevo', await cel.evaluate(() => { location.hash = 'perfil'; render(); return !document.querySelector('#misEnlaces'); }));
    const compartir = async (k, nombre) => {
      await cel.evaluate((y) => Compartir.abrir(y), k); await cel.waitForSelector('#mEnlace'); if (nombre) await cel.check('#conNombre');
      const n = await cel.evaluate(() => window.__comp.length); await cel.click('#mEnlace'); await cel.waitForFunction((y) => window.__comp.length > y, n, { timeout: 15000 });
      const d = await cel.evaluate(() => window.__comp.at(-1)); await cel.waitForTimeout(150); await cel.screenshot({ path: FOTOS + '/compartir-2-' + k.split(':')[0] + '.png' });
      fs.writeFileSync(FOTOS + '/compartir-img-' + k.split(':')[0] + '.png', Buffer.from((await cel.getAttribute('#imgCompartir', 'src')).split(',')[1], 'base64'));
      return d;
    };
    const dRut = await compartir('rutina:PECHO Y TRÍCEPS', true);
    ok('El celular abre «Compartir» con un texto y el enlace', /Mira mi rutina «PECHO Y TRÍCEPS»/.test(dRut.text) && new RegExp('^' + ORIGEN.replace(/\./g, '\\.') + '/ver/#[\\w-]{16}\\.[\\w-]{43}$').test(dRut.url), dRut.url.slice(0, 40));
    ok('La ventana cabe en el celular, sin desplazamiento horizontal', await cel.evaluate(() => { const m = document.querySelector('.modal').getBoundingClientRect(); return m.left >= 0 && m.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth; }));
    ok('Muestra el enlace activo y permite desactivarlo ahí mismo', await cel.evaluate(() => !!document.querySelector('.enlace-activo input') && !!document.querySelector('#mDesactivar')));
    const de = (url) => { const [i, k] = url.split('#')[1].split('.'); return { i, k }; };
    const crudo = (await api('GET', '/api/enlace?id=' + de(dRut.url).i)).j.datos;
    ok('En el servidor no se lee nada de la rutina ni de quién es', /^mr1:n:/.test(crudo) && !/PECHO|Camila|TROTADORA/.test(Buffer.from(crudo.split(':')[3], 'base64').toString('latin1')));
    const [, , iv, ct] = crudo.split(':'), bytes = Buffer.from(ct, 'base64'), dec = crypto.createDecipheriv('aes-256-gcm', Buffer.from(de(dRut.url).k, 'base64url'), Buffer.from(iv, 'base64')); dec.setAuthTag(bytes.subarray(-16));
    const plano = Buffer.concat([dec.update(bytes.subarray(0, -16)), dec.final()]).toString();
    ok('La copia lleva solo lo compartido: ni peso corporal, ni correo, ni otras rutinas', !/81[.,]4|comparte@|PIERNAS|"peso"|altura/.test(plano) && /PRESS BANCA/.test(plano));
    ok('Volver a compartir usa el mismo enlace', (await compartir('rutina:PECHO Y TRÍCEPS')).url === dRut.url);
    const sesion = await cel.evaluate(() => estado.historial.at(-1).id);
    const dSes = await compartir('sesion:' + sesion, true), dRec = await compartir('record:SENTADILLA', true), dRes = await compartir('resumen:todo:todo');
    ok('Cada cosa lleva su texto', /Este fue mi entrenamiento/.test(dSes.text) && /SENTADILLA: .* kg × .*¿Lo superas\?/.test(dRec.text) && /mi camino en el gimnasio/.test(dRes.text));
    await cel.evaluate(() => { document.querySelector('#mNo').click(); location.hash = 'perfil'; render(); document.querySelector('#misEnlaces').open = true; document.querySelector('#misEnlaces').scrollIntoView({ block: 'center' }); });
    ok('Perfil lista los enlaces activos', await cel.evaluate(() => document.querySelectorAll('#misEnlaces li').length === 4)); await cel.screenshot({ path: FOTOS + '/compartir-3-perfil.png' });
    await cel.evaluate(() => { location.hash = 'inicio'; render(); document.querySelector('#resumenInicio').scrollIntoView({ block: 'end' }); }); await cel.waitForTimeout(200); await cel.screenshot({ path: FOTOS + '/compartir-4-inicio.png' });

    // ------------------------------------------------------------ Quien recibe el enlace
    const vis = await abrir(true, dRut.url.slice(ORIGEN.length)); await vis.waitForSelector('.ejercicios');
    ok('Quien lo abre ve la rutina sin cuenta', await vis.evaluate(() => /pecho y tríceps/i.test(document.querySelector('h1').textContent) && document.querySelectorAll('.ejercicios li').length === 7 && /15 min/.test(document.body.innerText)));
    ok('Los nombres raros se muestran como texto, no como código', await vis.evaluate(() => !document.querySelector('main img, main b b') && /<img src=x/.test(document.body.innerText) && /Camila/.test(document.body.innerText)));
    ok('La página no se ofrece a los buscadores', /noindex/.test(await vis.getAttribute('meta[name=robots]', 'content')));
    const foto = async (url, n, sel) => { await vis.goto('about:blank'); await vis.goto(url); await vis.waitForSelector(sel); await vis.waitForTimeout(300); const ancho = await vis.evaluate(() => document.documentElement.scrollWidth <= innerWidth); await vis.screenshot({ path: FOTOS + '/ver-' + n + '.png', fullPage: true }); return ancho; };
    const anchos = [await foto(dSes.url, 'sesion', '.hechos'), await foto(dRes.url, 'resumen', '.musculos'), await foto(dRec.url, 'record', '.disco')];
    ok('Las cuatro páginas caben en el celular', anchos.every(Boolean));
    await vis.fill('#kg', '100'); await vis.fill('#reps', '5'); await vis.click('#reto button');
    ok('El récord se puede desafiar: compara con la misma fórmula de la app', /1RM estimado es de 116,7 kg\. ¡Lo superas por/.test(await vis.textContent('#fallo')), await vis.textContent('#fallo'));
    await vis.setViewportSize({ width: 320, height: 640 }); ok('También en una pantalla de 320', await foto(dRut.url, 'rutina-320', '.ejercicios')); await vis.setViewportSize({ width: 390, height: 844 });
    await foto(dRut.url, 'rutina', '.ejercicios');
    await vis.goto('about:blank'); await vis.goto(dRut.url.slice(0, -4)); await vis.waitForFunction(() => /incompleto/i.test(document.querySelector('h1')?.textContent));
    await vis.goto('about:blank'); await vis.goto(dRut.url.slice(0, -3) + 'AAA'); await vis.waitForFunction(() => /incompleto/i.test(document.querySelector('h1')?.textContent));
    ok('Un enlace cortado o con otra clave lo explica', true); await vis.screenshot({ path: FOTOS + '/ver-error.png' });

    // La usa en su app: aún no tiene cuenta
    const usar = async (p, url) => { await p.goto('about:blank'); await p.goto(url); await p.waitForSelector('.accion .boton'); await p.click('.accion .boton'); };
    const ventana = (p) => p.waitForSelector('#formUsar', { timeout: 15000 });
    await usar(vis, dRut.url); await vis.waitForSelector('#formAcceso');
    ok('Al usarla sin cuenta, la app avisa que la abre apenas entre', /abrimos lo que te compartieron/.test(await vis.textContent('#formAcceso')) && await vis.evaluate(() => !/agregar/.test(location.hash)));
    await vis.waitForTimeout(700); await vis.screenshot({ path: FOTOS + '/compartir-5-entrar.png' });
    await vis.reload(); await vis.waitForSelector('#formAcceso'); await crear(vis, 'recibe@correo.cl'); await ventana(vis);
    ok('Primera vez, sin rutinas propias: propone una nueva con todos los ejercicios', await vis.evaluate(() => !document.querySelector('#uDonde') && document.querySelector('#uNombre').value === 'PECHO Y TRÍCEPS' && document.querySelectorAll('.usar-lista input:checked').length === 7 && !document.querySelector('.usar-lista img')));
    await vis.waitForTimeout(3000); await vis.screenshot({ path: FOTOS + '/usar-1-rutina.png' });
    for (let k = 0; k < 7; k++) await vis.uncheck('[data-i="' + k + '"]'); await vis.click('#mSi');
    ok('Sin elegir ejercicios lo dice y no cierra', /al menos un ejercicio/.test(await vis.textContent('#errUsar')));
    for (let k = 0; k < 7; k++) if (k !== 1) await vis.check('[data-i="' + k + '"]'); ok('El botón cuenta lo elegido', /Agregar 6 ejercicios/.test(await vis.textContent('#mSi')));
    await vis.click('#mSi'); await vis.waitForFunction(() => estado.rutinas.length === 1);
    ok('La rutina queda lista para entrenar, limpia y solo con lo elegido', await vis.evaluate(() => { const y = estado.rutinas[0]; return y.nombre === 'PECHO Y TRÍCEPS' && y.ejercicios.length === 6 && !y.ejercicios.some((e) => /INCLINADO/.test(e.nombre)) && y.ejercicios.some((e) => e.tipo === 'cardio' && e.minutos === 15) && !/[<>]/.test(JSON.stringify(y)); }));
    await usar(vis, dRut.url); await ventana(vis);
    ok('Si ya tiene una con ese nombre, propone otro', (await vis.inputValue('#uNombre')) === 'PECHO Y TRÍCEPS 2');
    await vis.selectOption('#uDonde', '0'); ok('Al elegir una rutina suya ya no pide nombre', !(await vis.isVisible('#uNombre'))); await vis.click('#mSi'); await vis.waitForFunction(() => estado.rutinas[0].ejercicios.length === 7);
    ok('En una rutina suya suma solo lo que faltaba, sin repetir', await vis.evaluate(() => estado.rutinas.length === 1 && estado.rutinas[0].ejercicios.at(-1).nombre === 'PRESS INCLINADO CON MANCUERNAS'));
    await usar(vis, dRut.url); await ventana(vis); await vis.selectOption('#uDonde', '0'); await vis.click('#mSi'); ok('Si ya los tiene todos, lo dice', /ya están en PECHO Y TRÍCEPS/.test(await vis.textContent('#errUsar'))); await vis.click('#mNo');

    // Un entrenamiento: se guarda como rutina
    await usar(vis, dSes.url); await ventana(vis); await vis.waitForTimeout(200); await vis.screenshot({ path: FOTOS + '/usar-2-entrenamiento.png' }); await vis.click('#mSi'); await vis.waitForFunction(() => estado.rutinas.length === 2);
    ok('Un entrenamiento se guarda como rutina, con sus grupos, series y repeticiones', await vis.evaluate(() => { const y = estado.rutinas[1]; return y.nombre === 'PIERNAS' && y.ejercicios.length === 4 && y.ejercicios[0].nombre === 'SENTADILLA' && y.ejercicios[0].grupo === 'CUÁDRICEPS' && y.ejercicios[0].series === 5 && y.ejercicios[0].objetivo === '5'; }));
    ok('Un enlace creado con la versión anterior también sirve', await vis.evaluate(() => { let y; const f = Agregar._rutina; y = f({ q: 'sesion', de: 'Ana', rutinas: [{ nombre: 'A', ejercicios: [{ nombre: 'REMO', detalle: '10 / 10 / 8 reps · 40 / 40 / 40 kg' }] }, { nombre: 'B', ejercicios: [{ nombre: 'TROTADORA', detalle: '12,5 min · 2 km' }] }] });
      return y.nombre === 'Entrenamiento de Ana' && y.ejercicios[0].series === 3 && y.ejercicios[0].objetivo === '8-10' && y.ejercicios[1].minutos === 12.5; }));

    // Un récord: reto en su perfil
    await usar(vis, dRec.url); await ventana(vis);
    ok('El récord se ofrece como reto y dice cómo va', /El récord de Camila en SENTADILLA: 80 kg × 5/.test(await vis.textContent('#formUsar')) && /Aún no tienes registros/.test(await vis.textContent('#uFalta')));
    await vis.screenshot({ path: FOTOS + '/usar-3-reto.png' }); await vis.click('#mSi'); await vis.waitForSelector('#retos'); await vis.waitForTimeout(300);
    ok('Aceptado, queda en su Historial aunque aún no entrene', /Reto de Camila/.test(await vis.textContent('#retos')));
    const entrenar = (kg) => vis.evaluate(async (y) => { estado.borrador = { id: nuevoId(), fecha: hoy(), registros: [{ rutina: 'PIERNAS', ej: { grupo: 'CUÁDRICEPS', nombre: 'SENTADILLA', series: 1, objetivo: '5' }, series: 1, reps: '5', pesos: String(y) }] }; acciones.finalizar(); await new Promise((o) => setTimeout(o, 100)); document.querySelector('#mSi').click(); await new Promise((o) => setTimeout(o, 300)); }, kg);
    await entrenar(70); ok('Muestra cuánto falta', /Te faltan 11,6 kg/.test(await vis.textContent('#retos')), (await vis.textContent('#retos')).match(/Te faltan[^k]+kg/)?.[0]);
    await vis.waitForTimeout(3000); await vis.evaluate(() => document.querySelector('#retos').scrollIntoView({ block: 'center' })); await vis.screenshot({ path: FOTOS + '/usar-4-historial.png' });
    ok('Al entrenar ese ejercicio se lo recuerda', await vis.evaluate(() => /Reto de Camila: supera 80 kg × 5/.test(formEjercicio(estado.rutinas[1], estado.rutinas[1].ejercicios[0]).replace(/<[^>]+>/g, '')) && !/reto-linea/.test(formEjercicio(estado.rutinas[1], estado.rutinas[1].ejercicios[1]))));
    await entrenar(85); await vis.waitForFunction(() => /¡Superaste el reto de Camila en SENTADILLA!/.test(document.querySelector('#capaAviso')?.textContent || ''), null, { timeout: 9000 });
    ok('Y al superarlo, la app lo celebra y lo marca', /Superado/.test(await vis.textContent('#retos')) && /Lo pasaste por 5,8 kg|Lo pasaste por 5,9 kg/.test(await vis.textContent('#retos')), (await vis.textContent('#retos')).match(/Lo pasaste[^k]+kg/)?.[0]);
    await usar(vis, dRec.url); await ventana(vis); ok('Se puede comparar con otro ejercicio suyo y sumarlo a una rutina', /Ya lo superas/.test(await vis.textContent('#uFalta')) && await vis.evaluate(() => document.querySelectorAll('#uEjercicio option').length > 5));
    await vis.selectOption('#uEjercicio', 'PRENSA'); ok('Al cambiarlo, la comparación cambia', /Aún no tienes registros/.test(await vis.textContent('#uFalta'))); await vis.selectOption('#uDonde', '0'); await vis.click('#mSi');
    await vis.waitForFunction(() => estado.retos.length === 2); ok('Queda como reto y dentro de la rutina elegida', await vis.evaluate(() => estado.retos[1].ejercicio === 'PRENSA' && estado.rutinas[0].ejercicios.some((e) => e.nombre === 'PRENSA' && e.objetivo === '5')));
    await vis.click('[data-action=quitar-reto]'); await vis.click('#mSi'); await vis.waitForFunction(() => estado.retos.length === 1); ok('Un reto se puede quitar (y cada uno tiene su identificador)', await vis.evaluate(() => estado.retos[0].ejercicio === 'PRENSA' && typeof estado.retos[0].id === 'string'));

    // Un resumen: comparación y meta
    await usar(vis, dRes.url); await ventana(vis); await vis.waitForTimeout(200); await vis.screenshot({ path: FOTOS + '/usar-5-resumen.png' });
    ok('El resumen se compara con lo suyo, por músculo', await vis.evaluate(() => { const t = document.querySelector('.musculos.dos').innerText; return /ESPALDA/i.test(t) && /CUÁDRICEPS/i.test(t) && /Entrenos/i.test(t); }) && !(await vis.$('#mSi'))); await vis.click('#mNo');
    const semana = await cel.evaluate(async () => { const f = [0, 1, 2].map((d) => { const x = Progreso.lunes(new Date()); x.setDate(x.getDate() + d); return Progreso.iso(x); }); f.forEach((y, i) => estado.historial.push({ id: 'sem' + i, fecha: y, archivo: 'x' + i, registros: [{ rutina: 'PIERNAS', ej: { grupo: 'CUÁDRICEPS', nombre: 'SENTADILLA', series: 1, objetivo: '5' }, series: 1, reps: '5', pesos: '40' }] })); await guardar(); return Enlaces.url(await Enlaces.publicar('resumen:semana:' + Resumen.rango('semana').clave, true)); });
    await usar(vis, semana); await ventana(vis); await vis.screenshot({ path: FOTOS + '/usar-6-semana.png' }); await vis.click('#mSi'); await vis.waitForFunction(() => estado.usuario.meta === 3); await vis.waitForFunction(() => /3 días/.test(document.querySelector('#metaSemanal')?.textContent || ''), null, { timeout: 5000 }).catch(() => {});
    ok('El ritmo de una semana se puede tomar como meta propia', /3 días/.test(await vis.textContent('#metaSemanal'))); await cel.evaluate(async () => { estado.historial = estado.historial.filter((s) => !/^sem/.test(s.id)); await guardar(); await Enlaces.alDia(); });

    // Pegar el enlace dentro de la app (iPhone instalado y escritorio)
    await vis.evaluate(() => { location.hash = 'rutinas'; render(); }); await vis.click('[data-action=usar-enlace]'); await vis.fill('#uEnlace', dRut.url.slice(0, -5)); await vis.click('#mSi');
    ok('Un enlace pegado a medias se explica sin cerrar', /no está completo/.test(await vis.textContent('#errUsar'))); await vis.fill('#uEnlace', 'Mira mi rutina en Mi Rutina: ' + dRut.url + ' '); await vis.screenshot({ path: FOTOS + '/usar-7-pegar.png' }); await vis.click('#mSi');
    await vis.waitForSelector('.usar-lista', { timeout: 15000 }); ok('Pegado dentro de la app, aunque venga con el mensaje, se abre igual', true); await vis.keyboard.press('Escape');
    ok('Los retos se respaldan y se sincronizan', await vis.evaluate(() => Respaldo.sanear(JSON.parse(JSON.stringify(estado))).retos.length === 1 && Sync._datosDe(estado).retos.length === 1 && Sync._mezclar({ usuario: {}, retos: [{ id: 'a' }] }, { usuario: {}, rutinas: [], historial: [], resumenes: [], retos: [{ id: 'a' }] }, { usuario: {}, rutinas: [], historial: [], resumenes: [] }).retos.length === 1));
    ok('Un reto con datos dañados no entra', await vis.evaluate(() => Retos.limpios([{ ejercicio: '<b>X</b>', kg: 1e9, reps: 1 }, { ejercicio: '', kg: 5, reps: 5 }, null, 5, { ejercicio: 'OK', kg: 50, reps: 5 }]).length === 1));
    await vis.evaluate(() => { location.hash = 'agregar=' + 'z'.repeat(16) + '.' + 'A'.repeat(43); }); await vis.waitForFunction(() => /no existe|desactivó/.test(document.querySelector('#capaAviso')?.textContent || ''), null, { timeout: 15000 });
    ok('Un enlace que ya no existe se explica y no deja la app pegada', await vis.evaluate(() => !Agregar.pendiente()));

    // ------------------------------------------------------------ Cambios
    await cel.evaluate(() => { location.hash = 'rutinas'; render(); }); await cel.click('[data-action=editar-rutina][data-i="0"]'); await cel.fill('#rNombre', 'EMPUJE'); await cel.fill('#en6', 'APERTURAS'); await cel.click('#formRutina button[type=submit]');
    await cel.evaluate(() => Enlaces.alDia()); await foto(dRut.url, 'editada', '.ejercicios');
    ok('Si edita la rutina, aunque le cambie el nombre, el mismo enlace muestra lo nuevo', await vis.evaluate(() => /empuje/i.test(document.querySelector('h1').textContent) && /Camila/.test(document.body.innerText)));
    await cel.evaluate(async (i) => { estado.historial = estado.historial.filter((s) => s.id !== i); await guardar(); await Enlaces.alDia(); }, sesion);
    ok('Si elimina lo que compartió, su enlace se desactiva solo', (await api('GET', '/api/enlace?id=' + de(dSes.url).i)).s === 404 && await cel.evaluate(() => estado.enlaces.length === 3));
    await cel.waitForFunction(() => estado.sync.base && JSON.parse(estado.sync.base).enlaces.length === 3, null, { timeout: 15000 });
    ok('Los enlaces se ven en los otros dispositivos de la cuenta', true);
    const mezcla = await cel.evaluate(() => { const D = (e) => ({ usuario: {}, rutinas: [], historial: [], resumenes: [], coach: null, ...(e ? { enlaces: e } : {}) }), u = { id: 'a' }, d = { id: 'b' };
      return [Sync._mezclar(D([u]), D([u]), D()).enlaces.length, Sync._mezclar(D([u]), D([u]), D([])).enlaces.length, Sync._mezclar(D([u]), D([u]), D([u, d])).enlaces.length].join(); });
    ok('Una versión anterior en otro dispositivo no borra los enlaces', mezcla === '1,0,2', mezcla);
    await cel.evaluate(() => { location.hash = 'perfil'; render(); document.querySelector('#misEnlaces').open = true; document.querySelector('#misEnlaces [data-action=enlace-desactivar]').click(); });
    await cel.waitForSelector('#mSi'); await cel.click('#mSi'); await cel.waitForFunction(() => estado.enlaces.length === 2);
    await vis.goto('about:blank'); await vis.goto(dRes.url); await vis.waitForFunction(() => /ya no está/i.test(document.querySelector('h1')?.textContent)); ok('Desactivado desde Perfil, el enlace deja de abrir', true);
    await cel.evaluate(() => Compartir.abrir('record:SENTADILLA')); await cel.waitForSelector('#mEnlace'); await cel.context().setOffline(true); await cel.uncheck('#conNombre'); await cel.click('#mEnlace');
    await cel.waitForFunction(() => /internet|conexión/.test(document.querySelector('#errCompartir')?.textContent)); ok('Sin internet lo dice y la ventana sigue abierta', await cel.evaluate(() => !document.querySelector('#mEnlace').disabled)); await cel.context().setOffline(false);
    ok('Descargar mis datos no incluye las claves de los enlaces', await cel.evaluate(() => /enlaces: \(estado\.enlaces/.test(acciones['descargar-datos'].toString())));

    // ------------------------------------------------------------ Computador: copia el enlace
    const pc = await abrir(false); await pc.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: ORIGEN }).catch(() => {});
    await pc.waitForSelector('#vista > *'); await crear(pc, 'pc@correo.cl');
    await pc.evaluate(async () => { estado.rutinas = EJEMPLO(estado.usuario).rutinas; await guardar(); location.hash = 'rutinas'; render(); }); await pc.waitForTimeout(200); await pc.screenshot({ path: FOTOS + '/compartir-7-pc.png' });
    await pc.click('#rutina-2 [data-action=compartir]'); await pc.waitForSelector('#mEnlace'); ok('En el computador el botón dice «Copiar enlace» y no pregunta el nombre si no lo tiene', /Copiar enlace/.test(await pc.textContent('#mEnlace')) && !(await pc.$('#conNombre')));
    await pc.click('#mEnlace'); await pc.waitForSelector('.enlace-activo input'); await pc.waitForTimeout(300); await pc.screenshot({ path: FOTOS + '/compartir-8-pc-ventana.png' });
    await vis.goto('about:blank'); await vis.goto(await pc.inputValue('.enlace-activo input')); await vis.waitForSelector('.ejercicios'); ok('El enlace del computador abre en el celular', /piernas/i.test(await vis.textContent('h1')));
    ok('Sin errores de JavaScript', !errores.length, errores.join(' | '));
  } catch (e) {
    ok('Prueba de enlaces sin errores inesperados', false, e.message.slice(0, 700) + ' | ' + salida.slice(-300));
  } finally {
    if (b) await b.close();
    try { process.kill(-wr.pid, 'SIGTERM'); } catch (e) { wr.kill('SIGTERM'); }
    try { fs.rmSync(datos, { recursive: true, force: true }); } catch (e) { /* nada */ }
  }
  console.log(r.join('\n'));
  return r.filter((x) => x.startsWith('FALLA')).length;
};
