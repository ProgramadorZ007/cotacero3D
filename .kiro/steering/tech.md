---
inclusion: always
---
<!------------------------------------------------------------------------------------
   Add rules to this file or a short description and have Kiro refine them for you.
   
   Learn about inclusion modes: https://kiro.dev/docs/steering/#inclusion-modes
-------------------------------------------------------------------------------------> 

Stack: React 19, TypeScript estricto (sin any), Tailwind CSS, MapLibre GL JS (sin tokens de pago, usando estilos vectoriales abiertos como OpenFreeMap/Carto Dark), Vitest para pruebas unitarias. Todo el motor matemático (/src/engine) debe ser TypeScript puro, sin dependencias de React ni del DOM, 100% determinista y capaz de ejecutarse offline en el navegador.

Al completar una subtarea individual de un Spec, valida únicamente con npx vitest run sobre los tests modificados. Ejecuta npm run lint y npx tsc -b solo cuando se complete la última subtarea del Spec.