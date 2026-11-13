// Copia la interfaz web a la app de escritorio (repositorio MiRutina-App), adaptada a la ventana de Java.
// La interfaz se escribe una sola vez (index.html de este repositorio); la app de escritorio usa esta copia.
// Uso: npm run escritorio [ruta de MiRutina-App]   (por defecto ../mirutina-app)
const fs = require('fs'), path = require('path');
const RAIZ = path.join(__dirname, '..');
const destino = path.resolve(process.argv[2] || path.join(RAIZ, '..', 'mirutina-app'), 'src', 'main', 'resources', 'web');

function adaptar(html) {
  let cambios = 0;
  const cambiar = (patron, reemplazo, que) => { if (!patron.test(html)) throw new Error('No se encontró ' + que + ' en index.html'); html = html.replace(patron, reemplazo); cambios++; };
  // 1. La ventana de Java abre la interfaz desde archivos locales: la política de contenido del sitio no aplica ahí.
  cambiar(/<meta http-equiv="Content-Security-Policy"[^>]*>\n?/, '', 'la política de contenido');
  // 2. Java entrega los datos guardados en datos.js antes de que arranque la app.
  cambiar(/<script>\n"use strict";/, '<script src="datos.js"></script>\n<script>\n"use strict";', 'el inicio del programa');
  return html;
}
if (require.main === module) {
  if (!fs.existsSync(destino)) { console.error('No existe ' + destino); process.exit(1); }
  fs.writeFileSync(path.join(destino, 'index.html'), adaptar(fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8')));
  fs.mkdirSync(path.join(destino, 'css'), { recursive: true });
  fs.copyFileSync(path.join(RAIZ, 'css', 'bootstrap-mirutina.min.css'), path.join(destino, 'css', 'bootstrap-mirutina.min.css'));
  console.log('Interfaz de escritorio actualizada en ' + destino);
}
module.exports = { adaptar };
