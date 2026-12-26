# MiRutina · versión web

App para crear rutinas de entrenamiento, registrar cada sesión (series, repeticiones y peso), revisar el historial y recibir sugerencias de mejora de **Mi Coach**, el agente local. Se usa desde el navegador y **se instala en el celular** como app (PWA): ícono en la pantalla de inicio, pantalla completa y funcionamiento sin internet.

> Nunca es tarde para comenzar a entrenar. ¡No te rindas!

## Funciones

- **Cardio:** cada ejercicio puede ser de **Pesas** o de **Cardio**, en las rutinas y en el entrenamiento libre. El cardio se planifica en minutos y al entrenar se registran minutos, distancia en km e intensidad (las dos últimas opcionales). Aparece en el historial, las estadísticas, el progreso por periodo y las sugerencias de Mi Coach, sin alterar los totales de series, repeticiones y kilos.
- **Entrenamiento libre:** en Entrenar puedes registrar tus ejercicios a medida que los haces en el gym, sin haber creado una rutina (grupo, ejercicio, series, repeticiones y kilos, con sugerencias de los que ya usaste). Se guarda en el historial como cualquier entrenamiento y con **Guardar como rutina** (en la sesión o en el historial) se convierte en una rutina para usarla después.
- **Rutinas editables:** cada rutina tiene **Editar** para cambiar nombre, objetivo y ejercicios (grupo, nombre, series, repeticiones), agregar, quitar o reordenar ejercicios (↑↓). Los ejercicios se numeran solos (1, 2, 3…) en el formulario, en la tabla de la rutina y al entrenar. Editar una rutina no cambia los entrenamientos ya guardados.
- **Recorrido guiado (product tour):** la primera vez que alguien entra a su perfil nuevo, 5 pasos cortos lo llevan por Inicio, Rutinas, Entrenar, Mejoras y Perfil resaltando lo que tiene que usar. Se maneja con botones o flechas del teclado, se puede saltar (Esc) y repetir desde Perfil → «Ver el recorrido de la app».
- **Portada con presentación y tutorial interactivo:** la primera pantalla presenta la app con el acceso al lado: ocho funciones gratis en tarjetas que se abren, un juego que calcula tu 1RM estimado con la misma fórmula de los récords, lo que incluye Plus con su precio, un tutorial de 5 pasos (también con las flechas del teclado), «¿con qué energía llegas hoy?» y preguntas frecuentes. En la app de escritorio no se muestran precios, porque ahí no hay suscripción. **Al agregar una función nueva, actualizar `FUNCIONES`, `PLUS` y `PASOS` en el módulo `Portada`.**
- Acceso por **correo o celular + contraseña** (hash PBKDF2 con WebCrypto, bloqueo tras 5 intentos, código de recuperación de un solo uso).
- Rutinas con ejercicios, series y repeticiones objetivo (`10`, `8-12` o `FALLO`).
- Entrenamiento guiado: cada ejercicio se guarda al instante, se puede pausar y retomar.
- **Progreso diario, semanal o mensual** en Historial: totales de entrenamientos, series, repeticiones y kilos por periodo, comparación con el periodo anterior y barras por periodo. La elección queda guardada en el perfil.
- Historial con tablas, estadísticas y búsqueda por fecha (se muestra de a 30 entrenamientos).
- **Mi Coach** (agente de mejoras): informes de rutinas y de historiales, y sugerencias de carga en cada ejercicio.
- Privacidad: consentimiento al crear el perfil, política y términos dentro de la app, descargar mis datos y eliminar el perfil.
- **Descargar en Android:** botón "Descargar" arriba en el celular, en Inicio y en Perfil; en iPhone muestra cómo agregarla a inicio.

## Estadísticas

- **Visitas a la web:** Cloudflare Web Analytics (panel de Cloudflare → Web analytics; cuenta mirutinaapp.cl y la dirección antigua). Es anónimo: sin cookies ni datos personales. Solo se carga en los sitios publicados, y la CSP autoriza únicamente `static.cloudflareinsights.com` y `cloudflareinsights.com`.

## Probarla en tu computador

Con Python:

```bash
python -m http.server 8000
```

o con Node:

```bash
npx serve .
```

Luego abre `http://localhost:8000` (o la dirección que indique `serve`) en Chrome. Abrir `index.html` con doble clic también funciona, pero sin modo sin internet ni instalación.

## Publicarla

