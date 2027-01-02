# Copia automática en Supabase

Mismo sistema que MiGymApp. La app usa siempre los datos del dispositivo (`localStorage` y fotos en IndexedDB), así que funciona sin conexión, y sube una copia completa a Supabase cuando algo cambia.

- **Proyecto**: comparte el de MiGymApp (`uzsqluwrysqtcebifodp`). Lo de esta app lleva siempre el prefijo `pizza_` / `pizza-`; no tocar nada más. Esquema en `supabase.sql`.
- **Cuenta**: correo y contraseña (Supabase Auth). La tabla `cuentas_apps` guarda qué clave secreta es de cada usuario; al entrar, la función `cuenta` (`edge/cuenta.ts`, `verify_jwt=false`) devuelve esa clave y el resto funciona igual. La sesión no se guarda: solo hace falta entrar una vez por dispositivo. Las cuentas se crean ya confirmadas, sin correo de confirmación, con un máximo de 20. La contraseña se cambia desde un dispositivo que ya esté dentro; si no queda ninguno, desde Supabase › Authentication › Users. La misma cuenta sirve para MiGymApp (`app=gym`).
- **Clave**: cada dispositivo genera una clave secreta (`pizza-nube-key`); en el servidor solo se guarda su hash. El repositorio es público: nunca poner aquí la clave. La clave `sb_publishable_…` del código sí es pública por diseño.
- **Tabla `pizza_backups`**: RLS sin políticas. Solo se entra con `pizza_save_backup`, `pizza_list_backups` y `pizza_get_backup`. Se conservan las 40 últimas copias y la última de cada día de los 90 últimos días.
- **Fotos**: bucket privado `pizza-photos`, solo mediante la función `pizza-photos` (`edge/pizza-photos.ts`, desplegar con `verify_jwt=false`). Máximo 450 MB. Si una foto no está en el dispositivo, se baja al verla; con wifi se bajan todas tras cada copia, para verlas sin internet. Al borrar una foto se borra también de la nube, así que una copia antigua puede no tenerla.
- **Cuándo sube**: 15 s después de un cambio, al abrir u ocultar la app, al volver la conexión y cada 10 min.
- **Varios dispositivos**: si hay una copia más nueva de otro, pregunta antes de cargarla. No mezcla cambios de dos dispositivos: gana la copia que se elija.
- **Cargar una copia** guarda antes los datos actuales en `pizza-antes-de-cargar`.
- **Código**: bloque «Copia en la nube» de `index.html`. `save()`, `fPut()` y `fDel()` avisan a la nube.
- **Sin internet**: `sw.js` guarda la app entera en el móvil. La página se pide a la red y, si no responde en 2,5 s, se abre la guardada; el resto de archivos salen siempre de lo guardado, así que al cambiar cualquiera hay que subir `VERSION`.
- **Versión**: cambiar a la vez `VERSION` en `index.html` y en `sw.js`.
