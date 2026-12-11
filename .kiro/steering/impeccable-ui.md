---
inclusion: auto
name: impeccable-ui
description: Usar al crear, modificar, auditar o pulir componentes de interfaz (HUD, paneles, tarjetas, pestañas, controles, estilos CSS) del visor CotaCero 3D.
---

# Uso de la skill impeccable en tareas de UI

Al crear o modificar componentes de interfaz, aplica la skill `impeccable` ubicada en `.kiro/skills/impeccable/`.

## Procedimiento

1. Lee `.kiro/skills/impeccable/SKILL.md`. Si la skill no está disponible como recurso, léelo directamente del disco.
2. Ejecuta `.kiro/skills/impeccable/scripts/impeccable.cmd context` una vez por sesión, con el directorio de trabajo en la raíz del proyecto. En Windows sin `sh`, usa el `.cmd`.
3. Lee `.kiro/skills/impeccable/reference/craft-floor.md` antes de cualquier edición de UI, incluso las pequeñas.
4. Trata la superficie como modo **Operate** (herramienta operativa): prioriza legibilidad, consistencia y escaneo rápido. Consulta `reference/operate.md`.

## Prioridad de reglas

- `ui-design.md` manda sobre cualquier decisión estética de la skill (paleta, tipografía, estilo táctico, colores semánticos, `tabular-nums`, lucide-react). La skill indica que el brief prevalece, así que no debe sustituir esas decisiones.
- Si la skill pide crear `PRODUCT.md` o `DESIGN.md`, genera `DESIGN.md` a partir de `ui-design.md` y `product.md`, sin duplicar ni contradecir su contenido.
- No cambies copy factual, cifras ni etiquetas "estimada" sin consultar al usuario.

## Verificación

- Tras terminar una tarea de UI, revisa el resultado renderizado con `.kiro/skills/impeccable/scripts/impeccable shot <página>` cuando haya un servidor local disponible. No inicies el servidor de desarrollo tú mismo: pide al usuario que lo ejecute.
- Al cerrar el spec 02-visor-3d-hud, ejecuta `audit` y `polish` de la skill sobre el visor integrado.
