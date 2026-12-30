# ECOMAQ E.A.S. — Panel Financiero Administrativo (Fase 1)

Web app administrativa para control de ingresos y egresos, facturación/cuotas, caja chica, rentabilidad por obra y emisión de presupuestos en PDF.

## 1. Subir a GitHub Pages (sin usar consola)
1. Descomprimí este archivo `.zip`.
2. Entrá a tu repositorio en GitHub (o creá uno nuevo, por ejemplo `ecomaq-admin`).
3. Hacé clic en **Add file → Upload files** y arrastrá todos los archivos de la carpeta.
4. Hacé clic en **Commit changes**.
5. En el repositorio andá a **Settings → Pages**, en *Branch* elegí `main` / `(root)` y hacé clic en **Save**.
6. En 1 a 2 minutos tendrás el link online (ya funciona en **Modo Local** para probar).

## 2. Conectar a Firebase (para guardar en la nube y activar Login)
1. Ingresá a https://console.firebase.google.com/ y creá un proyecto (plan gratuito Spark).
2. En **Authentication → Sign-in method**, activá **Correo electrónico / Contraseña**.
3. En la pestaña **Users**, creá manualmente los correos de administración autorizados.
4. En **Firestore Database**, creá la base en modo producción y pegá las reglas de `firestore.rules` (reemplazando los correos por los de tu equipo).
5. En **Configuración del proyecto → Tus apps → Web (`</>`)**, copiá tu `firebaseConfig` y pegalo en `firebase-config.js`.
6. Subí el `firebase-config.js` actualizado a GitHub. El sistema cambiará automáticamente a **Modo Nube** con inicio de sesión.
