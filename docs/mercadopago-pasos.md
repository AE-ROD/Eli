# Cobrar con Mercado Pago: paso a paso

Para el dueño (no técnico). Con esto Eli cobra cada mes el plan a la tarjeta de
cada negocio. La tarjeta se escribe **siempre en la página de Mercado Pago**;
Eli nunca la ve ni la guarda.

> **Cómo leer este documento.** Quien lo escribió no pudo abrir la documentación
> oficial de Mercado Pago (el entorno bloqueaba el sitio). Las formas técnicas
> salen de lo que mostraba el buscador de sus páginas oficiales y de lo que
> Mercado Pago documenta en general. Todo lo que depende de una pantalla o de
> una respuesta que no se pudo comprobar está marcado **POR CONFIRMAR**. Por eso
> el paso 6 (probar de punta a punta en sandbox) **no es opcional**: es lo que
> confirma las dudas, antes de cobrar con plata real.

Mientras no se carguen las dos variables del paso 5, el cobro está **apagado**:
nada se rompe y nadie recibe cobros.

## Lo que hay que hacer, en orden

### 1. Abrir la cuenta de empresa

1. Entra a `mercadopago.cl` y crea una cuenta **de vendedor** con los datos de
   **Sistema One SpA, RUT 78.545.693-9** (no con un RUT personal, para no
   mezclar la plata). Tendrás que subir los documentos de la empresa (cédula del
   representante legal, escritura o certificado de vigencia, cuenta bancaria a
   nombre de la SpA). La lista exacta que piden: **POR CONFIRMAR** al registrarse.
2. Confirma el correo y el teléfono, y completa la verificación de identidad.
3. Anota y guarda las respuestas de soporte de Mercado Pago a lo que quedó
   pendiente en `docs/plan-de-cobro.md` (comisión por suscripción, plazo para
   retirar al banco, cuántos reintentos hace si una tarjeta falla).

### 2. Crear la aplicación

1. Entra a "Tus integraciones" (`mercadopago.cl/developers`) y crea una
   **aplicación** llamada "Eli". Elige el producto **Suscripciones** (cobros
   recurrentes) cuando te pregunte qué vas a integrar. Nombre exacto del botón y
   de la opción: **POR CONFIRMAR**.
2. Dentro de la aplicación verás las **credenciales de prueba** y las de
   **producción**. Cada una tiene un *Access Token* (empieza con `TEST-` en
   prueba y con `APP_USR-` en producción: **POR CONFIRMAR** el prefijo).

**Nunca pegues el Access Token en un chat ni en un correo.** Va sólo al servidor
(paso 5).

### 3. Usuarios y tarjetas de prueba (sandbox)

Para probar sin cobrar de verdad, Mercado Pago permite crear **cuentas de prueba**
(un vendedor y un comprador de mentira) y trae **tarjetas de prueba**.

1. En el panel de desarrolladores busca "Cuentas de prueba" y crea dos: una
   **vendedora** (la de Eli) y una **compradora**. Dónde está esta opción y cómo
   se ve: **POR CONFIRMAR**.
2. Busca la lista de **tarjetas de prueba** de Mercado Pago Chile: hay una que
   se aprueba siempre y otras que simulan un rechazo. Los números y cuál simula
   qué: **POR CONFIRMAR** en su documentación ("Tarjetas de prueba").
3. Importante: Mercado Pago pide que **el correo que se escribe al pagar
   coincida con el de la cuenta compradora**. Eli le manda a Mercado Pago el
   correo de la dueña del negocio (el de su cuenta en Eli). Si la dueña paga con
   otra cuenta de Mercado Pago, el cobro puede rechazarse. **POR CONFIRMAR** en
   sandbox; si pasa, hay que dejar que la dueña escriba su correo de Mercado Pago.

### 4. Avisar a Eli de cada pago (webhook) y la clave secreta

1. En la aplicación, abre **Webhooks** (o "Notificaciones"). Nombre exacto: **POR
   CONFIRMAR**.
