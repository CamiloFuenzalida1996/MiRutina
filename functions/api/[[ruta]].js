// Servidor de Mi Rutina (Cloudflare Pages Functions, misma dirección que la app: /api/...).
// Maneja la cuenta de Mi Rutina (una sola por persona: correo o celular + contraseña), la copia de sus datos
// en la nube para entrar desde cualquier dispositivo, la prueba gratis de Plus y la suscripción con Mercado Pago.
// Cifrado de extremo a extremo: la contraseña nunca llega aquí. La app deriva de ella (PBKDF2, 600.000 vueltas)
// un «verificador» que es lo único que se envía para entrar, y guarda aquí solo la llave de datos ENVUELTA
// (con la contraseña y con el código de recuperación) y los datos ya cifrados. Sin la contraseña o el código
// nadie, ni este servidor, puede leerlos.
//
// Configuración en Cloudflare (Pages → mirutina → Settings):
//   - Enlace D1 llamado DB (la base de datos crea sus tablas sola).
//   - Secreto MP_ACCESS_TOKEN: Access Token de producción de la aplicación de Mercado Pago.
//   - Secreto MP_WEBHOOK_SECRET: «clave secreta» de Webhooks de esa aplicación (para validar los avisos).
//   - Variable opcional MP_API: solo para pruebas (simulador de Mercado Pago).
//   - Secreto ANTHROPIC_API_KEY: clave de la API de Claude para los informes de Mejoras en la web (solo Plus).
//   - Variables opcionales ANTHROPIC_MODEL (por defecto claude-haiku-5-5) y ANTHROPIC_API (solo para pruebas).

const PRECIO = 1990;            // CLP al mes
const PRECIO_ANUAL = 17990;     // CLP al año (unos 2 meses gratis)
const PLANES = { mensual: { meses: 1, precio: PRECIO }, anual: { meses: 12, precio: PRECIO_ANUAL } };
// Claude en la web (informes de Mejoras, solo Plus): modelo económico y límite por cuenta.
const MODELO_IA = "claude-haiku-5-5";
const IA_POR_DIA = 3, IA_POR_MES = 30, IA_MAX_DATOS = 120000, IA_MAX_TOKENS = 4096, IA_MAX_TOKENS_PENSANDO = 16000;
// Los errores de Claude se responden con 424 (no 502/503): así Cloudflare no los cambia por su página de error
// y la app muestra el mensaje.
const ERROR_IA = 424;
const DIAS_PRUEBA = 7;
const DIAS_GRACIA = 3;          // margen si Mercado Pago se demora en cobrar
const DIAS_SESION = 180;
const REVISAR_CADA = 6 * 3600 * 1000;
const DIA = 86400000;
const MOTIVO_COBRO = { mensual: "Mi Rutina Plus mensual", anual: "Mi Rutina Plus anual" };
const MAX_NUBE = 1900000;       // caracteres de la copia cifrada (D1 admite hasta 2 MB por fila)
const MAX_ENLACE = 200000, MAX_ENLACES = 50; // caracteres de un enlace para compartir y enlaces activos por cuenta

const ESQUEMA = [
  `CREATE TABLE IF NOT EXISTS cuentas (id TEXT PRIMARY KEY, correo TEXT UNIQUE NOT NULL, sal TEXT NOT NULL, hash TEXT NOT NULL,
    creado INTEGER NOT NULL, prueba_hasta INTEGER NOT NULL, sub_id TEXT, sub_estado TEXT, pagado_hasta INTEGER, proximo_cobro INTEGER, revisado INTEGER)`,
  `CREATE TABLE IF NOT EXISTS sesiones (hash TEXT PRIMARY KEY, cuenta TEXT NOT NULL, expira INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS intentos (clave TEXT PRIMARY KEY, n INTEGER NOT NULL, desde INTEGER NOT NULL)`,
  // Correos (solo su huella, no el correo) que ya usaron la prueba gratis, aunque borren su cuenta.
  `CREATE TABLE IF NOT EXISTS pruebas_usadas (huella TEXT PRIMARY KEY)`,
  // Prueba gratis de Plus, una sola vez por cuenta de Mercado Pago (no por cuenta de Mi Rutina):
  // huella = HMAC-SHA256 del correo de Mercado Pago con una clave aleatoria guardada en meta («huella_clave»).
  // No permite volver al correo y se conserva aunque se elimine la cuenta, para que la prueba no se repita.
  `CREATE TABLE IF NOT EXISTS pruebas_mp (huella TEXT PRIMARY KEY, creado INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS meta (clave TEXT PRIMARY KEY, valor TEXT NOT NULL)`,
  // Copia cifrada de los datos de cada cuenta (sincronización). version sube en 1 con cada cambio.
  `CREATE TABLE IF NOT EXISTS nube (cuenta TEXT PRIMARY KEY, version INTEGER NOT NULL, datos TEXT NOT NULL, actualizado INTEGER NOT NULL)`,
  // Consultas a Claude por cuenta y día (fecha de Chile), para el límite diario y mensual.
  `CREATE TABLE IF NOT EXISTS ia_uso (cuenta TEXT NOT NULL, dia TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (cuenta, dia))`,
  // Enlaces para compartir: una copia cifrada de solo lectura. La clave viaja en el enlace (después de «#») y nunca llega aquí.
  `CREATE TABLE IF NOT EXISTS enlaces (id TEXT PRIMARY KEY, cuenta TEXT NOT NULL, datos TEXT NOT NULL, creado INTEGER NOT NULL, actualizado INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS enlaces_cuenta ON enlaces(cuenta)`,
  `CREATE INDEX IF NOT EXISTS sesiones_cuenta ON sesiones(cuenta)`,
  `CREATE INDEX IF NOT EXISTS cuentas_sub ON cuentas(sub_id)`,
];
// Columnas agregadas después (cuentas en la nube). ALTER falla si ya existen: se ignora.
//   cred: JSON público de la cuenta {sal, it, salCod, itCod, llaveClave, llaveCodigo} (sales y llaves ENVUELTAS)
//   cod_sal / cod_hash: verificador del código de recuperación, con PBKDF2 del servidor encima
//   plan: "mensual" o "anual" (de la suscripción vigente)
const COLUMNAS = ["ALTER TABLE cuentas ADD COLUMN cred TEXT", "ALTER TABLE cuentas ADD COLUMN cod_sal TEXT", "ALTER TABLE cuentas ADD COLUMN cod_hash TEXT",
  "ALTER TABLE cuentas ADD COLUMN plan TEXT",
  // sub_huella / sub_prueba: huella del correo de pago y si la suscripción en curso trae prueba gratis;
  // prueba_mp_hasta: fin de la prueba gratis de Mercado Pago de esta cuenta (si la usó)
  "ALTER TABLE cuentas ADD COLUMN sub_huella TEXT", "ALTER TABLE cuentas ADD COLUMN sub_prueba INTEGER", "ALTER TABLE cuentas ADD COLUMN prueba_mp_hasta INTEGER"];
let esquemaListo = false;

