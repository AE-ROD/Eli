# Guía para publicar Eli en producción (para el dueño)

Esta guía publica en eliagenda.com **todo lo que hay en la rama
`claude/determined-bell-3jcb2y`** desde la última versión que publicaste (la del
20 de noviembre, commit `73f03b4`, que es lo que hoy es `main`).

Lo que trae esta tanda: sacar a alguien del equipo, paquetes de sesiones y rubro
Centro de estética, verificar el correo al registrarse, "Confirmar mi hora" y
recordatorios por WhatsApp, "No puedo ir", sala de espera por profesional,
códigos promocionales y suscripciones, el panel de la plataforma y el cobro con
Mercado Pago.

Está escrita para ti, que no eres técnico. Cada comando va en su propio
recuadro. Debajo de cada uno dice **qué debes ver**.

> **Regla de oro.** Si lo que ves es distinto de lo que dice la guía: **detente,
> no sigas y escríbeme.** Pega sólo lo que salió en la pantalla del comando.
> **Nunca** pegues claves, contraseñas, tokens ni el contenido de
> `/etc/eli/eli.env` en un chat o correo.

Esto es producción real, con clientes reales. Ir lento es ir bien.

**Qué se marca "POR CONFIRMAR":** lo que depende de pantallas de otras empresas
(Cloudflare, Meta, Mercado Pago), que cambian seguido, o de algo que no se puede
comprobar desde el repositorio.

---

## 0. Antes de empezar (checklist)

Marca cada punto. Si uno falta, no empieces.

- [ ] **Tienes dos horas tranquilas.** El paso a paso dura más o menos 40 a 60
      minutos si todo sale bien. Más el rato de probar a mano.
- [ ] **El horario es bueno.** **No** publiques entre las **12:50 y las 13:20
      UTC** (a esa hora corren los recordatorios y los correos del día), ni
      cerca de las **06:30 UTC** (el respaldo nocturno), ni cerca de las 07:00
      UTC (el servidor puede reiniciarse solo por parches). Mejor un horario de
      poco uso, como en la noche. Para saber la hora UTC ahora, en tu Mac:

      ```bash
      date -u
      ```

      Debe mostrar la hora en UTC (termina en `UTC`). Chile está a 3 horas
      menos en verano (13:00 UTC = 10:00 en Chile).