2. Pon esta dirección (la misma para prueba y para producción, cada una en su
   modo): `https://eliagenda.com/api/pasarela/mercadopago/webhook`
3. Marca los eventos de **suscripciones**: "Planes y suscripciones"
   (`subscription_preapproval`) y "Pagos recurrentes de suscripciones"
   (`subscription_authorized_payment`). Los nombres en pantalla: **POR
   CONFIRMAR**. No hace falta marcar otros.
4. Mercado Pago te muestra una **clave secreta** para firmar los avisos (botón
   tipo "Revelar clave secreta"). Cópiala: es `MERCADOPAGO_WEBHOOK_SECRET`.
   Eli descarta todo aviso que no venga firmado con ella.
5. Mercado Pago ofrece un botón de "Simular notificación": úsalo después del
   paso 5 y mira que Eli responda bien. Un aviso de simulación no corresponde a
   ninguna suscripción real, así que Eli lo ignora sin cambiar nada: es lo
   esperado.

### 5. Cargar las dos variables en el servidor

En el VPS, en `/etc/eli/eli.env` (paso 6.2 de `deploy/README.md`), agrega:

```
MERCADOPAGO_ACCESS_TOKEN=<el Access Token de prueba para empezar>
MERCADOPAGO_WEBHOOK_SECRET=<la clave secreta del webhook>
```

y reinicia: `sudo systemctl restart eli`. Las dos van juntas: si falta una, el
cobro sigue apagado. (Quien programa no toca `.env` ni credenciales: esto lo
haces tú.)

> Hasta pasar a producción usa el Access Token y la clave **de prueba**, y sólo
> en el servidor de pruebas (cerrado y sin datos reales), nunca contra la base
> de producción.

### 6. Probar un cobro de punta a punta

Con las credenciales de prueba cargadas:

1. Entra a Eli con una cuenta de prueba, ve a **Plan** y pulsa **Activar plan**
   (la pantalla la hace otra parte del trabajo; el botón llama a
   `POST /api/suscripcion/iniciar`).
2. Eli te manda a la página de Mercado Pago. Entra con la **cuenta compradora de
   prueba** y paga con la **tarjeta de prueba aprobada**.
3. Vuelves a Eli. En unos segundos el plan debe figurar **activo**, con la fecha
   de la próxima renovación, y debe llegar el correo "Tu plan está activo".
   Si no pasa: mira el registro del servidor (`journalctl -u eli`) buscando
   líneas que empiecen con `[pasarela]`; dicen por qué se ignoró un aviso.
4. **Cobro rechazado:** repite con una tarjeta de prueba que se rechaza. El plan
   debe pasar a **pago fallido** y llegar "No pudimos cobrar tu tarjeta". Cómo
   forzar el *reintento* o el paso de un mes en sandbox: **POR CONFIRMAR** (puede
   que no se pueda simular; si no, queda para la prueba con plata real).
5. **Baja:** pulsa dar de baja. El plan debe figurar **cancelado**, con acceso
   hasta la fecha pagada, y Mercado Pago ya no debe mostrar la suscripción como
   activa.
6. Anota qué se comportó distinto a lo descrito acá: cada diferencia es un
   **POR CONFIRMAR** resuelto (o un ajuste para quien programa).

### 7. Pasar a producción

1. En la aplicación, completa lo que Mercado Pago pida para **activar las
   credenciales de producción** (suele ser aceptar términos y tener la cuenta
   verificada; **POR CONFIRMAR**).
2. Cambia en `eli.env` el Access Token por el de **producción** y, si el
   webhook de producción tiene otra clave secreta, también `MERCADOPAGO_WEBHOOK_SECRET`.
   Reinicia Eli.
3. Haz **un cobro real de un plan Independiente con tu propia tarjeta**, verifica
   que se active, y dalo de baja. Así se confirma todo con plata real, una vez.
4. Antes de abrir el cobro a todos: **Términos y Política de privacidad
   publicados** (`docs/legal/`) y la decisión de boletas con el contador
   (`docs/plan-de-cobro.md`, sección 4). Mercado Pago suele pedir los términos.

