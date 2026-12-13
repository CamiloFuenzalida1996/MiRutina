// Servidor de Mi Rutina (Cloudflare Pages Functions, misma dirección que la app: /api/...).
// Maneja las cuentas de Mi Rutina Plus, la prueba gratis de 7 días, la suscripción mensual con Mercado Pago
// y la sincronización entre dispositivos (Plus). La copia de la nube llega CIFRADA desde el teléfono con la
// contraseña de Plus de cada persona: el servidor guarda un bloque ilegible y nunca recibe la llave.
//
// Configuración en Cloudflare (Pages → mirutina → Settings):
//   - Enlace D1 llamado DB (la base de datos crea sus tablas sola).
//   - Secreto MP_ACCESS_TOKEN: Access Token de producción de la aplicación de Mercado Pago.
//   - Secreto MP_WEBHOOK_SECRET: «clave secreta» de Webhooks de esa aplicación (para validar los avisos).
//   - Variable opcional MP_API: solo para pruebas (simulador de Mercado Pago).

const PRECIO = 1990;            // CLP al mes
const DIAS_PRUEBA = 7;
const DIAS_GRACIA = 3;          // margen si Mercado Pago se demora en cobrar
const DIAS_SESION = 180;
const REVISAR_CADA = 6 * 3600 * 1000;
const DIA = 86400000;
const MOTIVO_COBRO = "Mi Rutina Plus: Mi Coach, Mejoras y sincronización";
const MAX_NUBE = 1900000;       // caracteres de la copia cifrada (D1 admite hasta 2 MB por fila)
const DIAS_NUBE = 90;           // la copia se borra 90 días después de terminar el acceso a Plus

const ESQUEMA = [
  `CREATE TABLE IF NOT EXISTS cuentas (id TEXT PRIMARY KEY, correo TEXT UNIQUE NOT NULL, sal TEXT NOT NULL, hash TEXT NOT NULL,
    creado INTEGER NOT NULL, prueba_hasta INTEGER NOT NULL, sub_id TEXT, sub_estado TEXT, pagado_hasta INTEGER, proximo_cobro INTEGER, revisado INTEGER)`,
  `CREATE TABLE IF NOT EXISTS sesiones (hash TEXT PRIMARY KEY, cuenta TEXT NOT NULL, expira INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS intentos (clave TEXT PRIMARY KEY, n INTEGER NOT NULL, desde INTEGER NOT NULL)`,
  // Correos (solo su huella, no el correo) que ya usaron la prueba gratis, aunque borren su cuenta.
  `CREATE TABLE IF NOT EXISTS pruebas_usadas (huella TEXT PRIMARY KEY)`,
  // Copia cifrada de los datos de cada cuenta (sincronización). version sube en 1 con cada cambio.
  `CREATE TABLE IF NOT EXISTS nube (cuenta TEXT PRIMARY KEY, version INTEGER NOT NULL, datos TEXT NOT NULL, actualizado INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS sesiones_cuenta ON sesiones(cuenta)`,
  `CREATE INDEX IF NOT EXISTS cuentas_sub ON cuentas(sub_id)`,
];
let esquemaListo = false;

// ---------------------------------------------------------------- utilidades
const enc = new TextEncoder();
const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
const error = (status, mensaje) => json({ error: mensaje }, status);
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
const correoValido = (c) => typeof c === "string" && c.length <= 120 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(c);
const normalizar = (c) => String(c || "").trim().toLowerCase();
async function cuerpo(request) {
  const t = await request.text();
  if (t.length > 4096) throw new Error("grande");
  try { return t ? JSON.parse(t) : {}; } catch (e) { return {}; }
}
/** Límite de intentos por clave (correo o IP) en una ventana de tiempo. Devuelve true si se superó. */
async function limitar(db, clave, max, ventana) {
  const ahora = Date.now(), f = await db.prepare("SELECT n, desde FROM intentos WHERE clave = ?").bind(clave).first();
  if (!f || ahora - f.desde > ventana) { await db.prepare("INSERT OR REPLACE INTO intentos (clave, n, desde) VALUES (?, 1, ?)").bind(clave, ahora).run(); return false; }
  if (f.n >= max) return true;
  await db.prepare("UPDATE intentos SET n = n + 1 WHERE clave = ?").bind(clave).run(); return false;
}

