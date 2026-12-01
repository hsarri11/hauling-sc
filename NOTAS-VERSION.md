## Novedades

- **«Ir y volver» ya no deja la app parada.** Al cambiar de ventana, Windows espera a que el juego responda, y Star Citizen solo responde una vez por fotograma: la app se quedaba congelada 100-200 ms en cada cambio (más con el juego cargado) y las pulsaciones se acumulaban y se ejecutaban después, una detrás de otra. Ahora esa espera se hace en segundo plano: la app se queda parada como mucho unos 20 ms y volver al juego tarda unos 30 ms.
- **Pulsaciones seguidas sin sorpresas.** Mientras se está cambiando de ventana, las pulsaciones nuevas se descartan en vez de quedarse en cola.
- **Registro de diagnóstico más completo.** Cada cambio apunta cuánto tiempo estuvo parada la app, y se anota cualquier bloqueo de más de un tercio de segundo.

## Qué descargar

| Archivo | Para qué |
|---|---|
| `Hauling-SC-Instalador-<versión>.exe` | **Windows.** Se instala para tu usuario y se actualiza sola. |
| `Hauling-SC-Portable-<versión>.exe` | **Windows sin instalar.** Avisa cuando hay versión nueva. |
| `hauling-sc.apk` | **Android.** Avisa cuando hay versión nueva. |
| `hauling-sc.html` | **Cualquier navegador**, en PC o móvil. |

Si tienes instalada una versión anterior, esta se descarga sola al abrir la app.
