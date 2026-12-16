# WhatsApp en Eli: cómo conectarlo (guía para el dueño)

Esta guía es para quien administra Eli, no hace falta saber programar. Mientras
no se complete, **WhatsApp queda apagado y no pasa nada**: los recordatorios y
las confirmaciones siguen saliendo por correo, como hasta ahora.

> **POR CONFIRMAR:** Meta cambia seguido los nombres de sus pantallas y a veces
> el orden de los pasos. Todo lo marcado "POR CONFIRMAR" hay que comprobarlo
> mirando la pantalla de Meta del día; la idea de cada paso no cambia.

## Cómo funciona (en corto)

- Eli usa **un solo número de WhatsApp** para todos los negocios. El nombre del
  negocio va dentro del texto ("te escribimos de Salón X"), y al pie dice
  "Vía Eli. Responde BAJA para no recibir más mensajes."
- Quien responde **BAJA** deja de recibir WhatsApp de Eli de todos los negocios,
  y Eli le contesta una vez: "Listo, no te enviaremos más mensajes por WhatsApp
  desde Eli." Se entiende también si viene con otras palabras o emojis, en un
  mensaje corto (hasta 40 caracteres) que contenga BAJA, STOP, DESUSCRIBIR,
  DESUSCRIBIRME o NO MÁS ("Baja por favor", "Dar de baja", "BAJA 🙏"; ojo: "no me
  den de baja" también cuenta como baja, porque ante la duda es lo seguro).
  También valen, como mensaje entero, CANCELAR SUSCRIPCIÓN y SALIR.
- La baja es **durable**: el número queda en una lista (`bajas_de_whatsapp`,
  guardado tal cual, en formato +569...). Aunque esa persona vuelva a reservar
  con otro nombre o en otro negocio y marque la casilla de WhatsApp, no le llega
  nada. Sólo sale de la lista si ella misma responde **ALTA** (o START): Eli le
  contesta una vez "Listo, vuelves a recibir los recordatorios por WhatsApp." El
  ALTA no marca su consentimiento: le vuelven a llegar mensajes cuando reserve
  marcando la casilla (o el negocio la marque en su ficha).
- WhatsApp sólo sale si la dueña del negocio **confirmó su correo** y el negocio
  **tiene acceso según la misma regla del panel** (`lib/acceso.ts`): en la
  prueba, con un código canjeado vigente, con la suscripción pagada (o cancelada
  pero con el período pagado todavía vigente, o con el pago fallido dentro de la
  gracia), o en la gracia inicial de los negocios que ya existían. Mientras el
  cobro esté apagado (`COBRO_ACTIVO_DESDE` vacía), todo negocio tiene acceso, así
  que basta el correo confirmado (la cuota y los topes igual se aplican).
- Topes: un mismo número recibe a lo más **3 mensajes cada 24 horas** (sumando
  todos los negocios) y toda la plataforma, a lo más **2.000 al día** (se cambian
  en `lib/whatsapp-cuotas.ts`). **Riesgo conocido:** el tope de 2.000 es de toda
  la plataforma, así que unos pocos negocios en prueba que reserven mucho podrían
  agotarlo y dejar sin WhatsApp a los demás ese día (el correo sale igual). Si
  pasa, la decisión del dueño es bajar la cuota mensual de los negocios en prueba.
- Lo que viene de afuera (nombre de la clienta, del negocio, del servicio) se
  limpia antes de mandarlo: se sacan enlaces, dominios aunque no lleven
  `https://` (como `pagos-eli.cl`, también en cursiva o negrita, con un guion
  pegado o con puntos "raros"), direcciones IP, correos y números de teléfono.
  Si no queda nada, va un texto neutro ("tu local", "atención"). Ojo: una
  abreviatura pegada a la palabra que sigue ("Sra.Ana", "Dra.Lopez") se lee
  como un dominio y esa palabra se quita (con un espacio, "Sra. Ana", no).
- El recordatorio es por cita **y por hora**: si reagendan la cita, la hora nueva
  recibe su propio recordatorio cuando el cron diario la alcanza a tomar (corre
  una vez al día y toma las citas de mañana). El texto y los botones siempre
  llevan la misma hora; si la cita cambia justo mientras se arma el mensaje, no
  se manda; si se reagenda entre que el cron lee la cita y la marca, no se marca
  y la próxima corrida la toma con su hora nueva. Si la clienta toca un botón de
  un mensaje con la hora vieja, Eli le responde "Tu hora cambió, así que este
  botón ya no sirve. Si tienes dudas, consulta directamente con el local." (no
  promete un recordatorio, porque puede no llegar: ver abajo).
