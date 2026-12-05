// 1) Pega aquí la configuración de tu app web de Firebase
//    (Consola de Firebase > Configuración del proyecto > Tus apps > Configuración del SDK > "Config").
// Estos datos NO son secretos: la seguridad la dan las reglas de firestore.rules.
// Mientras apiKey diga "PEGA_AQUI", la página funciona en modo local (sin agenda compartida).
window.FIREBASE_CONFIG = {
  apiKey: "PEGA_AQUI",
  authDomain: "TU-PROYECTO.firebaseapp.com",
  projectId: "TU-PROYECTO",
  storageBucket: "TU-PROYECTO.appspot.com",
  messagingSenderId: "000000000000",
  appId: "1:000000000000:web:xxxxxxxxxxxxxxxx"
};