1. Está publicada en **Cloudflare Pages** (proyecto `mirutina`) con su dominio propio **https://mirutinaapp.cl** (inscrito en NIC Chile; DNS en Cloudflare; `www` lleva al dominio sin www). La dirección antigua https://mirutina-at5.pages.dev sigue funcionando, conectado a este repositorio **privado**: cada cambio que llega a la rama `main` se publica solo en unos segundos. Si algún día la mueves, sirve cualquier hosting estático con **HTTPS** (sin HTTPS no se puede instalar en el celular).
2. Si el hosting es Apache y el manifest no carga, agrega en `.htaccess`:
   ```
   AddType application/manifest+json .webmanifest
   ```
3. **Cada vez que publiques cambios**, sube el número de `VERSION` en `sw.js` (por ejemplo `mirutina-1.1.1`): así los celulares que ya la instalaron reciben la actualización.

> La antigua dirección de GitHub Pages (`camilofuenzalida1996.github.io/MiRutina`) ya no funciona: GitHub Pages gratis exige repositorio público y este es privado. La dirección oficial es https://mirutinaapp.cl.

> **Mudanza a mirutinaapp.cl:** los datos del navegador quedan atados a cada dirección. Por eso quien entra a la dirección antigua *sin* datos guardados va directo a mirutinaapp.cl, y quien *tiene* datos ve un aviso para llevarlos con su respaldo (Perfil → Respaldo → restaurar en mirutinaapp.cl). Pruebas: `pruebas/dominio.js`.

## Instalarla en el celular

| Celular | Cómo |
|---|---|
| Android (Chrome) | Botón **Descargar** de la app. Si Chrome aún no ofrece la instalación automática, la app muestra los pasos: menú ⋮ → **Instalar aplicación**. |
| iPhone (Safari) | **Compartir** → **Agregar a inicio**. |

## Dónde quedan los datos

En el **almacenamiento del navegador** de cada dispositivo (`localStorage`), bajo dos claves:

| Clave | Contenido |
|---|---|
| `mirutina-web-v3` | Perfiles (identificados por hash) con sus datos **cifrados**: rutinas, historial, entrenamiento en curso, informes y consentimientos |
| `mirutina-credenciales` | Verificadores de contraseñas y códigos de recuperación, llaves de datos envueltas y bloqueos |

- Los datos viven cifrados en el dispositivo y, en la web publicada, también en la cuenta de Mi Rutina (copia cifrada de extremo a extremo): se entra desde cualquier celular o computador con el mismo correo y contraseña.
- Si se borran los datos del navegador, se pierden. Respaldo: **Perfil → Descargar mis datos**.
- El navegador permite unos 5 millones de caracteres por sitio (≈1.400 entrenamientos grandes). Perfil muestra el espacio usado y la app avisa con una alerta fija si un cambio no se pudo guardar.
- Si la app está abierta en dos pestañas, se sincronizan entre sí en vez de borrarse cambios.

## Antes de publicar

- [ ] Reemplazar `[completar: correo de contacto]` (constante `CONTACTO_PRIVACIDAD` en `index.html`) por el correo de contacto de Mi Rutina.
- [ ] Hacer revisar la política de privacidad y los términos por un abogado (Ley 19.628 / Ley 21.719).

## Seguridad de los datos

- **Datos cifrados:** cada perfil tiene su propia llave (AES-256-GCM). Rutinas, historial, nombre, peso, altura y todo lo demás se guardan cifrados (y comprimidos). Sin la contraseña o el código de recuperación no se pueden leer, aunque alguien copie los archivos o use el mismo dispositivo.
- **Sin correo ni celular a la vista:** cada perfil se identifica con un hash (SHA-256); la pantalla de inicio no lista los perfiles guardados: para entrar hay que escribir el correo o celular, y luego se muestra solo enmascarado (`c•••@correo.cl`, `+56 9 •••• 5678`).
- **Contraseña:** nunca se guarda. PBKDF2-HMAC-SHA256 (600.000 iteraciones en escritorio, 210.000 en el navegador) con sal aleatoria; en disco solo queda un verificador derivado que no sirve para descifrar. La llave de datos va envuelta dos veces: con la contraseña y con el código de recuperación.
- **Bloqueo:** 5 intentos fallidos bloquean el perfil 5 minutos (el doble en cada bloqueo siguiente, máximo 1 hora). Un doble toque cuenta un solo intento.
- **Sesión recordada:** la sesión queda abierta aunque se cierre la app, hasta tocar **Cerrar sesión**. La llave de datos se guarda en IndexedDB como `CryptoKey` **no exportable** (el navegador la usa, pero ningún código puede leer sus bytes); al cerrar sesión o eliminar el perfil se borra. Al iniciar sesión se muestra un aviso de seguridad (bloqueo de pantalla, dispositivos compartidos).
- **Perfiles antiguos:** la primera vez que entran con la nueva versión, sus datos se cifran solos y reciben un **código de recuperación nuevo** (el anterior deja de servir).
- **"Descargar mis datos"** entrega una copia **sin cifrar** (la pide la persona): la app avisa antes.