- [ ] **La rama ya está en `main`, y fue con tu permiso por escrito.** Esta guía
      **no** hace el merge a `main`. Eso lo pides tú en el chat ("ya puedes pasar
      la rama a `main`") y Claude lo hace. El servidor sólo baja lo que está en
      `main`. Si `main` todavía no tiene esta tanda, el paso 3 te lo dirá y
      esperas.
- [ ] **Nada se enciende solo.** Esto es lo más importante para tu tranquilidad:
      - **WhatsApp queda apagado** mientras falten sus cuatro variables. Los
        recordatorios siguen saliendo por correo, como hoy.
      - **El cobro queda apagado** mientras `COBRO_ACTIVO_DESDE` esté vacía:
        **nadie pierde el acceso**, nadie ve un aviso de cobro.
      - **La pasarela (Mercado Pago) queda apagada** mientras falten sus dos
        variables: los botones de pagar responden "el pago todavía no está
        disponible".
      - **El panel de la plataforma (`/plataforma`) queda cerrado** (404 para
        todos) mientras `ADMIN_PLATAFORMA_EMAIL` esté vacía.
      - **Las fotos** (logo, portada, foto del equipo) funcionan sólo cuando
        estén las cuatro variables `R2_*`.
      Por eso **en esta publicación no hace falta cargar ninguna variable
      nueva.** Se publica el código y las migraciones, y las funciones se
      encienden después, una por una (sección 10).
- [ ] **Tienes a mano** la contraseña del usuario `eli` del servidor (la que está
      en tu gestor de contraseñas; se pide para `sudo`), y acceso a la consola de
      Neon.
- [ ] **No hay nadie en medio de algo grande** (por ejemplo, una migración o
      cambio de servidor anterior sin terminar).

---

## 1. Entrar al servidor

En tu Mac, abre la app **Terminal**. Escribe:

```bash
ssh eli@187.41.114.36
```

La primera vez pregunta por una llave: pide la frase de contraseña de tu llave
SSH (al escribirla no se ve nada; es normal). **Qué debes ver:** una línea que
termina en `eli@...:~$`.

Si te sale otra cosa (por ejemplo `Permission denied`), detente y escríbeme.

**Mantén esta misma ventana abierta hasta el final.** Varios pasos guardan datos
de conexión en ella; si la cierras, se repite el paso 4.

Comprueba cuál versión está corriendo hoy:

```bash
cat /opt/eli/current/.commit
```

**Qué debes ver:** un texto largo que **empieza con `73f03b4`**. Si empieza con
otra cosa, detente y escríbeme: significa que lo que corre no es lo que
supongo.

---

## 2. Respaldo doble (obligatorio)

Son dos copias, una en el servidor y otra en Neon. Una migración de esta tanda
(`verificar_correo`) escribe en todas las cuentas, así que el respaldo va **sí o
sí**.

### 2.1 Respaldo en el servidor

```bash
/opt/eli/current/deploy/respaldo.sh
```

Tarda uno o dos minutos. **Qué debes ver:** al final una línea que dice
`Respaldo listo y verificado: /var/backups/eli/eli-....dump` y otra
`Quedan N respaldos en /var/backups/eli`. Si en cambio ves la palabra `ERROR`,
detente y escríbeme.

### 2.2 Copia en Neon (el "antes-...")

Esto se hace en el navegador, no en la Terminal:

1. Entra a la consola de Neon (<https://console.neon.tech>) y abre el proyecto
   de Eli.
2. **Branches → New branch.** Créala desde `main`, en "Current point in time"
   (el momento actual).
3. Ponle de nombre `antes-` y la fecha de hoy, por ejemplo `antes-2026-12-17`.
4. **No borres esta copia** hasta que todo lleve unos días andando bien.

**Qué debes ver:** la rama nueva en la lista de ramas de Neon, con estado
"Ready" o similar *(POR CONFIRMAR: los nombres de los botones de Neon cambian)*.

---

## 3. Bajar el código

```bash
cd /opt/eli/repo && git pull --ff-only
```

**Qué debes ver:** una lista de archivos que cambiaron y al final algo como
`Fast-forward`. Si dice `Already up to date.`, `main` todavía **no** tiene esta
tanda: detente y avísame (falta el permiso para pasar la rama a `main`). Si dice
`fatal` o `Not possible to fast-forward`, detente y escríbeme.

Mira cuál es el último cambio que bajó:

```bash
git log -1 --oneline
```

**Qué debes ver:** una línea con el commit más reciente de `main`. No debe ser
`73f03b4` (ése es el de hoy).

Mira las migraciones nuevas que bajaron:

```bash
ls prisma/migrations | sed -n '/20261112140000/,$p'
```

**Qué debes ver** exactamente estas ocho líneas después de la primera
(`20261112140000_etapa_9_endurecer_planes_y_sedes`), y ninguna más:

```
20261121120000_sacar_del_equipo
20261122120000_paquetes_de_sesiones
20261122130000_verificar_correo
20261211120000_confirmar_la_hora_y_whatsapp
20261211130000_sala_de_espera
20261211140000_aviso_no_puede_ir
20261216120000_codigos_y_suscripciones
20261216130000_bajas_de_whatsapp
migration_lock.toml
```

Si ves otras migraciones o falta alguna, detente y escríbeme: la guía hay que
actualizarla.

---

## 4. Las migraciones de la base de datos

Una migración es un cambio a la base de datos (una tabla o columna nueva). **Las
ocho de esta tanda son aditivas**: agregan cosas y no borran ninguna. Por eso el
código viejo (el que corre hoy) sigue funcionando con ellas ya puestas. Se aplican
**antes** de desplegar el código nuevo, porque el nuevo no anda sin ellas.

Las aplica una persona (tú), a mano, nunca el script de despliegue.

### 4.1 Conectarte a la base

Este comando carga los datos de conexión (sin mostrarlos) para que `psql`
hable con Neon:

```bash
cd /opt/eli/repo && source deploy/lib-entorno.sh && cargar_entorno /etc/eli/eli.env DIRECT_URL DATABASE_URL && conexion_desde_url DIRECT_URL
```

**Qué debes ver:** nada. Vuelve a aparecer el cursor sin ningún mensaje. Si sale
un error (por ejemplo "No puedo leer /etc/eli/eli.env" o "La variable está
vacía"), detente y escríbeme.

Pruébalo:

```bash
psql -Atc "select current_database(), count(*) from _prisma_migrations"
```

**Qué debes ver:** una línea con el nombre de la base, una barra y un número
(las migraciones registradas hasta hoy), por ejemplo `neondb|27`. Si dice
`connection refused`, `password authentication failed` o parecido, detente.

### 4.2 Ver cuáles ya están y cuáles faltan

```bash
psql -Atc "select migration_name from _prisma_migrations where finished_at is not null and rolled_back_at is null order by migration_name desc limit 3"
```

**Qué debes ver:** la última que aparece arriba es
`20261112140000_etapa_9_endurecer_planes_y_sedes`. **Ninguna** de las ocho
nuevas debe estar en esa lista todavía. Si alguna de las nuevas ya aparece, no
pasa nada grave (el bucle de abajo la salta), pero escríbeme.

### 4.3 Aplicar las que faltan (el bucle seguro)

Este bloque aplica **en orden** las ocho migraciones. Para cada una:
1. pregunta a la base si ya está registrada y, si lo está, **la salta**;
2. si no, la aplica con `lock_timeout=5s` (si la base está ocupada y no suelta
   la tabla en 5 segundos, la migración falla entera sin dejar nada a medias);
3. **se detiene en el primer error**, sin seguir con las demás.

Cópialo completo y pégalo de una vez:

```bash
cd /opt/eli/repo && (
for m in 20261121120000_sacar_del_equipo 20261122120000_paquetes_de_sesiones 20261122130000_verificar_correo 20261211120000_confirmar_la_hora_y_whatsapp 20261211130000_sala_de_espera 20261211140000_aviso_no_puede_ir 20261216120000_codigos_y_suscripciones 20261216130000_bajas_de_whatsapp; do
  hecha="$(psql -Atq -c "select count(*) from _prisma_migrations where migration_name = '$m' and finished_at is not null and rolled_back_at is null")" || { echo "NO PUDE CONSULTAR LA BASE. DETENTE Y ESCRIBEME."; exit 1; }
  if [ "$hecha" != "0" ]; then echo "--- ya estaba registrada, la salto: $m"; continue; fi
  echo "=== aplicando: $m"
  PGOPTIONS='-c lock_timeout=5s' psql -v ON_ERROR_STOP=1 -f "prisma/migrations/$m/migration.sql" || { echo "!!! FALLO $m. DETENTE Y ESCRIBEME. No sigas."; exit 1; }
  echo "=== lista: $m"
done
echo "FIN SIN ERRORES"
)
```

**Qué debes ver**, para cada migración, líneas como `BEGIN`, `SET`,
`ALTER TABLE` o `CREATE TABLE`, `COMMIT` y luego `=== lista: <nombre>`. Al
final, `FIN SIN ERRORES`.

Notas:
- `20261122120000_paquetes_de_sesiones` y `20261211120000_confirmar_la_hora_y_whatsapp`
  tienen una última sentencia **fuera de la transacción**
  (`VALIDATE CONSTRAINT`). Es parte del mismo archivo y se aplica sola con el
  bucle: verás un `ALTER TABLE` después del `COMMIT`. Es normal.
- `20261122130000_verificar_correo` hace un `UPDATE` sobre todas las cuentas
  (las que ya existen quedan "verificadas": a nadie se le pide confirmar nada).
  Verás `UPDATE N`, donde N es el número de cuentas. Es normal.
- Si algo falla con `canceling statement due to lock timeout`: la base estaba
  ocupada. No quedó nada a medias. Espera un minuto y **vuelve a pegar el
  mismo bloque**: salta las que ya están y sigue con la que faltó.
- Si falla con `already exists` ("ya existe"): esa migración ya estaba aplicada
  pero sin registrar. No la repitas: sigue con 4.4 y, cuando llegues a 6.1, el
  paso de registrar la deja anotada. Escríbeme antes.
- Si el error es otro, **detente y escríbeme**. No intentes arreglarlo.

### 4.4 Comprobar que quedaron bien

Es una consulta de sólo lectura. Pega todo el bloque junto:

```bash
psql -v ON_ERROR_STOP=1 <<'SQL'
SELECT '1 sacar_del_equipo' AS migracion,
  (SELECT count(*) = 1 FROM information_schema.columns
    WHERE table_name = 'miembros_negocio' AND column_name = 'archivadoEn') AS ok
UNION ALL SELECT '2 paquetes: tablas',
  (SELECT count(*) = 3 FROM information_schema.tables
    WHERE table_name IN ('paquetes', 'paquetes_de_clientes', 'usos_de_paquete'))
UNION ALL SELECT '2 paquetes: medio de pago y rubro',
  EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'atencion_pagos_method_check'
          AND pg_get_constraintdef(oid) LIKE '%paquete%' AND convalidated)
  AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'negocios_type_check'
          AND pg_get_constraintdef(oid) LIKE '%estetica%')
UNION ALL SELECT '3 verificar_correo: columnas',
  (SELECT count(*) = 4 FROM information_schema.columns
    WHERE table_name = 'usuarios'
      AND column_name IN ('emailVerificadoEn', 'verificacionTokenHash', 'verificacionVenceEn', 'verificacionEnviadaEn'))
UNION ALL SELECT '3 verificar_correo: cuentas de antes verificadas',
  (SELECT count(*) = 0 FROM "usuarios" WHERE "emailVerificadoEn" IS NULL)
UNION ALL SELECT '4 confirmar_la_hora',
  (SELECT count(*) = 1 FROM information_schema.columns
    WHERE table_name = 'citas' AND column_name = 'confirmadaPorClienteEn')
  AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'envios_a_clientes_tipo_check'
          AND pg_get_constraintdef(oid) LIKE '%confirmacion-de-reserva%' AND convalidated)
UNION ALL SELECT '5 sala_de_espera',
  (SELECT count(*) = 2 FROM information_schema.columns
    WHERE (table_name = 'atenciones' AND column_name = 'esperaConId')
       OR (table_name = 'negocios' AND column_name = 'salaTokenHash'))
  AND (SELECT count(*) = 1 FROM pg_trigger WHERE tgname = 'atenciones_espera_mismo_negocio')
  AND (SELECT count(*) = 1 FROM pg_constraint WHERE conname = 'atenciones_esperaConId_fkey')
UNION ALL SELECT '6 aviso_no_puede_ir',
  (SELECT count(*) = 1 FROM information_schema.columns
    WHERE table_name = 'citas' AND column_name = 'avisoNoPuedeIrEn')
UNION ALL SELECT '7 codigos_y_suscripciones',
  (SELECT count(*) = 2 FROM information_schema.tables
    WHERE table_name IN ('codigos_promocionales', 'suscripciones'))
  AND (SELECT count(*) = 10 FROM pg_constraint WHERE conname IN (
    'codigos_promocionales_plan_check', 'codigos_promocionales_meses_check', 'codigos_promocionales_codigo_check',
    'codigos_promocionales_canje_check', 'codigos_promocionales_excluyentes_check', 'codigos_promocionales_anulado_check',
    'suscripciones_estado_check', 'suscripciones_plan_check', 'suscripciones_personas_check', 'suscripciones_proveedor_check'))
UNION ALL SELECT '8 bajas_de_whatsapp',
  (SELECT count(*) = 1 FROM information_schema.tables WHERE table_name = 'bajas_de_whatsapp')
  AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'bajas_de_whatsapp_telefono_check');
SQL
```

**Qué debes ver:** una tabla de 11 filas y **todas con `t`** en la columna `ok`.
Una sola `f` y te detienes: no despliegues, escríbeme con esa fila.

(Una excepción posible: "3 verificar_correo: cuentas de antes verificadas" da
`f` si alguien se registró justo entre la migración y ahora. Es inofensivo: esa
persona verá un aviso en su panel con "Reenviar". Igual cuéntamelo.)

### 4.5 Qué hace cada migración, cómo comprobarla sola y cómo deshacerla

Esto es de consulta. **No hace falta deshacer nada si todo salió bien.** Si una
migración llegó a aplicarse y quieres deshacerla, **no lo hagas tú: escríbeme
primero**. Los comandos están aquí para que se sepa qué se haría y qué se
pierde. Todas se deshacen **con el código viejo desplegado** (el que corre hoy,
si no has desplegado todavía).

| # | Migración | Qué hace en una línea |
|---|---|---|
| 1 | `20261121120000_sacar_del_equipo` | Una columna nueva (`miembros_negocio.archivadoEn`) para poder sacar a alguien del equipo sin borrar su historia. |
| 2 | `20261122120000_paquetes_de_sesiones` | Tres tablas nuevas de paquetes de sesiones ("6 sesiones por $150.000"), el medio de pago interno `paquete` y el rubro Centro de estética. |
| 3 | `20261122130000_verificar_correo` | Cuatro columnas en `usuarios` para verificar el correo al registrarse; las cuentas de antes quedan verificadas. |
| 4 | `20261211120000_confirmar_la_hora_y_whatsapp` | La columna con que la clienta confirma su hora, y dos tipos de mensaje nuevos (recordatorio y confirmación de reserva). |
| 5 | `20261211130000_sala_de_espera` | Dos columnas y un control para la sala de espera por profesional (pantalla del televisor). |
| 6 | `20261211140000_aviso_no_puede_ir` | Una columna con que la clienta avisa "No puedo ir". |
| 7 | `20261216120000_codigos_y_suscripciones` | Dos tablas nuevas: códigos promocionales y suscripciones. |
| 8 | `20261216130000_bajas_de_whatsapp` | Una tabla nueva: los números que respondieron BAJA por WhatsApp y no deben recibir más mensajes. |

**1. `sacar_del_equipo`**

Aplicar sola (sólo si el bucle se detuvo antes):

```bash
PGOPTIONS='-c lock_timeout=5s' psql -v ON_ERROR_STOP=1 -f prisma/migrations/20261121120000_sacar_del_equipo/migration.sql
```

Comprobar (debe responder `1`):

```bash
psql -Atc "SELECT count(*) FROM information_schema.columns WHERE table_name = 'miembros_negocio' AND column_name = 'archivadoEn'"
```

Deshacer (se pierde quién salió del equipo: vuelven a aparecer):
`ALTER TABLE "miembros_negocio" DROP COLUMN "archivadoEn";`

**2. `paquetes_de_sesiones`**

Aplicar sola:

```bash
PGOPTIONS='-c lock_timeout=5s' psql -v ON_ERROR_STOP=1 -f prisma/migrations/20261122120000_paquetes_de_sesiones/migration.sql
```

Comprobar (debe responder `3` y luego `t`):

```bash
psql -Atc "SELECT count(*) FROM information_schema.tables WHERE table_name IN ('paquetes', 'paquetes_de_clientes', 'usos_de_paquete')"
```

```bash
psql -Atc "SELECT pg_get_constraintdef(oid) LIKE '%paquete%' FROM pg_constraint WHERE conname = 'atencion_pagos_method_check'"
```

Deshacer: sólo si ningún pago usa el medio `paquete`:
`DROP TABLE usos_de_paquete, paquetes_de_clientes, paquetes;` y volver el CHECK
de `atencion_pagos` a los cinco medios de antes (esa parte la escribo yo, no la
improvises).

**3. `verificar_correo`**

Aplicar sola:

```bash
PGOPTIONS='-c lock_timeout=5s' psql -v ON_ERROR_STOP=1 -f prisma/migrations/20261122130000_verificar_correo/migration.sql
```

Comprobar (debe responder `4|0`: las cuatro columnas y ninguna cuenta de antes
sin verificar):

```bash
psql -Atc "SELECT (SELECT count(*) FROM information_schema.columns WHERE table_name = 'usuarios' AND column_name IN ('emailVerificadoEn', 'verificacionTokenHash', 'verificacionVenceEn', 'verificacionEnviadaEn')), (SELECT count(*) FROM \"usuarios\" WHERE \"emailVerificadoEn\" IS NULL)"
```

Deshacer (se pierde quién confirmó su correo):

```
ALTER TABLE "usuarios" DROP COLUMN "emailVerificadoEn",
  DROP COLUMN "verificacionTokenHash", DROP COLUMN "verificacionVenceEn",
  DROP COLUMN "verificacionEnviadaEn";
```

**4. `confirmar_la_hora_y_whatsapp`**

Aplicar sola:

```bash
PGOPTIONS='-c lock_timeout=5s' psql -v ON_ERROR_STOP=1 -f prisma/migrations/20261211120000_confirmar_la_hora_y_whatsapp/migration.sql
```

Comprobar (debe responder `1` y luego `t`):

```bash
psql -Atc "SELECT count(*) FROM information_schema.columns WHERE table_name = 'citas' AND column_name = 'confirmadaPorClienteEn'"
```

```bash
psql -Atc "SELECT pg_get_constraintdef(oid) LIKE '%confirmacion-de-reserva%' AND convalidated FROM pg_constraint WHERE conname = 'envios_a_clientes_tipo_check'"
```

Deshacer: `ALTER TABLE "citas" DROP COLUMN "confirmadaPorClienteEn";` y volver el
CHECK `envios_a_clientes_tipo_check` a los cuatro tipos de antes (sólo si
ningún envío usa los dos nuevos; esa parte la escribo yo).

**5. `sala_de_espera`**

Aplicar sola:

```bash
PGOPTIONS='-c lock_timeout=5s' psql -v ON_ERROR_STOP=1 -f prisma/migrations/20261211130000_sala_de_espera/migration.sql
```

Comprobar (debe responder `2|1|1`: las dos columnas, el control y la
referencia):

```bash
psql -Atc "SELECT (SELECT count(*) FROM information_schema.columns WHERE (table_name = 'atenciones' AND column_name = 'esperaConId') OR (table_name = 'negocios' AND column_name = 'salaTokenHash')), (SELECT count(*) FROM pg_trigger WHERE tgname = 'atenciones_espera_mismo_negocio'), (SELECT count(*) FROM pg_constraint WHERE conname = 'atenciones_esperaConId_fkey')"
```

Deshacer (se pierde sólo quién espera con quién hoy y los enlaces de la sala;
la dueña genera uno nuevo):

```
BEGIN;
DROP TRIGGER IF EXISTS atenciones_espera_mismo_negocio ON "atenciones";
DROP FUNCTION IF EXISTS atenciones_espera_mismo_negocio();
ALTER TABLE "atenciones" DROP COLUMN "esperaConId";
DROP INDEX IF EXISTS "negocios_salaTokenHash_key";
ALTER TABLE "negocios" DROP COLUMN "salaTokenHash";
COMMIT;
```

**6. `aviso_no_puede_ir`**

Aplicar sola:

```bash
PGOPTIONS='-c lock_timeout=5s' psql -v ON_ERROR_STOP=1 -f prisma/migrations/20261211140000_aviso_no_puede_ir/migration.sql
```

Comprobar (debe responder `1`):

```bash
psql -Atc "SELECT count(*) FROM information_schema.columns WHERE table_name = 'citas' AND column_name = 'avisoNoPuedeIrEn'"
```

Deshacer: `ALTER TABLE "citas" DROP COLUMN "avisoNoPuedeIrEn";` (se pierde quién
avisó que no podía ir).

**7. `codigos_y_suscripciones`**

Aplicar sola:

```bash
PGOPTIONS='-c lock_timeout=5s' psql -v ON_ERROR_STOP=1 -f prisma/migrations/20261216120000_codigos_y_suscripciones/migration.sql
```

Comprobar (debe responder `2`):

```bash
psql -Atc "SELECT count(*) FROM information_schema.tables WHERE table_name IN ('codigos_promocionales', 'suscripciones')"
```

Deshacer: `DROP TABLE suscripciones, codigos_promocionales;` **sólo si ningún
código se canjeó y nadie pagó** (si no, se perdería esa información).

**8. `bajas_de_whatsapp`**

Aplicar sola:

```bash
PGOPTIONS='-c lock_timeout=5s' psql -v ON_ERROR_STOP=1 -f prisma/migrations/20261216130000_bajas_de_whatsapp/migration.sql
```

Comprobar (debe responder `1`):

```bash
psql -Atc "SELECT count(*) FROM information_schema.tables WHERE table_name = 'bajas_de_whatsapp'"
```

Deshacer: `DROP TABLE "bajas_de_whatsapp";` **sólo con el código viejo
desplegado y sabiendo que se pierde la lista de quienes pidieron BAJA** (a esas
personas les volverían a llegar mensajes si vuelven a marcar la casilla al
reservar). Escríbeme antes.

---

## 5. Desplegar el código nuevo

```bash
cd /opt/eli/repo && ./deploy/actualizar.sh
```

Esto baja `origin/main`, arma una carpeta nueva con la versión, la compila y
cambia a ella. Mientras tanto la versión de hoy sigue atendiendo. Tarda unos 3
a 6 minutos.

**Qué debes ver, en orden:**

1. `==> Bajando los cambios de GitHub...` y `Versión a instalar: ...`.
2. Un aviso grande: `ESTA VERSIÓN TRAE MIGRACIONES NUEVAS DE LA BASE DE DATOS`,
   con la lista de las ocho.
3. Luego, **un aviso en amarillo/`AVISO`: "La base NO tiene registradas como
   aplicadas"** con las ocho. **Es lo esperado**: las aplicaste, pero todavía
   no las anotaste en el registro de Prisma (eso es el paso 6). No es un error.
4. Te pide: `Para continuar, escribe exactamente:  YA APLIQUE LAS MIGRACIONES`.
   Escríbelo **tal cual**, en mayúsculas, y Enter. (Sólo hazlo si el 4.4 dio
   todo `t`.)
5. `Instalando dependencias`, `Compilando`, `Activando la versión nueva y
   reiniciando el servicio...`.
6. `Responde (http://127.0.0.1:3000/)` (y la dirección de salud extra, si la
   tienes puesta) y al final **`Listo: Eli corre la versión <12 letras>.`**

Si el script dice `ERROR` en algún punto:
- Antes de "Activando": no pasó nada, la versión de hoy sigue andando.
- Si dice que **volvió a la versión anterior**: también quedó andando la de
  hoy. En ambos casos escríbeme con las últimas líneas de la pantalla.

Si escribes algo distinto de la frase, cancela y no cambia nada: puedes volver
a correr el comando.

### 5.1 Comprobar que arrancó

```bash
systemctl is-active eli
```

**Qué debes ver:** `active`.

```bash
journalctl -u eli -n 20 --no-pager
```

**Qué debes ver:** mensajes normales de arranque de Next.js (por ejemplo `Ready
in ...`). **No** debe haber líneas con `Error`, `ECONNREFUSED` o `PrismaClient`.
Si hay, escríbeme.

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/
```

**Qué debes ver:** `200`.

---

## 6. Dejar anotadas las migraciones

Prisma lleva un registro de qué migraciones se aplicaron. Como las aplicaste a
mano, ahora las anotas (esto **no cambia nada de la base**; sólo escribe una
fila por migración en `_prisma_migrations`). Se hace después de desplegar porque
Prisma necesita la carpeta nueva.

### 6.1 Registrarlas

Primero vuelve a cargar la conexión (por si abriste otra ventana) desde la carpeta
de la versión nueva:

```bash
cd /opt/eli/current && source deploy/lib-entorno.sh && cargar_entorno /etc/eli/eli.env DIRECT_URL DATABASE_URL && conexion_desde_url DIRECT_URL
```

**Qué debes ver:** nada.

Ahora el bucle. Salta las que ya estén anotadas y se detiene al primer error:

```bash
cd /opt/eli/current && (
for m in 20261121120000_sacar_del_equipo 20261122120000_paquetes_de_sesiones 20261122130000_verificar_correo 20261211120000_confirmar_la_hora_y_whatsapp 20261211130000_sala_de_espera 20261211140000_aviso_no_puede_ir 20261216120000_codigos_y_suscripciones 20261216130000_bajas_de_whatsapp; do
  hecha="$(psql -Atq -c "select count(*) from _prisma_migrations where migration_name = '$m' and finished_at is not null and rolled_back_at is null")" || { echo "NO PUDE CONSULTAR LA BASE. DETENTE Y ESCRIBEME."; exit 1; }
  if [ "$hecha" != "0" ]; then echo "--- ya estaba anotada, la salto: $m"; continue; fi
  echo "=== anotando: $m"
  npx prisma migrate resolve --applied "$m" || { echo "!!! FALLO $m. DETENTE Y ESCRIBEME."; exit 1; }
done
echo "FIN SIN ERRORES"
)
```

**Qué debes ver:** por cada una, `Migration 2026... marked as applied.` y al
final `FIN SIN ERRORES`. (Prisma puede imprimir antes una línea sobre la
configuración que carga; es normal.)

### 6.2 Comprobar el registro

```bash
psql -Atc "select migration_name from _prisma_migrations where migration_name >= '20261121' order by migration_name"
```

**Qué debes ver:** las ocho migraciones, una por línea, en este orden:

```
20261121120000_sacar_del_equipo
20261122120000_paquetes_de_sesiones
20261122130000_verificar_correo
20261211120000_confirmar_la_hora_y_whatsapp
20261211130000_sala_de_espera
20261211140000_aviso_no_puede_ir
20261216120000_codigos_y_suscripciones
20261216130000_bajas_de_whatsapp
```

Y que el script de despliegue ya no se queje:

```bash
cd /opt/eli/repo && ./deploy/actualizar.sh
```

**Qué debes ver:** `Esa versión ya está activa y responde. No hay nada que
hacer.` (Es sólo una comprobación extra.)

---

## 7. Probar a mano en eliagenda.com

Hazlo con calma, en este orden. Si algo falla, **no sigas probando**: anótalo y
escríbeme.

1. **Entrar.** Abre <https://eliagenda.com>, inicia sesión con tu cuenta. Debe
   entrar al panel, sin errores.
2. **Agenda.** Abre la Agenda. Deben verse las citas de siempre.
3. **Una reserva pública.** En otra ventana (o en modo incógnito) entra a la
   página de reservas de un negocio de prueba y haz una reserva. Debe quedar
   agendada y aparecer en la Agenda del negocio. (Bórrala o cancélala después.)
4. **Una página de cita con "Confirmar mi hora".** Abre el enlace de la cita
   que acabas de crear (el de "ver o cambiar mi hora" del correo, o desde la
   agenda). Debe verse el botón **"Confirmar mi hora"**. Púlsalo: la cita debe
   aparecer confirmada por la clienta en la Agenda.
5. **Equipo.** Abre Equipo. Debe cargar la lista. Si hay alguien de prueba, el
   menú debe ofrecer sacarlo del equipo (no lo hagas con una persona real).
6. **Configuración.** Debe abrir sin errores, con la pestaña de Plan y la
   tarjeta de WhatsApp (que dirá que Eli todavía lo está conectando: es lo
   esperado).
7. **Reportes › Para el contador.** Debe abrir y mostrar el resumen.
8. **`/plataforma`.** Con la variable `ADMIN_PLATAFORMA_EMAIL` vacía debe mostrar
   "página no encontrada" (404), incluso estando tú con sesión. Es lo esperado:
   se enciende en la sección 10.

**Si todo anda:** deja la copia `antes-...` de Neon unos días y sigue con la
sección 10. Si algo no anda y es serio, ve a la sección 8 (volver atrás).

---

## 8. Volver atrás

### 8.1 Volver a la versión anterior del código

Si la versión nueva anda mal, desde el servidor:

```bash
/opt/eli/repo/deploy/volver-atras.sh
```

Cambia a la versión que estaba antes (sigue guardada; se conservan las últimas
tres) y reinicia. **Qué debes ver:** `Versión actual: ...`, `Se vuelve a: ...` y
al final `Listo: Eli corre ...`.

Como la versión que dejas trae migraciones que la anterior no conoce, el script
te muestra un aviso con la lista y pide: `¿Seguir de todos modos? Escribe SI`.
**Escribe `SI` y Enter.** Es lo normal: el código viejo anda con las migraciones
puestas (son aditivas).

Si lo corres otra vez, vuelves a la versión nueva (va y viene entre las dos).
**No lo uses entre las 12:50 y las 13:20 UTC.**

### 8.2 Qué NO deshace

- **No deshace las migraciones.** Las ocho siguen en la base, y está bien: son
  aditivas y el código de hoy sigue funcionando con ellas (no usa las columnas
  ni tablas nuevas). No hace falta deshacerlas para volver atrás.
- **No borra** lo que la gente haya hecho con las funciones nuevas mientras
  estuvo la versión nueva (por ejemplo, confirmaciones de hora): quedan en la
  base, sólo que la versión vieja no las muestra.
- **No cambia el archivo de variables** `/etc/eli/eli.env`.

### 8.3 Cuándo restaurar la copia de Neon

**Sólo** si la base quedó dañada, es decir, si una migración dejó datos mal
después de su `COMMIT` (por ejemplo, cuentas con datos cambiados que no
deberían) y el código viejo tampoco funciona. Es el último recurso, porque
**se pierde todo lo que la gente haya hecho desde que se hizo la copia**. No lo
hagas por tu cuenta: escríbeme y decidimos juntos. La copia es la rama `antes-...` de
Neon (2.2); también está el `.dump` del servidor (2.1) y `probar-restauracion.sh`
sirve para ensayar una restauración sin tocar producción.

---

## 9. Variables de entorno (`/etc/eli/eli.env`)

El archivo `/etc/eli/eli.env` guarda las claves de Eli. **Nunca escribas aquí
nada en un chat; los valores sólo viven en este archivo y en tu gestor de
contraseñas.** Todas son una línea `NOMBRE=valor` (sin comillas, sin espacios
alrededor del `=`).

### 9.1 Las que ya existen (no las toques)

| Variable | Obligatoria | Para qué sirve | Si falta |
|---|---|---|---|
| `NODE_ENV` | Sí (`production`) | Modo producción. | Se activan modos de desarrollo: peligroso. |
| `DATABASE_URL` | Sí | La base (Neon) con pooler; la usa la app. | Eli no arranca. |
| `DIRECT_URL` | Sí | La base, conexión directa; respaldos y migraciones. | No hay respaldos ni migraciones. |
| `NEXTAUTH_URL` | Sí | La dirección pública: `https://eliagenda.com`. | Los correos no salen bien. |
| `NEXTAUTH_SECRET` | Sí | Firma las sesiones y los enlaces de los correos. | Nadie puede entrar; **no la cambies**: los enlaces de correos ya enviados dejarían de servir. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Sí | Entrar con Google. | "Continuar con Google" no funciona. |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Sí | Límite de intentos. | Todo endpoint responde 429 (Eli "se cierra"). |
| `CRON_SECRET` | Sí | Protege los recordatorios y correos automáticos. | Los crons responden 401: no salen recordatorios. |
| `RESEND_API_KEY` | Recomendada | Envío de correos. **Confirma que está**: la verificación de correo y los avisos dependen de ella. | No sale ningún correo (tampoco la verificación al registrarse). |
| `RESEND_FROM_EMAIL` | Recomendada | Remitente de los correos (de tu dominio verificado en Resend). **Confirma que está.** | Usa uno por defecto que no es tuyo. |
| `SOPORTE_EMAIL` | Recomendada | Recibe soporte y los avisos de fallos de respaldos y crons. | Esos avisos no llegan. |
| `ELI_URL_SALUD_EXTRA` | Opcional | Página que los scripts de despliegue comprueban además de la portada. | Sólo se comprueba la portada. |

### 9.2 Las nuevas (todas opcionales; sin ellas la función queda apagada)

| Variable | Para qué sirve | Si falta |
|---|---|---|
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` (las cuatro juntas) | Fotos (logo, portada, foto de cada persona del equipo), guardadas en Cloudflare R2. | **Las fotos no están disponibles**: subir una responde un aviso y las páginas muestran las iniciales. Nada más se rompe. *Puede que ya las hayas cargado antes: comprueba con 9.3.* |
| `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` (las cuatro juntas) | WhatsApp: recordatorio con botones "Confirmo" y "No puedo ir", y confirmación de reserva. | **WhatsApp queda apagado**: no se manda nada por ahí, el webhook responde 404 y Configuración dice que Eli lo está conectando. Los recordatorios siguen por correo. |
| `WHATSAPP_GRAPH_VERSION` | Versión de la API de Meta (por defecto `v21.0`). | Usa `v21.0`. Ponla sólo si Meta retira esa versión. |
| `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET` (las dos juntas) | Pagar la suscripción con Mercado Pago y que Eli reciba los avisos de los cobros. | **La pasarela queda apagada**: los botones de pagar y cancelar responden "el pago todavía no está disponible" y el webhook responde 503. |
| `ADMIN_PLATAFORMA_EMAIL` | El correo del administrador de la plataforma: `arodriguez@sistemaone.com`. Abre `/plataforma` (suscriptores y códigos). | **`/plataforma` da 404 a todos**, incluido tú. Es el interruptor de apagado. |
| `COBRO_ACTIVO_DESDE` | La fecha en que se enciende el cobro (formato fecha ISO, por ejemplo `2027-02-01T03:00:00Z`). | **Vacía, ausente o con una fecha inválida = cobro apagado**: todos tienen acceso siempre, no se bloquea nada. Es el lado seguro. |

Sobre `COBRO_ACTIVO_DESDE` (importante): cuando la fecha está puesta, tiene
acceso quien cumpla alguna de estas: prueba o código vigente, suscripción
pagada, 7 días de gracia tras un pago fallido, o **30 días de gracia inicial
para los negocios que ya existían** (creados antes de esa fecha, contados desde
esa fecha). El número de 30 días lo marcó el código como "el dueño aún no lo
confirmó": confírmalo antes de encender el cobro.

### 9.3 Ver qué variables están puestas (sin mostrar ningún valor)

```bash
for v in NODE_ENV DATABASE_URL DIRECT_URL NEXTAUTH_URL NEXTAUTH_SECRET GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET UPSTASH_REDIS_REST_URL UPSTASH_REDIS_REST_TOKEN CRON_SECRET RESEND_API_KEY RESEND_FROM_EMAIL SOPORTE_EMAIL ELI_URL_SALUD_EXTRA R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY R2_BUCKET WHATSAPP_PHONE_NUMBER_ID WHATSAPP_ACCESS_TOKEN WHATSAPP_APP_SECRET WHATSAPP_VERIFY_TOKEN WHATSAPP_GRAPH_VERSION MERCADOPAGO_ACCESS_TOKEN MERCADOPAGO_WEBHOOK_SECRET ADMIN_PLATAFORMA_EMAIL COBRO_ACTIVO_DESDE; do if grep -q "^$v=." /etc/eli/eli.env; then echo "puesta   $v"; else echo "vacía    $v"; fi; done
```

**Qué debes ver:** `puesta` en las del 9.1 (salvo `ELI_URL_SALUD_EXTRA`, que es
opcional). Las del 9.2 saldrán `vacía` hasta que las cargues en la sección 10;
**eso es lo correcto para esta publicación**. Sólo se muestran nombres, nunca
valores. Si alguna de las del 9.1 sale `vacía` (sobre todo `RESEND_API_KEY` o
`RESEND_FROM_EMAIL`), detente y escríbeme.

### 9.4 Cómo editar el archivo

```bash
sudo nano /etc/eli/eli.env
```

Pide la contraseña del usuario `eli` (no se ve al escribirla). Se abre un
editor de texto. Baja con las flechas hasta el final, agrega **una línea por
variable** y:
- guardar: `Ctrl+O` y luego Enter;
- salir: `Ctrl+X`.

**Reglas:** sin comillas, sin espacios alrededor del `=`, sin la palabra
`export`, una variable por línea. Para dejar una variable apagada, bórrala o
déjala sin valor (`NOMBRE=`).

Comprueba los permisos del archivo (no se tocan, pero conviene mirarlos):

```bash
ls -l /etc/eli/eli.env
```

**Qué debes ver:** empieza con `-rw-r-----` y dice `root eli`.

### 9.5 Reiniciar para que Eli lea los cambios

Una variable nueva no se lee hasta reiniciar:

```bash
sudo systemctl restart eli
```

Espera unos 10 segundos y comprueba:

```bash
systemctl is-active eli
```

**Qué debes ver:** `active`.

```bash
journalctl -u eli -n 30 --no-pager
```

**Qué debes ver:** arranque normal, sin `Error`. Y que responde:

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/
```

**Qué debes ver:** `200`. Si algo no arranca, **deshaz el último cambio** en
`eli.env` (`sudo nano`, borra la línea que agregaste), reinicia otra vez y
escríbeme.

---

## 10. Después de publicar: encender las funciones, una por una

Cada punto es **independiente**: puedes hacer uno hoy y otro la próxima semana.
Después de cargar variables en cada uno, se reinicia (9.5) y se prueba. Mientras
no se hagan, **nada cambia para tus clientes**.

### 10.1 Fotos (Cloudflare R2)

*(POR CONFIRMAR los nombres de las pantallas de Cloudflare.)*

1. En <https://dash.cloudflare.com> abre **R2** y crea un **bucket**, por
   ejemplo `eli-fotos`. Déjalo **privado**: sin acceso público ni dominio
   propio (Eli sube y sirve las fotos él mismo, desde `/fotos/` en su dominio).
2. Anota tu **ID de cuenta** (Account ID), que aparece en la página de R2.
3. En R2 → **Manage API tokens** (Administrar tokens de API) crea un token **S3**
   con permiso de **lectura y escritura sólo sobre ese bucket**. Cloudflare te
   muestra **una sola vez** la *Access Key ID* y la *Secret Access Key*:
   guárdalas de inmediato en tu gestor de contraseñas.
4. Carga las cuatro en `eli.env` (9.4):
   `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`.
5. Reinicia (9.5).
6. **Prueba:** en Configuración sube un logo. Debe aparecer en la página
   pública de reservas.

### 10.2 WhatsApp (cuenta de Meta)

La guía completa, paso a paso, está en **`docs/whatsapp-plantillas.md`**
(cuenta de Meta Business, verificar la empresa, número dedicado, las dos
plantillas, token permanente, secreto de la app y webhook). Puede tardar días
(Meta revisa la empresa y las plantillas). Resumen del orden:

1. Seguir los pasos 1 a 6 de esa guía en Meta.
2. Cargar las **cuatro** variables `WHATSAPP_*` en `eli.env` (paso 8 de esa
   guía) y **reiniciar (9.5) antes** de configurar el webhook en Meta: Meta
   prueba la dirección al guardarla y Eli sólo responde con las variables
   puestas.
3. Configurar el webhook en Meta
   (`https://eliagenda.com/api/whatsapp/webhook`, con tu `WHATSAPP_VERIFY_TOKEN`)
   y suscribirse a `messages`.
4. Probar con tu propio celular (paso 9 de esa guía).

Hasta que las plantillas estén **Aprobadas** por Meta, los envíos de WhatsApp
fallan sin ruido y el correo sale igual.

### 10.3 Mercado Pago (cuenta de vendedor)

> **Al cierre:** la guía detallada de Mercado Pago (`docs/mercadopago-pasos.md`)
> todavía no existe en el repositorio al escribir esto. Cuando esté, **manda esa
> guía sobre lo que sigue**. Lo de abajo es el orden y los nombres que sí están
> en el código; los nombres de las pantallas son **POR CONFIRMAR**.

1. Crea (o usa) tu **cuenta de vendedor** de Mercado Pago Chile y una
   **aplicación** en su panel de desarrolladores. Si te piden RUT personal o de
   la empresa: **POR CONFIRMAR** (las fuentes que se revisaron se contradecían).
2. Obtén las dos credenciales:
   - el **Access Token** de la aplicación va en `MERCADOPAGO_ACCESS_TOKEN`;
   - la **clave secreta de las notificaciones (webhooks)** va en
     `MERCADOPAGO_WEBHOOK_SECRET`.
3. En el panel de Mercado Pago, configura la notificación (webhook) con esta
   dirección:

   ```
   https://eliagenda.com/api/pasarela/mercadopago/webhook
   ```

   y suscríbete a los eventos de **suscripciones** (`subscription_preapproval`)
   y de **cobros recurrentes de suscripciones**
   (`subscription_authorized_payment`). *(POR CONFIRMAR los nombres exactos en
   la pantalla de Chile.)*
4. **Primero con credenciales de PRUEBA** (modo sandbox; **POR CONFIRMAR** que
   Mercado Pago Chile las ofrezca para suscripciones y cómo se piden). Carga
   las de prueba en `eli.env` (9.4), reinicia (9.5) y haz la prueba de abajo.
5. Con la prueba bien, **recién entonces** cambia a las credenciales reales,
   reinicia y haz una prueba mínima con una tarjeta real tuya.

### 10.4 Panel de la plataforma (`/plataforma`)

El orden importa (así nadie se adelanta con tu correo):

0. **Si ya existe una cuenta con ese correo** (la creaste antes, o la pudo crear
   otra persona), recupérala primero: en Iniciar sesión toca "¿Olvidaste tu
   contraseña?" con `arodriguez@sistemaone.com` y crea una contraseña nueva
   desde el enlace que te llega. Ojo: la migración que agregó la confirmación
   de correo dio por confirmadas todas las cuentas que ya existían, así que una
   cuenta vieja con tu correo **ya cuenta como confirmada**; con la contraseña
   cambiada desde tu casilla, sólo tú tienes la llave. Si no existía ninguna,
   sigue con el paso 1.
1. **Regístrate** en eliagenda.com con `arodriguez@sistemaone.com`, como lo
   haría cualquier persona (queda con un negocio de prueba).
2. **Abre el correo "Confirma tu correo" y confírmalo.** (Si no llega: revisa
   spam y que `RESEND_API_KEY` y `RESEND_FROM_EMAIL` estén puestas.)
3. Carga en `eli.env` (9.4) la línea:

   ```
   ADMIN_PLATAFORMA_EMAIL=arodriguez@sistemaone.com
   ```

4. Reinicia (9.5).
5. **Prueba:** entra a <https://eliagenda.com/plataforma>. Debes ver las
   pestañas "Suscriptores" y "Códigos". Si ves "página no encontrada", la
   cuenta no tiene el correo confirmado o la variable no se leyó (¿reiniciaste?).
6. Crea un código de 1 mes de prueba (para un negocio tuyo) y anótalo: se
   canjea en «Activar mi plan» (`eliagenda.com/dashboard/plan`), con la cuenta
   de la dueña de ese negocio, tocando «¿Tienes algún código?». Vale hasta el
   final del día que dice el mensaje (hora de Chile).

### 10.5 Encender el cobro sin sorpresas

Este orden evita que algún negocio quede mal parado. **No saltes pasos.**

1. **Todo lo anterior hecho y andando**, con el cobro **apagado**
   (`COBRO_ACTIVO_DESDE` vacía).
2. **Prueba la pasarela con un negocio de prueba** (no uno de un cliente): con
   las credenciales de prueba de 10.3, entra a Plan de ese negocio, elige un
   plan y paga con una tarjeta de prueba. Debes comprobar:
   - te lleva a la página de Mercado Pago y vuelve a Eli;
   - el negocio queda con la suscripción **activa** (míralo también en
     `/plataforma`, como "Suscripción activa");
   - **cancelar** funciona y dice hasta cuándo sigue activo;
   - el aviso de Mercado Pago llega a Eli (en `/plataforma` cambia el estado;
     si no cambia, el webhook no está bien configurado).
   Si algo no calza, **no sigas**.
3. **Pasa a las credenciales reales** y repite una prueba mínima.
4. **Confirma las decisiones abiertas**, que el código dejó marcadas: los 30 días
   de gracia inicial, y cómo se emiten las boletas o facturas de cada cobro
   (`docs/plan-de-cobro.md`, sección 4: Mercado Pago **no** las emite sola; es
   un tema con tu contador).
5. **Avisa a tus clientes actuales** *antes* de encender. Ojo: Eli **no** les
   muestra un aviso por su cuenta antes de que se acabe el acceso (la franja de
   aviso sólo aparece cuando el negocio ya quedó sin acceso o con un pago
   fallido; **POR CONFIRMAR** si hay algún otro aviso). El mensaje a tus
   clientes (correo o WhatsApp) lo mandas tú: cuándo empieza el cobro, cuánto
   cuesta, y que tienen 30 días para activar su plan.
6. **Pon `COBRO_ACTIVO_DESDE` con una fecha FUTURA**, por ejemplo la fecha en
   que quieres que parta el cobro, en formato ISO:

   ```
   COBRO_ACTIVO_DESDE=2027-02-01T03:00:00Z
   ```

   Los negocios que ya existen quedan con **30 días de gracia desde esa
   fecha**; los nuevos parten con su prueba de 7 días. Reinicia (9.5).
7. **Revisa** `/plataforma`: las tarjetas "en prueba", "con código", "pagando" y
   "sin acceso" deben calzar con lo que esperas (casi todos deben tener acceso).
   Los negocios que ya existían aparecen como "Gracia inicial hasta el …" (hay
   un filtro con ese nombre), **no** como "Sin acceso": `/plataforma` usa las
   mismas reglas que el panel. Si alguno sale "Sin acceso", revisa que la fecha
   de `COBRO_ACTIVO_DESDE` sea la que querías.
8. **Después de esa fecha más los 30 días**, quienes no hayan activado su plan
   pasan a modo sólo lectura (nunca se borran datos). Revisa ese día
   `/plataforma` para acompañar a quien quedó sin acceso.

**Para apagar el cobro de emergencia:** deja `COBRO_ACTIVO_DESDE=` vacía (o
borra la línea), reinicia (9.5), y todos vuelven a tener acceso.

---

## 11. Si algo sale mal (los 5 errores más probables)

**1. El script se detiene con `Hay migraciones y no hay una persona para
confirmarlas`, o no pregunta la frase.** Estás corriendo el script sin una
terminal normal (por ejemplo desde un comando que lo manda al fondo). Corre
`./deploy/actualizar.sh` directamente en la Terminal, tal cual la guía.

**2. Una migración falla con `canceling statement due to lock timeout`.** La
base estaba ocupada en ese instante (alguien reservando o cobrando). No quedó
nada a medias. Espera uno o dos minutos y vuelve a pegar el bloque 4.3: salta
las que ya están y sigue desde la que falló. Si falla tres veces seguidas,
detente y escríbeme (no insistas).

**3. `actualizar.sh` termina con `La versión nueva falló y se VOLVIÓ a la
anterior`.** La versión de hoy sigue andando (no se cayó nada). Corre:

```bash
journalctl -u eli -n 100 --no-pager
```

y escríbeme las últimas líneas (sin claves). No vuelvas a intentar hasta que lo
veamos.

**4. Eli no abre después de desplegar (la página no carga o da error 502).**
Primero, `systemctl is-active eli` y `journalctl -u eli -n 50 --no-pager`. Si
no responde y no hay una explicación clara, **vuelve atrás ya**
(`/opt/eli/repo/deploy/volver-atras.sh`, sección 8.1) y escríbeme: lo primero
es que tus clientes puedan reservar.

**5. La gente no puede iniciar sesión, o ves errores de columnas
("column ... does not exist") en el registro.** Casi siempre es que falta una
migración. Corre la comprobación 4.4: si hay una `f`, esa migración no está. No
despliegues otra vez ni toques la base: escríbeme con esa fila. (Si ya
desplegaste, `volver-atras.sh` te deja con el código de antes, que no usa esas
columnas.)

Otros avisos útiles:
- **`/plataforma` da 404 para ti:** variable vacía, cuenta sin el correo
  confirmado, o no reiniciaste (10.4).
- **Un negocio dice "el pago todavía no está disponible":** faltan una o las dos
  variables de Mercado Pago (9.2).
- **WhatsApp aparece "Eli todavía está conectando":** falta una de las cuatro
  variables o no se reinició (10.2).
- **Las fotos no suben:** faltan las cuatro variables `R2_*` o están mal (10.1).

**Cuando dudes: detente, no sigas, y escríbeme.** Todo lo de esta guía se puede
retomar mañana; un paso hecho a medias y sin entender, no.

---

## Resumen de una página (sólo para tener a mano)

1. `ssh eli@187.41.114.36` → comprobar `cat /opt/eli/current/.commit` (empieza
   con `73f03b4`).
2. Respaldo: `/opt/eli/current/deploy/respaldo.sh` + rama `antes-...` en Neon.
3. `cd /opt/eli/repo && git pull --ff-only` (con `main` ya actualizada, con tu
   permiso por escrito).
4. Conectar (`cargar_entorno` + `conexion_desde_url`), bucle de aplicar las 7
   migraciones, comprobar (todas `t`).
5. `./deploy/actualizar.sh` → escribir `YA APLIQUE LAS MIGRACIONES`.
6. Anotar las 7 con `npx prisma migrate resolve --applied` (bucle).
7. Probar a mano (sección 7).
8. Nada de funciones nuevas se enciende sola. Luego, una por una: fotos,
   `/plataforma`, WhatsApp, Mercado Pago y, al final, `COBRO_ACTIVO_DESDE`.
