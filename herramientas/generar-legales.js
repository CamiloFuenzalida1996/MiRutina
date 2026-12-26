// Genera las páginas públicas que exige Google Play a partir de los textos de index.html:
//   privacidad.html      → URL de la política de privacidad
//   terminos.html        → términos de uso
//   eliminar-datos.html  → URL para solicitar la eliminación de la cuenta y sus datos
// Así el texto legal vive en un solo lugar (index.html). Uso: npm run legales
const fs = require('fs'), path = require('path');
const RAIZ = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
const constante = (n) => { const m = html.match(new RegExp('const ' + n + ' = ("[^"]*");')); if (!m) throw new Error('Falta ' + n); return JSON.parse(m[1]); };
const TERMINOS_VERSION = constante('TERMINOS_VERSION'), CONTACTO_PRIVACIDAD = constante('CONTACTO_PRIVACIDAD');
const bloque = html.match(/const LEGAL = (\{[\s\S]*?\n\});/);
if (!bloque) throw new Error('No se encontró LEGAL en index.html');
const LEGAL = new Function('TERMINOS_VERSION', 'CONTACTO_PRIVACIDAD', 'Disco', 'return ' + bloque[1])(TERMINOS_VERSION, CONTACTO_PRIVACIDAD, { escritorio: false });

const pagina = (archivo, titulo, descripcion, cuerpo) => `<!doctype html>
<html lang="es-CL">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${titulo} · Mi Rutina</title>
<meta name="description" content="${descripcion}">
<meta name="referrer" content="no-referrer">
<meta name="theme-color" content="#0a0a0a">
<link rel="icon" href="iconos/favicon.svg" type="image/svg+xml">
<link rel="icon" href="iconos/favicon-32.png" type="image/png" sizes="32x32">
<style>
@font-face{font-family:"Oswald";font-weight:700;font-display:swap;src:url("fuentes/oswald-latin-700-normal.woff2") format("woff2")}
@font-face{font-family:"Montserrat";font-weight:400;font-display:swap;src:url("fuentes/montserrat-latin-400-normal.woff2") format("woff2")}
@font-face{font-family:"Montserrat";font-weight:700;font-display:swap;src:url("fuentes/montserrat-latin-700-normal.woff2") format("woff2")}
:root{color-scheme:dark}
body{margin:0;background:#0a0a0a;color:#f6f5ef;font:400 1rem/1.65 "Montserrat",system-ui,sans-serif}
main{max-width:760px;margin:0 auto;padding:28px 16px 56px}
.marca{font:700 1.1rem "Oswald",sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#ffd400;text-decoration:none}
h1{font:700 2rem/1.15 "Oswald",sans-serif;text-transform:uppercase;letter-spacing:.03em;margin:18px 0 8px}
h4{font:700 1.05rem "Oswald",sans-serif;text-transform:uppercase;letter-spacing:.04em;color:#ffd400;margin:26px 0 6px}
p,li{color:#e4e2d8}ul,ol{padding-left:22px}li{margin:6px 0}
a{color:#ffd400}a:focus-visible{outline:2px solid #ffd400;outline-offset:3px}
nav{margin-top:36px;padding-top:16px;border-top:1px solid #2f2e29;display:flex;flex-wrap:wrap;gap:8px 20px;font-size:.92rem}
.pie{margin-top:18px;color:#a6a499;font-size:.85rem}
</style>
</head>
<body>
<main>
<a class="marca" href="./">Mi Rutina</a>
<h1>${titulo}</h1>
${cuerpo}
<nav aria-label="Documentos">
${[['./', 'Abrir Mi Rutina'], ['privacidad.html', 'Política de privacidad'], ['terminos.html', 'Términos de uso'], ['eliminar-datos.html', 'Eliminar mis datos']]
    .filter(([h]) => h !== archivo).map(([h, t]) => `<a href="${h}">${t}</a>`).join('\n')}
</nav>
<p class="pie">Mi Rutina · Camilo Fuenzalida · Chile</p>
</main>
</body>
</html>
`;

