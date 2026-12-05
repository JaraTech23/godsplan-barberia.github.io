# God's Plan Barbería · Página web con reservas

Sitio estático (HTML, CSS y JavaScript). Se publica gratis con **GitHub + Cloudflare Pages**, y la agenda compartida y el ingreso del administrador funcionan con **Firebase** (plan gratuito).

## Estructura de archivos

```
godsplan-barberia/
├── index.html            Estructura de la página (secciones, textos fijos, SEO)
├── css/
│   └── styles.css        Estilos: colores, tipografías, tamaños y diseño responsive
├── js/
│   └── app.js            Lógica: contenido, reservas, disponibilidad y panel administrativo
├── img/
│   ├── logo.png          Logo blanco (encabezado y pie)
│   ├── logo-gold.png     Logo dorado (portada e ícono de pestaña)
│   └── LEEME.txt         Aquí puedes poner tus fotos
├── firebase-config.js    AQUÍ PEGAS la configuración de tu proyecto de Firebase
├── firestore.rules       Reglas de seguridad para Firebase (AQUÍ PEGAS tu UID)
├── GUIA-FIREBASE.md      Paso a paso para configurar Firebase
├── _headers              Seguridad y caché (solo Cloudflare)
└── robots.txt            Indexación en Google
```

Los tres archivos de código están comentados en español y cada uno empieza con un índice de secciones.

### ¿Dónde cambio...?

| Quiero cambiar | Archivo | Busca (Ctrl+F) |
|---|---|---|
| Precios, servicios, barberos, horarios, WhatsApp, dirección | Mejor desde el **panel administrativo**; o en `js/app.js` | `2. CONTENIDO POR DEFECTO` |
| Colores | `css/styles.css` | `:root {` |
| Tipografías | `css/styles.css` e `index.html` | `--f-display` / `fonts.googleapis` |
| Textos fijos de la portada y títulos de sección | `index.html` | `PORTADA` / `SERVICIOS`... |
| Lado de la burbuja de WhatsApp | `css/styles.css` | `19. BURBUJA DE WHATSAPP` |
| Duración de los bloques de agenda (15 min) | `js/app.js` | `const STEP` |
| Descripción para Google | `index.html` | `<meta name="description"` |

**Para probar en tu computador:** abre la carpeta con un servidor local (por ejemplo la extensión *Live Server* de VS Code, o `npx serve` en la carpeta). Abrir `index.html` con doble clic también funciona en modo local, pero el ingreso con Firebase necesita un servidor.

**Si subes cambios y no los ves:** recarga con Ctrl+F5 (el navegador guarda en caché los archivos CSS y JS).

## Orden recomendado

1. **Firebase** (unos 15 minutos): sigue `GUIA-FIREBASE.md`.
2. **GitHub + Cloudflare** (unos 10 minutos): sección de abajo.
3. **Contenido**: en el pie de página pulsa **Acceso administrador**, inicia sesión y cambia el WhatsApp, la dirección, los servicios, los barberos, los horarios, las fotos y las opiniones. Se guarda en Firebase y lo ven todos al instante, sin tocar el código.

Si `firebase-config.js` todavía dice `PEGA_AQUI`, la página funciona en **modo local**: cada navegador guarda sus propias reservas y el cliente confirma por WhatsApp. Sirve para probar, pero no bloquea horarios entre clientes.

## Cómo queda protegido

- **Clientes:** pueden ver horarios libres y **crear** una reserva. No pueden ver datos de otros clientes ni cancelar o modificar nada.
- **Reservas duplicadas:** imposibles. Cada bloque de 15 minutos es un registro único y Firebase rechaza crear uno que ya existe, aunque dos personas confirmen al mismo segundo.
- **Panel administrativo:** pide correo y contraseña verificados por Firebase. Aunque alguien copie el código, sin tu cuenta las reglas del servidor le niegan leer datos de clientes o editar precios.

## Opción A: publicar solo con GitHub Pages (sin dominio propio)

1. Sube los archivos al repositorio (paso 1 de la opción B). Para GitHub Pages gratis el repositorio debe ser **público**.
2. En el repositorio: **Settings → Pages**.
3. En **Build and deployment**: Source **Deploy from a branch**, Branch **main**, carpeta **/ (root)**. Pulsa **Save**.
4. En uno o dos minutos la página queda en `https://TU_USUARIO.github.io/godsplan-barberia/`.
5. En Firebase → Authentication → Settings → **Authorized domains**, agrega `TU_USUARIO.github.io`.
6. Para entrar al panel: en el pie de página pulsa **Acceso administrador**.

Cuando compres el dominio puedes conectarlo en **Settings → Pages → Custom domain**, o pasarte a Cloudflare Pages (opción B). Las reservas guardadas en Firebase no se pierden al cambiar.

(El archivo `_headers` solo lo usa Cloudflare; en GitHub Pages se ignora sin problema.)

## Opción B: publicar con GitHub + Cloudflare Pages

### 1. GitHub
1. En github.com: **New repository**, nombre `godsplan-barberia` (puede ser privado).
2. Pulsa **uploading an existing file**, arrastra **el contenido** de esta carpeta (incluida `img/`) y pulsa **Commit changes**.

   Con Git instalado:
   ```bash
   git init
   git add .
   git commit -m "Primera versión"
   git branch -M main
   git remote add origin https://github.com/TU_USUARIO/godsplan-barberia.git
   git push -u origin main
   ```

### 2. Cloudflare Pages
1. En dash.cloudflare.com: **Workers & Pages → Create → Pages → Connect to Git** y autoriza GitHub.
2. Elige `godsplan-barberia` y configura:
   - **Production branch:** `main`
   - **Framework preset:** `None`
   - **Build command:** vacío
   - **Build output directory:** `/`
3. **Save and Deploy**. Quedará en `https://godsplan-barberia.pages.dev`. Cada cambio que subas a GitHub se publica solo.

### 3. Dominio propio (opcional)
En el proyecto de Pages: **Custom domains → Set up a custom domain**. Si el dominio está en otro proveedor, Cloudflare te indica el registro **CNAME** que debes crear. El HTTPS es automático.

**Importante:** agrega también ese dominio (y el `.pages.dev`) en Firebase → Authentication → Settings → **Authorized domains**.