### Política de seguridad del sitio (CSP)

`index.html` trae una política CSP que solo deja ejecutar su propio código (por huella SHA-256), bloquea código inyectado y conexiones a otros servidores. Cloudflare Pages además recibe las cabeceras de `_headers` (HSTS, `nosniff`, sin `iframe`, sin referer, sin cámara/micrófono/ubicación).

> **Si cambias el JavaScript de `index.html`, ejecuta `npm run seguridad` antes de publicar** para recalcular las huellas. Si no, el navegador bloqueará la app. `npm test` lo revisa.

## Pruebas

Requieren Node 18 o superior:

```bash
npm install
npx playwright install chromium
npm test
```

Prueban la portada y el tutorial (clics, teclado, celular), el recorrido guiado, el progreso por periodo, el cifrado (nada legible en el navegador), la migración de perfiles antiguos, la CSP, el cierre por inactividad, 1.100 y 9.000 entrenamientos, el almacenamiento lleno, textos extremos y XSS, pantallas de celular Android y iPhone, dos pestañas a la vez, doble toque en "Entrar", navegador sin almacenamiento, instalación (PWA) y modo sin internet. Las capturas quedan en `pruebas/capturas/` (no se suben a GitHub).

## Estructura

```
index.html              → la app completa (HTML, CSS y JavaScript)
manifest.webmanifest    → nombre, colores e íconos para instalarla
sw.js                   → modo sin internet (service worker)
iconos/                 → ícono de la pesa rusa: placa redondeada (192, 512, pestaña SVG/32), maskable y Apple
fuentes/                → Oswald y Montserrat (SIL Open Font License 1.1)
css/                    → Bootstrap 5.3.3 a medida (licencia MIT): solo rejilla y utilidades, limitado a .bs
_headers                → cabeceras de seguridad para Cloudflare Pages
herramientas/           → actualizar-seguridad.js (npm run seguridad: recalcula la CSP), bootstrap-mirutina.scss (fuente del CSS de Bootstrap) y generar-iconos.js (crea todos los íconos)
pruebas/                → pruebas automáticas (Playwright)
```

---

## Inicio: resumen por músculo

Inicio muestra, por grupo muscular, las series, repeticiones y kilos promedio por repetición de la **semana**, el **mes** o **todo** el historial, marca el músculo más y el menos trabajado, y cuenta los entrenamientos realizados. Los músculos salen de las rutinas creadas y de lo entrenado (incluido el entrenamiento libre). El **cardio** va aparte, con veces, minutos y kilómetros. «Guardar mi semana» y «Guardar mi mes» dejan una copia fija en Historial → «Resumen de mis entrenamientos» (`estado.resumenes`). Pruebas: `pruebas/resumen.js`.

## Peso por repetición

Al registrar un ejercicio se puede marcar «Peso distinto en cada serie» o «Peso distinto en cada repetición» (son excluyentes). En el segundo caso cada serie muestra un casillero de kilos por repetición. El registro guarda `pesosRep` ("50/47.5/45,60/55": series separadas por coma, repeticiones por barra) y deja en `pesos` el promedio de cada serie, así el resto de la app sigue funcionando igual. Pruebas: `pruebas/porrep.js`.

## Soporte

Correo de soporte, privacidad y consultas: **mirutina344@gmail.com** (constante `CONTACTO_PRIVACIDAD` / `CORREO_SOPORTE` en `index.html`). Aparece en Perfil → Ayuda y soporte, en la pantalla de acceso, en la tarjeta de Mi Rutina Plus y en las páginas legales (`npm run legales`). Es también el correo de soporte para la ficha de Google Play y para Mercado Pago.

## Revisión de seguridad y calidad (1.25.2, antes de Google Play)

- **Servidor:** consultas a D1 siempre con parámetros; contraseñas con verificador + PBKDF2; comparación en tiempo constante; límites de intentos por IP, correo y cuenta (también en `suscribir`). Las claves de los límites se guardan como **huella SHA-256** (la tabla `intentos` no conserva correos ni IP en claro) y una limpieza ocasional borra intentos de más de un día y sesiones vencidas. Borrar la cuenta borra también su uso de Claude (`ia_uso`).
- **App:** prueba `pruebas/inyeccion.js` con textos maliciosos en todos los campos (ninguno se vuelve HTML); CSP sin scripts en línea libres; encabezados HSTS, `frame-ancestors 'none'`, `nosniff`, `no-referrer` y `Permissions-Policy` verificados en producción.
- **Calidad:** Lighthouse (celular) en 100 de accesibilidad, buenas prácticas y SEO; las fuentes principales se precargan para que el texto no salte al cargar (CLS de 0,42 a menos de 0,05). axe-core sin problemas serios en todas las pantallas (tablas desplazables navegables con teclado y contraste de los periodos sin entrenar).
- **Repositorios:** sin claves ni datos personales en el historial.

