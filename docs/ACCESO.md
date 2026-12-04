# Dar acceso a alguien

El repositorio es público: cualquiera puede ver el código y descargar la app, pero solo los colaboradores
pueden cambiar algo. Esta guía es para cuando quieras que alguien más ayude.

## Quién puede hacer qué

| | Ver y descargar | Avisar de fallos e ideas | Proponer cambios | Subir código | Publicar versiones | Cambiar ajustes |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| Cualquiera | ✔ | ✔ | ✔ (tú decides si se aceptan) | | | |
| Colaborador con **Write** | ✔ | ✔ | ✔ | ✔ | | |
| **Admin** (solo el dueño) | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |

Publicar versiones queda solo para el dueño a propósito: lo que se publica se instala solo en el PC de todos los que usan la app.

## Invitar o quitar a alguien

- **Invitar:** Settings → Collaborators → **Add people** → elige su cuenta y el rol **Write**. Le llega un correo y tiene que aceptar.
- **Quitar:** en el mismo sitio, **Remove**. Pierde el acceso al momento; lo que ya subió se queda en el historial.
- Nunca des el rol **Admin**: podría borrar el repositorio, quitar las protecciones o publicar versiones.

## Protecciones que ya están puestas

- **Rama `main`:** nadie puede borrarla ni reescribir su historial (tampoco el dueño por error).
- **Versiones (`v1.2.3`):** solo el dueño puede crearlas; nadie puede borrarlas ni moverlas.
- **Wiki desactivada:** así no hay otro sitio que vigilar.

Se ven y se cambian en Settings → Rules → Rulesets.

## Consejos

1. **Invita solo a gente de confianza**, y con Write, nunca Admin.
2. **Pide que activen la verificación en dos pasos** en su cuenta de GitHub (Settings → Password and authentication). Si les roban la cuenta, roban también su acceso aquí.
3. **No compartas nunca tu sesión ni tus claves de GitHub**, ni la del programa `gh` de tu PC: con ellas se pueden publicar versiones en tu nombre.
4. **Revisa los cambios de otros antes de publicar**, sobre todo en `electron/` (la parte que corre en el PC de cada usuario). En Code → Commits ves qué ha cambiado cada uno.
5. **Si sois más de dos**, que los cambios lleguen como propuesta (pull request) y no directamente: en Settings → Rules → la regla de `main`, marca **Require a pull request before merging**. Así nada entra sin que lo apruebes.
6. **Repasa de vez en cuando la lista de colaboradores** y quita a quien ya no participe.
7. **El código se puede leer pero no reutilizar:** no hay licencia, así que todos los derechos son del autor. Si algún día quieres permitir que otros lo usen, añade un archivo `LICENSE` (por ejemplo MIT).