## Qué guarda Eli y qué no

- Guarda: el número de la suscripción de Mercado Pago, el plan, cuántas personas,
  el estado (activa, pago fallido, cancelada) y hasta qué fecha está pagado.
- **No guarda ni ve nunca:** número de tarjeta, vencimiento ni código.
- El Access Token y la clave del webhook existen sólo en el servidor.

## Cómo funciona por dentro (para quien programe)

- `lib/pasarela/mercadopago.ts`: `pasarelaActiva()`, `crearSuscripcion`,
  `leerSuscripcion`, `leerPagoDeSuscripcion`, `cancelarSuscripcion`. `fetch`
  nativo, tiempo de espera de 10 s, nunca lanza.
- `lib/pasarela/firma.ts`: verificación de `x-signature`.
- `lib/pasarela/aviso.ts`: qué se hace con cada aviso. Tabla de equivalencias:

  | Mercado Pago | Eli (`Suscripcion.estado`) |
  |---|---|
  | `pending` | no se escribe nada |
  | `authorized` | `activa` (`periodoHasta` = `next_payment_date`) |
  | `authorized` + cobro recurrente rechazado o en reintento | `pago-fallido` (se conserva `periodoHasta`: la gracia de 7 días cuenta desde ahí) |
  | `paused` | `pago-fallido` |
  | `cancelled` | `cancelada` (se conserva `periodoHasta`) |

- La fila `Suscripcion` no se escribe al iniciar (el CHECK sólo admite activa,
  pago-fallido y cancelada): la crea el webhook. El plan y las personas se leen
  del `reason` de la suscripción real ("Eli · Plan Equipo (7 personas)") y se
  **verifican contra su monto**; si no cuadran, no se activa nada.
- Si falla algo pasajero (la API de Mercado Pago o la base), el webhook responde
  503 para que Mercado Pago reenvíe; con contenido inútil, 200.

## Lo que quedó POR CONFIRMAR (resumen para quien programe)

1. `POST /preapproval` sin plan asociado y con `status: "pending"` en Chile;
   `currency_id: "CLP"`; que acepte `X-Idempotency-Key` (si no, se ignora).
2. Que `init_point` sea la URL de pago en la respuesta y que `back_url` admita
   la ruta `/dashboard/plan/resultado` (la pantalla es de otra parte del trabajo).
3. Los estados exactos de `GET /preapproval/{id}` (`pending`, `authorized`,
   `paused`, `cancelled`) y si, tras agotar los reintentos, Mercado Pago deja la
   suscripción en `paused` o `cancelled`.
4. `GET /authorized_payments/{id}`: campos `preapproval_id`, `status`
   (`scheduled`, `processed`, `recycling`, `cancelled`) y `payment.status`.
5. Que los avisos de suscripciones se firmen con el mismo método que los de pagos
   (`id:<data.id>;request-id:<x-request-id>;ts:<ts>;`, HMAC-SHA256 en hex) y la
   unidad del `ts` (se aceptan segundos y milisegundos).
6. `PUT /preapproval/{id}` con `{ "status": "cancelled" }` para dar de baja.
7. El correo del pagador debe coincidir con el de la cuenta de Mercado Pago.
8. Tarjetas de prueba y forma de simular rechazos y reintentos en Chile.

## Páginas consultadas

Sólo se vieron los resultados del buscador de estas páginas (el sitio no se pudo
abrir desde el entorno de trabajo); confirmarlas abiertas:

- https://www.mercadopago.cl/developers/en/reference/subscriptions/_preapproval/post
- https://www.mercadopago.cl/developers/en/docs/subscriptions/integration-configuration/subscription-no-associated-plan/pending-payments
- https://www.mercadopago.com.ar/developers/en/reference/online-payments/subscriptions/create-preapproval/post
- https://www.mercadopago.com.ar/developers/en/docs/checkout-api-v2/notifications
- https://www.mercadopago.cl/developers/es/docs/checkout-pro-orders/notifications.md
- Ya listadas en `docs/plan-de-cobro.md`, sección 8.