// ---------------------------------------------------------------- estado de una cuenta
function estadoDe(c, env) {
  const ahora = Date.now(), pagado = (c.pagado_hasta || 0) + (c.pagado_hasta ? DIAS_GRACIA * DIA : 0);
  const enPrueba = ahora < c.prueba_hasta, suscrito = ahora < pagado;
  return {
    correo: c.correo, acceso: enPrueba || suscrito,
    motivo: suscrito && c.sub_estado === "authorized" ? "suscripcion" : enPrueba ? "prueba" : suscrito ? "suscripcion" : "sin",
    hasta: Math.max(c.prueba_hasta, pagado), prueba_hasta: c.prueba_hasta,
    suscripcion: c.sub_estado || null, proximo_cobro: c.sub_estado === "authorized" ? c.proximo_cobro || null : null,
    precio: PRECIO, dias_prueba: DIAS_PRUEBA, pagos: Boolean(env.MP_ACCESS_TOKEN),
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
    headers: { Authorization: "Bearer " + env.MP_ACCESS_TOKEN, "Content-Type": "application/json", ...(metodo === "POST" ? { "X-Idempotency-Key": crypto.randomUUID() } : {}) },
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
  const prox = p.next_payment_date ? Date.parse(p.next_payment_date) : null;
  let pagado = c.pagado_hasta || null;
  if (p.status === "authorized" && prox) pagado = Math.max(pagado || 0, prox);
  await db.prepare("UPDATE cuentas SET sub_id = ?, sub_estado = ?, proximo_cobro = ?, pagado_hasta = ?, revisado = ? WHERE id = ?")
    .bind(preId, String(p.status || ""), prox, pagado, Date.now(), id).run();
  return db.prepare("SELECT * FROM cuentas WHERE id = ?").bind(id).first();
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
  return igual(await hmacHex(env.MP_WEBHOOK_SECRET, manifiesto), partes.v1);
}

// ---------------------------------------------------------------- rutas
async function registro(request, env, db) {
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  if (await limitar(db, "registro:" + ip, 10, 3600 * 1000)) return error(429, "Demasiados intentos. Espera un rato y vuelve a intentarlo.");
  const d = await cuerpo(request), correo = normalizar(d.correo), clave = String(d.clave || "");
  if (!correoValido(correo)) return error(400, "Escribe un correo válido.");
  if (clave.length < 10 || clave.length > 200) return error(400, "La contraseña debe tener entre 10 y 200 caracteres.");
  if (d.acepta !== true) return error(400, "Debes aceptar los términos de Mi Rutina Plus.");
  if (await db.prepare("SELECT 1 FROM cuentas WHERE correo = ?").bind(correo).first()) return error(409, "Ya existe una cuenta Plus con ese correo: entra con tu contraseña.");
  const ahora = Date.now(), huella = await sha256("prueba:" + correo);
  const usada = await db.prepare("SELECT 1 FROM pruebas_usadas WHERE huella = ?").bind(huella).first();
  const sal = b64(aleatorio(16)), id = crypto.randomUUID();
  await db.prepare("INSERT INTO cuentas (id, correo, sal, hash, creado, prueba_hasta) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(id, correo, sal, await hashClave(clave, sal), ahora, usada ? ahora : ahora + DIAS_PRUEBA * DIA).run();
  await db.prepare("INSERT OR IGNORE INTO pruebas_usadas (huella) VALUES (?)").bind(huella).run();
  const c = await db.prepare("SELECT * FROM cuentas WHERE id = ?").bind(id).first();
  return json({ token: await nuevaSesion(db, id), ...estadoDe(c, env), prueba_usada: Boolean(usada) }, 201);
}
async function entrar(request, env, db) {
  const ip = request.headers.get("CF-Connecting-IP") || "local", d = await cuerpo(request), correo = normalizar(d.correo), clave = String(d.clave || "");
  if (await limitar(db, "ip:" + ip, 30, 900000) || (correoValido(correo) && await limitar(db, "correo:" + correo, 8, 900000)))
    return error(429, "Demasiados intentos. Espera 15 minutos y vuelve a intentarlo.");
  const c = correoValido(correo) ? await db.prepare("SELECT * FROM cuentas WHERE correo = ?").bind(correo).first() : null;
  const h = await hashClave(clave, c ? c.sal : "AAAAAAAAAAAAAAAAAAAAAA==");
  if (!c || !igual(h, c.hash)) return error(401, "Correo o contraseña incorrectos.");
  await db.prepare("DELETE FROM intentos WHERE clave = ?").bind("correo:" + correo).run();
  return json({ token: await nuevaSesion(db, c.id), ...estadoDe(c, env) });
}
async function estadoRuta(request, env, db) {
  let c = await autenticar(request, db);
  if (!c) return error(401, "Tu sesión de Mi Rutina Plus expiró. Vuelve a entrar.");
  // Se consulta a Mercado Pago si pasaron 6 horas, o al tiro si la suscripción recién se inició (vuelve del pago).
  const reciente = c.sub_estado && !["authorized", "cancelled"].includes(c.sub_estado);
  if (c.sub_id && env.MP_ACCESS_TOKEN && (reciente || Date.now() - (c.revisado || 0) > REVISAR_CADA)) {
    try { c = (await sincronizar(env, db, c.sub_id, c.id)) || c; } catch (e) { /* si Mercado Pago no responde, se usa lo guardado */ }
  }
  return json(estadoDe(c, env));
}
async function suscribir(request, env, db) {
  const c = await autenticar(request, db);
  if (!c) return error(401, "Tu sesión de Mi Rutina Plus expiró. Vuelve a entrar.");
  if (!env.MP_ACCESS_TOKEN) return error(503, "Los pagos aún no están activos. Vuelve a intentarlo pronto.");
  if (c.sub_estado === "authorized") return json({ ya: true, ...estadoDe(c, env) });
  const ahora = Date.now(), origen = new URL(request.url).origin;
  // Si ya hay una suscripción pendiente (se abrió Mercado Pago pero no se confirmó), se reutiliza su enlace:
  // Mercado Pago no permite dos suscripciones con el mismo correo.
  if (c.sub_id && c.sub_estado === "pending") {
    try {
      const prev = await mp(env, "GET", "/preapproval/" + encodeURIComponent(c.sub_id));
      if (prev && prev.status === "pending" && prev.init_point) return json({ url: prev.init_point });
    } catch (e) { /* se crea una nueva */ }
  }
  // Si todavía está en su prueba (o en un mes ya pagado de una suscripción cancelada),
  // el primer cobro se programa para el día en que eso termina: nunca se cobra dos veces el mismo período.
  const inicio = new Date(Math.max(ahora + 60000, c.prueba_hasta, c.pagado_hasta || 0)).toISOString();
  const p = await mp(env, "POST", "/preapproval", {
    reason: MOTIVO_COBRO, external_reference: c.id, payer_email: c.correo,
    back_url: origen + "/?plus=volver#perfil", status: "pending",
    auto_recurring: { frequency: 1, frequency_type: "months", start_date: inicio, transaction_amount: PRECIO, currency_id: "CLP" },
  });
  if (!p.id || !p.init_point) return error(502, "Mercado Pago no entregó el enlace de pago. Intenta de nuevo.");
  await db.prepare("UPDATE cuentas SET sub_id = ?, sub_estado = ?, revisado = ? WHERE id = ?").bind(p.id, p.status || "pending", ahora, c.id).run();
  return json({ url: p.init_point });
}
async function cancelar(request, env, db) {
  const c = await autenticar(request, db);
  if (!c) return error(401, "Tu sesión de Mi Rutina Plus expiró. Vuelve a entrar.");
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
  if (!c) return error(401, "Tu sesión de Mi Rutina Plus expiró. Vuelve a entrar.");
  const d = await cuerpo(request);
  if (!igual(await hashClave(String(d.clave || ""), c.sal), c.hash)) return error(401, "La contraseña no es correcta.");
  if (c.sub_id && c.sub_estado !== "cancelled" && env.MP_ACCESS_TOKEN) {
    try { await mp(env, "PUT", "/preapproval/" + encodeURIComponent(c.sub_id), { status: "cancelled" }); }
    catch (e) { return error(502, "No pudimos cancelar tu suscripción en Mercado Pago. Intenta de nuevo; tu cuenta no se borró."); }
  }
  await db.batch([db.prepare("DELETE FROM sesiones WHERE cuenta = ?").bind(c.id), db.prepare("DELETE FROM nube WHERE cuenta = ?").bind(c.id),
    db.prepare("DELETE FROM cuentas WHERE id = ?").bind(c.id)]);
  return json({ ok: true });
}
// ---------------------------------------------------------------- sincronización (copia cifrada)
let ultimaLimpieza = 0;
/** Borra las copias de cuentas que llevan más de 90 días sin acceso a Plus (como mucho una vez por hora). */
async function limpiarNube(db) {
  if (Date.now() - ultimaLimpieza < 3600 * 1000) return;
  ultimaLimpieza = Date.now();
  const limite = Date.now() - (DIAS_NUBE + DIAS_GRACIA) * DIA;
  await db.prepare("DELETE FROM nube WHERE cuenta IN (SELECT id FROM cuentas WHERE prueba_hasta < ? AND COALESCE(pagado_hasta, 0) < ?)").bind(limite, limite).run();
}
/** Solo se acepta el sobre cifrado que arma la app: { v, z, iv, d }. Nada en claro. */
function sobreValido(t) {
  let o; try { o = JSON.parse(t); } catch (e) { return false; }
  return Boolean(o && typeof o === "object" && !Array.isArray(o) && o.v === 1 && typeof o.iv === "string" && /^[A-Za-z0-9+/=]{16}$/.test(o.iv)
    && typeof o.d === "string" && /^[A-Za-z0-9+/=]+$/.test(o.d) && Object.keys(o).every((k) => ["v", "z", "iv", "d"].includes(k)));
}
async function nubeLeer(request, env, db) {
  const c = await autenticar(request, db);
  if (!c) return error(401, "Tu sesión de Mi Rutina Plus expiró. Vuelve a entrar.");
  await limpiarNube(db);
  const f = await db.prepare("SELECT version, datos, actualizado FROM nube WHERE cuenta = ?").bind(c.id).first();
  return json(f ? { version: f.version, datos: f.datos, actualizado: f.actualizado } : { version: 0 });
}
async function nubeGuardar(request, env, db) {
  const c = await autenticar(request, db);
  if (!c) return error(401, "Tu sesión de Mi Rutina Plus expiró. Vuelve a entrar.");
  if (!estadoDe(c, env).acceso) return error(402, "La sincronización es parte de Mi Rutina Plus. Suscríbete para seguir sincronizando.");
  if (await limitar(db, "sync:" + c.id, 300, 3600 * 1000)) return error(429, "Demasiadas sincronizaciones seguidas. Espera un rato.");
  const t = await request.text();
  if (t.length > MAX_NUBE + 1000) return error(413, "Tus datos superan el tamaño máximo de la sincronización.");
  let d = {}; try { d = JSON.parse(t); } catch (e) { /* cuerpo inválido */ }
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
  if (!c) return error(401, "Tu sesión de Mi Rutina Plus expiró. Vuelve a entrar.");
  await db.prepare("DELETE FROM nube WHERE cuenta = ?").bind(c.id).run();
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

const RUTAS = {
  "POST /api/registro": registro, "POST /api/entrar": entrar, "GET /api/estado": estadoRuta,
  "POST /api/suscribir": suscribir, "POST /api/cancelar": cancelar, "POST /api/salir": salir, "POST /api/borrar": borrar,
  "POST /api/mp/webhook": webhook,
  "GET /api/sync": nubeLeer, "POST /api/sync": nubeGuardar, "POST /api/sync/borrar": nubeBorrar,
};

export async function onRequest({ request, env }) {
  const url = new URL(request.url), ruta = RUTAS[request.method + " " + url.pathname.replace(/\/+$/, "")];
  // Interruptor: el cobro de Plus se activa en la app solo cuando el servidor tiene base de datos y Mercado Pago.
  if (request.method === "GET" && url.pathname === "/api/config")
    return json({ plus: Boolean(env.DB && env.MP_ACCESS_TOKEN), precio: PRECIO, dias_prueba: DIAS_PRUEBA });
  if (!ruta) return error(404, "No existe.");
  if (!env.DB) return error(503, "El servidor de Mi Rutina aún no está configurado.");
  if (request.method === "POST" && !url.pathname.startsWith("/api/mp/")) {
    // Solo la propia app puede llamar (protección contra sitios ajenos).
    const origen = request.headers.get("Origin");
    if (origen && origen !== url.origin) return error(403, "Origen no permitido.");
  }
  try {
    if (!esquemaListo) { await env.DB.batch(ESQUEMA.map((s) => env.DB.prepare(s))); esquemaListo = true; }
    return await ruta(request, env, env.DB, url);
  } catch (e) {
    if (e.message === "grande") return error(413, "Datos demasiado grandes.");
    console.error(e.stack || e.message);
    return error(e.status && e.status < 500 ? 502 : 500, "Algo falló en el servidor. Intenta de nuevo en un momento.");
  }
}
