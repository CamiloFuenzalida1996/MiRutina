// Foto de perfil en círculo (como en Instagram o Facebook) y tu nombre: elegir, encuadrar, guardar, quitar.
const { chromium } = require('playwright');

module.exports = async (BASE, FOTOS) => {
  const r = [];
  const ok = (n, c, d) => r.push((c ? 'OK    ' : 'FALLA ') + n + (d !== undefined ? '  [' + d + ']' : ''));
  const b = await chromium.launch(); const errores = [];
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  p.on('pageerror', (e) => errores.push(e.message));
  await p.goto(BASE + '/'); await p.waitForSelector('#vista > *');
  await p.fill('#acceso', 'foto.perfil@correo.cl'); await p.click('#formAcceso button[type=submit]');
  await p.fill('#clave', 'FotoPerfil2026'); await p.fill('#clave2', 'FotoPerfil2026');
  for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await p.check(c);
  await p.click('#formCrear button[type=submit]'); await p.waitForSelector('#codigoMostrado');
  await p.click('[data-action=codigo-listo]'); await p.locator('.aviso-sesion #mSi').click({ timeout: 4000 }).catch(() => {});
  await p.click('[data-tour=saltar]');
  const ir = (s) => p.evaluate((s) => { location.hash = s; render(); }, s);
  const redondo = (sel) => p.evaluate((sel) => { const e = document.querySelector(sel); return !!e && getComputedStyle(e).borderRadius === '50%'; }, sel);

  await ir('inicio');
  ok('Sin foto ni nombre, el inicio muestra las iniciales del correo en un círculo', await p.evaluate(() => document.querySelector('.saludo .avatar.iniciales')?.textContent === 'FP') && await redondo('.saludo .avatar'));
  ok('El menú muestra el círculo en «Perfil»', await p.evaluate(() => !!document.querySelector('#nav a[href="#perfil"] .avatar')));

  // Nombre
  await ir('perfil'); await p.fill('#pNombre', 'Camila'); await p.fill('#pApellido', 'Rojas'); await p.click('#formPerfil button[type=submit]');
  await p.waitForFunction(() => estado.usuario.nombre === 'Camila');
  ok('Con tu nombre, las iniciales pasan a ser las tuyas', await p.evaluate(() => document.querySelector('#perfilFoto .avatar').textContent === 'CR'));
  await ir('inicio');
  ok('El inicio te saluda por tu nombre', await p.evaluate(() => /Hola, Camila Rojas/.test(document.querySelector('.saludo h1').textContent)));

  // Un archivo que no es imagen
  await ir('perfil');
  await p.locator('#archivoFoto').setInputFiles({ name: 'notas.txt', mimeType: 'text/plain', buffer: Buffer.from('hola') });
  await p.waitForFunction(() => /Elige una imagen/.test(document.body.innerText));
  ok('Un archivo que no es imagen se rechaza con un aviso claro', await p.evaluate(() => !document.querySelector('#lienzoFoto') && !estado.usuario.foto));

  // Foto real (800×500, mitad roja y mitad azul)
  const png = Buffer.from((await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 800; c.height = 500; const x = c.getContext('2d');
    x.fillStyle = '#d00'; x.fillRect(0, 0, 400, 500); x.fillStyle = '#00d'; x.fillRect(400, 0, 400, 500); return c.toDataURL('image/png'); })).split(',')[1], 'base64');
  await p.locator('#archivoFoto').setInputFiles({ name: 'yo.png', mimeType: 'image/png', buffer: png });
  await p.waitForSelector('#lienzoFoto');
  ok('Al elegir la foto se abre el encuadre en círculo', await redondo('#lienzoFoto') && await p.isVisible('#fotoZoom'));
  ok('En celular el encuadre cabe en la pantalla', await p.evaluate(() => document.querySelector('#lienzoFoto').getBoundingClientRect().right <= innerWidth));
  await p.screenshot({ path: FOTOS + '/foto-1-encuadre.png' });
  // arrastrar hacia la izquierda: se ve más de la mitad azul
  const caja = await p.locator('#lienzoFoto').boundingBox();
  await p.mouse.move(caja.x + caja.width / 2, caja.y + caja.height / 2); await p.mouse.down();
  await p.mouse.move(caja.x + 10, caja.y + caja.height / 2, { steps: 5 }); await p.mouse.up();
  await p.locator('#fotoZoom').fill('2');
  await p.click('#mSi'); await p.waitForFunction(() => !!estado.usuario.foto);
  const info = await p.evaluate(() => new Promise((res) => { const f = estado.usuario.foto, i = new Image();
    i.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.drawImage(i, 0, 0); const d = x.getImageData(128, 128, 1, 1).data;
      res({ w: i.naturalWidth, h: i.naturalHeight, largo: f.length, jpeg: f.startsWith('data:image/jpeg;base64,'), azul: d[2] > 150 && d[0] < 100 }); };
    i.src = f; }));
  ok('Se guarda como JPEG cuadrado de 256×256, liviano', info.jpeg && info.w === 256 && info.h === 256 && info.largo < 200000, JSON.stringify(info));
  ok('El encuadre respeta lo que moviste (el centro quedó en la parte azul)', info.azul);
  ok('La foto se ve en círculo en Perfil', await p.evaluate(() => document.querySelector('#perfilFoto img.avatar.grande') !== null) && await redondo('#perfilFoto img.avatar'));
  ok('Aparecen «Cambiar foto» y «Quitar»', await p.evaluate(() => /Cambiar foto/.test(document.querySelector('#perfilFoto').innerText) && !!document.querySelector('[data-action=quitar-foto]')));
  ok('La foto también se ve en el menú', await p.evaluate(() => !!document.querySelector('#nav a[href="#perfil"] img.avatar')));
  await ir('inicio');
  ok('Y en el saludo del inicio, que lleva a tu perfil', await p.evaluate(() => !!document.querySelector('.saludo a[href="#perfil"] img.avatar.medio')));
  await p.screenshot({ path: FOTOS + '/foto-2-inicio.png' });
  ok('La foto queda dentro de tus datos de perfil (los que se cifran y sincronizan)', await p.evaluate(() => fotoValida(estado.usuario.foto)));

  // Persistencia
  await p.evaluate(() => colaGuardado); await p.reload(); await p.waitForSelector('#vista > *'); await p.waitForFunction(() => typeof estado !== 'undefined' && estado !== null);
  ok('La foto sigue al volver a abrir la app', await p.evaluate(() => !!estado.usuario.foto && !!document.querySelector('.saludo img.avatar')));

  // Fotos inválidas o con código no se usan
  const malas = await p.evaluate(() => ['data:image/svg+xml;base64,PHN2Zz4=', 'javascript:alert(1)', 'data:image/jpeg;base64,AAA" onerror="window.__xss=1', 'data:image/jpeg;base64,' + 'A'.repeat(210000)]
    .map((f) => normalizar({ usuario: { nombre: 'X', foto: f }, rutinas: [], historial: [] }).usuario.foto === undefined));
  ok('Una foto que no es JPEG válido, con código o demasiado grande se descarta', malas.every(Boolean), malas.join(','));
  await p.evaluate(() => { const f = estado.usuario.foto; estado.usuario.foto = 'x" onerror="window.__xss=1'; render(); window.__f = f; });
  ok('Si llega una foto alterada, se muestran las iniciales y no se ejecuta nada', await p.evaluate(() => !window.__xss && !!document.querySelector('.saludo .avatar.iniciales')));
  await p.evaluate(() => { estado.usuario.foto = window.__f; render(); });

  // Quitar
  await ir('perfil'); await p.click('[data-action=quitar-foto]'); await p.click('#mSi');
  await p.waitForFunction(() => !estado.usuario.foto); await p.waitForSelector('#perfilFoto .avatar.iniciales');
  const tras = await p.evaluate(() => [document.querySelector('#perfilFoto .avatar')?.outerHTML.slice(0, 120), document.querySelector('#perfilFoto').innerText.slice(0, 80)]);
  ok('Quitar la foto vuelve a mostrar tus iniciales', /iniciales[^>]*>CR</.test(tras[0]) && /Agregar foto de perfil/i.test(tras[1]), tras.join(' | '));
  ok('La política de privacidad menciona la foto de perfil', await p.evaluate(() => /foto de perfil/.test(LEGAL.privacidad.html)));
  ok('En celular el perfil no desborda la pantalla', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  ok('Sin errores de JavaScript', !errores.length, errores.join(' | '));
  await b.close();
  console.log(r.join('\n'));
  return r.filter((x) => x.startsWith('FALLA')).length;
};