## Mi Rutina Plus (suscripción)

Plus incluye **Mi Coach**, **Mejoras con Claude** (informes escritos por IA), **gráficos de progreso** (por ejercicio: peso máximo y 1RM estimado; por grupo muscular: kilos por semana) y **exportar a PDF y Excel** (historial e informes). Dos planes con Mercado Pago: **mensual $1.990** o **anual $17.990** (unos 2 meses gratis), ambos con **7 días gratis la primera vez**.

- **Prueba gratis, una por cuenta de Mercado Pago (1.26.0):** ya no parte sola al crear la cuenta. Se inicia al suscribirse: la preapproval lleva `free_trial` de 7 días, así que Mercado Pago registra la tarjeta y cobra al terminar. Al suscribirse se pide el **correo de la cuenta de Mercado Pago** (obligatorio en cuentas con celular). Cuando Mercado Pago autoriza una suscripción con prueba, el servidor guarda en `pruebas_mp` una huella **HMAC-SHA256** de ese correo (clave aleatoria en la tabla `meta`); no permite recuperar el correo y se conserva aunque se elimine la cuenta. Si ese correo ya usó la prueba, `POST /api/suscribir` con `esperaPrueba: true` responde **409** `{sinPrueba: true}` antes de crear nada y la app ofrece «Continuar sin prueba gratis» (cobro desde hoy). Quienes tenían la prueba anterior sin tarjeta la conservan hasta que termine. Gratis: crear rutinas, entrenar, historial, **récords personales**, editar, respaldo y la cuenta en la nube. En la app de escritorio y al probar en `localhost` todo queda libre.
- **Usar lo que te comparten (1.33.0):** todo enlace trae un botón para usarlo dentro de la app (módulo `Agregar`). Una rutina o un entrenamiento: se eligen los ejercicios y van a una rutina nueva o a una existente (sin repetir). Un récord: queda como **reto** en el Historial (`Retos`, `estado.retos`, se sincroniza), se recuerda al entrenar ese ejercicio y la app avisa al superarlo (compara el 1RM estimado). Un resumen: se compara por músculo con el propio y su ritmo se puede tomar como meta semanal. En la app instalada en iPhone y en la de escritorio, el enlace se pega en **Mis rutinas → Usar algo que me compartieron**.
- **Enlaces para compartir (1.32.0):** rutinas, entrenamientos, récords y resúmenes se comparten desde un solo botón **Compartir**, como imagen (historias) o con un enlace que se abre en cualquier navegador (`/ver/`). Gratis, con la cuenta en la nube. Quien recibe una rutina puede guardarla en su app (`/#agregar=…`, módulo `Agregar`) y quien recibe un récord puede comparar su mejor serie. La copia se cifra en el dispositivo (AES-256-GCM) y la clave viaja en el enlace después de «#»: el servidor (`GET/POST /api/enlace`, `POST /api/enlace/borrar`, tabla `enlaces`, máximo 50 por cuenta) no puede leerla. El enlace se pone al día si cambias lo compartido y se desactiva si lo eliminas, si lo apagas en **Perfil → Mis enlaces compartidos** o si eliminas la cuenta. Al cambiar `ver/ver.js` o `ver/ver.css`, sube el `?v=` en `ver/index.html`. Términos y privacidad pasan a la versión 1.6. Prueba: `pruebas/compartir.js`.
- **Calidad y ciberseguridad (1.31.2):** la contraseña recuperada en un dispositivo que ya tenía la cuenta ahora se cambia también en la cuenta (antes quedaba solo ahí y después no dejaba entrar), y la que se cambia sin internet se sube sola al volver la conexión. El servidor exige la contraseña o el código vigentes para cambiarla, sus límites resisten muchos pedidos a la vez, la prueba gratis es una por cuenta de Mercado Pago también si se intenta en paralelo, y al cambiar de plan se reintenta cancelar el anterior hasta que resulte. Página 404 propia. Prueba nueva: `pruebas/blindaje.js`.
- **Texto de la presentación (1.31.1):** el bloque de rutinas ahora se titula «Tus rutinas».
- **Diseño propio, sin emoticones (1.31.0):** todos los emoticones se reemplazaron por **Fierro**, un juego de íconos propio dibujado con piezas de gimnasio (discos, barra, cadena, silbato, pesa rusa como candado) en amarillo y hueso, recortados sobre negro. Están en `FIERRO` (`fierro(nombre, clase)`; con la clase `mono` toman el color del texto) y también se pintan en las imágenes para compartir (`pintarFierro`). El fondo es el piso de caucho del gimnasio, negro con pintas; la meta semanal cuelga discos en una barra; la presentación carga la barra con los discos exactos del peso elegido (`discosPorLado`), y el récord para compartir va estampado en un disco. **No usar emoticones en textos nuevos:** la prueba `pruebas/portada.js` falla si aparece alguno.
- **Lema y presentación nuevos (1.30.0):** el lema termina en «¡No te rindas!» (portada, logo, acceso, meta semanal, imagen para compartir, recordatorio del calendario, buscadores e instalación). La presentación se reescribió con todo lo que la app hace hoy y se corrigió el tutorial, que decía que los datos no pasaban por un servidor. El recorrido de bienvenida menciona la meta, el temporizador y la foto. Prueba: `pruebas/portada.js`.
- **Temporizador que se mueve (1.29.5):** se toma de cualquier parte y se deja donde se quiera (con teclado, flechas sobre el tiempo); recuerda el lugar en cada dispositivo (`estado.lugarDescanso`, no se sincroniza), no se sale de la pantalla ni tapa el menú. Al tocar el tiempo se achica o se agranda. Al final de la página queda espacio libre para Guardar, Pausar y Descartar, y los avisos ya no lo tapan.
- **1RM estimado claro y decimales con coma (1.29.4):** los récords indican de qué serie sale el 1RM estimado cuando no es la del peso máximo («1RM est. 72,8 kg (de tu serie de 52 kg × 12)»), también en la imagen para compartir, y la ayuda explica la fórmula de Epley. Todos los decimales se muestran con coma (72,8); los datos se siguen guardando con punto (`numDato`), así que los registros anteriores no cambian.
- **Revisión de calidad y ciberseguridad (1.29.3):** los archivos internos (pruebas, herramientas, package.json, README) ya no se publican (`_redirects`); las páginas ya no permiten lecturas desde otros sitios (se quita `Access-Control-Allow-Origin: *`); las respuestas de la API llevan CSP, HSTS, X-Frame-Options y Referrer-Policy; el temporizador es una región accesible y Escape cierra la ventana de compartir. Dependencias sin vulnerabilidades (npm audit) y accesibilidad revisada con axe.
- **Qué es gratis y qué es Plus (1.29.2):** el temporizador de descanso, la meta semanal y racha, y compartir como imagen son gratis (se usan a diario y traen gente nueva). El recordatorio para entrenar y el peso corporal (registro y gráfico) son parte de Plus, junto a Mi Coach, Claude, los gráficos y exportar.
- **Las cinco mejoras son parte de Plus (1.29.1):** temporizador de descanso, meta semanal y racha, recordatorio, peso corporal y compartir como imagen. Sin Plus, cada una muestra una invitación a Plus (la del temporizador se puede ocultar); los datos ya guardados se conservan. La tarjeta de Plus y los términos (sección 9) las enumeran.
- **Cinco mejoras para entrenar (1.29.0):** prueba: `pruebas/mejoras.js`.
  - *Temporizador de descanso:* durante el entrenamiento flota un temporizador (1:30 por defecto, ajustable de 15 en 15 s). Empieza al tocar «Descanso» en una serie, o solo al guardar un ejercicio (modo Auto, desactivable). Al terminar vibra, suena y avisa «¡A la siguiente serie!».
  - *Meta semanal y racha:* en el inicio eliges cuántos días por semana quieres entrenar; ves los 7 días de la semana, cuántos llevas, tu racha de semanas seguidas cumpliendo la meta y tu mejor racha.
  - *Recordatorio para entrenar:* en Perfil eliges días y hora. El inicio te lo recuerda esos días, y «Agregar a mi calendario» descarga un evento .ics que se repite cada semana con aviso, para que el celular avise aunque la app esté cerrada.
  - *Peso corporal:* en el Historial registras tu peso (uno por día; el peso del perfil también queda registrado). El gráfico de su evolución es parte de Plus.
  - *Compartir como imagen:* cada entrenamiento y cada récord se puede compartir como una tarjeta vertical (1080×1920) con la marca, lista para historias de Instagram o WhatsApp. Se dibuja en el dispositivo.
  - Todo se guarda cifrado dentro de los datos del perfil, se sincroniza con la cuenta y viaja en los respaldos. La app de escritorio guarda imágenes (.png) y recordatorios (.ics) en Descargas.