// ---------------------------------------------------------------- utilidades
const enc = new TextEncoder();
const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer",
    "Strict-Transport-Security": "max-age=63072000; includeSubDomains", "Cross-Origin-Resource-Policy": "same-origin" } });
const error = (status, mensaje, extra = {}) => json({ error: mensaje, ...extra }, status);
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const b64url = (buf) => b64(buf).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join("");
const aleatorio = (n) => crypto.getRandomValues(new Uint8Array(n));
const sha256 = async (texto) => hex(await crypto.subtle.digest("SHA-256", enc.encode(texto)));
function igual(a, b) { // comparación en tiempo constante
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0;
}
async function hashClave(clave, salB64) {
  const llave = await crypto.subtle.importKey("raw", enc.encode(clave), "PBKDF2", false, ["deriveBits"]);
  const sal = Uint8Array.from(atob(salB64), (c) => c.charCodeAt(0));
  return b64(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: sal, iterations: 100000 }, llave, 256));
}
async function hmacHex(secreto, texto) {
  const llave = await crypto.subtle.importKey("raw", enc.encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", llave, enc.encode(texto)));
}
const correoValido = (c) => typeof c === "string" && c.length <= 120 && (/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(c) || /^\+569\d{8}$/.test(c)); // correo o celular chileno
const normalizar = (c) => String(c || "").trim().toLowerCase();
async function cuerpo(request) {
  const t = await request.text();
  if (t.length > 4096) throw new Error("grande");
  return objeto(t);
}
/** Texto JSON → objeto. Cualquier otra cosa («null», una lista, texto dañado) cuenta como vacío. */
function objeto(t) {
  try { const d = JSON.parse(t); return d && typeof d === "object" && !Array.isArray(d) ? d : {}; } catch (e) { return {}; }
}
/**
 * Límite de intentos por clave (correo o IP) en una ventana de tiempo. Devuelve true si se superó.
 * La clave se guarda como huella SHA-256: la tabla no conserva correos ni direcciones IP en claro.
 */
async function limitar(db, claveClara, max, ventana) {
  // Se suma y se lee en una sola consulta: aunque lleguen muchos pedidos a la vez, ninguno se salta el límite.
  const clave = await huellaLimite(claveClara), ahora = Date.now(), corte = ahora - ventana;
  const f = await db.prepare(`INSERT INTO intentos (clave, n, desde) VALUES (?, 1, ?)
      ON CONFLICT(clave) DO UPDATE SET n = CASE WHEN desde < ? THEN 1 ELSE n + 1 END, desde = CASE WHEN desde < ? THEN excluded.desde ELSE desde END
      RETURNING n`).bind(clave, ahora, corte, corte).first();
  return Number((f && f.n) || 0) > max;
}

const huellaLimite = async (c) => "h:" + (await sha256("limite:" + c)).slice(0, 40);
/** Limpieza ocasional (≈1 de cada 50 pedidos): intentos de más de un día y sesiones vencidas. */
async function limpiar(db) {
  if (Math.random() > 0.02) return;
  const ahora = Date.now();
  await db.batch([db.prepare("DELETE FROM intentos WHERE desde < ? OR clave NOT LIKE 'h:%'").bind(ahora - DIA),
    db.prepare("DELETE FROM sesiones WHERE expira < ?").bind(ahora)]);
}

/** Huella del correo de Mercado Pago: HMAC-SHA256 con una clave aleatoria propia de la base (se crea sola). */
async function huellaCorreoPago(db, correo) {
  await db.prepare("INSERT OR IGNORE INTO meta (clave, valor) VALUES ('huella_clave', ?)").bind(b64(aleatorio(32))).run();
  const { valor } = await db.prepare("SELECT valor FROM meta WHERE clave = 'huella_clave'").first();
  return hmacHex(valor, "prueba:" + String(correo).trim().toLowerCase());
}
const CORREO_PAGO = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i;

// ---------------------------------------------------------------- estado de una cuenta
function estadoDe(c, env) {
  const ahora = Date.now(), pagado = (c.pagado_hasta || 0) + (c.pagado_hasta ? DIAS_GRACIA * DIA : 0);
  const enPrueba = ahora < c.prueba_hasta, suscrito = ahora < pagado;
  // Prueba gratis disponible: la cuenta nunca tuvo prueba (ni la antigua sin tarjeta ni la de Mercado Pago) ni pagó.
  // Al suscribirse se revisa además que esa cuenta de Mercado Pago no la haya usado.
  const pruebaDisponible = !(c.prueba_hasta > c.creado) && !c.prueba_mp_hasta && !c.pagado_hasta && c.sub_estado !== "authorized";
  return {
    correo: c.correo, acceso: enPrueba || suscrito,
    motivo: suscrito && c.sub_estado === "authorized" ? "suscripcion" : enPrueba ? "prueba" : suscrito ? "suscripcion" : "sin",
    hasta: Math.max(c.prueba_hasta, pagado), prueba_hasta: c.prueba_hasta,
    suscripcion: c.sub_estado || null, proximo_cobro: c.sub_estado === "authorized" ? c.proximo_cobro || null : null,
    precio: PRECIO, precio_anual: PRECIO_ANUAL, plan: c.plan || "mensual", dias_prueba: DIAS_PRUEBA, pagos: Boolean(env.MP_ACCESS_TOKEN),
    prueba_disponible: pruebaDisponible, prueba_mp_hasta: c.prueba_mp_hasta || null,
    ia: Boolean(env.ANTHROPIC_API_KEY),
  };
}
async function nuevaSesion(db, cuentaId) {
  const token = b64url(aleatorio(32));
  await db.prepare("INSERT INTO sesiones (hash, cuenta, expira) VALUES (?, ?, ?)").bind(await sha256(token), cuentaId, Date.now() + DIAS_SESION * DIA).run();
  return token;
}
async function autenticar(request, db) {
  const m = /^Bearer ([\w-]{20,100})$/.exec(request.headers.get("Authorization") || "");
  if (!m) return null;
  const h = await sha256(m[1]);
  const c = await db.prepare("SELECT c.*, s.hash AS sesion FROM sesiones s JOIN cuentas c ON c.id = s.cuenta WHERE s.hash = ? AND s.expira > ?").bind(h, Date.now()).first();
  return c || null;
}

// ---------------------------------------------------------------- Mercado Pago
async function mp(env, metodo, ruta, datos) {
  const r = await fetch((env.MP_API || "https://api.mercadopago.com") + ruta, {
    method: metodo,
    headers: { Authorization: "Bearer " + String(env.MP_ACCESS_TOKEN).trim(), "Content-Type": "application/json", ...(metodo === "POST" ? { "X-Idempotency-Key": crypto.randomUUID() } : {}) },
    body: datos ? JSON.stringify(datos) : undefined,
  });
  const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch (e) { /* respuesta no JSON */ }
  if (!r.ok) { const e = new Error("Mercado Pago respondió " + r.status + ": " + (j.message || t.slice(0, 200))); e.status = r.status; throw e; }
  return j;
}
/** Lee la suscripción en Mercado Pago y actualiza la cuenta a la que pertenece. */
async function sincronizar(env, db, preId, cuentaEsperada) {
  const p = await mp(env, "GET", "/preapproval/" + encodeURIComponent(preId));
  const id = String(p.external_reference || "");
  if (!id || (cuentaEsperada && cuentaEsperada !== id)) return null;
  const c = await db.prepare("SELECT * FROM cuentas WHERE id = ?").bind(id).first();
  if (!c) return null;
  // Una suscripción vieja (reemplazada por otra) no debe pisar a la vigente, salvo que esté autorizada.
  if (c.sub_id && c.sub_id !== preId && p.status !== "authorized") return c;
  // Cambio de plan: la nueva quedó autorizada, así que la anterior se cancela (nunca se cobran dos).
  // Si no se pudo cancelar, no se sigue: el aviso responde error y Mercado Pago lo repite hasta que resulte.
  if (c.sub_id && c.sub_id !== preId && p.status === "authorized" && c.sub_estado === "authorized") {
    const vieja = "/preapproval/" + encodeURIComponent(c.sub_id);
    try { await mp(env, "PUT", vieja, { status: "cancelled" }); }
    catch (e) { if ((await mp(env, "GET", vieja)).status !== "cancelled") throw e; }
  }
  const ar = p.auto_recurring || {}, plan = Number(ar.frequency) === 12 && ar.frequency_type === "months" ? "anual" : "mensual";
  const prox = p.next_payment_date ? Date.parse(p.next_payment_date) : null;
  let pagado = c.pagado_hasta || null;
  if (p.status === "authorized" && prox) pagado = Math.max(pagado || 0, prox);
  // La prueba gratis queda usada por esa cuenta de Mercado Pago en cuanto Mercado Pago la autoriza.
  let pruebaHasta = c.prueba_mp_hasta || null;
  if (p.status === "authorized" && preId === c.sub_id && c.sub_prueba && c.sub_huella && !pruebaHasta) {
    await db.prepare("INSERT OR IGNORE INTO pruebas_mp (huella, creado) VALUES (?, ?)").bind(c.sub_huella, Date.now()).run();
    pruebaHasta = prox || Date.now() + DIAS_PRUEBA * DIA;
  }
  await db.prepare("UPDATE cuentas SET sub_id = ?, sub_estado = ?, proximo_cobro = ?, pagado_hasta = ?, revisado = ?, plan = ?, prueba_mp_hasta = ? WHERE id = ?")
    .bind(preId, String(p.status || ""), prox, pagado, Date.now(), plan, pruebaHasta, id).run();
  return db.prepare("SELECT * FROM cuentas WHERE id = ?").bind(id).first();
}
/**
 * Claves a probar para validar la firma. Al pegar la «clave secreta» en Cloudflare es fácil que
 * se cuelen espacios, saltos de línea o texto de más: se prueba la clave completa sin espacios en
 * los extremos, cada palabra por separado y cada bloque de 64 caracteres hexadecimales.
 */
function clavesCandidatas(secreto) {
  const s = String(secreto || "").trim(), lista = [];
  const sumar = (x) => { if (x && !lista.includes(x)) lista.push(x); };
  sumar(s);
  s.split(/\s+/).filter((x) => x.length >= 16).forEach(sumar); // las palabras sueltas («Clave», «secreta») no son claves
  (s.match(/[0-9a-f]{64}/gi) || []).forEach(sumar);
  return lista.slice(0, 50);
}
/** Describe la forma de la clave guardada sin revelarla (para los registros de Cloudflare). */
function formaDeClave(secreto) {
  const s = String(secreto || "");
  return {
    largo: s.length, largoSinEspacios: s.trim().length, palabras: s.trim() ? s.trim().split(/\s+/).length : 0,
    bloquesHex64: (s.match(/[0-9a-f]{64}/gi) || []).length, pareceAccessToken: /^\s*(APP_USR|TEST)-/.test(s),
    soloHex: /^[0-9a-f]+$/i.test(s.trim()), soloAlfanumerica: /^[0-9a-z]+$/i.test(s.trim()),
    puntosDeOcultar: (s.match(/[•●*·]/g) || []).length, distintos: new Set(s).size,
  };
}
async function firmaValida(request, env, url) {
  if (!env.MP_WEBHOOK_SECRET) return true; // sin secreto configurado igual se consulta a Mercado Pago antes de cambiar nada
  const firma = request.headers.get("x-signature") || "", reqId = request.headers.get("x-request-id") || "";
  const partes = Object.fromEntries(firma.split(",").map((x) => x.split("=").map((y) => y.trim())));
  if (!partes.ts || !partes.v1) return false;
  let dataId = url.searchParams.get("data.id") || "";
  if (/^[a-z0-9]+$/i.test(dataId)) dataId = dataId.toLowerCase();
  let manifiesto = "";
  if (dataId) manifiesto += "id:" + dataId + ";";
  if (reqId) manifiesto += "request-id:" + reqId + ";";
  manifiesto += "ts:" + partes.ts + ";";
  const v1 = String(partes.v1).toLowerCase();
  for (const clave of clavesCandidatas(env.MP_WEBHOOK_SECRET)) {
    if (igual(await hmacHex(clave, manifiesto), v1)) return true;
  }
  // Diagnóstico sin datos sensibles: ayuda a ver si la clave pegada en Cloudflare es la correcta.
  console.log("Webhook de Mercado Pago: firma no válida", JSON.stringify({ conRequestId: Boolean(reqId), conDataId: Boolean(dataId), clave: formaDeClave(env.MP_WEBHOOK_SECRET) }));
  return false;
}

// ---------------------------------------------------------------- credencial de la nube
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;
const ENVUELTA = /^[A-Za-z0-9+/]{16}:[A-Za-z0-9+/]+={0,2}$/;
/** Valida la parte pública de la credencial que manda la app. Devuelve el JSON a guardar o null. */
function credPublica(c) {
  if (!c || typeof c !== "object") return null;
  const it = Number(c.it), itCod = Number(c.itCod);
  const ok = typeof c.sal === "string" && B64.test(c.sal) && c.sal.length <= 64 && Number.isInteger(it) && it >= 100000 && it <= 5000000
    && typeof c.llaveClave === "string" && ENVUELTA.test(c.llaveClave) && c.llaveClave.length <= 200;
  if (!ok) return null;
  const out = { sal: c.sal, it, llaveClave: c.llaveClave };
  if (c.salCod || c.llaveCodigo) {
    if (!(typeof c.salCod === "string" && B64.test(c.salCod) && c.salCod.length <= 64 && Number.isInteger(itCod) && itCod >= 100000 && itCod <= 5000000
      && typeof c.llaveCodigo === "string" && ENVUELTA.test(c.llaveCodigo) && c.llaveCodigo.length <= 200)) return null;
    Object.assign(out, { salCod: c.salCod, itCod, llaveCodigo: c.llaveCodigo });
  }
  return JSON.stringify(out);
}
const verificadorValido = (v) => typeof v === "string" && v.length >= 40 && v.length <= 64 && B64.test(v);
/** ¿Existe la cuenta? Devuelve sus sales para que la app calcule el verificador (las sales no son secretas). */
async function cuentaSal(request, env, db) {
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  if (await limitar(db, "sal:" + ip, 60, 900000)) return error(429, "Demasiados intentos. Espera 15 minutos y vuelve a intentarlo.");
  const d = await cuerpo(request), correo = normalizar(d.correo);
  if (!correoValido(correo)) return error(400, "Escribe un correo o celular válido.");
  const c = await db.prepare("SELECT cred FROM cuentas WHERE correo = ?").bind(correo).first();
  if (!c) return json({ existe: false });
  if (!c.cred) return json({ existe: true, nube: false }); // cuenta Plus anterior: entra con su contraseña y se actualiza
  const p = JSON.parse(c.cred);
  return json({ existe: true, nube: true, sal: p.sal, it: p.it, salCod: p.salCod || null, itCod: p.itCod || null });
}
/** Cambia la credencial (contraseña nueva, recuperación o cuenta anterior que pasa a la nube). */
async function cuentaCred(request, env, db) {
  const c = await autenticar(request, db);
  if (!c) return error(401, "Tu sesión expiró. Vuelve a entrar.");
  if (await limitar(db, "cred:" + c.id, 20, 3600 * 1000)) return error(429, "Demasiados cambios seguidos. Espera un rato.");
  const d = await cuerpo(request), cred = credPublica(d.cred);
  if (!cred || !verificadorValido(d.clave)) return error(400, "La credencial no tiene el formato esperado.");
  // La sesión no basta: hay que probar que se conoce la contraseña o el código vigentes («actual»), para que con una sesión
  // robada no se pueda dejar a la persona fuera de su cuenta. No aplica a las cuentas antiguas que recién pasan a la nube.
  if (c.cred) {
    const prueba = async (v) => typeof v === "string" && v.length <= 200 && (igual(await hashClave(v, c.sal), c.hash)
      || Boolean(c.cod_sal && c.cod_hash && igual(await hashClave(v, c.cod_sal), c.cod_hash)));
    if (!(await prueba(d.actual)) && !igual(await hashClave(d.clave, c.sal), c.hash))
      return error(403, "Para cambiar la contraseña necesitamos confirmar la actual. Actualiza Mi Rutina e intenta de nuevo.");
  }
  const sal = b64(aleatorio(16));
  let nueva = JSON.parse(cred), codSal = c.cod_sal, codHash = c.cod_hash;
  if (d.hashCod) {
    if (!verificadorValido(d.hashCod) || !nueva.llaveCodigo) return error(400, "El código de recuperación no tiene el formato esperado.");
    codSal = b64(aleatorio(16)); codHash = await hashClave(d.hashCod, codSal);
  } else {
    // Solo cambió la contraseña: el código de recuperación sigue siendo el mismo.
    const antes = c.cred ? JSON.parse(c.cred) : {};
    nueva = { sal: nueva.sal, it: nueva.it, llaveClave: nueva.llaveClave };
    if (antes.llaveCodigo) Object.assign(nueva, { salCod: antes.salCod, itCod: antes.itCod, llaveCodigo: antes.llaveCodigo });
  }
  await db.batch([
    db.prepare("UPDATE cuentas SET sal = ?, hash = ?, cred = ?, cod_sal = ?, cod_hash = ? WHERE id = ?")
      .bind(sal, await hashClave(d.clave, sal), JSON.stringify(nueva), codSal, codHash, c.id),
    // Los otros dispositivos vuelven a pedir la contraseña (la nueva) una vez.
    db.prepare("DELETE FROM sesiones WHERE cuenta = ? AND hash != ?").bind(c.id, c.sesion),
  ]);
  return json({ ok: true });
}

// ---------------------------------------------------------------- rutas
async function registro(request, env, db) {
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  if (await limitar(db, "registro:" + ip, 10, 3600 * 1000)) return error(429, "Demasiados intentos. Espera un rato y vuelve a intentarlo.");
  const d = await cuerpo(request), correo = normalizar(d.correo), clave = String(d.clave || "");
  if (!correoValido(correo)) return error(400, "Escribe un correo válido.");
  if (clave.length < 10 || clave.length > 200) return error(400, "La contraseña debe tener entre 10 y 200 caracteres.");
  if (d.acepta !== true) return error(400, "Debes aceptar los términos de Mi Rutina.");
  // Cuenta en la nube: «clave» es el verificador (no la contraseña) y llega la credencial pública.
  const cred = d.cred ? credPublica(d.cred) : null;
  if (d.cred && (!cred || !verificadorValido(clave) || (JSON.parse(cred).llaveCodigo && !verificadorValido(d.hashCod))))
    return error(400, "La credencial no tiene el formato esperado.");
  if (await db.prepare("SELECT 1 FROM cuentas WHERE correo = ?").bind(correo).first()) return error(409, "Ya existe una cuenta de Mi Rutina con ese correo o celular: entra con tu contraseña.");
  const ahora = Date.now(), huella = await sha256("prueba:" + correo);
  const usada = await db.prepare("SELECT 1 FROM pruebas_usadas WHERE huella = ?").bind(huella).first();
  const sal = b64(aleatorio(16)), id = crypto.randomUUID();
  const codSal = cred && d.hashCod ? b64(aleatorio(16)) : null;
  const nueva = await db.prepare("INSERT OR IGNORE INTO cuentas (id, correo, sal, hash, creado, prueba_hasta, cred, cod_sal, cod_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    // La prueba gratis ya no parte sola al crear la cuenta: se inicia en Mercado Pago, una por cuenta de Mercado Pago.
    .bind(id, correo, sal, await hashClave(clave, sal), ahora, ahora,
      cred, codSal, codSal ? await hashClave(d.hashCod, codSal) : null).run();
  if (!nueva.meta || !nueva.meta.changes) return error(409, "Ya existe una cuenta de Mi Rutina con ese correo o celular: entra con tu contraseña."); // dos registros a la vez
  await db.prepare("INSERT OR IGNORE INTO pruebas_usadas (huella) VALUES (?)").bind(huella).run();
  const c = await db.prepare("SELECT * FROM cuentas WHERE id = ?").bind(id).first();
  return json({ token: await nuevaSesion(db, id), ...estadoDe(c, env), prueba_usada: Boolean(usada) }, 201);
}
async function entrar(request, env, db) {
  const ip = request.headers.get("CF-Connecting-IP") || "local", d = await cuerpo(request), correo = normalizar(d.correo);
  const conCodigo = typeof d.codigo === "string" && d.codigo !== "", clave = String((conCodigo ? d.codigo : d.clave) || "");
  if (await limitar(db, "ip:" + ip, 60, 900000) || (correoValido(correo) && await limitar(db, "correo:" + correo, 8, 900000)))
    return error(429, "Demasiados intentos. Espera 15 minutos y vuelve a intentarlo.");
  const c = correoValido(correo) ? await db.prepare("SELECT * FROM cuentas WHERE correo = ?").bind(correo).first() : null;
  // Con el código de recuperación se compara contra su propio verificador.
  const sal = c ? (conCodigo ? c.cod_sal : c.sal) : null, esperado = c ? (conCodigo ? c.cod_hash : c.hash) : null;
  const h = await hashClave(clave, sal || "AAAAAAAAAAAAAAAAAAAAAA==");
  if (!c || !esperado || !igual(h, esperado)) return error(401, conCodigo ? "Código de recuperación incorrecto." : "Correo o contraseña incorrectos.");
  await db.prepare("DELETE FROM intentos WHERE clave = ?").bind(await huellaLimite("correo:" + correo)).run();
  return json({ token: await nuevaSesion(db, c.id), ...estadoDe(c, env), cred: c.cred ? JSON.parse(c.cred) : null });
}
async function estadoRuta(request, env, db) {
  let c = await autenticar(request, db);
  if (!c) return error(401, "Tu sesión de Mi Rutina expiró. Vuelve a entrar.");
  // Se consulta a Mercado Pago si pasaron 6 horas, o al tiro si la suscripción recién se inició (vuelve del pago).
  const reciente = c.sub_estado && !["authorized", "cancelled"].includes(c.sub_estado);
  if (c.sub_id && env.MP_ACCESS_TOKEN && (reciente || Date.now() - (c.revisado || 0) > REVISAR_CADA) && !(await limitar(db, "estado:" + c.id, 120, 3600 * 1000))) {
    try { c = (await sincronizar(env, db, c.sub_id, c.id)) || c; } catch (e) { /* si Mercado Pago no responde, se usa lo guardado */ }
  }
  return json(estadoDe(c, env));
}
async function suscribir(request, env, db) {
  const c = await autenticar(request, db);
  if (!c) return error(401, "Tu sesión de Mi Rutina expiró. Vuelve a entrar.");
  if (!env.MP_ACCESS_TOKEN) return error(503, "Los pagos aún no están activos. Vuelve a intentarlo pronto.");
  if (await limitar(db, "suscribir:" + c.id, 10, 3600 * 1000)) return error(429, "Demasiados intentos de suscripción seguidos. Espera un rato.");
  const d = await cuerpo(request).catch(() => ({}));
  const plan = Object.hasOwn(PLANES, String(d.plan)) ? d.plan : "mensual", { meses, precio } = PLANES[plan];
  // Correo de la cuenta de Mercado Pago (Mercado Pago exige pagar con ese mismo correo). Si la cuenta de Mi Rutina
  // es un correo, se usa ese por defecto; si es un celular, hay que escribirlo.
  const correoPago = normalizar(d.correo || (/@/.test(c.correo) ? c.correo : ""));
  if (!CORREO_PAGO.test(correoPago)) return error(400, "Escribe el correo de tu cuenta de Mercado Pago.", { campo: "correo" });
  // Ya suscrito con este plan: nada que hacer. Con el otro plan: se crea la nueva y, al autorizarse, se cancela la anterior.
  if (c.sub_estado === "authorized" && (c.plan || "mensual") === plan) return json({ ya: true, ...estadoDe(c, env) });
  const ahora = Date.now(), origen = new URL(request.url).origin;
  // Si ya hay una suscripción pendiente (se abrió Mercado Pago pero no se confirmó), se reutiliza su enlace
  // cuando es del mismo plan; si es del otro, se cancela y se crea la nueva.
  // La prueba gratis es una por cuenta de Mercado Pago: si ese correo ya la usó (aunque sea con otra cuenta de
  // Mi Rutina), se avisa antes de crear nada y solo se sigue si la persona acepta pagar desde hoy.
  const huella = await huellaCorreoPago(db, correoPago);
  // Si con ese mismo correo hay otra prueba a medio contratar (en otra cuenta), se mira cómo está: si ya se autorizó, la
  // prueba quedó usada; si sigue sin pagar, se cancela. Así no se pueden abrir dos pruebas a la vez.
  if (estadoDe(c, env).prueba_disponible) {
    const { results: otras = [] } = await db.prepare("SELECT id, sub_id FROM cuentas WHERE sub_huella = ? AND sub_prueba = 1 AND sub_estado = 'pending' AND sub_id IS NOT NULL AND id != ? LIMIT 5").bind(huella, c.id).all();
    for (const o of otras) {
      try {
        const x = await sincronizar(env, db, o.sub_id, o.id);
        if (x && x.sub_estado === "pending") {
          await mp(env, "PUT", "/preapproval/" + encodeURIComponent(o.sub_id), { status: "cancelled" });
          await db.prepare("UPDATE cuentas SET sub_estado = 'cancelled', revisado = ? WHERE id = ? AND sub_id = ?").bind(ahora, o.id, o.sub_id).run();
        }
      } catch (e) { if (!(e.status >= 400 && e.status < 500)) return error(502, "Mercado Pago no responde. Intenta de nuevo en un momento."); } // 4xx: ya no existe
    }
  }
  const conPrueba = estadoDe(c, env).prueba_disponible && !(await db.prepare("SELECT 1 FROM pruebas_mp WHERE huella = ?").bind(huella).first());
  if (!conPrueba && estadoDe(c, env).prueba_disponible && d.esperaPrueba === true)
    return error(409, "Esta cuenta de Mercado Pago ya usó la prueba gratis de Mi Rutina Plus. Si continúas, el primer cobro se hace hoy.", { sinPrueba: true });
  if (c.sub_id && c.sub_estado === "pending") {
    try {
      const prev = await mp(env, "GET", "/preapproval/" + encodeURIComponent(c.sub_id));
      const prevPlan = Number((prev.auto_recurring || {}).frequency) === 12 ? "anual" : "mensual";
      if (prev && prev.status === "pending" && prev.init_point && prevPlan === plan && c.sub_huella === huella && Boolean(c.sub_prueba) === conPrueba)
        return json({ url: prev.init_point, prueba: conPrueba });
      if (prev && prev.status === "pending") await mp(env, "PUT", "/preapproval/" + encodeURIComponent(c.sub_id), { status: "cancelled" });
    } catch (e) { /* se crea una nueva */ }
  }
  // Si todavía está en su prueba (o en un mes ya pagado de una suscripción cancelada),
  // el primer cobro se programa para el día en que eso termina: nunca se cobra dos veces el mismo período.
  const inicio = new Date(Math.max(ahora + 60000, c.prueba_hasta, c.pagado_hasta || 0)).toISOString();
  const auto = { frequency: meses, frequency_type: "months", start_date: inicio, transaction_amount: precio, currency_id: "CLP" };
  // Con prueba: Mercado Pago registra la tarjeta y hace el primer cobro al terminar los días gratis.
  if (conPrueba) auto.free_trial = { frequency: DIAS_PRUEBA, frequency_type: "days" };
  const p = await mp(env, "POST", "/preapproval", {
    reason: MOTIVO_COBRO[plan], external_reference: c.id, payer_email: correoPago,
    back_url: origen + "/?plus=volver#perfil", status: "pending", auto_recurring: auto,
  });
  if (!p.id || !p.init_point) return error(502, "Mercado Pago no entregó el enlace de pago. Intenta de nuevo.");
  // Con una suscripción ya autorizada (cambio de plan) no se toca la vigente hasta que la nueva se autorice.
  if (c.sub_estado !== "authorized")
    await db.prepare("UPDATE cuentas SET sub_id = ?, sub_estado = ?, revisado = ?, sub_huella = ?, sub_prueba = ? WHERE id = ?")
      .bind(p.id, p.status || "pending", ahora, huella, conPrueba ? 1 : 0, c.id).run();
  return json({ url: p.init_point, prueba: conPrueba });
}
async function cancelar(request, env, db) {
  const c = await autenticar(request, db);
  if (!c) return error(401, "Tu sesión de Mi Rutina expiró. Vuelve a entrar.");
  if (!c.sub_id || c.sub_estado === "cancelled") return json(estadoDe(c, env));
  await mp(env, "PUT", "/preapproval/" + encodeURIComponent(c.sub_id), { status: "cancelled" });
  // El acceso sigue hasta el final del mes ya pagado (pagado_hasta no cambia).
  await db.prepare("UPDATE cuentas SET sub_estado = 'cancelled', revisado = ? WHERE id = ?").bind(Date.now(), c.id).run();
  return json(estadoDe(await db.prepare("SELECT * FROM cuentas WHERE id = ?").bind(c.id).first(), env));
}
async function salir(request, env, db) {
  const c = await autenticar(request, db);
  if (c) await db.prepare("DELETE FROM sesiones WHERE hash = ?").bind(c.sesion).run();
  return json({ ok: true });
}
async function borrar(request, env, db) {
  const c = await autenticar(request, db);
  if (!c) return error(401, "Tu sesión de Mi Rutina expiró. Vuelve a entrar.");
  if (await limitar(db, "borrar:" + c.id, 8, 900000)) return error(429, "Demasiados intentos. Espera 15 minutos y vuelve a intentarlo.");
  const d = await cuerpo(request);
  if (!igual(await hashClave(String(d.clave || ""), c.sal), c.hash)) return error(401, "La contraseña no es correcta.");
  if (c.sub_id && c.sub_estado !== "cancelled" && env.MP_ACCESS_TOKEN) {
    try { await mp(env, "PUT", "/preapproval/" + encodeURIComponent(c.sub_id), { status: "cancelled" }); }
    catch (e) { return error(502, "No pudimos cancelar tu suscripción en Mercado Pago. Intenta de nuevo; tu cuenta no se borró."); }
  }
  await db.batch([db.prepare("DELETE FROM sesiones WHERE cuenta = ?").bind(c.id), db.prepare("DELETE FROM nube WHERE cuenta = ?").bind(c.id),
    db.prepare("DELETE FROM ia_uso WHERE cuenta = ?").bind(c.id), db.prepare("DELETE FROM enlaces WHERE cuenta = ?").bind(c.id), db.prepare("DELETE FROM cuentas WHERE id = ?").bind(c.id)]);
  return json({ ok: true });
}
// ---------------------------------------------------------------- sincronización (copia cifrada)
/** Solo se acepta el formato cifrado de la app: "mr1:" + (z|n) + ":" + iv + ":" + datos (AES-256-GCM). Nada en claro. */
const sobreValido = (t) => /^mr1:[nz]:[A-Za-z0-9+/]{16}:[A-Za-z0-9+/]+={0,2}$/.test(t);
async function nubeLeer(request, env, db) {
  const c = await autenticar(request, db);
  if (!c) return error(401, "Tu sesión de Mi Rutina expiró. Vuelve a entrar.");
  const f = await db.prepare("SELECT version, datos, actualizado FROM nube WHERE cuenta = ?").bind(c.id).first();
  return json(f ? { version: f.version, datos: f.datos, actualizado: f.actualizado } : { version: 0 });
}
async function nubeGuardar(request, env, db) {
  const c = await autenticar(request, db);
  if (!c) return error(401, "Tu sesión de Mi Rutina expiró. Vuelve a entrar.");
  if (await limitar(db, "sync:" + c.id, 300, 3600 * 1000)) return error(429, "Demasiadas sincronizaciones seguidas. Espera un rato.");
  const t = await request.text();
  if (t.length > MAX_NUBE + 1000) return error(413, "Tus datos superan el tamaño máximo de la sincronización.");
  const d = objeto(t);
  const base = Number(d.base), datos = d.datos;
  if (!Number.isInteger(base) || base < 0 || typeof datos !== "string" || datos.length > MAX_NUBE || !sobreValido(datos)) return error(400, "La copia no tiene el formato esperado.");
  const ahora = Date.now();
  const r = base === 0
    ? await db.prepare("INSERT OR IGNORE INTO nube (cuenta, version, datos, actualizado) VALUES (?, 1, ?, ?)").bind(c.id, datos, ahora).run()
    : await db.prepare("UPDATE nube SET version = version + 1, datos = ?, actualizado = ? WHERE cuenta = ? AND version = ?").bind(datos, ahora, c.id, base).run();
  if (!r.meta || !r.meta.changes) { // otro dispositivo subió antes: la app vuelve a leer y mezcla
    const f = await db.prepare("SELECT version FROM nube WHERE cuenta = ?").bind(c.id).first();
    return json({ error: "La copia de la nube cambió desde otro dispositivo.", version: f ? f.version : 0 }, 409);
  }
  return json({ version: base + 1, actualizado: ahora });
}
async function nubeBorrar(request, env, db) {
  const c = await autenticar(request, db);
  if (!c) return error(401, "Tu sesión de Mi Rutina expiró. Vuelve a entrar.");
  await db.prepare("DELETE FROM nube WHERE cuenta = ?").bind(c.id).run();
  return json({ ok: true });
}
// ---------------------------------------------------------------- enlaces para compartir (gratis, con cuenta)
const idEnlace = (v) => typeof v === "string" && /^[\w-]{16}$/.test(v);
/** Público, sin cuenta: entrega la copia cifrada. Sin la clave que va en el enlace es un bloque ilegible. */
async function enlaceLeer(request, env, db, url) {
  const id = url.searchParams.get("id");
  if (!idEnlace(id)) return error(400, "Este enlace está incompleto.");
  if (await limitar(db, "ver:" + (request.headers.get("CF-Connecting-IP") || "local"), 600, 3600 * 1000)) return error(429, "Demasiadas visitas seguidas. Espera un rato.");
  const f = await db.prepare("SELECT datos FROM enlaces WHERE id = ?").bind(id).first();
  return f ? json({ datos: f.datos }) : error(404, "Este enlace no existe o quien lo compartió lo desactivó.");
}
/** Crea un enlace o, con «id», actualiza uno propio. */
async function enlaceGuardar(request, env, db) {
  const c = await autenticar(request, db);
  if (!c) return error(401, "Tu sesión de Mi Rutina expiró. Vuelve a entrar.");
  if (await limitar(db, "enlace:" + c.id, 120, 3600 * 1000)) return error(429, "Compartiste muchos enlaces seguidos. Espera un rato.");
  const t = await request.text();
  if (t.length > MAX_ENLACE + 1000) return error(413, "Es demasiado largo para compartirlo en un enlace.");
  const d = objeto(t), ahora = Date.now();
  if (typeof d.datos !== "string" || d.datos.length > MAX_ENLACE || !sobreValido(d.datos) || (d.id !== undefined && !idEnlace(d.id))) return error(400, "El enlace no tiene el formato esperado.");
  if (d.id) {
    const r = await db.prepare("UPDATE enlaces SET datos = ?, actualizado = ? WHERE id = ? AND cuenta = ?").bind(d.datos, ahora, d.id, c.id).run();
    return r.meta && r.meta.changes ? json({ id: d.id }) : error(404, "Ese enlace ya no está activo.");
  }
  const id = b64url(aleatorio(12));
  // El tope se revisa en la misma consulta que crea: varios pedidos a la vez tampoco lo pasan.
  const r = await db.prepare("INSERT INTO enlaces (id, cuenta, datos, creado, actualizado) SELECT ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM enlaces WHERE cuenta = ?) < ?")
    .bind(id, c.id, d.datos, ahora, ahora, c.id, MAX_ENLACES).run();
  return r.meta && r.meta.changes ? json({ id }, 201) : error(409, "Tienes " + MAX_ENLACES + " enlaces activos, el máximo. Desactiva alguno en Perfil para crear otro.");
}
async function enlaceBorrar(request, env, db) {
  const c = await autenticar(request, db);
  if (!c) return error(401, "Tu sesión de Mi Rutina expiró. Vuelve a entrar.");
  const d = await cuerpo(request);
  if (!idEnlace(d.id)) return error(400, "Este enlace está incompleto.");
  await db.prepare("DELETE FROM enlaces WHERE id = ? AND cuenta = ?").bind(d.id, c.id).run();
  return json({ ok: true });
}
async function webhook(request, env, db, url) {
  if (!(await firmaValida(request, env, url))) return error(401, "firma");
  if (!env.MP_ACCESS_TOKEN) return json({ ok: true });
  const d = await cuerpo(request).catch(() => ({}));
  const tipo = url.searchParams.get("type") || url.searchParams.get("topic") || d.type || "";
  const id = url.searchParams.get("data.id") || url.searchParams.get("id") || (d.data && d.data.id) || "";
  if (!id || !/^[\w-]{1,64}$/.test(String(id))) return json({ ok: true });
  try {
    if (/preapproval$/.test(tipo) || tipo === "preapproval") await sincronizar(env, db, String(id));
    else if (tipo === "subscription_authorized_payment") {
      const pago = await mp(env, "GET", "/authorized_payments/" + encodeURIComponent(id));
      if (pago.preapproval_id) await sincronizar(env, db, String(pago.preapproval_id));
    }
  } catch (e) { return error(500, "reintentar"); } // Mercado Pago reintenta el aviso
  return json({ ok: true });
}

// ---------------------------------------------------------------- Claude (informes de Mejoras en la web)
const REGLAS_IA = `

Reglas obligatorias:
- Utiliza únicamente los datos proporcionados.
- No inventes ejercicios, pesos, repeticiones ni resultados.
- No asumas progreso si los datos no lo demuestran.
- No realices diagnósticos médicos.
- Responde en español, en texto plano (sin Markdown), de forma clara y organizada.`;
const INSTRUCCIONES_IA = {
  rutinas: { encabezado: "DATOS DE LAS RUTINAS DEL USUARIO:", texto: `Eres un asistente especializado en entrenamiento de fuerza, planificación y seguimiento del rendimiento físico.

Analiza las rutinas creadas por el usuario considerando:
1. El objetivo declarado.
2. Los grupos musculares trabajados.
3. Los ejercicios seleccionados.
4. La cantidad de series.
5. El objetivo de repeticiones de cada ejercicio.
6. La coherencia entre la estructura de la rutina y su objetivo.

Para cada rutina: aspectos positivos, desequilibrios o aspectos mejorables, coherencia con el objetivo y mejoras concretas. Si hay varias rutinas, analiza cada una y termina con una conclusión general.` },
  historiales: { encabezado: "HISTORIAL DE SESIONES DEL USUARIO:", texto: `Eres un asistente especializado en entrenamiento de fuerza y análisis del rendimiento físico.

Analiza los historiales de entrenamiento elegidos por el usuario:
1. Evolución de las cargas utilizadas.
2. Repeticiones realizadas y series completadas frente a lo planificado.
3. Diferencias y tendencias entre sesiones.
4. Señales de estancamiento.
5. Ejercicios con progreso o con disminución del rendimiento.
6. Relación entre repeticiones y pesos utilizados.

Identifica progresos, estancamientos, ejercicios que merezcan atención y propone mejoras concretas para futuros entrenamientos. Si solamente existe una sesión, indícalo y analiza lo que sea posible.` },
  completo: { encabezado: "DATOS DEL USUARIO:", texto: `Eres un asistente especializado en entrenamiento de fuerza y planificación del rendimiento físico.

Con las rutinas actuales y los historiales elegidos, ayuda al usuario a mejorar sus próximos entrenamientos:
1. Compara lo planificado con lo realizado (series, repeticiones y pesos).
2. Identifica tendencias de progreso o estancamiento.
3. Detecta ejercicios, grupos musculares o rutinas que necesiten ajustes.
4. Entrega un plan concreto para la próxima sesión de cada rutina: por ejercicio, qué carga y repeticiones buscar según los datos.

Las recomendaciones deben ser específicas para los datos del usuario, no genéricas.` },
};
/** Fecha de hoy en Chile (AAAA-MM-DD): el límite diario se reinicia a medianoche de Chile. */
const diaChile = (t = Date.now()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
async function usoIA(db, cuenta) {
  const hoy = diaChile(), mes = hoy.slice(0, 7);
  const d = await db.prepare("SELECT n FROM ia_uso WHERE cuenta = ? AND dia = ?").bind(cuenta, hoy).first();
  const m = await db.prepare("SELECT COALESCE(SUM(n), 0) AS n FROM ia_uso WHERE cuenta = ? AND dia LIKE ?").bind(cuenta, mes + "-%").first();
  const dia = d ? d.n : 0, enMes = m ? m.n : 0;
  return { hoy, dia, mes: enMes, limite_dia: IA_POR_DIA, limite_mes: IA_POR_MES, quedan: Math.max(0, Math.min(IA_POR_DIA - dia, IA_POR_MES - enMes)) };
}
function mensajeLimite(u) {
  if (u.dia >= IA_POR_DIA) return "Alcanzaste el límite de " + IA_POR_DIA + " consultas a Claude por día. Vuelve mañana; mientras tanto se guardó el informe sin IA.";
  return "Alcanzaste el límite de " + IA_POR_MES + " consultas a Claude de este mes. Se renueva el día 1; mientras tanto se guardó el informe sin IA.";
}
async function iaEstado(request, env, db) {
  const c = await autenticar(request, db);
  if (!c) return error(401, "Tu sesión de Mi Rutina expiró. Vuelve a entrar.");
  return json({ activa: Boolean(env.ANTHROPIC_API_KEY), acceso: estadoDe(c, env).acceso, ...(await usoIA(db, c.id)) });
}
async function iaConsultar(request, env, db) {
  const c = await autenticar(request, db);
  if (!c) return error(401, "Tu sesión de Mi Rutina expiró. Vuelve a entrar.");
  if (!env.ANTHROPIC_API_KEY) return error(503, "Claude todavía no está disponible en la web.");
  if (!estadoDe(c, env).acceso) return error(402, "Los informes con Claude son parte de Mi Rutina Plus.");
  const t = await request.text();
  if (t.length > IA_MAX_DATOS + 2000) return error(413, "Elige menos historiales: los datos superan el máximo para Claude.");
  const d = objeto(t);
  const tipo = Object.hasOwn(INSTRUCCIONES_IA, String(d.tipo)) ? d.tipo : null, datos = typeof d.datos === "string" ? d.datos.trim() : "";
  if (!tipo || !datos) return error(400, "No hay datos para analizar.");
  if (datos.length > IA_MAX_DATOS) return error(413, "Elige menos historiales: los datos superan el máximo para Claude.");
  const u = await usoIA(db, c.id);
  if (u.quedan <= 0) return json({ error: mensajeLimite(u), limite: true, ...u }, 429);
  // Se reserva la consulta antes de llamar (dos toques seguidos no pasan el límite); si Claude falla, se devuelve.
  // Los dos límites se revisan en la misma consulta que suma: varios pedidos a la vez tampoco los pasan.
  const reserva = await db.prepare(`INSERT INTO ia_uso (cuenta, dia, n) SELECT ?, ?, 1 WHERE (SELECT COALESCE(SUM(n), 0) FROM ia_uso WHERE cuenta = ? AND dia LIKE ?) < ?
      ON CONFLICT(cuenta, dia) DO UPDATE SET n = n + 1 WHERE n < ? RETURNING n`).bind(c.id, u.hoy, c.id, u.hoy.slice(0, 7) + "-%", IA_POR_MES, IA_POR_DIA).first();
  if (!reserva) { const v = await usoIA(db, c.id); return json({ error: mensajeLimite(v), limite: true, ...v }, 429); }
  const devolver = () => db.prepare("UPDATE ia_uso SET n = MAX(0, n - 1) WHERE cuenta = ? AND dia = ?").bind(c.id, u.hoy).run();
  // Haiku 5.5 piensa por defecto y ese razonamiento cuenta dentro de max_tokens: para un informe en texto
  // se pide sin razonamiento. Si la API no lo acepta (400), se reintenta con razonamiento y más espacio.
  const llamar = (pensar) => fetch((env.ANTHROPIC_API || "https://api.anthropic.com") + "/v1/messages", {
    method: "POST",
    headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: env.ANTHROPIC_MODEL || MODELO_IA, max_tokens: pensar ? IA_MAX_TOKENS_PENSANDO : IA_MAX_TOKENS,
      ...(pensar ? {} : { thinking: { type: "disabled" } }),
      system: INSTRUCCIONES_IA[tipo].texto + REGLAS_IA,
      messages: [{ role: "user", content: INSTRUCCIONES_IA[tipo].encabezado + "\n\n" + datos }] }),
  }).then(async (x) => ({ r: x, j: await x.json().catch(() => ({})) }));
  let r, j = {};
  try {
    ({ r, j } = await llamar(false));
    if (r.status === 400) ({ r, j } = await llamar(true));
  } catch (e) { await devolver(); return error(ERROR_IA, "No se pudo conectar con Claude. Intenta de nuevo en un momento."); }
  const texto = r.ok && Array.isArray(j.content) ? j.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim() : "";
  if (!texto) {
    await devolver();
    console.error("Claude sin texto: status " + (r && r.status) + ", stop_reason " + (j.stop_reason || "-") + ", tipos " + (Array.isArray(j.content) ? j.content.map((b) => b.type).join("+") : "-")
      + ", error " + JSON.stringify(j.error || null).slice(0, 200));
    return error(ERROR_IA, r && (r.status === 429 || r.status === 529) ? "Claude está ocupado en este momento. Intenta de nuevo en unos minutos." : "Claude no pudo responder. Intenta de nuevo en un momento.");
  }
  const despues = await usoIA(db, c.id);
  return json({ texto, cortado: j.stop_reason === "max_tokens", modelo: j.model || MODELO_IA, ...despues });
}

const RUTAS = {
  "POST /api/registro": registro, "POST /api/entrar": entrar, "GET /api/estado": estadoRuta,
  "POST /api/suscribir": suscribir, "POST /api/cancelar": cancelar, "POST /api/salir": salir, "POST /api/borrar": borrar,
  "POST /api/mp/webhook": webhook,
  "POST /api/cuenta/sal": cuentaSal, "POST /api/cuenta/cred": cuentaCred,
  "GET /api/ia": iaEstado, "POST /api/ia": iaConsultar,
  "GET /api/sync": nubeLeer, "POST /api/sync": nubeGuardar, "POST /api/sync/borrar": nubeBorrar,
  "GET /api/enlace": enlaceLeer, "POST /api/enlace": enlaceGuardar, "POST /api/enlace/borrar": enlaceBorrar,
};

export async function onRequest({ request, env }) {
  const url = new URL(request.url), ruta = RUTAS[request.method + " " + url.pathname.replace(/\/+$/, "")];
  // Interruptor: el cobro de Plus se activa en la app solo cuando el servidor tiene base de datos y Mercado Pago.
  if (request.method === "GET" && url.pathname === "/api/config")
    return json({ plus: Boolean(env.DB && env.MP_ACCESS_TOKEN), nube: Boolean(env.DB), precio: PRECIO, precio_anual: PRECIO_ANUAL, dias_prueba: DIAS_PRUEBA,
      ia: Boolean(env.DB && env.ANTHROPIC_API_KEY) });
  if (!ruta) return error(404, "No existe.");
  if (!env.DB) return error(503, "El servidor de Mi Rutina aún no está configurado.");
  if (request.method === "POST" && !url.pathname.startsWith("/api/mp/")) {
    // Solo la propia app puede llamar (protección contra sitios ajenos).
    const origen = request.headers.get("Origin"), sitio = request.headers.get("Sec-Fetch-Site");
    if ((origen && origen !== url.origin) || (sitio && sitio !== "same-origin" && sitio !== "none")) return error(403, "Origen no permitido.");
  }
  try {
    if (!esquemaListo) {
      await env.DB.batch(ESQUEMA.map((s) => env.DB.prepare(s)));
      for (const s of COLUMNAS) { try { await env.DB.prepare(s).run(); } catch (e) { /* ya existe */ } }
      esquemaListo = true;
    }
    const respuesta = await ruta(request, env, env.DB, url);
    try { await limpiar(env.DB); } catch (e) { /* la limpieza nunca rompe un pedido */ }
    return respuesta;
  } catch (e) {
    if (e.message === "grande") return error(413, "Datos demasiado grandes.");
    console.error(e.stack || e.message);
    return error(e.status && e.status < 500 ? 502 : 500, "Algo falló en el servidor. Intenta de nuevo en un momento.");
  }
}
