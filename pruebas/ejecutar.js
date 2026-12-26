// Ejecuta todas las pruebas de Mi Rutina web: levanta un servidor local y corre los escenarios.
// Uso: npm install  →  npx playwright install chromium  →  npm test
const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.join(__dirname, '..');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json' };
const servidor = http.createServer((req, res) => {
  let ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (ruta.endsWith('/')) ruta += 'index.html';
  const archivo = path.join(RAIZ, path.normalize(ruta));
  if (!archivo.startsWith(RAIZ) || archivo.includes(path.sep + 'node_modules' + path.sep) || !fs.existsSync(archivo)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TIPOS[path.extname(archivo)] || 'application/octet-stream' });
  fs.createReadStream(archivo).pipe(res);
});
servidor.listen(0, '127.0.0.1', async () => {
  const base = 'http://localhost:' + servidor.address().port;
  const fotos = path.join(__dirname, 'capturas'); fs.mkdirSync(fotos, { recursive: true });
  let fallas = 0;
  for (const prueba of ['seguridad.js', 'portada.js', 'recorrido.js', 'progreso.js', 'plus-pro.js', 'inyeccion.js', 'rutinas.js', 'libre.js', 'cardio.js', 'saturacion.js', 'instalacion.js', 'publicacion.js', 'respaldo.js', 'resumen.js', 'foto.js', 'mejoras.js', 'compartir.js', 'porrep.js', 'editar.js', 'iphone.js', 'plus.js', 'cuenta.js', 'blindaje.js', 'soporte.js', 'dominio.js', 'escritorio.js']) {
    console.log('\n== ' + prueba);
    try { fallas += await require('./' + prueba)(base, fotos); }
    catch (e) { console.error('ERROR ' + e.message); fallas++; }
  }
  servidor.close();
  console.log(fallas ? '\n' + fallas + ' prueba(s) con fallas.' : '\nTodas las pruebas pasaron.');
  process.exit(fallas ? 1 : 0);
});