- **Pendiente (decisión del dueño):** si la hora nueva es hoy, o mañana y la
  corrida de hoy ya pasó, el cron ya no la toma: no le llega recordatorio (ni
  WhatsApp ni correo). Opciones: mandar el recordatorio al reagendar, correr el
  cron más seguido, o dejarlo así.
- Se conecta **directo con Meta** (WhatsApp Business Platform, "Cloud API"), sin
  intermediarios.
- Sólo se escribe a quien **aceptó recibir mensajes por WhatsApp** al reservar o
  en su ficha.
- Cada plan incluye una cantidad de mensajes al mes (hoy: Independiente 60,
  Equipo 200; se cambia en `lib/whatsapp-cuotas.ts`). Cada mensaje lo paga Eli.
  Al agotarse, WhatsApp deja de salir y el correo sigue.
- Hay dos mensajes (más abajo, con su texto exacto): el **recordatorio de la
  hora** (con los botones "Confirmo" y "No puedo ir") y la **confirmación de la
  reserva** (con un botón para ver o cambiar la hora).

## Paso 1. Cuenta de Meta Business

1. Entra a <https://business.facebook.com> con una cuenta de Facebook de la
   persona que administrará esto (idealmente una cuenta de la empresa, no
   personal).
2. Crea el **portafolio comercial** (Meta Business) con el nombre
   **Sistema One SpA**. *(POR CONFIRMAR: Meta ahora le dice "portafolio
   comercial"; antes "cuenta de Business Manager".)*
3. En <https://developers.facebook.com> crea una **app** de tipo **Empresa**
   (Business) y asócialo a ese portafolio. Agrega el producto **WhatsApp**.
   *(POR CONFIRMAR.)*

## Paso 2. Verificar la empresa

Sin esto Meta limita cuántas personas puedes contactar.

1. En el portafolio: **Configuración del negocio › Centro de seguridad ›
   Verificación de la empresa**. *(POR CONFIRMAR: la ruta exacta.)*
2. Datos de la empresa: **Sistema One SpA**, **RUT 78.545.693-9**, Av.
   Irarrázaval N.º 2401, Of. 607, Ñuñoa, Región Metropolitana,
   admin@sistemaone.com (los mismos de la política de privacidad).
3. Meta pedirá un documento que pruebe la empresa (por ejemplo el certificado de
   vigencia o la inscripción de la SpA) y confirmar un correo o teléfono de la
   empresa. La revisión puede tardar de unos días a un par de semanas.

## Paso 3. Un número dedicado

1. Consigue un número chileno **que no tenga WhatsApp ni WhatsApp Business ya
   instalado** y que pueda recibir un SMS o una llamada para el código de
   verificación (un chip prepago a nombre de la empresa sirve). Si el número ya
   estaba en WhatsApp, hay que borrar esa cuenta primero.
2. En la app de Meta: **WhatsApp › Configuración de la API › Agregar número de
   teléfono**. Escribe el nombre para mostrar (por ejemplo **Eli**), que Meta
   debe aprobar. *(POR CONFIRMAR.)*
3. Verifica el número con el código que llega.
4. Anota el **ID del número de teléfono** ("Phone number ID", un número largo).
   Es la variable `WHATSAPP_PHONE_NUMBER_ID`. **No es el teléfono mismo.**

## Paso 4. Crear las plantillas

En el portafolio: **WhatsApp Manager › Plantillas de mensajes › Crear
plantilla**. *(POR CONFIRMAR: la ruta.)* Para las dos:

- **Categoría:** Utilidad (*Utility*).
- **Idioma:** Español (`es`).
- **Nombre:** exactamente el de abajo (minúsculas y guiones bajos). Eli lo busca
  por ese nombre.
- **Texto:** copiado **tal cual**, con las `{{1}}`, `{{2}}`... Meta pide un
  ejemplo por cada variable; abajo van sugeridos.
- Si cambias una sola palabra del texto, Eli no lo sabe: hay que cambiarlo
  también en `lib/whatsapp-plantillas.ts` y volver a crearla en Meta.

### Plantilla 1: `recordatorio_de_hora`

- Cuerpo:

  ```
  Hola {{1}}, te escribimos de {{2}} para recordarte tu hora de {{3}}, {{4}} a las {{5}}. ¿Nos confirmas que vienes? Si no puedes, avísanos.
  ```

- Ejemplos: {{1}} María · {{2}} Salón Uno · {{3}} Corte de pelo · {{4}} miércoles 7 de octubre · {{5}} 10:00
- Pie de página: `Vía Eli. Responde BAJA para no recibir más mensajes.` (52 caracteres; Meta acepta hasta 60)
- Botones (tipo **Respuesta rápida**, en este orden):
  1. `Confirmo`
  2. `No puedo ir`

### Plantilla 2: `confirmacion_de_reserva`

- Cuerpo:

  ```
  Hola {{1}}, tu reserva en {{2}} quedó agendada para {{3}} a las {{4}} ({{5}}). Si necesitas cambiarla, usa el botón de abajo.
  ```

  (Meta no acepta que el texto termine con una variable, por eso el enlace va en
  el botón y no al final del cuerpo.)

- Ejemplos: {{1}} María · {{2}} Salón Uno · {{3}} miércoles 7 de octubre · {{4}} 10:00 · {{5}} Corte de pelo
- Pie de página: `Vía Eli. Responde BAJA para no recibir más mensajes.` (52 caracteres; Meta acepta hasta 60)
- Botón (tipo **Visitar sitio web**, **URL dinámica**):
  - Texto: `Ver o cambiar mi hora`
  - URL: `https://eliagenda.com/{{1}}`
  - Ejemplo de la variable: `reservar/salon-uno/cita/abc123`

  *(POR CONFIRMAR: Meta pide que la variable vaya al final de la URL y a veces
  limita los caracteres de ejemplo; si rechaza las barras `/` dentro de la
  variable, avisar para cambiar el enlace por uno corto de Eli.)*

Meta revisa cada plantilla (suele tardar de minutos a un día). Hasta que no
estén **Aprobadas**, Eli no podrá enviarlas: los envíos fallan sin ruido y el
correo sale igual. *(POR CONFIRMAR: si alguna se rechaza o la reclasifican como
"Marketing", cuesta más y hay que ajustar el texto para que sea de utilidad.)*

## Paso 5. Token permanente

El token que aparece en la pantalla de pruebas **dura 24 horas**: no sirve.

1. En el portafolio: **Configuración del negocio › Usuarios › Usuarios del
   sistema › Agregar**. Nombre: `eli-whatsapp`, rol **Administrador**.
   *(POR CONFIRMAR.)*
2. **Asignar activos:** la app de Eli (control total) y la cuenta de WhatsApp
   Business.
3. **Generar token nuevo:** elige la app, "Nunca" como vencimiento si lo ofrece,
   y marca los permisos `whatsapp_business_messaging` y
   `whatsapp_business_management`.
4. Copia el token (una sola vez; empieza con `EAA...`). Es
   `WHATSAPP_ACCESS_TOKEN`. **No lo pegues en chats ni correos.**

## Paso 6. App secret

En <https://developers.facebook.com> › tu app › **Configuración › Básica** ›
**Clave secreta de la app** (botón "Mostrar"). Es `WHATSAPP_APP_SECRET`. Eli
lo usa para comprobar que los avisos que recibe vienen de Meta de verdad y para
firmar los botones de los mensajes. *(POR CONFIRMAR: la ubicación.)*

## Paso 7. Webhook

1. Inventa una frase larga al azar (20 caracteres o más, sin espacios). Es
   `WHATSAPP_VERIFY_TOKEN`. Es una contraseña que sólo Eli y Meta conocen.
2. **Primero** carga las variables en el servidor y reinícialo (paso 8):
   Meta prueba la dirección al guardarla y Eli sólo responde con las variables
   puestas.
3. En la app de Meta: **WhatsApp › Configuración › Webhook › Editar**:
   - **URL de devolución de llamada:** `https://eliagenda.com/api/whatsapp/webhook`
   - **Token de verificación:** el del punto 1.
4. Guarda. Luego, en la lista de campos del webhook, **suscríbete a
   `messages`**. *(POR CONFIRMAR: el nombre de la pantalla.)*

## Paso 8. Variables en el servidor

En el servidor, en el archivo `/etc/eli/eli.env`, agrega (sin comillas ni
espacios alrededor del `=`):

```
WHATSAPP_PHONE_NUMBER_ID=<el ID del paso 3>
WHATSAPP_ACCESS_TOKEN=<el token del paso 5>
WHATSAPP_APP_SECRET=<la clave secreta del paso 6>
WHATSAPP_VERIFY_TOKEN=<la frase del paso 7>
WHATSAPP_GRAPH_VERSION=v21.0
```

La quinta es opcional (si falta, Eli usa `v21.0`; ponla sólo si Meta retira esa
versión). Después reinicia el servicio de Eli como cuando cambias otra
variable. Las **cuatro primeras** tienen que estar: si falta una, WhatsApp sigue
apagado y no se rompe nada.

## Paso 9. Probar

1. En Configuración › Mensajes a clientes (como dueña) debe verse la tarjeta
   **WhatsApp** en "Activo", con "Este mes: 0 de 60 mensajes" (o 200).
2. Crea una reserva de prueba con tu propio celular, marcando "Quiero recibir
   recordatorios por WhatsApp", en un negocio cuya dueña ya confirmó su correo
   y que está en la prueba o con la suscripción al día. Debe llegar la
   confirmación. Un mismo celular recibe a lo más 3 mensajes cada 24 horas:
   para probar más, usa otro número o espera.
3. El recordatorio sale solo el día antes (cron de las 10:00 de Chile). Toca
   **Confirmo**: la hora queda como confirmada por la clienta. Toca **No puedo
   ir**: llega una respuesta con cómo reagendar; la cita **no** se cancela sola.

## Si algo no funciona

- La tarjeta dice "Eli todavía está conectando WhatsApp": falta alguna de las
  cuatro variables, o no se reinició el servicio.
- Meta no deja guardar el webhook: la frase del paso 7 no coincide con
  `WHATSAPP_VERIFY_TOKEN`, o el servicio no se reinició.
- Los mensajes no llegan y el correo sí: la plantilla no está aprobada, el
  token es el temporal de 24 horas, el cliente no marcó el consentimiento (o
  respondió BAJA y no ha respondido ALTA), la dueña del negocio no confirmó su
  correo, el negocio está sin acceso, ese número ya recibió 3 mensajes en las
  últimas 24 horas, o la plataforma llegó a los 2.000 del día.
- Los logs de Eli nunca guardan teléfonos ni tokens; sólo códigos como `400` o
  "tiempo agotado".
