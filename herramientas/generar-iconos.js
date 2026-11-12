// Genera los íconos de Mi Rutina (web y escritorio) desde un SVG único. Uso: node herramientas/generar-iconos.js carpeta-salida
const { chromium } = require('playwright'); const fs = require('fs');
const OUT = process.argv[2];
const ASA = 'M21 28V19.5a11 11 0 0 1 22 0V28';
const CUERPO = 'M32 25c10.8 0 18.5 8 18.5 18 0 5.7-2.4 10.3-5.8 13.8a2.8 2.8 0 0 1-2 .9H21.3a2.8 2.8 0 0 1-2-.9c-3.4-3.5-5.8-8.1-5.8-13.8C13.5 33 21.2 25 32 25z';
// Pesa con los huecos recortados (transparentes), en coordenadas 0..64
const pesa = (id) => `
  <mask id="m${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
    <rect width="64" height="64" fill="#fff"/>
    <path d="${ASA}" fill="none" stroke="#000" stroke-width="3.6" stroke-linecap="round"/>
    <path d="${CUERPO}" fill="none" stroke="#000" stroke-width="5" stroke-linejoin="round"/>
  </mask>
  <g mask="url(#m${id})">
    <path d="${ASA}" fill="none" stroke="url(#oro${id})" stroke-width="9" stroke-linecap="round"/>
    <path d="${CUERPO}" fill="none" stroke="url(#oro${id})" stroke-width="9.5" stroke-linejoin="round"/>
    <path d="${CUERPO}" fill="url(#oro${id})"/>
  </g>`;
// tipo: "placa" (esquinas redondeadas, fondo transparente) o "lleno" (fondo hasta el borde: maskable / Apple)
function svg(tipo, escala) {
  const S = 512, r = tipo === 'placa' ? 116 : 0, g = (S * escala) / 64, ox = (S - 64 * g) / 2, oy = (S - 64 * g) / 2 - 64 * g * 0.035;
  const placa = tipo === 'placa' ? `x="8" y="8" width="496" height="496" rx="${r}"` : `x="0" y="0" width="512" height="512"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="fondo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#25241f"/><stop offset=".55" stop-color="#141412"/><stop offset="1" stop-color="#0a0a09"/></linearGradient>
    <radialGradient id="halo" cx="50%" cy="54%" r="46%"><stop offset="0" stop-color="#ffd400" stop-opacity=".22"/><stop offset=".6" stop-color="#ffd400" stop-opacity=".05"/><stop offset="1" stop-color="#ffd400" stop-opacity="0"/></radialGradient>
    <linearGradient id="brillo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".35" stop-color="#fff" stop-opacity=".03"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <linearGradient id="oro1" x1="0" y1="0" x2="0" y2="64" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffe45c"/><stop offset=".55" stop-color="#ffd400"/><stop offset="1" stop-color="#f2b800"/></linearGradient>
    <filter id="sombra" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="${tipo === 'placa' ? 10 : 12}" stdDeviation="12" flood-color="#000" flood-opacity=".55"/></filter>
    <clipPath id="recorte"><rect ${placa}/></clipPath>
  </defs>
  <g clip-path="url(#recorte)">
    <rect ${placa} fill="url(#fondo)"/>
    <rect ${placa} fill="url(#halo)"/>
  </g>
  ${tipo === 'placa' ? `<rect x="8.75" y="8.75" width="494.5" height="494.5" rx="${r - 0.75}" fill="none" stroke="url(#brillo)" stroke-width="1.5"/>` : ''}
  <g filter="url(#sombra)" transform="translate(${ox} ${oy}) scale(${g})">${pesa(1)}</g>
</svg>`;
}
const SALIDAS = [
  // web
  ['web/icono-192.png', 'placa', 0.62, 192], ['web/icono-512.png', 'placa', 0.62, 512],
  ['web/icono-maskable-512.png', 'lleno', 0.5, 512], ['web/apple-touch-icon.png', 'lleno', 0.6, 180],
  ['web/favicon-32.png', 'placa', 0.68, 32], ['web/favicon-48.png', 'placa', 0.68, 48],
  // escritorio (ventana y barra de tareas)
  ['app/icono.png', 'placa', 0.62, 256], ['app/icono-48.png', 'placa', 0.66, 48], ['app/icono-32.png', 'placa', 0.68, 32], ['app/icono-16.png', 'placa', 0.72, 16],
];
(async () => {
  fs.mkdirSync(OUT + '/web', { recursive: true }); fs.mkdirSync(OUT + '/app', { recursive: true });
  fs.writeFileSync(OUT + '/web/favicon.svg', svg('placa', 0.66));
  const b = await chromium.launch(); const p = await b.newPage();
  for (const [f, tipo, esc, tam] of SALIDAS) {
    await p.setViewportSize({ width: tam, height: tam });
    await p.setContent(`<html><body style="margin:0;background:transparent">${svg(tipo, esc).replace('width="512" height="512"', `width="${tam}" height="${tam}"`)}</body></html>`);
    await p.screenshot({ path: OUT + '/' + f, omitBackground: tipo === 'placa', clip: { x: 0, y: 0, width: tam, height: tam } });
  }
  // Muestra comparativa sobre fondos claro y oscuro
  await p.setViewportSize({ width: 900, height: 420 });
  const img = (f, t) => `<img src="data:image/png;base64,${fs.readFileSync(OUT + '/' + f).toString('base64')}" width="${t}" height="${t}">`;
  await p.setContent(`<html><body style="margin:0;font:14px sans-serif;display:grid;grid-template-columns:1fr 1fr;height:420px">
    ${['#f3f3f3', '#1d1d1d'].map((bg) => `<div style="background:${bg};display:flex;flex-wrap:wrap;gap:22px;align-items:center;justify-content:center;padding:20px">
      ${img('web/icono-512.png', 150)}${img('web/apple-touch-icon.png', 90)}<div style="width:90px;height:90px;border-radius:50%;overflow:hidden">${img('web/icono-maskable-512.png', 90)}</div>${img('web/icono-192.png', 64)}${img('app/icono-48.png', 48)}${img('web/favicon-32.png', 32)}${img('app/icono-16.png', 16)}</div>`).join('')}</body></html>`);
  await p.screenshot({ path: OUT + '/muestra.png' });
  await b.close();
})();
