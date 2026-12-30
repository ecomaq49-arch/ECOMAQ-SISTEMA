// Reemplazá estos valores con los de tu proyecto en https://console.firebase.google.com/
// Mientras diga "TU_API_KEY", el sistema funcionará automáticamente en Modo Local (navegador).
export const firebaseConfig = {
  apiKey: "TU_API_KEY",
  authDomain: "TU_PROYECTO.firebaseapp.com",
  projectId: "TU_PROYECTO",
  storageBucket: "TU_PROYECTO.appspot.com",
  messagingSenderId: "000000000000",
  appId: "1:000000000000:web:0000000000000000000000"
};

// Correos autorizados de administración (solo referencia visual; la seguridad real va en firestore.rules)
export const ADMIN_EMAILS = [
  "admin@ecomaq.com.py"
];

export function isFirebaseConfigured() {
  return (
    firebaseConfig.apiKey &&
    firebaseConfig.apiKey !== "TU_API_KEY" &&
    firebaseConfig.projectId !== "TU_PROYECTO"
  );
}
