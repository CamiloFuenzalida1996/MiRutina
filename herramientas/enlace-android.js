// Vincula el sitio con la app de Android publicada en Google Play (Digital Asset Links).
// Sin este archivo, la app de Android muestra la barra de direcciones del navegador.
// Uso:  node herramientas/enlace-android.js <paquete> <huella SHA-256> [otra huella…]
//   paquete: el identificador de la app, por ejemplo  cl.mirutina.app
//   huella:  Play Console → Integridad de la app → Firma de apps → "Huella digital del certificado SHA-256"
//            (agrega también la de la clave de subida si pruebas el archivo antes de subirlo)
const fs = require('fs'), path = require('path');
const [paquete, ...huellas] = process.argv.slice(2);
if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(paquete || '')) { console.error('Paquete inválido. Ejemplo: cl.mirutina.app'); process.exit(1); }
const limpias = huellas.map((h) => h.trim().toUpperCase());
if (!limpias.length || limpias.some((h) => !/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(h))) { console.error('Cada huella debe tener 32 pares hexadecimales separados por ":".'); process.exit(1); }
const destino = path.join(__dirname, '..', '.well-known');
fs.mkdirSync(destino, { recursive: true });
fs.writeFileSync(path.join(destino, 'assetlinks.json'), JSON.stringify([{
  relation: ['delegate_permission/common.handle_all_urls'],
  target: { namespace: 'android_app', package_name: paquete, sha256_cert_fingerprints: limpias },
}], null, 2) + '\n');
console.log('Listo: .well-known/assetlinks.json para ' + paquete + '. Publica el sitio y verifica que abra en /.well-known/assetlinks.json');
