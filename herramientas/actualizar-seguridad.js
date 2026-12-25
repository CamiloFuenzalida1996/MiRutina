// Recalcula la política de seguridad (CSP) de Mi Rutina web.
// La CSP solo permite ejecutar los <script> de index.html cuya huella SHA-256 coincide:
// si cambias el JavaScript de index.html, ejecuta  npm run seguridad  antes de publicar
// (npm test lo revisa y falla si las huellas no coinciden).
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const RAIZ = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');

function politica(html) {
  const huellas = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map((m) => `'sha256-${crypto.createHash('sha256').update(m[1], 'utf8').digest('base64')}'`);
  return [
    "default-src 'self'",
    // static.cloudflareinsights.com / cloudflareinsights.com: estadísticas anónimas de visitas
    `script-src 'self' ${huellas.join(' ')} https://static.cloudflareinsights.com`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self' https://cloudflareinsights.com",
    "manifest-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "upgrade-insecure-requests",
  ].join('; ');
}

const META = /<meta http-equiv="Content-Security-Policy" content="[^"]*">/;
const csp = politica(html);
if (require.main === module) {
  if (!META.test(html)) throw new Error('Falta la etiqueta <meta http-equiv="Content-Security-Policy"> en index.html');
  fs.writeFileSync(path.join(RAIZ, 'index.html'), html.replace(META, `<meta http-equiv="Content-Security-Policy" content="${csp}">`));
  fs.writeFileSync(path.join(RAIZ, '_headers'), [
    '# Cabeceras de seguridad para Cloudflare Pages (GitHub Pages ignora este archivo).',
    '# Generado por herramientas/actualizar-seguridad.js: no lo edites a mano.',
    '/*',
    `  Content-Security-Policy: ${csp}; frame-ancestors 'none'`,
    '  X-Frame-Options: DENY',
    '  X-Content-Type-Options: nosniff',
    '  Referrer-Policy: no-referrer',
    '  Permissions-Policy: accelerometer=(), bluetooth=(), browsing-topics=(), camera=(), display-capture=(), geolocation=(), gyroscope=(), hid=(), magnetometer=(), microphone=(), midi=(), payment=(), serial=(), usb=(), interest-cohort=()',
    '  Strict-Transport-Security: max-age=63072000; includeSubDomains',
    '  Cross-Origin-Opener-Policy: same-origin',
    '  Cross-Origin-Resource-Policy: same-origin',
    '  Origin-Agent-Cluster: ?1',
    '  X-Permitted-Cross-Domain-Policies: none',
    '  ! Access-Control-Allow-Origin',
    '',
    '/sw.js',
    '  Cache-Control: no-cache',
    '',
    '# Vínculo con la app de Android (Google Play): debe servirse como JSON.',
    '/.well-known/assetlinks.json',
    '  Content-Type: application/json',
    '  Cross-Origin-Resource-Policy: cross-origin',
    '  Access-Control-Allow-Origin: *',
    '',
  ].join('\n'));
  console.log('CSP actualizada en index.html y _headers.');
}
module.exports = { politica };