- **Foto de perfil y tu nombre (1.28.0):** en Perfil → Mis datos eliges una foto, la encuadras en un círculo (arrastrar para mover, barra o rueda para acercar) y se guarda como JPEG de 256×256 dentro de tus datos cifrados; se sincroniza con tus otros dispositivos y viaja en los respaldos. Se ve en círculo en Perfil, en el menú y en el saludo del inicio; sin foto se muestran tus iniciales. «Quitar» la elimina en todos tus dispositivos. Fotos no válidas (no JPEG, con código o de más de 200 KB) se descartan. Privacidad y eliminar datos mencionan la foto. Prueba: `pruebas/foto.js`.
- **Estadísticas de visitas en un solo lugar (1.27.2):** en mirutinaapp.cl, Cloudflare Web Analytics se agrega automáticamente (sitio «mirutinaapp.cl» en Cloudflare → Analytics → Web analytics). La app ya no carga su propia etiqueta ahí, para que las visitas no se repartan con el sitio antiguo «mirutina-at5.pages.dev».
- **Lema nuevo (1.27.1):** «Nunca es tarde para comenzar a entrenar. ¡Tú puedes!» en la portada, el logo, la pantalla de acceso, la descripción para buscadores y el manifiesto de instalación.
- **Resúmenes que se guardan solos (1.27.0):** al empezar una semana o un mes nuevo, la app guarda en el Historial el resumen del periodo que terminó si tuvo entrenamientos y no lo guardaste tú (marcado «guardado automáticamente»). Si estuvo cerrada varias semanas, guarda cada una; si guardaste a mitad de periodo y seguiste entrenando, lo completa con las cifras finales; si eliminas uno automático, no se vuelve a crear. Prueba: `pruebas/resumen.js`.
- **Aviso de Mercado Pago más robusto (1.26.1):** `POST /api/mp/webhook` valida la firma con la «clave secreta» aunque se haya pegado en Cloudflare con espacios, saltos de línea o texto de más (prueba la clave completa, cada palabra y cada bloque de 64 caracteres hexadecimales). Si la firma no calza, deja en el registro de Cloudflare (Functions → «Begin log stream») un diagnóstico de la *forma* de la clave guardada (largo, palabras, si parece un Access Token o puntos de un campo oculto), nunca la clave. El Access Token también se limpia de espacios. Para revisar: en Mercado Pago → Webhooks → «Simular notificación» a la URL de producción; 401 = clave equivocada, 200/500 = firma correcta (500 con el id de ejemplo 123456, que no existe).

