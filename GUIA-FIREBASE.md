# Guía: configurar Firebase (gratis)

Necesitas una cuenta de Google. No hace falta tarjeta de crédito: todo cabe en el plan gratuito **Spark**.

## 1. Crear el proyecto
1. Entra a https://console.firebase.google.com y pulsa **Crear un proyecto**.
2. Nombre: `godsplan-barberia`. Puedes desactivar Google Analytics. Pulsa **Crear proyecto**.

## 2. Registrar la página web
1. En la pantalla del proyecto pulsa el ícono **</>** (Web).
2. Apodo: `sitio`. **No** marques Firebase Hosting (usarás Cloudflare). Pulsa **Registrar app**.
3. Firebase muestra un bloque `const firebaseConfig = { apiKey: "...", ... }`.
4. Copia esos valores en `firebase-config.js`, reemplazando los de ejemplo:
   ```js
   window.FIREBASE_CONFIG = {
     apiKey: "AIza...",
     authDomain: "godsplan-barberia.firebaseapp.com",
     projectId: "godsplan-barberia",
     storageBucket: "godsplan-barberia.appspot.com",
     messagingSenderId: "1234567890",
     appId: "1:1234567890:web:abc123"
   };
   ```
   Estos datos no son secretos; está bien que estén en el código público.

## 3. Crear la base de datos
1. Menú izquierdo: **Compilación → Firestore Database → Crear base de datos**.
2. Ubicación: `southamerica-east1` (São Paulo) o `us-east1`, la más cercana a Colombia.
3. Elige **Iniciar en modo de producción** → **Crear**.

## 4. Crear el usuario administrador
1. Menú: **Compilación → Authentication → Comenzar**.
2. En **Método de acceso** activa **Correo electrónico/contraseña** (solo el primer interruptor) y guarda.
3. Pestaña **Usuarios → Agregar usuario**: escribe tu correo y una contraseña segura.
4. Copia el **UID de usuario** que aparece en la lista (algo como `Xy12AbCd...`).
5. Pestaña **Configuración**:
   - **Acciones del usuario**: desactiva **Habilitar la creación (registro)**, para que nadie más pueda crear cuentas.
   - **Dominios autorizados**: agrega el dominio donde publicaste la página: `TU_USUARIO.github.io` si usas GitHub Pages, `godsplan-barberia.pages.dev` si usas Cloudflare, y tu dominio propio cuando lo tengas.

## 5. Publicar las reglas de seguridad
1. Abre `firestore.rules` y reemplaza `PEGA_TU_UID` por el UID que copiaste:
   ```
   return request.auth != null && request.auth.uid in ['Xy12AbCd...'];
   ```
   Para varios administradores: `['UID1', 'UID2']`.
2. En Firebase: **Firestore Database → Reglas**, borra todo, pega el contenido completo de `firestore.rules` y pulsa **Publicar**.

## 6. Probar
1. Sube los cambios a GitHub (Cloudflare publica solo) o abre `index.html` desde un servidor local.
2. En la página, la etiqueta de la reserva debe decir **"Disponibilidad en vivo"**.
3. Haz una reserva de prueba y confirma que ese horario aparece tachado desde otro celular.
4. En el pie de página pulsa **Acceso administrador** e inicia sesión con el usuario del paso 4. Verás la cita con el nombre y celular del cliente.
5. Cancela la cita de prueba desde el panel.

## Si algo falla
- **La página sigue en "Modo local":** `firebase-config.js` todavía tiene `PEGA_AQUI`, o no subiste ese archivo a GitHub.
- **"Agenda no disponible":** faltan las reglas del paso 5 o no creaste la base de datos del paso 3.
- **No puedes iniciar sesión:** revisa el correo y la contraseña, y que el dominio esté en **Dominios autorizados**.
- **Entras al panel pero no ves datos ni puedes guardar:** el UID de `firestore.rules` no coincide con tu usuario.

## Límites del plan gratuito
50.000 lecturas y 20.000 escrituras al día, y 1 GB de datos. Una barbería con cientos de citas al mes usa una fracción mínima. Las fotos subidas desde el panel se comprimen y se guardan en Firestore, así que no necesitas el plan de pago.
