# MiRutina · versión web

App para crear rutinas de entrenamiento, registrar cada sesión (series, repeticiones y peso), revisar el historial y recibir sugerencias de mejora de un agente local. Se usa desde el navegador y **se instala en el celular** como app (PWA): ícono en la pantalla de inicio, pantalla completa y funcionamiento sin internet.

> Nunca es tarde para empezar un nuevo entrenamiento.

## Funciones

- Acceso por **correo o celular + contraseña** (hash PBKDF2 con WebCrypto, bloqueo tras 5 intentos, código de recuperación de un solo uso).
- Rutinas con ejercicios, series y repeticiones objetivo (`10`, `8-12` o `FALLO`).
- Entrenamiento guiado: cada ejercicio se guarda al instante, se puede pausar y retomar.
- Historial con tablas, estadísticas y búsqueda por fecha (se muestra de a 30 entrenamientos).
- Agente de mejoras: informes de rutinas y de historiales, y sugerencias de carga en cada ejercicio.
- Privacidad: consentimiento al crear el perfil, política y términos dentro de la app, descargar mis datos y eliminar el perfil.
- **Descargar en Android:** botón "Descargar" arriba en el celular, en Inicio y en Perfil; en iPhone muestra cómo agregarla a inicio.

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

1. Sube el contenido de esta carpeta a un hosting estático con **HTTPS** (sin HTTPS no se puede instalar en el celular). Sirven, por ejemplo, GitHub Pages, Netlify, Cloudflare Pages o Vercel.
2. Si el hosting es Apache y el manifest no carga, agrega en `.htaccess`:
   ```
   AddType application/manifest+json .webmanifest
   ```
3. **Cada vez que publiques cambios**, sube el número de `VERSION` en `sw.js` (por ejemplo `mirutina-1.1.1`): así los celulares que ya la instalaron reciben la actualización.

> GitHub Pages gratis requiere que el repositorio sea **público**, y el código quedaría visible. Si el repositorio es privado, usa otro hosting o un plan de pago de GitHub.

## Instalarla en el celular

| Celular | Cómo |
|---|---|
| Android (Chrome) | Botón **Descargar** de la app. Si Chrome aún no ofrece la instalación automática, la app muestra los pasos: menú ⋮ → **Instalar aplicación**. |
| iPhone (Safari) | **Compartir** → **Agregar a inicio**. |

## Dónde quedan los datos

En el **almacenamiento del navegador** de cada dispositivo (`localStorage`), bajo dos claves:

| Clave | Contenido |
|---|---|
| `mirutina-web-v3` | Perfiles, rutinas, historial, entrenamiento en curso, informes y consentimientos |
| `mirutina-credenciales` | Hash de contraseñas y códigos de recuperación, y bloqueos |

- No hay servidor: los datos no salen del dispositivo y no se sincronizan entre celulares.
- Si se borran los datos del navegador, se pierden. Respaldo: **Perfil → Descargar mis datos**.
- El navegador permite unos 5 millones de caracteres por sitio (≈1.400 entrenamientos grandes). Perfil muestra el espacio usado y la app avisa con una alerta fija si un cambio no se pudo guardar.
- Si la app está abierta en dos pestañas, se sincronizan entre sí en vez de borrarse cambios.

## Antes de publicar

- [ ] Reemplazar `[completar: correo de contacto]` (constante `CONTACTO_PRIVACIDAD` en `index.html`) por el correo de contacto de Mi Rutina.
- [ ] Hacer revisar la política de privacidad y los términos por un abogado (Ley 19.628 / Ley 21.719).

## Pruebas

Requieren Node 18 o superior:

```bash
npm install
npx playwright install chromium
npm test
```

Prueban 1.100 y 9.000 entrenamientos, el almacenamiento lleno, textos extremos y XSS, pantallas de celular Android y iPhone, dos pestañas a la vez, doble toque en "Entrar", navegador sin almacenamiento, instalación (PWA) y modo sin internet. Las capturas quedan en `pruebas/capturas/` (no se suben a GitHub).

## Estructura

```
index.html              → la app completa (HTML, CSS y JavaScript)
manifest.webmanifest    → nombre, colores e íconos para instalarla
sw.js                   → modo sin internet (service worker)
iconos/                 → ícono de la pesa rusa (192, 512, maskable y Apple)
fuentes/                → Oswald y Montserrat (SIL Open Font License 1.1)
pruebas/                → pruebas automáticas (Playwright)
```

---

**Mi Rutina 1.2.0** · Camilo Fuenzalida · Creada por **SDT · Soluciones en Desarrollo Tecnológico** · Todos los derechos reservados (ver `LICENCIA.txt`).