- **Claude en la web:** `POST /api/ia` (y `GET /api/ia` para el uso). El servidor llama a la API de Claude con el secreto `ANTHROPIC_API_KEY`, modelo **claude-haiku-5-5** (cambiable con la variable `ANTHROPIC_MODEL`), solo para cuentas con Plus y con límite de **3 consultas por día y 30 por mes** por cuenta (tabla `ia_uso`, día de Chile). La consulta se reserva antes de llamar y se devuelve si Claude falla. Haiku 5.5 razona por defecto y ese razonamiento cuenta dentro de `max_tokens`: el servidor pide `thinking: {type: "disabled"}` (si la API lo rechazara, reintenta con razonamiento y 16.000 tokens). Los errores de Claude se responden con **424** para que Cloudflare no los reemplace por su página de error 502. Solo viajan peso, altura, rutinas e historiales elegidos; el servidor no guarda su contenido. Sin la clave, `/api/config` informa `ia:false` y Mejoras usa solo Mi Coach. La app de escritorio sigue usando su propia clave (`ia.properties`).
- **Plan anual:** `POST /api/suscribir {plan:"anual"}` crea una suscripción cada 12 meses por $17.990. Un pago pendiente del otro plan se cancela; si ya hay una suscripción autorizada (cambio de mensual a anual), la mensual sigue hasta que la anual se autoriza y entonces se cancela (columna `plan` en `cuentas`).
- **Récords, gráficos y exportar:** módulos `Records`, `Graficos` y `Exportar` en `index.html`. El PDF (Courier, WinAnsi) y el `.xlsx` (ZIP sin comprimir con 3 hojas: Entrenamientos, Resumen por sesión, Récords) se arman en el dispositivo, sin servidor. En el escritorio, Java los guarda en Descargas (`PuenteApp.guardarArchivo`, solo `.pdf` y `.xlsx`).

