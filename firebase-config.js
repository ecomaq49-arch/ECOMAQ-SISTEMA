// Reemplazá estos valores con los de tu proyecto en https://console.firebase.google.com/
// Mientras diga "TU_API_KEY", el sistema funcionará automáticamente en Modo Local (navegador).
export const firebaseConfig = {
  apiKey: "AIzaSyCI5kgEaS92cANnKTPnFdKLHdPWrMhjrIA",
  authDomain: "ecomaq-admin.firebaseapp.com",
  projectId: "ecomaq-admin",
  storageBucket: "ecomaq-admin.firebasestorage.app",
  messagingSenderId: "986473194124",
  appId: "1:986473194124:web:64c852f16c5330d29d11a9",
  measurementId: "G-FRHRBWJY5D"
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