const ELIMINAR = `
<p><b>Mi Rutina (desarrollador: Camilo Fuenzalida).</b> Esta página explica cómo eliminar tu perfil de Mi Rutina y todos los datos asociados, tanto en la app de Android como en la versión web.</p>
<h4>Cómo eliminar tu perfil y tus datos</h4>
<ol>
  <li>Abre Mi Rutina e inicia sesión.</li>
  <li>Entra a <b>Perfil</b>.</li>
  <li>Toca <b>Eliminar mi perfil</b> y confirma con tu contraseña.</li>
</ol>
<p>La eliminación es inmediata y no se puede deshacer. Si quieres conservar una copia, usa antes <b>Perfil → Descargar mis datos</b>.</p>
<h4>Qué datos se eliminan</h4>
<ul>
  <li>Tu correo o celular, y el verificador de tu contraseña y de tu código de recuperación.</li>
  <li>Tu nombre, apellido, foto de perfil, peso, historial de peso corporal y altura, tu meta semanal y tu recordatorio.</li>
  <li>Tus rutinas, entrenamientos, series, repeticiones, cargas y registros de cardio.</li>
  <li>Tus enlaces para compartir: dejan de funcionar de inmediato.</li>
  <li>El registro de tu aceptación de los términos.</li>
</ul>
<h4>Tu cuenta en la nube</h4>
<p>Tu cuenta de Mi Rutina (correo o celular, verificadores de tu contraseña y de tu código, la llave de tus datos envuelta y el estado de Plus) y la copia cifrada de tus datos están en nuestro servidor, para que entres desde cualquier dispositivo. Al eliminar tu perfil en la app (<b>Perfil → Eliminar mi perfil</b>) se cancela tu suscripción a Plus, si la tienes, y se borran del servidor de inmediato. Si no puedes entrar, escribe a <a href="mailto:${CONTACTO_PRIVACIDAD}">${CONTACTO_PRIVACIDAD}</a> desde el correo de tu cuenta.</p>
<h4>Qué datos se conservan</h4>
<p>Tus entrenamientos y tu perfil están en tu dispositivo y en tu cuenta, cifrados: no podemos leerlos, y tras eliminar tu cuenta no conservamos copias. De una cuenta eliminada solo conservamos, si usaste la prueba gratis de Plus, una huella cifrada del correo de tu cuenta de Mercado Pago (no se puede obtener el correo desde ella), para que la prueba no se repita; y, de cuentas anteriores, un código irreversible (hash) del correo o celular con que se usó la prueba antigua. Mercado Pago conserva los registros de tus pagos según su propia política y la ley.</p>
<h4>Si no puedes entrar a tu perfil</h4>
<p>Si recuerdas tu código de recuperación, entra en cualquier dispositivo con «Olvidé mi contraseña», crea una nueva y elimina tu perfil desde ahí. Si no, escríbenos al correo de arriba para eliminar la cuenta del servidor. Los datos guardados en cada dispositivo se eliminan si desinstalas la app o borras sus datos: en Android, <b>Ajustes → Aplicaciones → Mi Rutina → Almacenamiento → Borrar datos</b>; en iPhone, manteniendo presionado el ícono de Mi Rutina y eligiendo <b>Eliminar app</b> (y en Safari, <b>Ajustes → Apps → Safari → Avanzado → Datos de sitios web</b>); en el navegador, borrando los datos del sitio.</p>
<h4>Contacto</h4>
<p>Para cualquier consulta o solicitud sobre tus datos, escribe a <a href="mailto:${CONTACTO_PRIVACIDAD}">${CONTACTO_PRIVACIDAD}</a>. Respondemos dentro de 30 días corridos.</p>`;

const salidas = {
  'privacidad.html': pagina('privacidad.html', LEGAL.privacidad.titulo, 'Política de privacidad de Mi Rutina: qué datos trata la app, dónde se guardan y cuáles son tus derechos.', LEGAL.privacidad.html),
  'terminos.html': pagina('terminos.html', LEGAL.terminos.titulo, 'Términos de uso de Mi Rutina.', LEGAL.terminos.html),
  'eliminar-datos.html': pagina('eliminar-datos.html', 'Eliminar mis datos', 'Cómo eliminar tu perfil de Mi Rutina y todos sus datos.', ELIMINAR),
};
if (require.main === module) {
  for (const [nombre, contenido] of Object.entries(salidas)) fs.writeFileSync(path.join(RAIZ, nombre), contenido);
  console.log('Páginas legales generadas: ' + Object.keys(salidas).join(', '));
}
module.exports = { salidas };