- **Servidor:** `functions/api/[[ruta]].js` (Cloudflare Pages Functions, misma dirección que la app: `/api/...`). Se publica solo con cada envío a `main`. Guarda en la base **D1** las cuentas Plus (correo, verificador PBKDF2 de la contraseña, fechas de prueba y suscripción) y, si la persona activa la sincronización, una copia de sus datos **cifrada en su teléfono** (tabla `nube`) que el servidor no puede leer. Crea sus tablas solo.
- **Rutas:** `POST /api/cuenta/sal`, `POST /api/cuenta/cred`, `POST /api/registro`, `POST /api/entrar`, `GET /api/estado`, `POST /api/suscribir` (crea la suscripción en Mercado Pago y devuelve el enlace de pago; si está en la prueba, el primer cobro queda para el día en que termina), `POST /api/cancelar`, `POST /api/salir`, `POST /api/borrar`, `POST /api/mp/webhook` (avisos de Mercado Pago, con firma `x-signature` validada), `GET /api/sync` y `POST /api/sync` (copia cifrada con número de versión: si otro dispositivo subió antes responde 409 y la app vuelve a mezclar), `POST /api/sync/borrar`.
- **Configuración en Cloudflare** (Pages → proyecto → Settings): enlace D1 llamado `DB`; secretos `MP_ACCESS_TOKEN` (Access Token de producción), `MP_WEBHOOK_SECRET` (clave secreta de Webhooks) y `ANTHROPIC_API_KEY` (clave de la API de Claude, para Mejoras en la web). En Mercado Pago, el webhook apunta a `https://<dominio>/api/mp/webhook` con el evento «Planes y suscripciones».
- **App:** módulo `Plus` en `index.html` (tarjeta en Perfil y en Mejoras, ventana de cuenta, vuelta desde Mercado Pago con `?plus=volver`). El token de Plus no se incluye en los respaldos.
- **Cuenta en la nube (para todos, gratis):** módulo `Nube` en `index.html`. Una sola cuenta por persona (correo o celular + contraseña) para los datos y para Plus. Al crear el perfil (o al abrir uno existente) se crea o conecta sola. En otro dispositivo basta escribir el correo y la contraseña: la app pide las sales (`POST /api/cuenta/sal`), calcula el **verificador** (PBKDF2-SHA256 600.000 vueltas + HMAC) y entra con él (`POST /api/entrar`); el servidor devuelve la llave de datos **envuelta** y la app la abre con la contraseña. La contraseña y el código nunca salen del dispositivo. «Olvidé mi contraseña» funciona con el código de recuperación en cualquier dispositivo (`codigo` en `/api/entrar`). Cambiar la contraseña la cambia en la cuenta (`POST /api/cuenta/cred`) y los otros dispositivos la piden una vez. Un perfil creado sin internet con el mismo correo se **une** a la cuenta con su contraseña, juntando los datos. Un perfil guardado en un navegador desde antes de la cuenta (nunca unido) también entra con la contraseña de la **cuenta**: si es la misma de ese navegador, sus datos se juntan de inmediato; si no, quedan aparte, cifrados, y se unen desde Perfil con la contraseña anterior (o se descartan). La sincronización guarda una copia fija de lo que sube: lo que se edite durante una subida no se da por subido y viaja en la siguiente; y en la primera sincronización de un dispositivo nunca se reemplaza una copia de la cuenta que no se pudo leer. Eliminar el perfil elimina la cuenta. Escritorio: Java hace las llamadas a mirutinaapp.cl (`javaApp.nube`) y maneja la misma credencial (`Credenciales.importar`, `credNube`, `verificador`).
- **Sincronización:** módulo `Sync`, automática con la cuenta. Cifra con la llave del perfil (formato `mr1`, AES-256-GCM + gzip), sube unos segundos después de guardar y baja al abrir, al volver a la app, al recuperar internet y cada 5 minutos. Mezcla de tres vías contra la última copia común: respeta lo nuevo, lo editado y lo borrado en cada lado; si los dos cambian lo mismo, gana el dispositivo que sincroniza. No se sincronizan el entrenamiento en curso ni el contacto o la contraseña.
- **Pruebas:** `pruebas/cuenta.js` (servidor real y varios dispositivos: entrar desde otro dispositivo, cifrado, mezcla, borrados, cambio de contraseña, recuperación con código, unir un perfil sin internet, cuenta Plus anterior y eliminar) y `pruebas/plus.js` levanta el servidor real con Wrangler (`npx wrangler@4.173.1 pages dev`), una base D1 local y un Mercado Pago simulado, y recorre prueba gratis → pago → cancelación.

