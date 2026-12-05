/* ==========================================================================
   God's Plan Barbería · app.js
   Lógica de la página: contenido, reservas, disponibilidad y panel administrativo.

   Índice:
     1. Utilidades
     2. Contenido por defecto (DEFAULTS)   <- textos, precios, barberos, horarios
     3. Almacenamiento (Firebase / Claude / local)
     4. Disponibilidad
     5. Pintar la página
     6. Flujo de reserva
     7. Eventos
     8. Panel administrativo
     9. Arranque

   Todo va dentro de una función autoejecutable para no crear variables globales.
   ========================================================================== */
(function () {
  "use strict";

  /* ==========================================================================
     1. UTILIDADES
     Funciones pequeñas que se usan en todo el archivo: selección de elementos,
     escape de texto (seguridad), formato de dinero, fechas y horas.
     ========================================================================== */
  const $ = (s, r = document) => r.querySelector(s),
    $$ = (s, r = document) => [...r.querySelectorAll(s)];
  // esc(): convierte < > & " ' en texto seguro antes de insertarlo como HTML (evita inyección de código).
  const esc = (v) =>
    String(v == null ? "" : v).replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
    );
  const clone = (o) => JSON.parse(JSON.stringify(o));
  // icon(): devuelve un ícono del sprite SVG definido al inicio del index.html (ej. icon("wa")).
  const icon = (id, cls = "") => `<svg class="${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
  // Formato de pesos colombianos: 45000 -> "$ 45.000".
  const COP = new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  });
  const money = (n) => COP.format(Number(n) || 0);
  const DAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
  const DAYS_S = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
  const MONTHS = [
    "enero",
    "febrero",
    "marzo",
    "abril",
    "mayo",
    "junio",
    "julio",
    "agosto",
    "septiembre",
    "octubre",
    "noviembre",
    "diciembre",
  ];
  // Ajustes de la agenda. Cambia STEP si quieres bloques de 10 o 30 minutos.
  const TZ = "America/Bogota";
  const STEP = 15; // minutos por celda de agenda
  const LEAD = 30; // anticipación mínima para reservar hoy
  const WINDOW_DAYS = 21; // días reservables hacia adelante
  // safeSrc(): solo acepta imágenes seguras: fotos de Firebase (ph:ID), de la carpeta img/,
  // de Claude (/_blob/) o imágenes en base64. Cualquier otra ruta se ignora.
  const safeSrc = (s) =>
    typeof s === "string" && s.startsWith("ph:")
      ? PHOTOS[s.slice(3)] || ""
      : typeof s === "string" &&
          (s.startsWith("/_blob/") ||
            s.startsWith("data:image/") ||
            /^img\/[\w.-]+\.(jpe?g|png|webp)$/i.test(s))
        ? s
        : "";
  const toMin = (t) => {
    const [h, m] = String(t).split(":").map(Number);
    return h * 60 + (m || 0);
  };
  const hhmm = (m) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
  const hm4 = (m) => hhmm(m).replace(":", "");
  // Las horas se manejan como minutos desde medianoche (9:30 = 570).
  // fmtTime(570) -> "9:30 a. m."
  function fmtTime(m) {
    let h = Math.floor(m / 60),
      mi = m % 60;
    const ap = h < 12 ? "a. m." : "p. m.";
    h = h % 12 || 12;
    return `${h}:${String(mi).padStart(2, "0")} ${ap}`;
  }
  // Fecha y hora actuales en Bogotá, sin importar la zona horaria del visitante.
  function nowBog() {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat("en-CA", {
        timeZone: TZ,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      })
        .formatToParts(new Date())
        .map((x) => [x.type, x.value]),
    );
    return { date: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
  }
  // Las fechas se guardan como texto "AAAA-MM-DD" para evitar errores de zona horaria.
  function addDays(ds, n) {
    const [y, m, d] = ds.split("-").map(Number);
    const t = new Date(Date.UTC(y, m - 1, d + n));
    return t.toISOString().slice(0, 10);
  }
  function wday(ds) {
    const [y, m, d] = ds.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  }
  function fmtDate(ds, long) {
    const [y, m, d] = ds.split("-").map(Number);
    const w = wday(ds);
    return long ? `${DAYS[w]} ${d} de ${MONTHS[m - 1]}` : `${DAYS_S[w]} ${d} ${MONTHS[m - 1].slice(0, 3)}`;
  }
  function uid8() {
    const a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let s = "";
    const r = crypto.getRandomValues(new Uint8Array(8));
    for (const x of r) s += a[x % a.length];
    return s;
  }
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove("show"), 3200);
  }
  // Enlace de WhatsApp con mensaje ya escrito: https://wa.me/57300...?text=...
  function waLink(num, text) {
    return `https://wa.me/${String(num).replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
  }
  function fmtPhone(n) {
    const d = String(n).replace(/\D/g, "");
    if (d.length === 12 && d.startsWith("57")) return `+57 ${d.slice(2, 5)} ${d.slice(5, 8)} ${d.slice(8)}`;
    return "+" + d;
  }
  async function copyText(txt) {
    try {
      await navigator.clipboard.writeText(txt);
      toast("Copiado");
    } catch (e) {
      toast("Selecciona el texto para copiarlo");
    }
  }


  /* ==========================================================================
     2. CONTENIDO POR DEFECTO
     Todo lo que muestra la página: datos del negocio, horarios, servicios, barberos,
     galería y opiniones. Se usa hasta que guardes cambios desde el panel administrativo;
     después manda lo guardado en Firebase. Puedes editar estos valores directamente aquí.
     ========================================================================== */
  const DEFAULTS = {
    shop: {
      name: "God's Plan Barbería",
      city: "Bogotá",
      address: "Calle 85 # 11-53, Zona Rosa",
      addressRef: "Local 2 · A media cuadra del Parque de la 93",
      whatsapp: "573001234567",
      email: "hola@godsplanbarberia.co",
      maps: "Calle 85 # 11-53, Bogotá",
      instagram: "https://www.instagram.com/",
      tiktok: "https://www.tiktok.com/",
      facebook: "https://www.facebook.com/",
      hero: "",
    },
    hours: {
      0: ["10:00", "15:00"],
      1: ["09:00", "20:00"],
      2: ["09:00", "20:00"],
      3: ["09:00", "20:00"],
      4: ["09:00", "20:00"],
      5: ["09:00", "20:00"],
      6: ["08:00", "19:00"],
    },
    services: [
      {
        id: "clasico",
        name: "Corte clásico",
        desc: "Tijera y máquina con terminación a navaja en contornos. Lavado y peinado con producto incluido.",
        dur: 45,
        price: 45000,
        icon: "scissors",
        active: true,
        photo: "",
      },
      {
        id: "fade",
        name: "Fade / Degradado",
        desc: "Skin, low, mid o high fade con transición limpia. Textura arriba a tu medida.",
        dur: 45,
        price: 50000,
        icon: "clipper",
        active: true,
        photo: "",
      },
      {
        id: "combo",
        name: "Corte + barba",
        desc: "El ritual completo: corte a elección, perfilado de barba y toalla caliente.",
        dur: 75,
        price: 75000,
        icon: "combo",
        active: true,
        photo: "",
      },
      {
        id: "barba",
        name: "Arreglo de barba",
        desc: "Diseño, rebaje y perfilado a navaja con aceite y bálsamo hidratante.",
        dur: 30,
        price: 32000,
        icon: "beard",
        active: true,
        photo: "",
      },
      {
        id: "cejas",
        name: "Diseño de cejas",
        desc: "Limpieza y definición con navaja para un marco natural, sin exagerar.",
        dur: 15,
        price: 15000,
        icon: "brow",
        active: true,
        photo: "",
      },
      {
        id: "vip",
        name: "Experiencia VIP",
        desc: "Corte, afeitado clásico con toallas calientes, mascarilla facial, masaje capilar y bebida de cortesía.",
        dur: 90,
        price: 140000,
        icon: "crown",
        active: true,
        photo: "",
        vip: true,
      },
    ],
    barbers: [
      {
        id: "andres",
        name: "Andrés Villa",
        spec: "Fades y texturas",
        years: 9,
        off: [0],
        active: true,
        photo: "",
      },
      {
        id: "julian",
        name: "Julián Ríos",
        spec: "Corte clásico y tijera",
        years: 14,
        off: [1],
        active: true,
        photo: "",
      },
      {
        id: "mateo",
        name: "Mateo Ospina",
        spec: "Barba y afeitado a navaja",
        years: 7,
        off: [0],
        active: true,
        photo: "",
      },
      {
        id: "camilo",
        name: "Camilo Duarte",
        spec: "Diseño, cejas y freestyle",
        years: 5,
        off: [2],
        active: true,
        photo: "",
      },
    ],
    gallery: [
      { src: "", cap: "Mid fade texturizado", icon: "clipper" },
      { src: "", cap: "Pompadour clásico", icon: "comb" },
      { src: "", cap: "Buzz cut + barba", icon: "beard" },
      { src: "", cap: "Crop francés", icon: "scissors" },
      { src: "", cap: "Taper con diseño", icon: "razor" },
      { src: "", cap: "Barba esculpida", icon: "combo" },
      { src: "", cap: "Side part ejecutivo", icon: "comb" },
      { src: "", cap: "Afeitado a navaja", icon: "razor" },
    ],
    testimonials: [
      {
        name: "Santiago M.",
        stars: 5,
        text: "El fade me quedó impecable y me explicaron cómo peinarlo en casa. Ya separé la próxima cita desde el celular.",
        meta: "Fade / Degradado",
      },
      {
        name: "Daniel R.",
        stars: 5,
        text: "La experiencia VIP vale cada peso. Toallas calientes, buena música y cero afán.",
        meta: "Experiencia VIP",
      },
      {
        name: "Felipe G.",
        stars: 5,
        text: "Reservé a las 7 a. m. para las 9 y llegué y me atendieron a la hora exacta. Así da gusto.",
        meta: "Corte + barba",
      },
      {
        name: "Andrés C.",
        stars: 4,
        text: "Mateo entiende la barba como nadie. El perfilado a navaja dura semanas.",
        meta: "Arreglo de barba",
      },
      {
        name: "Juan P.",
        stars: 5,
        text: "Ambiente elegante y atención de primera. Mi barbería fija desde hace un año.",
        meta: "Corte clásico",
      },
    ],
    testimonialsSample: true,
  };
  // CFG = contenido vigente (DEFAULTS + lo guardado desde el panel).
  let CFG = clone(DEFAULTS);
  const ADMIN_URL = location.hash === "#admin"; // fuera de Claude, el enlace al panel solo aparece al entrar con #admin
  const HERO_ART = document.getElementById("heroBg").innerHTML;
  // Une el contenido guardado con los valores por defecto (lo guardado tiene prioridad).
  function mergeCfg(saved) {
    const c = clone(DEFAULTS);
    if (saved && typeof saved === "object") {
      for (const k of Object.keys(DEFAULTS)) {
        if (saved[k] !== undefined) c[k] = k === "shop" ? Object.assign(c.shop, saved.shop) : saved[k];
      }
    }
    return c;
  }
  const activeServices = () => CFG.services.filter((s) => s.active !== false);
  const activeBarbers = () => CFG.barbers.filter((b) => b.active !== false);
  const svcById = (id) => CFG.services.find((s) => s.id === id);
  const barById = (id) => CFG.barbers.find((b) => b.id === id);


  /* ==========================================================================
     3. ALMACENAMIENTO DE DATOS
     La página puede guardar en tres lugares, según dónde esté publicada:
       - Firebase  -> sitio publicado (GitHub / Cloudflare) con firebase-config.js completo.
       - Claude    -> cuando la página corre como artifact dentro de Claude.
       - Local     -> sin Firebase: cada navegador guarda sus propios datos (modo prueba).
     Todas las funciones de abajo (claimCells, releaseCells, saveConfig...) deciden
     solas a cuál de los tres escribir.
     ========================================================================== */
  // SLOTS: agenda ocupada. Cada clave es un bloque de 15 min: "barbero_fecha_HHMM".
  // Ej.: "andres_2026-12-07_0915" -> { bookingId, serviceId, status, ... }
  let SLOTS = {}; // cellId -> {bookingId,date,time,barberId,serviceId,dur,status,uid,code,main}
  // Store: estado de la conexión (modo, si el usuario es administrador, etc.).
  const Store = { mode: "init", uid: null, canAdmin: false, canWrite: null, db: null, assets: null };
  // LS: lectura/escritura segura en localStorage (modo local).
  const LS = {
    get(k, d) {
      try {
        const v = localStorage.getItem("firma." + k);
        return v ? JSON.parse(v) : d;
      } catch (e) {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem("firma." + k, JSON.stringify(v));
        return true;
      } catch (e) {
        return false;
      }
    },
  };

  function setMode(m) {
    Store.mode = m;
    renderModePills();
  }
  // Modo local: sin servidor. Útil para probar; no bloquea horarios entre distintos clientes.
  function startLocal() {
    setMode("local");
    Store.canAdmin = true;
    Store.canWrite = true;
    CFG = mergeCfg(LS.get("config", null));
    SLOTS = pruneLocal(LS.get("slots", {}));
    window.addEventListener("storage", (e) => {
      if (e.key === "firma.slots") {
        SLOTS = LS.get("slots", {});
        onSlots();
      }
      if (e.key === "firma.config") {
        CFG = mergeCfg(LS.get("config", null));
        renderAll();
      }
    });
    renderAll();
    onSlots();
  }
  function pruneLocal(s) {
    const t = nowBog().date;
    for (const k in s) {
      if (s[k].date < t) delete s[k];
    }
    return s;
  }


  /* --- Firebase -------------------------------------------------------------
     Se activa solo si firebase-config.js tiene datos reales (no "PEGA_AQUI").
     Escucha en vivo: config/main (contenido), photos (fotos) y slots (agenda).
     ------------------------------------------------------------------------- */
  let PHOTOS = {};
  function fbReady() {
    const c = window.FIREBASE_CONFIG;
    return !!(window.firebase && c && c.apiKey && c.projectId && !/PEGA/i.test(c.apiKey));
  }
  function startFirebase() {
    try {
      firebase.initializeApp(window.FIREBASE_CONFIG);
    } catch (e) {
      startLocal();
      return;
    }
    const fs = firebase.firestore();
    Store.fs = fs;
    Store.canAdmin = false;
    Store.canWrite = true;
    setMode("fb");
    renderAll();
    firebase.auth().onAuthStateChanged((u) => {
      Store.user = u || null;
      Store.canAdmin = !!u;
      renderModePills();
      if (!$("#admin").hidden) {
        A.draft = clone(CFG);
        A.dirty = false;
        renderAdmin();
      }
    });
    const timer = setTimeout(() => {
      if (!Store.live) {
        Store.slow = true;
        renderModePills();
      }
    }, 10000);
    fs.doc("config/main").onSnapshot(
      (s) => {
        CFG = mergeCfg(s.exists ? s.data() : null);
        renderAll();
      },
      () => {},
    );
    fs.collection("photos").onSnapshot(
      (s) => {
        const m = {};
        s.forEach((d) => {
          const v = (d.data() || {}).src;
          if (typeof v === "string" && v.startsWith("data:image/")) m[d.id] = v;
        });
        PHOTOS = m;
        renderAll();
      },
      () => {},
    );
    fs.collection("slots")
      .where("date", ">=", nowBog().date)
      .onSnapshot(
        (snap) => {
          const m = {};
          snap.forEach((d) => {
            m[d.id] = d.data();
          });
          SLOTS = m;
          if (!snap.metadata.fromCache) {
            Store.live = true;
            Store.slow = false;
            clearTimeout(timer);
          }
          renderModePills();
          onSlots();
        },
        () => {
          clearTimeout(timer);
          Store.fsError = true;
          renderModePills();
        },
      );
  }

  // initStore(): punto de arranque. Elige Firebase, Claude o modo local.
  async function initStore() {
    if (fbReady()) {
      startFirebase();
      return;
    }
    const c = window.claude;
    if (!c || typeof c.use !== "function") {
      startLocal();
      return;
    }
    setMode("connecting");
    let db = null;
    try {
      db = await c.use("db");
    } catch (e) {}
    if (!db) {
      startLocal();
      return;
    }
    Store.db = db;
    let user = null;
    try {
      user = await c.use("user");
    } catch (e) {}
    if (user) {
      Store.uid = await user.id();
      Store.canAdmin = await user.canEdit();
      Store.canWrite = await user.can("data.write");
    }
    if (Store.canAdmin) {
      try {
        Store.assets = await c.use("assets");
      } catch (e) {}
    }
    setMode("db");
    renderAll();
    const timer = setTimeout(() => {
      if (Store.mode === "db" && !Store.live) setMode("slow");
    }, 10000);
    db.doc("config/main").onSnapshot(
      (s) => {
        CFG = mergeCfg(s.exists ? s.data() : null);
        renderAll();
      },
      () => {},
    );
    db.collection("slots")
      .where("date", ">=", nowBog().date)
      .onSnapshot(
        (snap) => {
          const m = {};
          snap.docs.forEach((d) => {
            m[d.id] = d.data();
          });
          SLOTS = m;
          if (!snap.metadata.fromCache) {
            Store.live = true;
            clearTimeout(timer);
            if (Store.mode === "slow") setMode("db");
            renderModePills();
          }
          onSlots();
        },
        (err) => {
          clearTimeout(timer);
          setMode("error");
        },
      );
  }

  // claimCells(): APARTA los bloques de una cita.
  // En Firebase se escribe todo en un solo lote (batch). Si cualquiera de los bloques ya existe,
  // las reglas de firestore.rules rechazan el lote completo: así nunca hay reservas duplicadas.
  // info = datos de contacto del cliente (se guardan aparte, solo el admin los puede leer).
  async function claimCells(cells, body, info) {
    if (Store.fs) {
      // un solo lote atómico: si alguna celda ya existe, las reglas lo rechazan todo
      const fs = Store.fs,
        batch = fs.batch();
      cells.forEach((c, i) =>
        batch.set(fs.collection("slots").doc(c), Object.assign({}, body, { main: i === 0 })),
      );
      if (info) batch.set(fs.collection("clients").doc(body.bookingId), info);
      try {
        await batch.commit();
        return { ok: true };
      } catch (e) {
        return { ok: false, reason: e && e.code === "permission-denied" ? "taken" : "error" };
      }
    }
    if (Store.mode === "local") {
      const cur = LS.get("slots", {});
      if (cells.some((c) => cur[c])) return { ok: false, reason: "taken" };
      cells.forEach((c, i) => (cur[c] = Object.assign({}, body, { main: i === 0 })));
      if (!LS.set("slots", cur)) return { ok: false, reason: "storage" };
      SLOTS = cur;
      onSlots();
      return { ok: true };
    }
    const db = Store.db,
      holder = Store.uid || "t" + uid8();
    const refs = cells.map((c) => db.doc("slots/" + c));
    const leases = await Promise.all(refs.map((r) => r.acquire({ holder, ttlMs: 10000 })));
    if (leases.some((l) => !l.acquired)) return { ok: false, reason: "busy" };
    const snaps = await Promise.all(refs.map((r) => r.get()));
    if (snaps.some((s) => s.exists)) return { ok: false, reason: "taken" };
    await Promise.all(refs.map((r, i) => r.set(Object.assign({}, body, { main: i === 0 }))));
    return { ok: true };
  }
  // releaseCells(): libera bloques (cancelar cita o quitar un bloqueo). Solo administrador.
  async function releaseCells(cells) {
    if (Store.fs) {
      const b = Store.fs.batch();
      cells.forEach((c) => b.delete(Store.fs.collection("slots").doc(c)));
      await b.commit();
      return;
    }
    if (Store.mode === "local") {
      const cur = LS.get("slots", {});
      cells.forEach((c) => delete cur[c]);
      LS.set("slots", cur);
      SLOTS = cur;
      onSlots();
      return;
    }
    await Promise.all(cells.map((c) => Store.db.doc("slots/" + c).delete()));
  }
  // markDone(): marca una cita como atendida o pendiente.
  async function markDone(cellId, done) {
    if (Store.fs) {
      await Store.fs
        .collection("slots")
        .doc(cellId)
        .update({ status: done ? "done" : "booked" });
      return;
    }
    if (Store.mode === "local") {
      const cur = LS.get("slots", {});
      if (cur[cellId]) {
        cur[cellId].status = done ? "done" : "booked";
        LS.set("slots", cur);
        SLOTS = cur;
        onSlots();
      }
      return;
    }
    await Store.db.doc("slots/" + cellId).update({ status: done ? "done" : "booked" });
  }
  async function saveClient(bookingId, info) {
    if (Store.fs) return; // ya se guardó junto con la reserva
    if (Store.mode === "local") {
      const c = LS.get("clients", {});
      c[bookingId] = info;
      LS.set("clients", c);
      return;
    }
    if (!Store.uid) return;
    await Store.db.doc(`clients/${Store.uid}/bk/${bookingId}`).set(info);
  }
  const clientCache = {};
  // getClient(): lee nombre y celular de una cita (solo el administrador tiene permiso).
  async function getClient(uid, bookingId) {
    const key = uid + "|" + bookingId;
    if (clientCache[key]) return clientCache[key];
    let v = null;
    if (Store.fs) {
      try {
        const s = await Store.fs.collection("clients").doc(bookingId).get();
        v = s.exists ? s.data() : null;
      } catch (e) {}
    } else if (Store.mode === "local") {
      v = LS.get("clients", {})[bookingId] || null;
    } else if (uid) {
      try {
        const s = await Store.db.doc(`clients/${uid}/bk/${bookingId}`).get();
        v = s.exists ? s.data() : null;
      } catch (e) {}
    }
    clientCache[key] = v;
    return v;
  }
  // saveConfig(): guarda los cambios del panel (servicios, precios, horarios, fotos...).
  async function saveConfig(next) {
    if (Store.fs) {
      await Store.fs.doc("config/main").set(next);
      return;
    }
    if (Store.mode === "local") {
      if (!LS.set("config", next)) throw new Error("storage");
      CFG = mergeCfg(next);
      renderAll();
      return;
    }
    await Store.db.doc("config/main").set(next);
  }
  // uploadImage(): reduce la foto y la guarda. En Firebase se guarda comprimida en la colección
  // "photos" (no requiere plan de pago) y se referencia como "ph:ID".
  async function uploadImage(file) {
    if (Store.fs) {
      // fotos comprimidas guardadas en Firestore (no requiere plan de pago)
      let q = 0.75,
        max = 1100,
        url = "";
      for (let i = 0; i < 4; i++) {
        const b = await downscale(file, max, q);
        url = await new Promise((res, rej) => {
          const fr = new FileReader();
          fr.onload = () => res(fr.result);
          fr.onerror = rej;
          fr.readAsDataURL(b);
        });
        if (url.length < 850000) break;
        max = Math.round(max * 0.8);
        q -= 0.1;
      }
      const id = "p" + uid8().toLowerCase();
      await Store.fs.collection("photos").doc(id).set({ src: url, createdAt: new Date().toISOString() });
      PHOTOS[id] = url;
      return "ph:" + id;
    }
    const blob = await downscale(
      file,
      Store.mode === "local" ? 1000 : 1800,
      Store.mode === "local" ? 0.78 : 0.86,
    );
    if (Store.mode !== "local" && Store.assets) {
      const r = await Store.assets.upload(blob);
      return "/_blob/" + r.id;
    }
    return await new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(fr.result);
      fr.onerror = rej;
      fr.readAsDataURL(blob);
    });
  }
  // downscale(): redimensiona una imagen en el navegador y la convierte a JPG.
  function downscale(file, max, q) {
    return new Promise((res, rej) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const cv = document.createElement("canvas");
        cv.width = Math.round(img.width * k);
        cv.height = Math.round(img.height * k);
        cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url);
        cv.toBlob((b) => (b ? res(b) : rej(new Error("img"))), "image/jpeg", q);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        rej(new Error("img"));
      };
      img.src = url;
    });
  }


  /* ==========================================================================
     4. DISPONIBILIDAD
     Calcula qué horas se pueden reservar según: horario de la barbería, días de
     descanso de cada barbero, duración del servicio y bloques ya ocupados.
     ========================================================================== */
  const cellId = (b, d, m) => `${b}_${d}_${hm4(m)}`;
  const cellsOf = (b, d, start, dur) => {
    const out = [];
    for (let m = start; m < start + dur; m += STEP) out.push(cellId(b, d, m));
    return out;
  };
  const roundDur = (d) => Math.ceil(d / STEP) * STEP;
  function hoursFor(ds) {
    const h = CFG.hours[wday(ds)];
    return h && h[0] && h[1] ? [toMin(h[0]), toMin(h[1])] : null;
  }
  function barberWorks(b, ds) {
    return b && b.active !== false && !(b.off || []).includes(wday(ds)) && !!hoursFor(ds);
  }
  // ¿Está libre este barbero desde "start" durante "dur" minutos?
  function barberFree(b, ds, start, dur) {
    if (!barberWorks(b, ds)) return false;
    const [o, c] = hoursFor(ds);
    if (start < o || start + dur > c) return false;
    return cellsOf(b.id, ds, start, dur).every((id) => !SLOTS[id]);
  }
  // Lista de horas de un día con su estado: libre, ocupada o ya pasó.
  // barberId = "any" significa "sin preferencia" (libre si al menos un barbero lo está).
  function slotList(ds, serviceId, barberId) {
    const s = svcById(serviceId),
      h = hoursFor(ds);
    if (!s || !h) return [];
    const dur = roundDur(s.dur),
      now = nowBog(),
      out = [];
    for (let m = h[0]; m + dur <= h[1]; m += STEP) {
      const past = ds === now.date && m < now.min + LEAD;
      const pool = barberId === "any" ? activeBarbers() : [barById(barberId)].filter(Boolean);
      const free = !past && pool.some((b) => barberFree(b, ds, m, dur));
      out.push({ m, free, past });
    }
    return out;
  }
  function dayHasAny(ds, serviceId, barberId) {
    return slotList(ds, serviceId, barberId).some((x) => x.free);
  }
  // Con "sin preferencia", asigna el barbero libre con menos citas ese día.
  function pickBarberFor(ds, m, serviceId) {
    const s = svcById(serviceId);
    const free = activeBarbers().filter((b) => barberFree(b, ds, m, roundDur(s.dur)));
    if (!free.length) return null;
    const load = (b) => Object.values(SLOTS).filter((x) => x.barberId === b.id && x.date === ds).length; // reparte la carga
    return free.sort((a, b) => load(a) - load(b))[0];
  }


  /* ==========================================================================
     5. PINTAR LA PÁGINA
     Funciones que generan el HTML de cada sección a partir de CFG.
     ========================================================================== */
  // art(): ilustración dorada que se muestra cuando aún no hay foto.
  function art(iconId, i, tag) {
    const gx = [70, 30, 60, 80, 40, 55][i % 6],
      gy = [30, 70, 20, 60, 40, 80][i % 6],
      ga = [125, 60, 150, 100, 35, 170][i % 6],
      gr = [-8, 10, -14, 6, -4, 12][i % 6];
    return `<div class="ph" style="--gx:${gx}%;--gy:${gy}%;--ga:${ga}deg;--gr:${gr}deg">${icon(iconId)}${tag ? `<span class="tag">${esc(tag)}</span>` : ""}</div>`;
  }
  // pic(): muestra la foto si existe; si no, la ilustración.
  function pic(src, alt, iconId, i, tag) {
    const s = safeSrc(src);
    return s
      ? `<img src="${esc(s)}" alt="${esc(alt)}" loading="lazy" decoding="async">`
      : art(iconId, i, tag);
  }

  function renderServices() {
    $("#svcGrid").innerHTML = activeServices()
      .map(
        (s, i) => `
    <article class="svc${s.vip ? " vip" : ""}">
      <div class="media">${s.vip ? '<span class="badge">La experiencia completa</span>' : ""}${pic(s.photo, s.name, s.icon || "scissors", i)}</div>
      <div class="svc-body">
        <h3>${esc(s.name)}</h3>
        <p>${esc(s.desc)}</p>
        <div class="svc-meta"><span class="mono">${icon("clock")} ${esc(s.dur)} min</span><span class="price">${money(s.price)}</span></div>
        <div class="svc-actions"><button class="btn sm${s.vip ? "" : " ghost"}" data-book-service="${esc(s.id)}">Reservar este servicio</button></div>
      </div>
    </article>`,
      )
      .join("");
    $$(".svc-meta .mono svg").forEach((x) => {
      x.style.cssText = "width:14px;height:14px;vertical-align:-2px;margin-right:4px";
    });
  }
  function renderBarbers() {
    const bs = activeBarbers();
    $("#factBarbers").textContent = bs.length;
    $("#barGrid").innerHTML = bs
      .map(
        (b, i) => `
    <article class="bar">
      <div class="media"><div class="yrs"><b>${esc(b.years)}</b><span>años</span></div>${pic(b.photo, b.name, "user", i + 2)}</div>
      <div><h3>${esc(b.name)}</h3><p class="spec">${esc(b.spec)} · ${esc(b.years)} años de experiencia</p></div>
      <button class="btn ghost sm" data-book-barber="${esc(b.id)}">Reservar con ${esc(b.name.split(" ")[0])}</button>
    </article>`,
      )
      .join("");
  }
  function renderGallery() {
    const g = CFG.gallery || [];
    $("#gal").innerHTML = g
      .map(
        (it, i) =>
          `<button type="button" data-lb="${i}" aria-label="Ampliar: ${esc(it.cap)}">${pic(it.src, it.cap, it.icon || "scissors", i + 1)}<span class="cap">${esc(it.cap)}</span></button>`,
      )
      .join("");
  }
  function renderQuotes() {
    const q = CFG.testimonials || [];
    $("#quotes").innerHTML = q
      .map((t) => {
        const n = Math.max(1, Math.min(5, Number(t.stars) || 5));
        return `
    <article class="quote">
      <div class="stars" aria-label="${n} de 5 estrellas">${[1, 2, 3, 4, 5].map((k) => icon("star", k > n ? "dim" : "")).join("")}</div>
      <blockquote>${esc(t.text)}</blockquote>
      <footer><span class="av" aria-hidden="true">${esc((t.name || "?").trim().charAt(0))}</span><div><b>${esc(t.name)}</b><span>${esc(t.meta || "Cliente")}</span></div></footer>
    </article>`;
      })
      .join("");
    $("#sampleNote").textContent = CFG.testimonialsSample
      ? "Opiniones de ejemplo · reemplázalas desde el panel"
      : "";
  }
  function hoursText(h) {
    return h && h[0] ? `${fmtTime(toMin(h[0]))} – ${fmtTime(toMin(h[1]))}` : "Cerrado";
  }
  // Datos del negocio: dirección, mapa, WhatsApp, horarios, redes y portada.
  function renderShop() {
    const sh = CFG.shop,
      now = nowBog(),
      wd = wday(now.date),
      h = hoursFor(now.date);
    $("#heroCity").textContent = sh.city;
    $("#addr").textContent = sh.address + ", " + sh.city;
    $("#addrRef").textContent = sh.addressRef || "";
    const maps =
      "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(sh.maps || sh.address);
    $("#mapLink").href = maps;
    $("#routeBtn").href =
      "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(sh.maps || sh.address);
    const wa = waLink(sh.whatsapp, `Hola ${sh.name}, quiero información para agendar una cita.`);
    $("#waBubble").href = wa;
    $("#phoneTxt").textContent = fmtPhone(sh.whatsapp);
    const order = [1, 2, 3, 4, 5, 6, 0];
    $("#hoursTbl").innerHTML = order
      .map(
        (d) =>
          `<tr class="${d === wd ? "today" : ""}"><td>${DAYS[d]}</td><td>${hoursText(CFG.hours[d])}</td></tr>`,
      )
      .join("");
    const open = h && now.min >= h[0] && now.min < h[1];
    const pill = $("#openPill");
    pill.className = "pill " + (open ? "on" : "off");
    pill.innerHTML = `<i></i>${open ? "Abierto ahora" : "Cerrado ahora"}`;
    $("#factOpen").textContent = h
      ? `${hhmm(h[0]).replace(/^0/, "")}–${hhmm(h[1]).replace(/^0/, "")}`
      : "Cerrado";
    $("#factOpenLbl").textContent = open ? "Abierto hoy" : "Horario de hoy";
    $("#fAddr").textContent = sh.address + ", " + sh.city;
    $("#fPhone").textContent = fmtPhone(sh.whatsapp);
    $("#fMail").textContent = sh.email;
    $("#fHours").innerHTML = [
      ["Lun – Vie", CFG.hours[1]],
      ["Sábado", CFG.hours[6]],
      ["Domingo", CFG.hours[0]],
    ]
      .map(([l, h]) => `<li>${l} · ${hoursText(h)}</li>`)
      .join("");
    const soc = [
      ["instagram", "ig", "Instagram"],
      ["tiktok", "tt", "TikTok"],
      ["facebook", "fb", "Facebook"],
    ].filter(([k]) => /^https:\/\//.test(sh[k] || ""));
    $("#socials").innerHTML = soc
      .map(
        ([k, ic, l]) =>
          `<a href="${esc(sh[k])}" target="_blank" rel="noopener" aria-label="${l}">${icon(ic)}</a>`,
      )
      .join("");
    const hb = $("#heroBg"),
      hs = safeSrc(sh.hero),
      cur = hb.querySelector("img");
    if (hs) {
      if (!cur || cur.getAttribute("src") !== hs) {
        hb.querySelector(".hero-art")?.remove();
        hb.innerHTML = `<img src="${esc(hs)}" alt="" fetchpriority="high">`;
      }
    } else if (cur) {
      hb.innerHTML = HERO_ART;
    }
  }
  // Etiqueta de estado ("Disponibilidad en vivo", "Modo local"...) y botón de acceso al panel.
  function renderModePills() {
    const m = Store.fsError ? "error" : Store.slow && Store.mode === "fb" ? "slow" : Store.mode,
      map = {
        fb: [Store.live ? "on" : "wait", Store.live ? "Disponibilidad en vivo" : "Sincronizando…"],
        init: ["wait", "Cargando…"],
        connecting: ["wait", "Conectando agenda…"],
        db: [Store.live ? "on" : "wait", Store.live ? "Disponibilidad en vivo" : "Sincronizando…"],
        slow: ["off", "Agenda sin conexión"],
        error: ["off", "Agenda no disponible"],
        local: ["on", "Modo local · este navegador"],
      };
    const [cls, txt] = map[m] || map.init;
    $$("[data-mode-pill]").forEach((p) => {
      p.className = "pill " + cls;
      p.innerHTML = `<i></i>${txt}`;
    });
    const ap = $("#adminMode");
    if (ap) {
      ap.className = "pill " + cls;
      ap.innerHTML = `<i></i>${txt}`;
    }
    // Con Firebase el botón siempre se ve: la contraseña la verifica Firebase. En modo local solo con #admin.
    const al = $("#adminLink");
    al.hidden = Store.fs ? false : Store.mode === "local" ? !ADMIN_URL : !Store.canAdmin;
    al.innerHTML =
      Store.fs && !Store.user
        ? `${icon("lock")} Acceso administrador`
        : `${icon("lock")} Panel administrativo`;
    const lo = $("#logoutBtn");
    if (lo) lo.hidden = !(Store.fs && Store.user);
  }
  // Vuelve a pintar todas las secciones (se llama cuando cambia el contenido).
  function renderAll() {
    renderServices();
    renderBarbers();
    renderGallery();
    renderQuotes();
    renderShop();
    renderBooking();
    renderModePills();
    if (!$("#admin").hidden) renderAdmin();
  }
  // Se ejecuta cada vez que cambia la agenda. Si alguien tomó la hora que el cliente
  // tenía elegida, lo devuelve al paso de fecha y hora con un aviso.
  function onSlots() {
    if (B.time != null && B.step >= 3 && !B.done) {
      const still = slotList(B.date, B.service, B.barber).find((x) => x.m === B.time);
      if (!still || !still.free) {
        B.lost = true;
        B.time = null;
        if (B.step > 3) B.step = 3;
      }
    }
    renderBooking();
    if (!$("#admin").hidden) renderAdmin();
  }


  /* ==========================================================================
     6. FLUJO DE RESERVA
     Pasos: 1 Servicio -> 2 Barbero -> 3 Fecha y hora -> 4 Datos -> 5 Confirmar.
     ========================================================================== */
  // B: estado de la reserva en curso (lo que el cliente va eligiendo).
  const B = {
    step: 1,
    service: null,
    barber: null,
    date: null,
    time: null,
    name: "",
    phone: "",
    notes: "",
    consent: false,
    errors: {},
    done: null,
    lost: false,
    busy: false,
    dateOffset: 0,
    failMsg: "",
  };
  const STEPS = [["Servicio"], ["Barbero"], ["Fecha y hora"], ["Tus datos"], ["Confirmar"]];
  function stepValid(n) {
    if (n === 1) return !!B.service;
    if (n === 2) return !!B.barber;
    if (n === 3) return !!B.date && B.time != null;
    if (n === 4) return Object.keys(validate()).length === 0;
    return true;
  }
  function maxReach() {
    let n = 1;
    while (n < 5 && stepValid(n)) n++;
    return n;
  }
  // Validación del formulario: nombre, celular colombiano (10 dígitos que empiezan por 3)
  // o número internacional con +, y autorización de datos.
  function validate() {
    const e = {};
    const name = B.name.trim();
    if (name.length < 3) e.name = "Escribe tu nombre y apellido.";
    else if (!/^[\p{L}][\p{L}' .-]+$/u.test(name)) e.name = "Usa solo letras en el nombre.";
    const d = B.phone.replace(/\D/g, "");
    if (!d) e.phone = "Necesitamos tu celular para confirmar por WhatsApp.";
    else if (
      !(
        /^3\d{9}$/.test(d) ||
        /^573\d{9}$/.test(d) ||
        (B.phone.trim().startsWith("+") && d.length >= 8 && d.length <= 15)
      )
    )
      e.phone = "Escribe un celular de 10 dígitos que empiece por 3, o incluye el indicativo (+).";
    if (!B.consent) e.consent = "Acepta el tratamiento de datos para continuar.";
    return e;
  }
  function normPhone(p) {
    const d = p.replace(/\D/g, "");
    if (/^3\d{9}$/.test(d)) return "57" + d;
    return d;
  }
  function goStep(n) {
    B.step = Math.max(1, Math.min(n, maxReach()));
    B.lost = B.lost && B.step === 3;
    renderBooking();
    if (!$("#bkModal").hidden) {
      $("#bkModal").scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    const p = $("#bookPanel");
    const r = p.getBoundingClientRect();
    if (r.top < 0 || r.top > innerHeight * 0.6)
      p.scrollIntoView({
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        block: "start",
      });
  }

  function renderSteps() {
    const reach = maxReach();
    $("#steps").innerHTML = STEPS.map(([l], i) => {
      const n = i + 1,
        cur = n === B.step,
        done = n < B.step && stepValid(n);
      return `<button type="button" role="listitem" data-step="${n}" ${cur ? 'aria-current="step"' : ""} class="${done ? "done" : ""}" ${n > reach || B.done ? "disabled" : ""}><span class="n">${done ? "✓" : n}</span>${l}</button>`;
    }).join("");
  }
  // Resumen tipo tiquete que se actualiza mientras el cliente elige.
  function renderTicket() {
    const s = svcById(B.service),
      b = B.barber === "any" ? { name: "Primer barbero disponible" } : barById(B.barber);
    const row = (k, v) => `<dt>${k}</dt><dd class="${v ? "" : "muted"}">${v ? esc(v) : "Por elegir"}</dd>`;
    const done = B.done;
    $("#ticket").innerHTML = `
    ${done ? `<div class="stamp">CONFIR-<br>MADA</div>` : ""}
    <div class="tk-head"><div><b>GOD'S PLAN</b><span>${done ? "Reserva " + esc(done.code) : "Tu reserva"}</span></div>${done ? "" : `<span class="pill" data-mode-pill style="color:#6b665c;border-color:#cfcabe"><i></i></span>`}</div>
    <dl>
      ${row("Servicio", s && s.name)}
      ${row("Barbero", done ? done.barberName : b && b.name)}
      ${row("Fecha", B.date && fmtDate(B.date, true))}
      ${row("Hora", B.time != null ? fmtTime(B.time) : "")}
      ${row("Duración", s ? s.dur + " min" : "")}
      ${B.name.trim() && B.step >= 4 ? row("Cliente", B.name.trim()) : ""}
    </dl>
    <div class="total"><span>Total</span><b>${s ? money(s.price) : "—"}</b></div>
    <p class="fine">Pagas en la barbería: efectivo, tarjeta o Nequi. Si no puedes asistir, avísanos por WhatsApp con 2 horas de anticipación.</p>`;
    renderModePills();
  }
  // Dibuja el paso actual de la reserva dentro de #stepBody.
  function renderBooking() {
    renderSteps();
    renderTicket();
    const body = $("#stepBody");
    if (B.done) {
      body.innerHTML = successHTML();
      return;
    }
    let h = "";
    if (B.step === 1) {
      h = `<div class="step-title"><h3>Elige tu servicio</h3><span class="eyebrow">Paso 1 de 5</span></div>
    <div class="opts">${activeServices()
      .map(
        (s) =>
          `<button type="button" class="opt" data-pick-service="${esc(s.id)}" aria-pressed="${B.service === s.id}"><span class="ic">${icon(s.icon || "scissors")}</span><span class="t"><b>${esc(s.name)}</b><span>${esc(s.dur)} min</span></span><span class="pr">${money(s.price)}</span></button>`,
      )
      .join("")}</div>`;
    }
    if (B.step === 2) {
      h = `<div class="step-title"><h3>¿Con quién?</h3><span class="eyebrow">Paso 2 de 5</span></div>
    <div class="opts"><button type="button" class="opt" data-pick-barber="any" aria-pressed="${B.barber === "any"}"><span class="ic">${icon("any")}</span><span class="t"><b>Sin preferencia</b><span>Más horarios disponibles</span></span></button>
    ${activeBarbers()
      .map((b, i) => {
        const s = safeSrc(b.photo);
        return `<button type="button" class="opt" data-pick-barber="${esc(b.id)}" aria-pressed="${B.barber === b.id}"><span class="ic">${s ? `<img src="${esc(s)}" alt="">` : icon("user")}</span><span class="t"><b>${esc(b.name)}</b><span>${esc(b.spec)}</span></span></button>`;
      })
      .join("")}</div>
    ${navHTML()}`;
    }
    if (B.step === 3) {
      const today = nowBog().date,
        days = [];
      for (let i = 0; i < WINDOW_DAYS; i++) days.push(addDays(today, i));
      if (!B.date) {
        B.date = days.find((d) => dayHasAny(d, B.service, B.barber)) || today;
      }
      const list = slotList(B.date, B.service, B.barber);
      const groups = [
        ["Mañana", (x) => x.m < 720],
        ["Tarde", (x) => x.m >= 720 && x.m < 1020],
        ["Noche", (x) => x.m >= 1020],
      ];
      const anyFree = list.some((x) => x.free);
      const off = !hoursFor(B.date)
        ? "La barbería está cerrada este día."
        : B.barber !== "any" && !barberWorks(barById(B.barber), B.date)
          ? `${esc(barById(B.barber).name.split(" ")[0])} descansa este día. Prueba otra fecha o elige “Sin preferencia”.`
          : "";
      h = `<div class="step-title"><h3>Fecha y hora</h3><div class="date-nav"><button type="button" class="icon-btn" data-dates="-1" aria-label="Fechas anteriores">${icon("left")}</button><button type="button" class="icon-btn" data-dates="1" aria-label="Más fechas">${icon("right")}</button></div></div>
    ${B.lost ? `<div class="notice">${icon("alert")}<div>Otra persona acaba de tomar ese horario. Elige otro, todavía hay espacios.</div></div>` : ""}
    <div class="dates" id="dates">${days
      .map((d) => {
        const [, m, dd] = d.split("-").map(Number);
        const can = dayHasAny(d, B.service, B.barber);
        return `<button type="button" class="date" data-pick-date="${d}" aria-pressed="${B.date === d}" ${can ? "" : "disabled"} aria-label="${fmtDate(d, true)}${can ? "" : ", sin horarios"}"><span>${d === today ? "Hoy" : DAYS_S[wday(d)]}</span><b>${dd}</b><span>${MONTHS[m - 1].slice(0, 3)}</span></button>`;
      })
      .join("")}</div>
    <p style="color:var(--mist);font-size:14px">Horarios para el <strong style="color:var(--bone)">${fmtDate(B.date, true)}</strong> · servicio de ${esc(svcById(B.service).dur)} min</p>
    ${
      off
        ? `<div class="empty" style="margin-top:18px">${off}</div>`
        : !anyFree
          ? `<div class="empty" style="margin-top:18px">No quedan horarios este día. Elige otra fecha.</div>`
          : groups
              .map(([g, f]) => {
                const it = list.filter(f);
                if (!it.length) return "";
                return `<div class="slot-group"><h4>${g}</h4><div class="slots">${it.map((x) => `<button type="button" class="slot" data-pick-time="${x.m}" aria-pressed="${B.time === x.m}" ${x.free ? "" : "disabled"} aria-label="${fmtTime(x.m)}${x.free ? "" : x.past ? ", ya pasó" : ", ocupado"}">${fmtTime(x.m)}</button>`).join("")}</div></div>`;
              })
              .join("")
    }
    <div class="legend" style="margin-top:18px"><span><i></i>Disponible</span><span><i class="busy"></i>Ocupado</span><span><i class="sel"></i>Tu elección</span></div>
    ${navHTML()}`;
    }
    if (B.step === 4) {
      const e = B.errors,
        f = (id, lbl, type, val, ac, extra = "") =>
          `<div class="field${id === "notes" ? " full" : ""}"><label for="f-${id}">${lbl}</label><input id="f-${id}" name="${id}" type="${type}" value="${esc(val)}" autocomplete="${ac}" ${e[id] ? 'aria-invalid="true"' : ""} aria-describedby="e-${id}" ${extra}><span class="err" id="e-${id}">${esc(e[id] || "")}</span></div>`;
      h = `<div class="step-title"><h3>Tus datos</h3><span class="eyebrow">Paso 4 de 5</span></div>
    <form class="form" id="dataForm" novalidate>
      ${f("name", "Nombre y apellido", "text", B.name, "name", 'maxlength="60" required')}
      ${f("phone", "Celular (WhatsApp)", "tel", B.phone, "tel", 'inputmode="tel" maxlength="20" placeholder="300 123 4567" required')}
      <div class="field full"><label for="f-notes">Notas para tu barbero (opcional)</label><textarea id="f-notes" name="notes" maxlength="240" placeholder="Ej.: quiero mantener el largo arriba">${esc(B.notes)}</textarea></div>
      <div class="full"><label class="check"><input type="checkbox" id="f-consent" ${B.consent ? "checked" : ""}> Acepto que God's Plan use estos datos solo para gestionar mi cita y enviarme la confirmación por WhatsApp.</label><span class="err" id="e-consent" style="color:var(--bad);font-size:13px">${esc(e.consent || "")}</span></div>
    </form>
    ${navHTML("Revisar reserva")}`;
    }
    if (B.step === 5) {
      const s = svcById(B.service),
        bn = B.barber === "any" ? "Primer barbero disponible" : barById(B.barber).name;
      const blocked = Store.mode === "db" && (!Store.uid || Store.canWrite === false);
      h = `<div class="step-title"><h3>Revisa y confirma</h3><span class="eyebrow">Paso 5 de 5</span></div>
    ${B.failMsg ? `<div class="notice">${icon("alert")}<div>${esc(B.failMsg)}</div></div>` : ""}
    ${blocked ? `<div class="notice info">${icon("alert")}<div>Tu sesión no puede guardar reservas en esta agenda. Envía la solicitud por WhatsApp y te confirmamos en minutos.</div></div>` : ""}
    <dl style="display:grid;grid-template-columns:auto 1fr;gap:14px 24px;margin:0;font-size:16px">
      <dt style="color:var(--mist)">Servicio</dt><dd style="margin:0">${esc(s.name)} · ${money(s.price)}</dd>
      <dt style="color:var(--mist)">Barbero</dt><dd style="margin:0">${esc(bn)}</dd>
      <dt style="color:var(--mist)">Cuándo</dt><dd style="margin:0">${fmtDate(B.date, true)}, ${fmtTime(B.time)} (${esc(s.dur)} min)</dd>
      <dt style="color:var(--mist)">A nombre de</dt><dd style="margin:0;overflow-wrap:anywhere">${esc(B.name.trim())}<br><span class="mono" style="color:var(--mist);font-size:14px">${esc(fmtPhone(normPhone(B.phone)))}</span></dd>
      ${B.notes.trim() ? `<dt style="color:var(--mist)">Notas</dt><dd style="margin:0;overflow-wrap:anywhere">${esc(B.notes.trim())}</dd>` : ""}
    </dl>
    <div class="step-foot"><button type="button" class="btn ghost sm" data-back>${icon("left")} Cambiar algo</button>
      ${
        blocked
          ? `<a class="btn wa" href="${esc(waLink(CFG.shop.whatsapp, requestText()))}" target="_blank" rel="noopener">${icon("wa")} Solicitar por WhatsApp</a>`
          : `<button type="button" class="btn" id="confirmBtn" ${B.busy ? "disabled" : ""}>${B.busy ? "Reservando…" : "Confirmar reserva"} ${B.busy ? "" : icon("check")}</button>`
      }
    </div>`;
    }
    body.innerHTML = h;
    if (B.step === 3) {
      const sel = $(".date[aria-pressed=true]");
      if (sel) {
        const c = $("#dates");
        c.scrollLeft = Math.max(0, sel.offsetLeft - c.offsetLeft - 12);
      }
    }
  }
  function navHTML(next = "Continuar") {
    return `<div class="step-foot"><button type="button" class="btn ghost sm" data-back>${icon("left")} Atrás</button><button type="button" class="btn" data-next ${B.step < 4 && !stepValid(B.step) ? "disabled" : ""}>${next} ${icon("arrow")}</button></div>`;
  }
  function requestText() {
    const s = svcById(B.service),
      bn = B.barber === "any" ? "sin preferencia" : barById(B.barber).name;
    return `Hola ${CFG.shop.name}, quiero reservar:\n• Servicio: ${s.name}\n• Barbero: ${bn}\n• Fecha: ${fmtDate(B.date, true)}\n• Hora: ${fmtTime(B.time)}\n• Nombre: ${B.name.trim()}\n• Celular: ${fmtPhone(normPhone(B.phone))}`;
  }
  function successHTML() {
    const d = B.done;
    const msg = `Hola ${CFG.shop.name}, confirmo mi reserva ${d.code}:\n• ${d.serviceName}\n• Barbero: ${d.barberName}\n• ${fmtDate(d.date, true)}, ${fmtTime(d.time)}\n• A nombre de ${d.name}`;
    return `<div class="success">
    <div class="chk">${icon("check")}</div>
    <h3>¡Listo, ${esc(d.name.split(" ")[0])}!</h3>
    <div class="code">${esc(d.code)}</div>
    <p>${Store.mode === "local" ? `Último paso: envíanos tu reserva con <strong style="color:var(--bone)">${esc(d.barberName)}</strong> para el ${fmtDate(d.date, true)} a las ${fmtTime(d.time)} por WhatsApp. Queda confirmada cuando te respondamos.` : `Tu silla está apartada con <strong style="color:var(--bone)">${esc(d.barberName)}</strong> el ${fmtDate(d.date, true)} a las ${fmtTime(d.time)}. Envíanos el mensaje de confirmación por WhatsApp y te escribimos un recordatorio el día anterior.`}</p>
    <div class="ctas"><a class="btn wa" href="${esc(waLink(CFG.shop.whatsapp, msg))}" target="_blank" rel="noopener">${icon("wa")} Confirmar por WhatsApp</a><button type="button" class="btn ghost" id="againBtn">Hacer otra reserva</button></div>
    <div class="copyline">WhatsApp de la barbería: <span class="mono" style="user-select:all;color:var(--bone)">${esc(fmtPhone(CFG.shop.whatsapp))}</span><button type="button" class="link" id="copyMsg">Copiar mensaje</button></div>
  </div>`;
  }
  // confirmBooking(): valida, vuelve a comprobar que la hora siga libre y aparta los bloques.
  // Si el cliente eligió "sin preferencia" y el barbero se ocupó, intenta con otro libre.
  async function confirmBooking() {
    if (B.busy) return;
    B.errors = validate();
    if (Object.keys(B.errors).length) {
      B.step = 4;
      renderBooking();
      return;
    }
    const s = svcById(B.service),
      dur = roundDur(s.dur);
    let barber = B.barber === "any" ? pickBarberFor(B.date, B.time, B.service) : barById(B.barber);
    if (!barber || !barberFree(barber, B.date, B.time, dur)) {
      B.lost = true;
      B.time = null;
      B.step = 3;
      renderBooking();
      return;
    }
    B.busy = true;
    B.failMsg = "";
    renderBooking();
    const bookingId = "bk-" + uid8().toLowerCase(),
      code = "GP-" + uid8().slice(0, 5);
    const body = {
      bookingId,
      code,
      date: B.date,
      time: hhmm(B.time),
      barberId: barber.id,
      serviceId: s.id,
      dur: s.dur,
      status: "booked",
      uid: Store.uid || "local",
      kind: "booking",
      createdAt: new Date().toISOString(),
    };
    const info = {
      name: B.name.trim(),
      phone: normPhone(B.phone),
      notes: B.notes.trim(),
      code,
      date: B.date,
      time: hhmm(B.time),
      createdAt: body.createdAt,
    };
    let res;
    try {
      res = await claimCells(cellsOf(barber.id, B.date, B.time, dur), body, info);
    } catch (e) {
      res = { ok: false, reason: "error" };
    }
    if (!res.ok && B.barber === "any" && (res.reason === "taken" || res.reason === "busy")) {
      // otro barbero libre a la misma hora
      const alt = activeBarbers().find((b) => b.id !== barber.id && barberFree(b, B.date, B.time, dur));
      if (alt) {
        barber = alt;
        body.barberId = alt.id;
        try {
          res = await claimCells(cellsOf(alt.id, B.date, B.time, dur), body, info);
        } catch (e) {
          res = { ok: false, reason: "error" };
        }
      }
    }
    B.busy = false;
    if (!res.ok) {
      if (res.reason === "taken" || res.reason === "busy") {
        B.lost = true;
        B.time = null;
        B.step = 3;
      } else
        B.failMsg =
          "No pudimos guardar la reserva. Revisa tu conexión e inténtalo de nuevo, o escríbenos por WhatsApp.";
      renderBooking();
      return;
    }
    try {
      await saveClient(bookingId, info);
    } catch (e) {}
    B.done = {
      code,
      name: info.name,
      date: B.date,
      time: B.time,
      serviceName: s.name,
      barberName: barber.name,
      bookingId,
    };
    renderBooking();
    toast("Reserva confirmada · " + code);
  }
  function resetBooking() {
    Object.assign(B, {
      step: 1,
      service: null,
      barber: null,
      date: null,
      time: null,
      notes: "",
      consent: B.consent,
      errors: {},
      done: null,
      lost: false,
      failMsg: "",
    });
    renderBooking();
  }


  /* ==========================================================================
     7. EVENTOS (clics, formularios, teclado)
     Un solo listener de clics para toda la página: revisa los atributos data-*
     del botón pulsado (data-book-service, data-pick-time, data-next...).
     ========================================================================== */
  document.addEventListener("click", (e) => {
    const t = e.target.closest("button,a");
    if (!t) return;
    if (t.hasAttribute("data-go-book")) {
      e.preventDefault();
      closeMenu();
      if (B.done) resetBooking();
      openBooking();
      return;
    }
    if (t.dataset.bookService) {
      B.service = t.dataset.bookService;
      B.done = null;
      B.time = null;
      B.date = null;
      B.step = B.barber ? 3 : 2;
      renderBooking();
      openBooking();
      return;
    }
    if (t.dataset.bookBarber) {
      B.barber = t.dataset.bookBarber;
      B.done = null;
      B.time = null;
      B.date = null;
      B.step = B.service ? 3 : 1;
      renderBooking();
      openBooking();
      return;
    }
    if (t.dataset.pickService) {
      B.service = t.dataset.pickService;
      B.time = null;
      B.date = null;
      renderBooking();
      setTimeout(() => goStep(2), 180);
      return;
    }
    if (t.dataset.pickBarber) {
      B.barber = t.dataset.pickBarber;
      B.time = null;
      B.date = null;
      renderBooking();
      setTimeout(() => goStep(3), 180);
      return;
    }
    if (t.dataset.pickDate) {
      B.date = t.dataset.pickDate;
      B.time = null;
      B.lost = false;
      renderBooking();
      return;
    }
    if (t.dataset.pickTime != null && t.classList.contains("slot")) {
      B.time = Number(t.dataset.pickTime);
      B.lost = false;
      renderBooking();
      return;
    }
    if (t.dataset.dates) {
      const c = $("#dates");
      if (c) c.scrollBy({ left: Number(t.dataset.dates) * c.clientWidth * 0.8, behavior: "smooth" });
      return;
    }
    if (t.dataset.step) {
      goStep(Number(t.dataset.step));
      return;
    }
    if (t.hasAttribute("data-back")) {
      goStep(B.step - 1);
      return;
    }
    if (t.hasAttribute("data-next")) {
      if (B.step === 4) {
        B.errors = validate();
        if (Object.keys(B.errors).length) {
          renderBooking();
          const first = $('[aria-invalid="true"],#f-consent:not(:checked)');
          first && first.focus();
          return;
        }
      }
      goStep(B.step + 1);
      return;
    }
    if (t.id === "confirmBtn") {
      confirmBooking();
      return;
    }
    if (t.id === "againBtn") {
      resetBooking();
      return;
    }
    if (t.id === "copyMsg") {
      const d = B.done;
      copyText(
        `Hola ${CFG.shop.name}, confirmo mi reserva ${d.code}: ${d.serviceName} con ${d.barberName}, ${fmtDate(d.date, true)} ${fmtTime(d.time)}. A nombre de ${d.name}.`,
      );
      return;
    }
    if (t.dataset.lb != null) {
      openLb(Number(t.dataset.lb));
      return;
    }
  });
  document.addEventListener("input", (e) => {
    const el = e.target;
    if (!el.closest("#dataForm")) return;
    if (el.id === "f-consent") B.consent = el.checked;
    else if (el.name) B[el.name] = el.value;
    if (B.errors[el.name || "consent"]) {
      const v = validate();
      const k = el.id === "f-consent" ? "consent" : el.name;
      if (!v[k]) {
        delete B.errors[k];
        el.removeAttribute("aria-invalid");
        const er = $("#e-" + k);
        if (er) er.textContent = "";
      }
    }
    const nx = $("[data-next]");
    if (nx) nx.disabled = false;
  });
  document.addEventListener("change", (e) => {
    if (e.target.id === "f-consent") {
      B.consent = e.target.checked;
      if (B.consent) {
        delete B.errors.consent;
        $("#e-consent").textContent = "";
      }
    }
  });
  document.addEventListener("focusout", (e) => {
    const el = e.target;
    if (!el.closest || !el.closest("#dataForm") || !el.name || el.name === "notes") return;
    if (!String(B[el.name]).trim()) return;
    const v = validate();
    const er = $("#e-" + el.name);
    if (v[el.name]) {
      B.errors[el.name] = v[el.name];
      el.setAttribute("aria-invalid", "true");
      if (er) er.textContent = v[el.name];
    }
  });
  document.addEventListener("submit", (e) => {
    e.preventDefault();
  });

  /* --- Ventana de reserva -----------------------------------------------------
     Todos los botones "Reservar" abren una ventana encima de la página.
     El mismo formulario se mueve a la ventana y vuelve a su sección al cerrar.
     ------------------------------------------------------------------------- */
  let bkLast = null;
  function openBooking() {
    const m = $("#bkModal");
    if (!m.hidden) {
      m.scrollTop = 0;
      return;
    }
    bkLast = document.activeElement;
    $("#bkSlot").appendChild($("#bookBox"));
    m.hidden = false;
    m.scrollTop = 0;
    document.body.style.overflow = "hidden";
    setTimeout(() => {
      const f = $("#stepBody button:not([disabled])") || $("#bkClose");
      f && f.focus({ preventScroll: true });
    }, 60);
  }
  function closeBooking() {
    const m = $("#bkModal");
    if (m.hidden) return;
    $("#bookHome").appendChild($("#bookBox"));
    m.hidden = true;
    document.body.style.overflow = "";
    bkLast && bkLast.focus && bkLast.focus({ preventScroll: true });
  }
  $("#bkClose").onclick = closeBooking;
  $("#bkModal").addEventListener("click", (e) => {
    if (e.target.id === "bkModal") closeBooking();
  });


  /* --- Menú móvil y encabezado --- */
  const menuBtn = $("#menuBtn"),
    nav = $("#nav");
  function closeMenu() {
    nav.classList.remove("open");
    menuBtn.setAttribute("aria-expanded", "false");
  }
  menuBtn.addEventListener("click", () => {
    const o = nav.classList.toggle("open");
    menuBtn.setAttribute("aria-expanded", String(o));
  });
  nav.addEventListener("click", (e) => {
    if (e.target.closest("a")) closeMenu();
  });
  addEventListener(
    "scroll",
    () => {
      $(".head").classList.toggle("scrolled", scrollY > 8);
    },
    { passive: true },
  );

  /* --- Botones fijos de reservar: se ocultan cuando ya hay uno visible en pantalla --- */
  const vis = { hero: true, book: false };
  const io = new IntersectionObserver(
    (es) => {
      es.forEach((x) => {
        vis[x.target.id === "reservar" ? "book" : "hero"] = x.isIntersecting;
      });
      const hide = vis.book || vis.hero;
      $("#dock").classList.toggle("hide", hide);
      $("#floatCta").classList.toggle("hide", hide);
    },
    { threshold: 0.05 },
  );
  io.observe($("#reservar"));
  io.observe($(".hero .ctas"));


  /* --- Carrusel de opiniones (botones y flechas del teclado) --- */
  function qScroll(d) {
    const c = $("#quotes"),
      card = c.querySelector(".quote");
    if (!card) return;
    c.scrollBy({ left: d * (card.offsetWidth + 20), behavior: "smooth" });
  }
  $("#qPrev").onclick = () => qScroll(-1);
  $("#qNext").onclick = () => qScroll(1);
  $("#quotes").addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      qScroll(1);
    }
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      qScroll(-1);
    }
  });


  /* --- Visor de fotos de la galería --- */
  let lbI = 0,
    lbLast = null;
  function openLb(i) {
    lbLast = document.activeElement;
    lbI = i;
    drawLb();
    $("#lightbox").hidden = false;
    document.body.style.overflow = "hidden";
    $("#lbX").focus();
  }
  function drawLb() {
    const g = CFG.gallery,
      n = g.length;
    lbI = (lbI + n) % n;
    const it = g[lbI];
    $("#lbFrame").innerHTML = pic(it.src, it.cap, it.icon || "scissors", lbI + 1);
    $("#lbCap").textContent = `${it.cap} · ${lbI + 1} / ${n}`;
  }
  function closeLb() {
    $("#lightbox").hidden = true;
    document.body.style.overflow = "";
    lbLast && lbLast.focus();
  }
  $("#lbX").onclick = closeLb;
  $("#lbP").onclick = () => {
    lbI--;
    drawLb();
  };
  $("#lbN").onclick = () => {
    lbI++;
    drawLb();
  };
  $("#lightbox").addEventListener("click", (e) => {
    if (e.target.id === "lightbox") closeLb();
  });
  document.addEventListener("keydown", (e) => {
    if (!$("#lightbox").hidden) {
      if (e.key === "Escape") closeLb();
      if (e.key === "ArrowRight") {
        lbI++;
        drawLb();
      }
      if (e.key === "ArrowLeft") {
        lbI--;
        drawLb();
      }
      return;
    }
    if (!$("#admin").hidden && e.key === "Escape") closeAdmin();
    if (!$("#bkModal").hidden && e.key === "Escape") {
      closeBooking();
      return;
    }
    if (e.key === "Escape") closeMenu();
  });


  /* ==========================================================================
     8. PANEL ADMINISTRATIVO
     Pestañas: Citas, Bloqueos, Servicios, Barberos, Horarios y contacto, Fotos y opiniones.
     Con Firebase pide inicio de sesión. Los cambios se editan en un borrador (A.draft)
     y se publican con "Guardar y publicar".
     ========================================================================== */
  const A = {
    tab: "citas",
    date: null,
    draft: null,
    dirty: false,
    confirm: null,
    blk: { barber: "", date: "", from: "", to: "" },
    saving: false,
  };
  const TABS = [
    ["citas", "Citas"],
    ["bloqueos", "Bloqueos"],
    ["servicios", "Servicios"],
    ["barberos", "Barberos"],
    ["horarios", "Horarios y contacto"],
    ["contenido", "Fotos y opiniones"],
  ];
  function openAdmin() {
    if (!Store.canAdmin && !Store.fs) return;
    A.date = A.date || nowBog().date;
    A.draft = clone(CFG);
    A.dirty = false;
    $("#admin").hidden = false;
    document.body.style.overflow = "hidden";
    renderAdmin();
    $("#adminClose").focus();
  }
  function closeAdmin() {
    $("#admin").hidden = true;
    document.body.style.overflow = "";
    if (location.hash === "#admin") history.replaceState(null, "", location.pathname + location.search);
  }
  $("#adminLink").onclick = openAdmin;
  $("#adminClose").onclick = closeAdmin;
  $("#logoutBtn").onclick = async () => {
    try {
      await firebase.auth().signOut();
      toast("Sesión cerrada");
    } catch (e) {}
  };
  $("#admin").addEventListener("submit", async (e) => {
    if (e.target.id !== "loginForm") return;
    e.preventDefault();
    const em = $("#lg-email").value.trim(),
      pw = $("#lg-pass").value,
      er = $("#lg-err"),
      bt = $("#lg-btn");
    if (!em || !pw) {
      er.textContent = "Escribe tu correo y contraseña.";
      return;
    }
    bt.disabled = true;
    bt.textContent = "Ingresando…";
    er.textContent = "";
    try {
      await firebase.auth().signInWithEmailAndPassword(em, pw);
    } catch (x) {
      er.textContent =
        x && x.code === "auth/too-many-requests"
          ? "Demasiados intentos. Espera unos minutos."
          : "Correo o contraseña incorrectos.";
      bt.disabled = false;
      bt.textContent = "Ingresar";
    }
  });
  addEventListener("hashchange", () => {
    if (location.hash === "#admin") openAdmin();
  });
  function bookingsOn(ds) {
    const map = {};
    for (const [id, v] of Object.entries(SLOTS)) {
      if (v.date !== ds) continue;
      const k = v.bookingId;
      (map[k] = map[k] || { cells: [], main: null }).cells.push(id);
      if (v.main) map[k].main = Object.assign({ cellId: id }, v);
    }
    return Object.values(map)
      .filter((x) => x.main)
      .sort((a, b) => a.main.time.localeCompare(b.main.time));
  }
  // Dibuja la pestaña activa del panel (o el formulario de inicio de sesión).
  function renderAdmin() {
    if (Store.fs && !Store.canAdmin) {
      if ($("#loginForm")) return; // no borrar lo que se está escribiendo
      $("#adminTabs").innerHTML = "";
      $("#adminBody").innerHTML =
        `<form id="loginForm" class="form" style="max-width:420px;grid-template-columns:1fr" novalidate>
      <p class="h-sub" style="margin:0">Ingreso del administrador</p>
      <div class="field"><label for="lg-email">Correo</label><input id="lg-email" type="email" autocomplete="username" required></div>
      <div class="field"><label for="lg-pass">Contraseña</label><input id="lg-pass" type="password" autocomplete="current-password" required></div>
      <span class="err" id="lg-err" style="color:var(--bad);font-size:14px"></span>
      <button class="btn" type="submit" id="lg-btn">Ingresar</button>
    </form>`;
      setTimeout(() => {
        const f = $("#lg-email");
        f && f.focus();
      }, 50);
      return;
    }
    $("#adminTabs").innerHTML = TABS.map(
      ([k, l]) => `<button role="tab" aria-selected="${A.tab === k}" data-atab="${k}">${l}</button>`,
    ).join("");
    const body = $("#adminBody");
    const D = A.draft || clone(CFG);
    const saveBar = `<div class="save-bar"><span style="color:var(--mist);font-size:13px">${A.dirty ? "Tienes cambios sin guardar" : "Todo guardado"}</span><button class="btn ghost sm" data-adiscard ${A.dirty ? "" : "disabled"}>Descartar</button><button class="btn sm" data-asave ${A.dirty && !A.saving ? "" : "disabled"}>${A.saving ? "Guardando…" : "Guardar y publicar"}</button></div>`;
    let h = "";
    if (A.tab === "citas") {
      const list = bookingsOn(A.date),
        booked = list.filter((x) => x.main.kind !== "block");
      const revenue = booked
        .filter((x) => x.main.status !== "cancelled")
        .reduce((t, x) => t + (Number((svcById(x.main.serviceId) || {}).price) || 0), 0);
      const upcoming = Object.values(SLOTS).filter((v) => v.main && v.kind !== "block").length;
      h = `<div class="kpis"><div class="kpi"><span>Citas del día</span><b>${booked.length}</b></div><div class="kpi"><span>Ingreso estimado</span><b>${money(revenue)}</b></div><div class="kpi"><span>Próximas (todas)</span><b>${upcoming}</b></div><div class="kpi"><span>Bloqueos del día</span><b>${list.length - booked.length}</b></div></div>
    <div class="toolbar"><div class="field"><label for="a-date">Día</label><input type="date" id="a-date" value="${A.date}"></div><button class="btn ghost sm" data-aday="-1">${icon("left")}</button><button class="btn ghost sm" data-aday="0">Hoy</button><button class="btn ghost sm" data-aday="1">${icon("right")}</button></div>
    <p style="color:var(--mist);margin-bottom:16px">${fmtDate(A.date, true)}</p>
    <div id="apptList">${list.length ? list.map(apptHTML).join("") : `<div class="empty">No hay citas ni bloqueos este día.</div>`}</div>`;
    }
    if (A.tab === "bloqueos") {
      const bl = A.blk;
      const today = nowBog().date;
      const blocks = Object.values(SLOTS)
        .filter((v) => v.kind === "block" && v.main)
        .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
      h = `<p class="h-sub">Bloquear horario</p><p style="color:var(--mist);margin-bottom:16px;max-width:60ch">Cierra un rango para un barbero (almuerzo, cita médica, día libre). Los espacios con citas ya reservadas se respetan y no se bloquean.</p>
    <div class="toolbar">
      <div class="field"><label for="b-barber">Barbero</label><select id="b-barber"><option value="all">Todos</option>${CFG.barbers.map((b) => `<option value="${esc(b.id)}" ${bl.barber === b.id ? "selected" : ""}>${esc(b.name)}</option>`).join("")}</select></div>
      <div class="field"><label for="b-date">Fecha</label><input type="date" id="b-date" min="${today}" value="${bl.date || today}"></div>
      <div class="field"><label for="b-from">Desde</label><input type="time" id="b-from" step="900" value="${bl.from || "13:00"}"></div>
      <div class="field"><label for="b-to">Hasta</label><input type="time" id="b-to" step="900" value="${bl.to || "14:00"}"></div>
      <button class="btn sm" data-ablock>Bloquear</button><button class="btn ghost sm" data-ablockday>Bloquear día completo</button>
    </div>
    <p class="h-sub">Bloqueos activos</p>
    ${
      blocks.length
        ? blocks
            .map((v) => {
              const cells = Object.keys(SLOTS).filter((k) => SLOTS[k].bookingId === v.bookingId);
              const end = toMin(v.time) + cells.length * STEP;
              return `<div class="appt blocked"><div class="tm">${fmtTime(toMin(v.time))}<small>${fmtTime(end)}</small></div><div><h4>${esc((barById(v.barberId) || {}).name || v.barberId)}</h4><div class="who">${fmtDate(v.date, true)}</div><div class="acts"><button class="btn ghost sm" data-aunblock="${esc(v.bookingId)}">Quitar bloqueo</button></div></div></div>`;
            })
            .join("")
        : `<div class="empty">No hay bloqueos programados.</div>`
    }`;
    }
    if (A.tab === "servicios") {
      h = `<p class="h-sub">Servicios</p>${D.services
        .map(
          (s, i) => `
      <div class="ed-row" data-list="services" data-i="${i}">
        <div class="thumb">${pic(s.photo, s.name, s.icon || "scissors", i)}</div>
        <div class="ed-fields">
          <div class="field"><label>Nombre</label><input data-k="name" value="${esc(s.name)}" maxlength="40"></div>
          <div class="field"><label>Duración (min)</label><select data-k="dur" data-num>${[15, 30, 45, 60, 75, 90, 105, 120].map((m) => `<option ${Number(s.dur) === m ? "selected" : ""}>${m}</option>`).join("")}</select></div>
          <div class="field"><label>Precio (COP)</label><input data-k="price" data-num type="number" min="0" step="1000" value="${esc(s.price)}"></div>
          <div class="field"><label>Ícono</label><select data-k="icon">${["scissors", "clipper", "combo", "beard", "brow", "crown", "razor", "comb"].map((x) => `<option ${s.icon === x ? "selected" : ""}>${x}</option>`).join("")}</select></div>
          <div class="field wide"><label>Descripción</label><textarea data-k="desc" maxlength="200">${esc(s.desc)}</textarea></div>
          <div class="ed-acts"><label class="check"><input type="checkbox" data-k="active" ${s.active !== false ? "checked" : ""}> Visible y reservable</label><label class="check"><input type="checkbox" data-k="vip" ${s.vip ? "checked" : ""}> Destacado</label>
          <span class="btn ghost sm upload">Subir foto<input type="file" accept="image/*" data-upload="services" data-i="${i}"></span>${s.photo ? `<button class="btn ghost sm" data-aclearphoto="services" data-i="${i}">Quitar foto</button>` : ""}</div>
        </div>
      </div>`,
        )
        .join("")}<button class="btn ghost sm" data-aadd="services">+ Agregar servicio</button>${saveBar}`;
    }
    if (A.tab === "barberos") {
      h = `<p class="h-sub">Barberos</p>${D.barbers
        .map(
          (b, i) => `
      <div class="ed-row" data-list="barbers" data-i="${i}">
        <div class="thumb">${pic(b.photo, b.name, "user", i)}</div>
        <div class="ed-fields">
          <div class="field"><label>Nombre</label><input data-k="name" value="${esc(b.name)}" maxlength="40"></div>
          <div class="field"><label>Especialidad</label><input data-k="spec" value="${esc(b.spec)}" maxlength="50"></div>
          <div class="field"><label>Años de experiencia</label><input data-k="years" data-num type="number" min="0" max="60" value="${esc(b.years)}"></div>
          <div class="field wide"><label>Días de descanso</label><div class="days">${DAYS_S.map((d, k) => `<label><input type="checkbox" data-off="${k}" ${(b.off || []).includes(k) ? "checked" : ""}>${d}</label>`).join("")}</div></div>
          <div class="ed-acts"><label class="check"><input type="checkbox" data-k="active" ${b.active !== false ? "checked" : ""}> Recibe reservas</label>
          <span class="btn ghost sm upload">Subir foto<input type="file" accept="image/*" data-upload="barbers" data-i="${i}"></span>${b.photo ? `<button class="btn ghost sm" data-aclearphoto="barbers" data-i="${i}">Quitar foto</button>` : ""}</div>
        </div>
      </div>`,
        )
        .join("")}<button class="btn ghost sm" data-aadd="barbers">+ Agregar barbero</button>${saveBar}`;
    }
    if (A.tab === "horarios") {
      const order = [1, 2, 3, 4, 5, 6, 0];
      h = `<p class="h-sub">Horario de atención</p><div class="hours-ed">${order
        .map((d) => {
          const v = D.hours[d];
          return `<div class="row"><b>${DAYS[d]}</b><input type="time" step="900" data-hour="${d}" data-pos="0" value="${v ? esc(v[0]) : ""}" ${v ? "" : "disabled"} aria-label="${DAYS[d]} abre"><input type="time" step="900" data-hour="${d}" data-pos="1" value="${v ? esc(v[1]) : ""}" ${v ? "" : "disabled"} aria-label="${DAYS[d]} cierra"><label class="check"><input type="checkbox" data-closed="${d}" ${v ? "" : "checked"}> Cerrado</label></div>`;
        })
        .join("")}</div>
    <p class="h-sub">Contacto y ubicación</p>
    <div class="ed-fields" style="max-width:820px">
      ${[
        ["name", "Nombre del negocio"],
        ["city", "Ciudad"],
        ["address", "Dirección"],
        ["addressRef", "Referencia"],
        ["maps", "Búsqueda en Google Maps"],
        ["whatsapp", "WhatsApp (con indicativo, solo números)"],
        ["email", "Correo"],
        ["instagram", "Instagram (URL)"],
        ["tiktok", "TikTok (URL)"],
        ["facebook", "Facebook (URL)"],
      ]
        .map(
          ([k, l]) =>
            `<div class="field${k === "address" || k === "maps" ? " wide" : ""}"><label for="s-${k}">${l}</label><input id="s-${k}" data-shop="${k}" value="${esc(D.shop[k] || "")}" ${k === "whatsapp" ? 'inputmode="numeric"' : ""}></div>`,
        )
        .join("")}
    </div>${saveBar}`;
    }
    if (A.tab === "contenido") {
      h = `<p class="h-sub">Foto de portada</p>
    <div class="ed-row"><div class="thumb">${safeSrc(D.shop.hero) ? `<img src="${esc(D.shop.hero)}" alt="">` : art("razor", 0)}</div><div class="ed-acts" style="align-items:center"><span class="btn ghost sm upload">Subir portada<input type="file" accept="image/*" data-upload="hero"></span>${D.shop.hero ? `<button class="btn ghost sm" data-aclearhero>Quitar</button>` : ""}<span style="color:var(--mist);font-size:13px">Horizontal, mínimo 1600 px de ancho.</span></div></div>
    <p class="h-sub">Galería</p>
    <div class="gal-ed">${D.gallery.map((g, i) => `<div class="it" data-list="gallery" data-i="${i}"><div class="im">${pic(g.src, g.cap, g.icon || "scissors", i)}</div><div class="b"><input data-k="cap" value="${esc(g.cap)}" maxlength="40" aria-label="Pie de foto"><div style="display:flex;gap:6px"><span class="btn ghost sm upload" style="flex:1">Foto<input type="file" accept="image/*" data-upload="gallery" data-i="${i}"></span><button class="btn ghost sm" data-adel="gallery" data-i="${i}" aria-label="Eliminar">${icon("x")}</button></div></div></div>`).join("")}</div>
    <span class="btn ghost sm upload" style="margin-top:12px">+ Agregar fotos<input type="file" accept="image/*" multiple data-upload="gallery-new"></span>
    <p class="h-sub">Opiniones de clientes</p>
    <p style="color:var(--mist);margin-bottom:14px;max-width:60ch">Publica solo opiniones reales de tus clientes (por ejemplo, copiadas de Google con su permiso). Al guardar, se quita la etiqueta “de ejemplo”.</p>
    ${D.testimonials.map((t, i) => `<div class="ed-row" style="grid-template-columns:1fr" data-list="testimonials" data-i="${i}"><div class="ed-fields"><div class="field"><label>Nombre</label><input data-k="name" value="${esc(t.name)}" maxlength="40"></div><div class="field"><label>Estrellas</label><select data-k="stars" data-num>${[5, 4, 3, 2, 1].map((n) => `<option ${Number(t.stars) === n ? "selected" : ""}>${n}</option>`).join("")}</select></div><div class="field"><label>Servicio</label><input data-k="meta" value="${esc(t.meta || "")}" maxlength="40"></div><div class="field wide"><label>Comentario</label><textarea data-k="text" maxlength="300">${esc(t.text)}</textarea></div><div class="ed-acts"><button class="btn ghost sm" data-adel="testimonials" data-i="${i}">Eliminar</button></div></div></div>`).join("")}
    <button class="btn ghost sm" data-aadd="testimonials">+ Agregar opinión</button>${saveBar}`;
    }
    body.innerHTML = h;
    if (A.tab === "citas") fillClients();
  }
  function apptHTML(x) {
    const v = x.main,
      s = svcById(v.serviceId) || { name: v.serviceId, price: 0 },
      b = barById(v.barberId) || { name: v.barberId };
    const end = toMin(v.time) + x.cells.length * STEP;
    if (v.kind === "block")
      return `<div class="appt blocked"><div class="tm">${fmtTime(toMin(v.time))}<small>${fmtTime(end)}</small></div><div><h4>Bloqueado · ${esc(b.name)}</h4><div class="acts"><button class="btn ghost sm" data-aunblock="${esc(v.bookingId)}">Quitar bloqueo</button></div></div></div>`;
    const conf = A.confirm === v.bookingId;
    return `<div class="appt ${v.status === "done" ? "done" : ""}" data-bk="${esc(v.bookingId)}" data-uid="${esc(v.uid)}"><div class="tm">${fmtTime(toMin(v.time))}<small>${fmtTime(end)}</small></div><div>
    <h4>${esc(s.name)} · ${esc(b.name)}<span class="st ${v.status === "done" ? "done" : "booked"}">${v.status === "done" ? "Atendida" : "Reservada"}</span></h4>
    <div class="who" data-client>Cargando datos del cliente…</div>
    <div class="acts">
      <button class="btn ghost sm" data-adone="${esc(x.main.cellId)}" data-v="${v.status === "done" ? 0 : 1}">${v.status === "done" ? "Marcar pendiente" : "Marcar atendida"}</button>
      <a class="btn wa sm" data-remind hidden target="_blank" rel="noopener" href="#">${icon("wa")} Recordatorio</a>
      ${conf ? `<button class="btn sm" style="--bg:var(--bad)" data-acancel="${esc(v.bookingId)}" data-sure>Sí, cancelar y liberar</button><button class="btn ghost sm" data-anocancel>No</button>` : `<button class="btn ghost sm" data-acancel="${esc(v.bookingId)}">Cancelar cita</button>`}
    </div></div></div>`;
  }
  // Carga nombre y celular de cada cita del día y arma el botón de recordatorio por WhatsApp.
  async function fillClients() {
    for (const el of $$("#apptList [data-bk]")) {
      const c = await getClient(el.dataset.uid, el.dataset.bk);
      const who = el.querySelector("[data-client]");
      if (!who) continue;
      if (!c) {
        who.textContent =
          Store.mode === "local"
            ? "Sin datos de contacto"
            : "Datos de contacto no disponibles para esta cita";
        continue;
      }
      who.textContent = `${c.name} · ${fmtPhone(c.phone)}${c.email ? " · " + c.email : ""}${c.notes ? " · “" + c.notes + "”" : ""} · Código ${c.code}`;
      const r = el.querySelector("[data-remind]");
      const s =
        SLOTS[Object.keys(SLOTS).find((k) => SLOTS[k].bookingId === el.dataset.bk && SLOTS[k].main)] || {};
      if (r && c.phone) {
        r.href = waLink(
          c.phone,
          `Hola ${c.name.split(" ")[0]}, te recordamos tu cita en ${CFG.shop.name} el ${fmtDate(s.date || c.date, true)} a las ${fmtTime(toMin(s.time || c.time))}. Código ${c.code}. Responde a este mensaje si necesitas reprogramar.`,
        );
        r.hidden = false;
      }
    }
  }
  function draftList(el) {
    const row = el.closest("[data-list]");
    return row ? { list: row.dataset.list, i: Number(row.dataset.i) } : null;
  }
  function markDirty() {
    A.dirty = true;
    const sb = $(".save-bar");
    if (sb) {
      sb.querySelector("span").textContent = "Tienes cambios sin guardar";
      sb.querySelector("[data-asave]").disabled = false;
      sb.querySelector("[data-adiscard]").disabled = false;
    }
  }
  $("#admin").addEventListener("input", (e) => {
    const el = e.target;
    const D = A.draft;
    if (!D) return;
    if (el.id === "a-date") {
      if (el.value) {
        A.date = el.value;
        renderAdmin();
      }
      return;
    }
    if (el.id && el.id.startsWith("b-")) {
      A.blk[el.id.slice(2)] = el.value;
      return;
    }
    if (el.dataset.shop) {
      D.shop[el.dataset.shop] = el.dataset.shop === "whatsapp" ? el.value.replace(/\D/g, "") : el.value;
      markDirty();
      return;
    }
    if (el.dataset.hour != null) {
      const d = el.dataset.hour;
      D.hours[d] = D.hours[d] || ["09:00", "18:00"];
      D.hours[d][Number(el.dataset.pos)] = el.value;
      markDirty();
      return;
    }
    const L = draftList(el);
    if (!L || el.type === "file") return;
    const item = D[L.list][L.i];
    if (el.dataset.off != null) {
      const k = Number(el.dataset.off);
      item.off = (item.off || []).filter((x) => x !== k);
      if (el.checked) item.off.push(k);
      markDirty();
      return;
    }
    const k = el.dataset.k;
    if (!k) return;
    item[k] = el.type === "checkbox" ? el.checked : el.hasAttribute("data-num") ? Number(el.value) : el.value;
    if (L.list === "testimonials") D.testimonialsSample = false;
    markDirty();
  });
  $("#admin").addEventListener("change", async (e) => {
    const el = e.target,
      D = A.draft;
    if (el.dataset.closed != null) {
      const d = el.dataset.closed;
      D.hours[d] = el.checked ? null : ["09:00", "18:00"];
      markDirty();
      renderAdmin();
      return;
    }
    if (el.type === "file" && el.files && el.files.length) {
      const kind = el.dataset.upload,
        files = [...el.files];
      toast("Subiendo foto…");
      try {
        for (const f of files) {
          const src = await uploadImage(f);
          if (kind === "hero") D.shop.hero = src;
          else if (kind === "gallery-new") D.gallery.push({ src, cap: "Nuevo trabajo", icon: "scissors" });
          else if (kind === "gallery") D.gallery[Number(el.dataset.i)].src = src;
          else D[kind][Number(el.dataset.i)].photo = src;
        }
        A.dirty = true;
        renderAdmin();
        toast("Foto lista. Guarda para publicarla.");
      } catch (err) {
        toast("No se pudo subir la foto. Prueba con una JPG o PNG más liviana.");
      }
    }
  });
  $("#admin").addEventListener("click", async (e) => {
    const t = e.target.closest("button,[data-atab]");
    if (!t) return;
    const D = A.draft;
    if (t.dataset.atab) {
      if (A.dirty && !["citas", "bloqueos"].includes(t.dataset.atab)) {
      }
      A.tab = t.dataset.atab;
      A.confirm = null;
      renderAdmin();
      return;
    }
    if (t.dataset.aday != null) {
      const n = Number(t.dataset.aday);
      A.date = n === 0 ? nowBog().date : addDays(A.date, n);
      renderAdmin();
      return;
    }
    if (t.dataset.acancel) {
      if (t.hasAttribute("data-sure")) {
        const cells = Object.keys(SLOTS).filter((k) => SLOTS[k].bookingId === t.dataset.acancel);
        A.confirm = null;
        try {
          await releaseCells(cells);
          toast("Cita cancelada · horario liberado");
        } catch (err) {
          toast("No se pudo cancelar. Inténtalo de nuevo.");
        }
        renderAdmin();
      } else {
        A.confirm = t.dataset.acancel;
        renderAdmin();
      }
      return;
    }
    if (t.hasAttribute("data-anocancel")) {
      A.confirm = null;
      renderAdmin();
      return;
    }
    if (t.dataset.adone) {
      try {
        await markDone(t.dataset.adone, t.dataset.v === "1");
      } catch (err) {
        toast("No se pudo actualizar");
      }
      return;
    }
    if (t.dataset.aunblock) {
      const cells = Object.keys(SLOTS).filter((k) => SLOTS[k].bookingId === t.dataset.aunblock);
      try {
        await releaseCells(cells);
        toast("Bloqueo eliminado");
      } catch (err) {
        toast("No se pudo quitar el bloqueo");
      }
      return;
    }
    if (t.hasAttribute("data-ablock") || t.hasAttribute("data-ablockday")) {
      await doBlock(t.hasAttribute("data-ablockday"));
      return;
    }
    if (t.dataset.aadd) {
      const L = t.dataset.aadd;
      if (L === "services")
        D.services.push({
          id: "s" + uid8().toLowerCase(),
          name: "Nuevo servicio",
          desc: "Describe el servicio.",
          dur: 30,
          price: 30000,
          icon: "scissors",
          active: true,
          photo: "",
        });
      if (L === "barbers")
        D.barbers.push({
          id: "b" + uid8().toLowerCase(),
          name: "Nuevo barbero",
          spec: "Especialidad",
          years: 1,
          off: [0],
          active: true,
          photo: "",
        });
      if (L === "testimonials") {
        D.testimonials.push({ name: "", stars: 5, text: "", meta: "" });
        D.testimonialsSample = false;
      }
      A.dirty = true;
      renderAdmin();
      return;
    }
    if (t.dataset.adel) {
      D[t.dataset.adel].splice(Number(t.dataset.i), 1);
      if (t.dataset.adel === "testimonials") D.testimonialsSample = false;
      A.dirty = true;
      renderAdmin();
      return;
    }
    if (t.dataset.aclearphoto) {
      D[t.dataset.aclearphoto][Number(t.dataset.i)].photo = "";
      A.dirty = true;
      renderAdmin();
      return;
    }
    if (t.hasAttribute("data-aclearhero")) {
      D.shop.hero = "";
      A.dirty = true;
      renderAdmin();
      return;
    }
    if (t.hasAttribute("data-adiscard")) {
      A.draft = clone(CFG);
      A.dirty = false;
      renderAdmin();
      return;
    }
    if (t.hasAttribute("data-asave")) {
      const err = checkDraft(D);
      if (err) {
        toast(err);
        return;
      }
      A.saving = true;
      renderAdmin();
      try {
        const out = clone(D);
        out.testimonials = out.testimonials.filter((x) => x.name.trim() && x.text.trim());
        await saveConfig(out);
        A.draft = clone(CFG);
        A.dirty = false;
        toast("Cambios publicados");
      } catch (er) {
        toast(
          Store.mode === "local"
            ? "El navegador no tiene espacio para más fotos. Usa imágenes más livianas."
            : "No se pudo guardar. Revisa tu conexión.",
        );
      }
      A.saving = false;
      renderAdmin();
      return;
    }
  });
  // Revisa el borrador antes de guardar (nombres vacíos, horarios inválidos, WhatsApp).
  function checkDraft(D) {
    if (D.services.some((s) => !String(s.name).trim())) return "Cada servicio necesita un nombre.";
    if (D.barbers.some((b) => !String(b.name).trim())) return "Cada barbero necesita un nombre.";
    for (const [d, v] of Object.entries(D.hours)) {
      if (v && (!v[0] || !v[1] || toMin(v[0]) >= toMin(v[1])))
        return `Revisa el horario del ${DAYS[d]}: la hora de cierre debe ser después de la apertura.`;
    }
    if (String(D.shop.whatsapp).length < 10)
      return "El WhatsApp debe incluir indicativo, por ejemplo 573001234567.";
    return "";
  }
  // Bloquea un rango de horas (o el día completo) para uno o todos los barberos.
  // Respeta las citas ya reservadas: solo bloquea los espacios libres.
  async function doBlock(fullDay) {
    const bl = A.blk,
      date = bl.date || nowBog().date,
      who = bl.barber || "all";
    const h = hoursFor(date);
    if (!h) {
      toast("La barbería está cerrada ese día.");
      return;
    }
    let from = fullDay ? h[0] : toMin(bl.from || "13:00"),
      to = fullDay ? h[1] : toMin(bl.to || "14:00");
    from = Math.max(h[0], Math.floor(from / STEP) * STEP);
    to = Math.min(h[1], Math.ceil(to / STEP) * STEP);
    if (to <= from) {
      toast("El rango debe terminar después de empezar.");
      return;
    }
    const bs = who === "all" ? CFG.barbers : [barById(who)].filter(Boolean);
    let n = 0,
      skipped = 0;
    for (const b of bs) {
      // agrupa celdas libres contiguas en bloqueos independientes
      let run = [];
      const flush = async () => {
        if (!run.length) return;
        const id = "blk-" + uid8().toLowerCase();
        const body = {
          bookingId: id,
          date,
          time: hhmm(run[0]),
          barberId: b.id,
          serviceId: "",
          dur: run.length * STEP,
          status: "blocked",
          kind: "block",
          uid: Store.uid || "local",
          createdAt: new Date().toISOString(),
        };
        const r = await claimCells(
          run.map((m) => cellId(b.id, date, m)),
          body,
        ).catch(() => ({ ok: false }));
        if (r.ok) n++;
        else skipped++;
        run = [];
      };
      for (let m = from; m < to; m += STEP) {
        if (SLOTS[cellId(b.id, date, m)]) {
          await flush();
          skipped++;
        } else run.push(m);
      }
      await flush();
    }
    toast(
      n
        ? `Horario bloqueado${skipped ? " (se respetaron citas existentes)" : ""}`
        : "No había espacios libres para bloquear",
    );
    renderAdmin();
  }

  /* ---------- boot ---------- */

  /* ==========================================================================
     9. ARRANQUE
     Pinta la página con el contenido por defecto, conecta el almacenamiento
     y actualiza horarios cada minuto (para ocultar horas que ya pasaron).
     ========================================================================== */
  $("#yr").textContent = nowBog().date.slice(0, 4);
  renderAll();
  initStore().then(() => {
    if (location.hash === "#admin") openAdmin();
  });
  setInterval(() => {
    renderShop();
    if (B.step === 3 && !B.done) renderBooking();
  }, 60000);
})();
