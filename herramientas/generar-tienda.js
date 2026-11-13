// Genera el material gráfico para la ficha de Google Play (carpeta tienda/):
//   captura-1..4.png   capturas de teléfono 1080x1920 (con datos de ejemplo, nunca reales)
//   grafico-funciones.png   gráfico de funciones 1024x500
//   icono-512.png      ícono de la ficha (512x512)
// Uso: npm run tienda
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const RAIZ = path.join(__dirname, '..'), SALIDA = path.join(RAIZ, 'tienda');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
const servidor = http.createServer((req, res) => {
  let ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (ruta.endsWith('/')) ruta += 'index.html';
  const archivo = path.join(RAIZ, path.normalize(ruta));
  if (!archivo.startsWith(RAIZ) || !fs.existsSync(archivo)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TIPOS[path.extname(archivo)] || 'application/octet-stream' }); fs.createReadStream(archivo).pipe(res);
});
servidor.listen(0, '127.0.0.1', async () => {
  const base = 'http://localhost:' + servidor.address().port;
  fs.mkdirSync(SALIDA, { recursive: true });
  const b = await chromium.launch();
  try {
    const ctx = await b.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: 'es-CL' });
    const p = await ctx.newPage();
    await p.goto(base + '/'); await p.waitForSelector('#vista > *');
    await p.fill('#acceso', 'demo@correo.cl'); await p.click('#formAcceso button[type=submit]');
    await p.fill('#clave', 'Ejemplo2026Tienda'); await p.fill('#clave2', 'Ejemplo2026Tienda');
    for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await p.check(c);
    await p.click('#formCrear button[type=submit]'); await p.waitForSelector('#codigoMostrado');
    await p.click('[data-action=codigo-listo]'); await p.locator('.aviso-sesion #mSi').click({ timeout: 4000 }).catch(() => {});
    await p.waitForSelector('[data-tour=saltar]'); await p.click('[data-tour=saltar]');
    await p.evaluate(() => {
      const ej = (grupo, nombre, series, objetivo) => ({ grupo, nombre, series, objetivo });
      const cardio = (nombre, minutos) => ({ tipo: 'cardio', grupo: 'Cardio', nombre, series: 0, objetivo: '-', minutos });
      Object.assign(estado.usuario, { nombre: 'Valentina', apellido: 'Rojas', peso: 62, altura: 165 });
      estado.rutinas = [
        { nombre: 'TORSO A', objetivo: 'FUERZA', ejercicios: [ej('PECHO', 'PRESS BANCA', 4, '8'), ej('ESPALDA', 'REMO CON BARRA', 4, '8'), ej('HOMBROS', 'PRESS MILITAR', 3, '10'), cardio('TROTADORA', 15)] },
        { nombre: 'PIERNAS', objetivo: 'HIPERTROFIA', ejercicios: [ej('PIERNAS', 'SENTADILLA', 4, '10'), ej('PIERNAS', 'PESO MUERTO RUMANO', 3, '10'), ej('GLÚTEOS', 'HIP THRUST', 3, '12'), cardio('BICICLETA', 20)] },
      ];
      const iso = Progreso.iso, dia = (n) => { const x = new Date(); x.setDate(x.getDate() - n); return iso(x); };
      const ses = (n, kilos) => ({ id: 's' + n, fecha: dia(n), archivo: 'entrenamiento_' + dia(n) + '.txt', registros: [
        { rutina: 'TORSO A', ej: estado.rutinas[0].ejercicios[0], series: 4, reps: '8,8,8,7', pesos: String(kilos) },
        { rutina: 'TORSO A', ej: estado.rutinas[0].ejercicios[1], series: 4, reps: '8,8,8,8', pesos: String(kilos - 5) },
        { rutina: 'TORSO A', ej: estado.rutinas[0].ejercicios[2], series: 3, reps: '10,10,9', pesos: String(kilos - 20) },
        { rutina: 'TORSO A', ej: estado.rutinas[0].ejercicios[3], series: 0, reps: '', pesos: '', cardio: { min: 15, km: 2.4, int: 'Media' } }] });
      estado.historial = [ses(1, 50), ses(3, 47.5), ses(7, 47.5), ses(10, 45), ses(14, 45), ses(17, 42.5), ses(21, 40)];
      guardar();
    });
    // En la ficha de la tienda no va el botón «Descargar app» (dentro de la app instalada tampoco se muestra).
    await p.addStyleTag({ content: '#descargaMovil,.descargar,.instalar-card{display:none!important}' });
    const foto = async (n, seccion, antes) => {
      await p.evaluate((s) => { location.hash = s; render(); window.scrollTo(0, 0); }, seccion);
      await p.waitForTimeout(400); if (antes) await antes(); await p.waitForTimeout(300);
      await p.screenshot({ path: path.join(SALIDA, 'captura-' + n + '.png') });
    };
    await foto(1, 'rutinas');
    await foto(2, 'entrenar', async () => { await p.click('#formInicioSesion button[type=submit]'); await p.locator('.opcion-rutina:not(.libre)').first().click(); await p.waitForSelector('#formEjercicio'); await p.fill('#pesoUnico', '52,5').catch(() => {}); await p.locator('#formEjercicio').scrollIntoViewIfNeeded(); });
    await p.evaluate(() => { estado.borrador = null; guardar(); });
    await foto(3, 'historial', async () => { await p.locator('#progresoPeriodo').scrollIntoViewIfNeeded(); });
    await foto(4, 'mejoras', async () => {
      await p.click('[data-action=sel-todos]').catch(() => {});
      await p.click('#formInforme button[type=submit]'); await p.waitForSelector('#informe');
      await p.click('[data-action=activar]').catch(() => {}); await p.click('#mSi', { timeout: 3000 }).catch(() => {});
      await p.waitForTimeout(4500); // espera a que se vaya el aviso flotante
      await p.evaluate(() => window.scrollTo(0, 0));
    });
    await ctx.close();

    // Gráfico de funciones 1024x500 e ícono 512x512
    const g = await (await b.newContext({ viewport: { width: 1024, height: 500 }, deviceScaleFactor: 1 })).newPage();
    const icono = 'data:image/png;base64,' + fs.readFileSync(path.join(RAIZ, 'iconos', 'icono-512.png')).toString('base64');
    const fuente = (f) => 'data:font/woff2;base64,' + fs.readFileSync(path.join(RAIZ, 'fuentes', f + '.woff2')).toString('base64');
    await g.setContent(`<style>
      @font-face{font-family:O;font-weight:700;src:url(${fuente('oswald-latin-700-normal')})}
      @font-face{font-family:M;font-weight:500;src:url(${fuente('montserrat-latin-500-normal')})}
      body{margin:0;width:1024px;height:500px;background:#0a0a0a;color:#f6f5ef;display:flex;align-items:center;gap:56px;padding:0 72px;box-sizing:border-box;overflow:hidden;
        background-image:radial-gradient(circle at 88% 12%,#2c2600 0,transparent 46%)}
      img{width:240px;height:240px;border-radius:52px;flex:none}
      h1{font:700 92px/1 O;text-transform:uppercase;letter-spacing:.02em;margin:0}h1 b{color:#ffd400}
      p{font:500 27px/1.35 M;color:#d9d7cc;margin:22px 0 0;max-width:560px}
      i{display:block;width:120px;height:8px;background:#ffd400;margin-top:26px}
    </style><img src="${icono}" alt=""><div><h1>Mi <b>Rutina</b></h1><p>Crea tus rutinas, registra tus pesos y tu cardio, y revisa tu progreso.</p><i></i></div>`);
    await g.evaluate(() => document.fonts.ready);
    await g.screenshot({ path: path.join(SALIDA, 'grafico-funciones.png') });
    fs.copyFileSync(path.join(RAIZ, 'iconos', 'icono-512.png'), path.join(SALIDA, 'icono-512.png'));
    console.log('Material de la ficha generado en tienda/');
  } finally { await b.close(); servidor.close(); }
});