## iPhone

Mi Rutina funciona en iPhone y iPad como app web instalable (Safari no permite instalar apps fuera de la App Store, pero sí agregarlas a la pantalla de inicio, donde se abren a pantalla completa y sin internet). En iPhone la app muestra **Instalar en iPhone**, que explica los pasos: **Compartir → Agregar a pantalla de inicio → Agregar**. Si el enlace se abrió dentro de Instagram, WhatsApp u otra app, pide abrirlo en Safari (con botón para copiar el enlace); en Chrome o Edge de iPhone indica dónde está Compartir. Además: el contenido respeta la muesca y la barra de inicio (áreas seguras), los campos usan letra de 16 px para que Safari no haga zoom al escribir, los campos de fecha tienen el mismo alto que el resto y se pide almacenamiento persistente para que el navegador no borre los datos. En iPhone, Safari y la app instalada guardan sus datos por separado: para pasar de uno a otro se usa el respaldo cifrado o la sincronización de Plus. Requiere iOS 15.4 o superior. Pruebas: `pruebas/iphone.js` (emulación de iPhone).

## Editar lo registrado

Todo lo anotado se puede corregir. En **Entrenar**, cada ejercicio ya registrado (entrenamiento libre o rutina) tiene **Editar**, que abre una ventana con sus series, repeticiones y kilos (o minutos, km e intensidad si es cardio); en el entrenamiento libre también se cambia el nombre y el grupo muscular. En **Historial**, cada tarjeta y su detalle tienen **Editar**: permite cambiar la fecha del entrenamiento (el archivo se renombra), editar cada ejercicio y quitar ejercicios (con confirmación; el último no se quita, se elimina el entrenamiento). Un ejercicio de rutina con 0 series queda como «no realizado». El **entrenamiento libre** puede llevar el nombre que la persona elija («Cambiar nombre» en Entrenar y en la edición del historial); se guarda en `nombreLibre` de la sesión y se muestra en tablas, historial y archivo, mientras los registros siguen con `rutina: "ENTRENAMIENTO LIBRE"`. Vacío vuelve al nombre por defecto. Pruebas: `pruebas/editar.js`.

## Respaldo (copia de seguridad)

Los datos viven en el dispositivo y en la cuenta en la nube (ver arriba); el respaldo sigue disponible como copia propia. En **Perfil → Respaldo** se guarda un archivo `respaldo_mirutina_FECHA.json` cifrado con la contraseña del perfil (AES-256-GCM, PBKDF2 de 600.000 vueltas) y se restaura en el mismo u otro dispositivo. En el celular el archivo se entrega por «Compartir» para guardarlo fuera del teléfono. Al restaurar, el contenido se valida campo por campo, se pide confirmación y se puede deshacer. Inicio lo recuerda si hay entrenamientos y el último respaldo tiene más de 30 días. Pruebas: `pruebas/respaldo.js`.

## App de escritorio

La app de escritorio (repositorio MiRutina-App) usa esta misma `index.html`. `npm run escritorio` copia la interfaz adaptada a `../mirutina-app/src/main/resources/web/` (quita la política de contenido del sitio y carga `datos.js`, que entrega Java). En el computador la sesión no se recuerda y se cierra sola tras 20 minutos sin uso; el respaldo lo cifra y guarda Java en Descargas, con el mismo formato que el celular. Pruebas: `pruebas/escritorio.js`.

## Publicación (Google Play y sitio web)

- **Páginas públicas** que pide Google Play: `privacidad.html`, `terminos.html` y `eliminar-datos.html`. Se generan desde los textos de `index.html` con `npm run legales` (no las edites a mano).
- **Material de la ficha** en `tienda/`: 4 capturas 1080x1920, gráfico de funciones 1024x500 e ícono 512x512. Se regeneran con `npm run tienda` (usa datos de ejemplo).
- **Vínculo con la app de Android**: `node herramientas/enlace-android.js <paquete> <huella SHA-256>` crea `.well-known/assetlinks.json`. Hay que publicarlo en el mismo dominio que abre la app.
- **Seguridad**: contraseñas con PBKDF2-HMAC-SHA256 de 600.000 vueltas (los perfiles anteriores se actualizan solos al entrar), CSP estricta con `upgrade-insecure-requests`, HSTS de 2 años, y aislamiento de origen (COOP/CORP). `npm run seguridad` recalcula la CSP.
- `npm test` revisa todo lo anterior (`pruebas/publicacion.js`).

**Mi Rutina 1.33.0** · Camilo Fuenzalida · Todos los derechos reservados (ver `LICENCIA.txt`).
