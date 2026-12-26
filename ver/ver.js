/* Mi Rutina: muestra algo compartido con un enlace. El servidor entrega la copia cifrada; la clave está en el enlace,
   después de «#» (el navegador nunca envía esa parte), así que se descifra solo aquí, en el navegador de quien lo abre. */
"use strict";
(() => {
  const raiz = document.getElementById("ver");
  const h = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const num = (n) => String(Math.round(n * 100) / 100).replace(".", ","), miles = (n) => Math.round(n).toLocaleString("es-CL");
  const fecha = (f) => new Date(f + "T12:00:00").toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const de64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const mal = (titulo, texto) => { document.title = "Enlace no disponible · Mi Rutina"; raiz.innerHTML = `<h1>${h(titulo)}</h1><span class="barra" aria-hidden="true"></span><p class="bajada">${h(texto)}</p><div class="accion"><a class="boton" href="/">Conocer Mi Rutina</a></div>`; };

  async function descifrar(datos, clave) {
    const [version, z, iv, ct] = String(datos).split(":"); if (version !== "mr1") throw new Error("formato");
    const llave = await crypto.subtle.importKey("raw", de64(clave.replace(/-/g, "+").replace(/_/g, "/") + "="), "AES-GCM", false, ["decrypt"]);
    let bytes = await crypto.subtle.decrypt({ name: "AES-GCM", iv: de64(iv) }, llave, de64(ct));
    if (z === "z") bytes = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  /** Lo escribió quien compartió: se acepta solo lo esperado, y todo se muestra como texto. */
  function revisar(x) {
    const t = (v, max) => (typeof v === "string" || typeof v === "number" ? String(v).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : "");
    const n = (v, max) => { const y = Number(v); return Number.isFinite(y) && y >= 0 && y <= max ? y : 0; };
    const l = (v, max, f) => (Array.isArray(v) ? v.slice(0, max) : []).filter((y) => y && typeof y === "object").map(f);
    const f = (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v)) ? v : "");
    if (!x || typeof x !== "object" || !["rutina", "sesion", "record", "resumen"].includes(x.q)) throw new Error("formato");
    const b = { q: x.q, de: t(x.de, 30), titulo: t(x.titulo, 80) };
    if (x.q === "rutina") return { ...b, objetivo: t(x.objetivo, 60), ejercicios: l(x.ejercicios, 80, (e) => ({ nombre: t(e.nombre, 60), grupo: e.tipo === "cardio" ? "Cardio" : t(e.grupo, 40), series: n(e.series, 20), plan: e.tipo === "cardio" ? num(n(e.minutos, 600)) + " min" : n(e.series, 20) + " × " + t(e.objetivo, 9).toLowerCase() })) };
    if (x.q === "record") return { ...b, grupo: t(x.grupo, 40), kg: n(x.kg, 1000), reps: n(x.reps, 1000), rm: n(x.rm, 2000), serie: t(x.serie, 60), fecha: f(x.fecha) };
    if (x.q === "sesion") return { ...b, fecha: f(x.fecha), series: n(x.series, 1e4), reps: n(x.reps, 1e6), kg: n(x.kg, 1e7), cardio: n(x.cardio, 1e5),
      records: l(x.records, 10, (r) => ({ nombre: t(r.nombre, 60), kg: n(r.kg, 1000), reps: n(r.reps, 1000) })),
      rutinas: l(x.rutinas, 30, (r) => ({ nombre: t(r.nombre, 60), ejercicios: l(r.ejercicios, 200, (e) => ({ nombre: t(e.nombre, 60), detalle: t(e.detalle, 700) })) })) };
    const c = x.cardio && typeof x.cardio === "object" ? x.cardio : {};
    return { ...b, tipo: t(x.tipo, 10), entrenamientos: n(x.entrenamientos, 1e5), grupos: l(x.grupos, 60, (g) => ({ grupo: t(g.grupo, 40), series: n(g.series, 1e6), reps: n(g.reps, 1e7), prom: n(g.prom, 2000) })),
      cardio: { min: n(c.min, 1e7), km: n(c.km, 1e6), ejercicios: l(c.ejercicios, 60, (e) => ({ nombre: t(e.nombre, 60), min: n(e.min, 1e7), km: n(e.km, 1e6) })) } };
  }

  const barra = '<span class="barra" aria-hidden="true"></span>';
  const cifras = (l) => `<dl class="cifras">${l.map(([v, t]) => `<div><dt>${t}</dt><dd>${v}</dd></div>`).join("")}</dl>`;
  const varios = (n, uno, mas) => miles(n) + " " + (n === 1 ? uno : mas);
  /** Lleva a la app con el mismo enlace: ahí se elige qué hacer con lo compartido. */
  const usar = (enlace, boton, t) => `<div class="accion"><a class="boton" href="/#agregar=${enlace}">${boton}</a><p>${t} Es gratis.</p></div>`;

  const VISTAS = {
    rutina(x, enlace) {
      const series = x.ejercicios.reduce((a, e) => a + (e.grupo === "Cardio" ? 0 : e.series), 0);
      return { titulo: x.titulo, html: `<h1>${h(x.titulo)}</h1>
        <p class="bajada">${x.de ? `La rutina de <b>${h(x.de)}</b>. ` : ""}${x.objetivo ? `Objetivo: <b>${h(x.objetivo)}</b>. ` : ""}${varios(x.ejercicios.length, "ejercicio", "ejercicios")}${series ? " y " + varios(series, "serie", "series") : ""}.</p>${barra}
        <ol class="ejercicios">${x.ejercicios.map((e, i) => `<li><span class="n" aria-hidden="true">${i + 1}</span><span><b>${h(e.nombre)}</b><small>${h(e.grupo)}</small></span><span class="plan">${h(e.plan)}</span></li>`).join("")}</ol>
        ${usar(enlace, "Usar esta rutina", "Elige los ejercicios que quieras y entrena con ellos en Mi Rutina.")}` };
    },
    sesion(x, enlace) {
      const c = [[miles(x.series), "series"], [miles(x.reps), "repeticiones"], x.kg ? [miles(x.kg), "kg levantados"] : null, x.cardio ? [num(x.cardio), "min de cardio"] : null].filter((y) => y && y[0] !== "0");
      return { titulo: "Entrenamiento", html: `<h1>Entrenamiento completado</h1>
        <p class="bajada">${x.de ? `<b>${h(x.de)}</b>, ` : ""}${x.fecha ? h(fecha(x.fecha)) : ""}</p>${cifras(c)}
        ${x.records.length ? `<div class="records"><p>${x.records.length > 1 ? "Nuevos récords" : "Nuevo récord"}</p><ul>${x.records.map((r) => `<li>${h(r.nombre)}: ${num(r.kg)} kg × ${r.reps}</li>`).join("")}</ul></div>` : ""}
        ${x.rutinas.map((r) => `<h2>${h(r.nombre)}</h2><ul class="hechos">${r.ejercicios.map((e) => `<li><b>${h(e.nombre)}</b><span>${h(e.detalle)}</span></li>`).join("")}</ul>`).join("")}
        ${usar(enlace, "Usar este entrenamiento", "Guárdalo como rutina en Mi Rutina, entero o solo los ejercicios que quieras.")}` };
    },
    record(x, enlace) {
      return { titulo: "Récord en " + x.titulo, html: `<h1>${h(x.titulo)}</h1>
        <p class="bajada">El récord ${x.de ? `de <b>${h(x.de)}</b>` : "personal"}${x.fecha ? ", " + h(fecha(x.fecha)) : ""}.</p>
        <svg class="disco" viewBox="-45 0 390 300" role="img" aria-label="${num(x.kg)} kilos por ${x.reps} repeticiones"><path fill="#f6f5ef" d="M-45 143h390v14H-45z"/><circle cx="150" cy="150" r="146" fill="#0a0a0a"/><circle cx="150" cy="150" r="138" fill="#ffd400"/><circle cx="150" cy="150" r="123" fill="#0a0a0a"/><circle cx="150" cy="150" r="118" fill="#ffd400"/>
          <text x="150" y="175" font-size="${num(x.kg).length > 4 ? 76 : 100}">${num(x.kg)}</text><text x="150" y="215" font-size="30">KG × ${x.reps}</text></svg>
        <section class="reto"><h2>¿Lo superas?</h2><p>Pon tu mejor serie y compárala. ${x.rm ? `Su 1RM estimado es de ${num(x.rm)} kg${x.serie ? " (" + h(x.serie) + ")" : ""}.` : ""}</p>
          <form id="reto" novalidate><label>Kilos<input id="kg" inputmode="decimal" maxlength="6" autocomplete="off"></label><label>Repeticiones<input id="reps" inputmode="numeric" maxlength="3" autocomplete="off"></label><button type="submit">Comparar</button></form><output id="fallo" for="kg reps"></output></section>
        ${usar(enlace, "Aceptar el reto", "Queda en tu perfil de Mi Rutina y la app te avisa cuando lo superes.")}`,
      despues() {
        document.getElementById("reto").addEventListener("submit", (e) => {
          e.preventDefault();
          const kg = Number(document.getElementById("kg").value.replace(",", ".")), reps = Math.trunc(Number(document.getElementById("reps").value)), sale = document.getElementById("fallo");
          if (!(kg > 0 && kg <= 1000 && reps > 0 && reps <= 100)) { sale.textContent = "Escribe tus kilos y tus repeticiones."; return; }
          // la misma fórmula de Epley de la app
          const mio = Math.round((reps <= 1 ? kg : kg * (1 + Math.min(reps, 12) / 30)) * 10) / 10, otro = x.rm || x.kg, dif = Math.round((mio - otro) * 10) / 10;
          sale.textContent = "Tu 1RM estimado es de " + num(mio) + " kg. " + (dif > 0 ? "¡Lo superas por " + num(dif) + " kg!" : dif === 0 ? "¡Van empatados!" : "Te faltan " + num(-dif) + " kg. ¡No te rindas!");
        });
      } };
    },
    resumen(x, enlace) {
      const suma = (c) => x.grupos.reduce((a, g) => a + g[c], 0), max = Math.max(1, ...x.grupos.map((g) => g.series));
      const c = [[miles(x.entrenamientos), x.entrenamientos === 1 ? "entrenamiento" : "entrenamientos"], [miles(suma("series")), "series"], [miles(suma("reps")), "repeticiones"], x.cardio.min ? [num(x.cardio.min), "min de cardio"] : null].filter((y) => y && y[0] !== "0");
      return { titulo: x.titulo, html: `<h1>${h(x.titulo)}</h1><p class="bajada">${x.de ? `Lo que entrenó <b>${h(x.de)}</b>, por músculo.` : "Lo entrenado, por músculo."}</p>${cifras(c)}
        ${x.grupos.length ? `<h2>Músculos</h2><ul class="musculos">${x.grupos.map((g) => `<li><div class="fila"><b>${h(g.grupo)}</b><span>${varios(g.series, "serie", "series")}</span></div><small>${varios(g.reps, "repetición", "repeticiones")}${g.prom ? ", " + num(g.prom) + " kg promedio" : ""}</small><i aria-hidden="true"><s data-w="${Math.round((g.series / max) * 100)}"></s></i></li>`).join("")}</ul>` : ""}
        ${x.cardio.ejercicios.length ? `<h2>Cardio</h2><ul class="hechos">${x.cardio.ejercicios.map((e) => `<li><b>${h(e.nombre)}</b><span>${num(e.min)} min${e.km ? ", " + num(e.km) + " km" : ""}</span></li>`).join("")}</ul>` : ""}
        ${usar(enlace, "Compararlo con lo mío", "Mira en Mi Rutina quién trabajó más cada músculo y usa su ritmo como tu meta.")}`,
      despues() { raiz.querySelectorAll("s[data-w]").forEach((s) => { s.style.width = s.dataset.w + "%"; }); } };
    },
  };

  async function abrir() {
    const m = /^#([\w-]{16})\.([\w-]{43})$/.exec(location.hash);
    if (!m) return mal("Enlace incompleto", "Pídele a quien te lo envió que lo copie de nuevo, entero.");
    let r, d;
    try { r = await fetch("/api/enlace?id=" + m[1], { cache: "no-store", credentials: "omit" }); d = await r.json(); }
    catch (e) { return mal("Sin conexión", "No pudimos abrir el enlace. Revisa tu internet y vuelve a cargar la página."); }
    if (r.status === 404) return mal("Este enlace ya no está", "Quien lo compartió lo desactivó, o la dirección tiene un error.");
    if (!r.ok) return mal("No se pudo abrir", d.error || "Intenta de nuevo en un momento.");
    let x; try { x = revisar(await descifrar(d.datos, m[2])); } catch (e) { return mal("Enlace incompleto", "No pudimos leerlo. Pídele a quien te lo envió que lo copie de nuevo, entero."); }
    const v = VISTAS[x.q](x, m[1] + "." + m[2]);
    document.title = v.titulo + " · Mi Rutina"; raiz.innerHTML = v.html; if (v.despues) v.despues();
  }
  addEventListener("hashchange", abrir);
  abrir();
})();
