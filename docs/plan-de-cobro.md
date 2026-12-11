# Plan de cobro de Eli

Fecha de la investigación: 11 de diciembre de 2026.
Para: el dueño (no técnico). La sección 6 es para quien programe.

> **Cómo leer las cifras.** Esta investigación se hizo con búsquedas en internet. No pude abrir las páginas de tarifas de las pasarelas (el entorno bloqueaba esos sitios), así que **ninguna comisión está confirmada en la fuente oficial**. Donde una cifra sale de un blog o de un comparador lo digo, y donde no encontré nada escribo **POR CONFIRMAR** y dónde confirmarlo. Antes de firmar con cualquiera, hay que mirar su tarifa oficial.

---

## 1. Resumen y recomendación

1. **Pasarela principal: Mercado Pago (Suscripciones).** Es la única opción donde encontré, en su documentación oficial para Chile, todo junto: cobro mensual automático con tarjeta, prueba gratis, prorrateo, reintentos automáticos si el cobro es rechazado, avisos (webhooks) firmados y la tarjeta ingresada en su página, nunca en Eli. Sólo pide una cuenta de vendedor para empezar.
2. **Alternativa: Transbank Oneclick**, contratado directo con Transbank. Probablemente es más barato por cobro, pero **Transbank guarda la tarjeta y cobra cuando uno le pide; no trae un motor de suscripciones**. Eli tendría que programar los cobros mensuales, los reintentos y los avisos por su cuenta (más trabajo y más riesgo de errores).
3. **A consultar también: Flow.** Se descartó porque su cargo automático era "sólo para empresas". Si Sistema One SpA ya existe con inicio de actividades, ese motivo podría haber desaparecido. No pude confirmar sus requisitos ni su tarifa: vale una consulta a soporte@flow.cl antes de decidir.
4. **Stripe no sirve por ahora:** las fuentes se contradicen sobre si abre cuentas a empresas chilenas y la documentación oficial que encontré sólo habla de IVA para vendedores extranjeros. No la recomiendo sin confirmación oficial.
5. **Lo que no depende de la pasarela y es obligatorio:** cada cobro es un servicio con IVA y Eli (Sistema One SpA) debe emitir boleta o factura electrónica. **Ninguna pasarela que encontré lo hace sola.** Hay que resolverlo con el contador (sección 4). La diferencia de comisión entre pasarelas (algo así como $100 al mes por cliente en el plan Independiente por cada punto porcentual) pesa mucho menos que ese trabajo.

---

## 2. Comparación

| Opción | Comisión (fuente) | Qué pide para abrir cuenta | Cobro recurrente nativo | Facilidad de integración | Riesgo |
|---|---|---|---|---|---|
| **Mercado Pago, Suscripciones** | Depende de cuándo quieras la plata; sin costos fijos (FAQ oficial). Cifras de blogs: entre 2,79 % y 3,49 % + IVA. **POR CONFIRMAR** en la cuenta de vendedor | Cuenta de vendedor y una aplicación para obtener credenciales (docs oficiales). Si basta RUT personal o se exige RUT de empresa: las fuentes se contradicen. **POR CONFIRMAR** | **Sí**: planes, prueba gratis, prorrateo, reintentos | Alta: API, webhooks firmados, SDK | Plata queda en billetera Mercado Pago (retirar al banco: **POR CONFIRMAR** costo y plazo). Reintentos: no encontré cuántos |
| **Transbank Oneclick** | Blogs: 2,29 % crédito y 1,49 % débito + IVA para comercios nuevos desde septiembre 2026; otro blog cita 2,35 % y 1,75 %. El tarifario de Transbank está en revisión legal. **POR CONFIRMAR** en publico.transbank.cl | Mayor de 18 y cuenta para recibir abonos (FAQ de Transbank). Inicio de actividades: fuentes inconsistentes. Funciona sólo en modalidad "Mall" (código mall + código tienda) | **No**: inscribe la tarjeta y autoriza cobros cuando Eli lo pide | Media: Eli programa cobros y reintentos | Más código propio. Plazos de abono **POR CONFIRMAR** |
| **Flow, Cargo Automático** | Blogs: tarjetas 2,89 % a 3,19 % + IVA (no confirmado; no hallé tarifa de suscripciones) | La FAQ pregunta qué requisitos debe cumplir el comercio, pero no pude leer la respuesta. **POR CONFIRMAR** con soporte@flow.cl | **Sí**: planes y cargo automático a tarjeta registrada, con límite diario ajustable | Media: API REST | Fue descartada por ser "sólo empresas". Reintentos y webhooks **POR CONFIRMAR** |
| **Kushki (Oneclick)** | **POR CONFIRMAR** (publica un mínimo mensual de comisiones) | **POR CONFIRMAR** | Oneclick programado, sólo en su modelo "agregador" | Media | Capa extra sobre Transbank |
| **Fintoc (cargo PAC a cuenta bancaria)** | Un listado de Shopify muestra 1,35 % + IVA; no confirma que aplique a PAC. **POR CONFIRMAR** | **POR CONFIRMAR** | Sí, pero **a cuenta corriente o vista, no a tarjeta** | Media | El cliente autoriza el mandato en su banco; el primer cobro puede demorar 2 días hábiles |
| **Khipu, Payku** | Khipu: un blog dice 0,69 %; Payku: sin cifras. **POR CONFIRMAR** | **POR CONFIRMAR** | Khipu: transferencias, recurrencia no verificada. Payku: dice automatizar suscripciones, sin detalle | No evaluada | No recomendadas sin más datos |
| **Webpay Plus** | Misma familia Transbank | Igual que arriba | **No guarda tarjeta**: es un pago único cada vez | n/a | No sirve para suscripción |
| **Stripe** | Un blog dice 3,6 % + 30 CLP; no es la tarifa oficial | Disponibilidad para empresas chilenas: **fuentes contradictorias**. **POR CONFIRMAR** en stripe.com/global | Sí (en teoría) | Alta | No hay cómo abrir cuenta hoy, hasta confirmar |

---

## 3. El camino del negocio en Eli

Pensado para Mercado Pago. Con otra pasarela cambian los detalles de la pantalla de pago, no el camino.

1. **Crea su cuenta.** Elige plan (Independiente o Equipo) y queda con la prueba de 7 días, sin tarjeta, como hoy.
2. **Siete días gratis.** Los correos de bienvenida, consejo y aviso de que se acaba siguen igual, con el texto de "el cobro llega pronto" cambiado por el nuevo mensaje.
3. **Aviso de que vence.** Desde el día 5, la barra lateral muestra "Te quedan X días. Activa tu plan". El correo del día 3 antes de terminar y el del último día llevan un botón a Configuración › Plan.
4. **"Activar mi plan".** Sólo la dueña. Ve:
   - el plan elegido y cuántas personas atienden (Eli ya lo sabe);
   - el desglose: neto + IVA 19 % = total mensual. Ejemplo con los precios de hoy: Independiente $9.990 + IVA $1.898 = **$11.888 al mes**; Equipo con 5 personas $34.990 + IVA $6.648 = **$41.638 al mes**; Equipo con 8 personas $49.960 + IVA = **$59.452 al mes**;
   - una frase clara: "Se cobra todos los meses a tu tarjeta. Puedes cancelar cuando quieras y sigues hasta el fin del período".
   Al apretar el botón, Eli la lleva a la página de Mercado Pago, donde **ella ingresa la tarjeta**. Eli no ve ni guarda el número. Al terminar, vuelve a Eli.
5. **Primer cobro.** Si todavía le quedan días de prueba, **no se le cobra hasta que termina la prueba** (el cobro empieza el día 8, no antes). Recibe un correo "Tu plan está activo" con el monto y la próxima fecha. Si activa tras vencida la prueba, se cobra al instante.
6. **Cobros mensuales.** El mismo día de cada mes. Correo con el comprobante y el enlace a la boleta o factura (sección 4).
7. **Si la tarjeta falla** (propuesta de regla, a decidir por el dueño):
   - Mercado Pago reintenta solo (cuántas veces y en qué días: **POR CONFIRMAR** en su documentación). Eli no depende de eso: se guía por lo que Mercado Pago le avisa.
   - **Día 0:** correo "No pudimos cobrar tu tarjeta" con botón para cambiarla. Todo sigue funcionando, con un aviso rojo en el panel.
   - **Día 3 y día 6:** recordatorios por correo.
   - **Día 7:** pasa a **modo sólo lectura**. Puede ver su agenda, sus clientes y sus reportes, pero no crear ni cambiar nada. Su página pública de reservas muestra "Reservas no disponibles por el momento" (a decidir).
   - **Nunca se borran datos.** Al volver a pagar, todo se reactiva en el acto. Si pasan 90 días sin pagar sólo se avisa al dueño; borrar es una decisión aparte y manual.
8. **Cambiar de plan o de personas.** Regla simple, coherente con lo que ya decidiste ("los cambios en el equipo se cobran desde el mes siguiente, sin cobros a medio mes"):
   - **Subir** (más personas, o de Independiente a Equipo): lo nuevo se habilita al tiro y el monto nuevo **se cobra desde la próxima renovación**. No se hace cobro adicional a medio mes.
   - **Bajar:** el cambio vale desde la próxima renovación; hasta entonces sigue con lo que ya pagó. No hay devoluciones parciales.
   - Esto evita calcular días y evita cobros sorpresa. El costo: quien sube a mitad de mes usa unos días de más sin pagarlos. Es una decisión del dueño (sección 7).
   - El cambio de plan que existe hoy en Configuración › Plan se mantiene; sólo se agrega la parte de cobro. Hoy el plan se cambia sin tocar nada de plata y eso hay que ordenarlo para que no se pueda "subir gratis" (sección 6).
9. **Cancelar.** Botón "Cancelar suscripción" en Configuración › Plan, con la consecuencia dicha antes: "Tu plan sigue activo hasta el 14 de enero. Después pasa a sólo lectura. No borramos tus datos". Se deja de cobrar al instante, pero el acceso sigue hasta el fin del período ya pagado. Puede reactivar cuando quiera.

**Qué ve la dueña en Configuración › Plan** (de arriba abajo):
- Estado con un color: Prueba (días que quedan) / Activa / Pago fallido (cuántos días le quedan) / Cancelada (hasta cuándo) / Vencida.
- Plan, personas que atienden y monto mensual con IVA.
- Próximo cobro (fecha y monto) y la tarjeta con sus últimos 4 dígitos y la marca (esto lo informa la pasarela; Eli no guarda más).
- Botones: Activar o Reintentar pago / Cambiar tarjeta / Cambiar plan o personas / Cancelar.
- Historial de cobros con fecha, monto, estado y descarga de la boleta o factura.
- Sólo ve esto la dueña (`puedeCambiarDePlan`); el encargado y los profesionales no.

---

## 4. Impuestos y boletas

**Lo que está claro:** el cobro de Eli es un servicio con IVA (19 %). Los precios de `docs/PRODUCTO.md` ya están "más IVA", y por eso la pantalla muestra neto, IVA y total. Sistema One SpA debe emitir un documento tributario electrónico por cada cobro.

**Lo que NO encontré:** ninguna fuente de que Mercado Pago, Transbank ni Flow emitan la boleta de Eli a sus clientes. La pasarela sólo cobra. **Asume que no lo hacen** hasta que alguien lo confirme.

**Las opciones** (la decisión es del contador; todo lo que sigue está **POR CONFIRMAR CON EL CONTADOR**):

| Opción | Cómo funciona | Costo | Ojo |
|---|---|---|---|
| A. Sistema gratuito del SII (e-Boleta) | Se emite cada boleta a mano, en línea, con Clave Tributaria. El SII dice que existe gratis y que, si el contribuyente es persona jurídica, la inscripción la hace su representante | $0 | Manual: inviable con muchos clientes. Sirve para los primeros 5 o 10 |
| B. Facturador con API (Haulmer OpenFactura, Bsale, Simple API; hay otros) | Eli le manda cada cobro y él emite y envía la boleta al cliente. Aparecen mencionados como proveedores de boletas automáticas conectados a tiendas online | **POR CONFIRMAR**: pedir cotización a cada uno | Es la opción normal cuando hay más de unos pocos clientes. Trae trabajo de integración (una etapa más) |
| C. Una boleta o factura mensual agrupada | Un solo documento por mes con todos los cobros | Bajo | **No encontré respaldo.** Lo normal es un documento por cobro. El contador decide si es válido y para qué casos |

Además, **factura o boleta:** algunos negocios querrán factura para descontar IVA. Eso exige guardar su RUT, razón social, giro y dirección (hoy Eli no los pide). Pregunta para el contador: ¿emitimos factura sólo si la piden?

Otros temas para el contador: giro del inicio de actividades de la SpA para un servicio de software; qué pasa con las **notas de crédito** si hay que devolver plata; y cómo se declara el IVA cuando la pasarela abona el monto menos comisión.

---

## 5. Cobros de la clienta final al negocio (abonos al reservar)

No se mezcla con el cobro de Eli por una razón de fondo: la plata de un abono **es del negocio, no de Eli**. Si esa plata pasara por la cuenta de Sistema One SpA, Eli tendría que declararla, devolverla y responder por ella; justo lo que `docs/PRODUCTO.md` busca evitar ("Eli administra el dinero del negocio, no lo toca"). El camino futuro: **cada negocio conecta su propia cuenta de pasarela a Eli con OAuth**, la clienta paga directo a esa cuenta y Eli sólo recibe el aviso "pagado". Mercado Pago lo permite en su documentación para Chile (marketplace con un token por vendedor obtenido por OAuth, y un parámetro de comisión que Eli dejaría en $0 porque no cobra comisión). Transbank también podría hacerlo, pero cada negocio tendría que firmar su propio contrato con ellos. Es un proyecto aparte, que se hace **después** del cobro de la suscripción, con su propia cuenta de Mercado Pago de aplicación; elegir Mercado Pago para el cobro de Eli deja ese camino abierto con la misma empresa.

---

## 6. Sección técnica (para quien programe)

Todo lo de abajo asume Mercado Pago. Lo que no pude verificar en su documentación va marcado.

### 6.1 Estados de la suscripción

`prueba` → `activa` → `pago-fallido` → `vencida`; `activa` → `cancelada` (hasta fin de período) → `vencida`.

| Estado | Cuándo | Qué permite |
|---|---|---|
| `prueba` | Hoy: `now < pruebaTerminaEl` y sin suscripción | Todo |
| `activa` | Suscripción autorizada y último cobro pagado (o prueba terminó con suscripción ya autorizada) | Todo |
| `pago-fallido` | Un cobro fue rechazado; dura hasta `graciaHasta` (propuesta: 7 días) | Todo, con aviso |
| `cancelada` | La dueña canceló; vale hasta `periodoActualHasta` | Todo hasta esa fecha, luego pasa a `vencida` |
| `vencida` | Prueba terminada sin suscripción, o gracia vencida, o cancelada y se acabó el período | **Sólo lectura**. Nunca borrar |

Una función pura, por ejemplo `estadoDeCobro(negocio, ahora)` en `lib/`, calcula el estado efectivo desde los campos de abajo (así el estado no se "olvida" si un webhook se pierde) y tiene su test. Los permisos de escritura la consultan y **fallan cerrados** (un estado desconocido es sólo lectura).

### 6.2 Campos nuevos (sin escribir migración)

En `Business` (hoy: `plan`, `teamSize`, `pruebaTerminaEl`):
- `estadoDeCobro` (enum/CHECK), `pasarela` (texto), `idClientePasarela`, `idSuscripcionPasarela` (único), `periodoActualHasta`, `proximoCobroEl`, `cancelaAlFinDelPeriodo` (bool), `pagoFallidoDesde`, `graciaHasta`, `montoNetoMensual` y `personasFacturadas` (lo que está contratado hoy, distinto de `teamSize` hasta la próxima renovación), `planFacturado`.

Dos tablas nuevas, ambas con `businessId`:
- `cobros`: id, `businessId`, `idPagoPasarela` (único), período, neto, iva, total, estado, fecha, y los datos de la boleta (folio, URL, estado de emisión).
- `eventos_de_pasarela`: id del evento o del pago de la pasarela (**único**, es la llave de idempotencia), tipo, `recibidoEl`, `procesadoEl`, resultado.

Si se piden facturas: RUT, razón social, giro y dirección de facturación del negocio.

**Nunca se guarda número de tarjeta, vencimiento ni código.** Sólo los ids de la pasarela, y a lo más los últimos 4 dígitos y la marca, que la pasarela informa.

### 6.3 Endpoints (todos con rate limit, `lib/rate-limit.ts`, como el resto)

| Endpoint | Quién | Qué hace |
|---|---|---|
| `GET /api/suscripcion` | Dueña | Estado y datos para la pantalla |
| `POST /api/suscripcion/iniciar` | Dueña (`puedeCambiarDePlan`) | Crea la suscripción en Mercado Pago con `external_reference = businessId` y devuelve la URL de pago a la que se redirige |
| `POST /api/suscripcion/cambiar` | Dueña | Cambia monto desde la próxima renovación (actualizar el monto de la suscripción en la pasarela: **POR CONFIRMAR** en la API) |
| `POST /api/suscripcion/cancelar` | Dueña | Cancela en la pasarela y marca `cancelaAlFinDelPeriodo` |
| `POST /api/webhooks/mercadopago` | Mercado Pago (sin sesión) | Ver 6.4 |
| `GET /api/cron/suscripciones` | Cron con `CRON_SECRET` (como `/api/cron/correos-de-prueba`) | Reconcilia: consulta a la pasarela las suscripciones cuyo estado puede estar viejo, vence gracias, manda los recordatorios y envía los correos |

Aislamiento (regla 1): todos los de la dueña filtran por el `businessId` de la sesión; lo que viene de la pasarela se resuelve por `idSuscripcionPasarela` guardado, **no** por lo que diga el cuerpo del mensaje, y se comprueba que `external_reference` coincida con ese negocio. Ante cualquier desajuste: 404 o se ignora y se registra.

### 6.4 Webhooks, firma e idempotencia

- Mercado Pago manda el aviso con la cabecera `x-signature` (con `ts` y un hash) y `x-request-id`; la firma se calcula con HMAC sobre un texto armado con el `data.id` del aviso, el `x-request-id` y el `ts`, usando la clave secreta de la aplicación. Si falta algún valor, se quita del texto antes de calcular (documentación oficial de notificaciones de Mercado Pago Chile). Se compara en tiempo constante; firma mala → 401.
- Temas de suscripción en su documentación: `subscription_preapproval` (la suscripción), `subscription_authorized_payment` (cada cobro recurrente), `subscription_preapproval_plan`. Los vi listados en la documentación de otro país y no pude abrir el detalle para Chile: **POR CONFIRMAR** contra la página de Chile.
- **No confiar en el cuerpo:** el aviso trae sólo un id. Se vuelve a pedir el recurso a la API con el access token y se decide con lo que devuelve.
- **Idempotencia:** primero se inserta en `eventos_de_pasarela` con la llave única; si ya existía, se responde 200 y no se hace nada. Mercado Pago reenvía (hay una cabecera `X-Retry`), así que el mismo aviso puede llegar varias veces y fuera de orden: siempre se compara contra el estado actual de la pasarela, no contra el orden de llegada.
- Responder 200 rápido y hacer lo pesado (correo, boleta) en un paso aparte, para no provocar reintentos.
- Una caída del webhook no puede dejar a alguien mal: el cron de reconciliación lo corrige.

### 6.5 Variables de entorno (propuestas, esperan aprobación; regla 4)

`MP_ACCESS_TOKEN` (secreto, sólo servidor), `MP_WEBHOOK_SECRET` (secreto), `MP_MODO` (`prueba` o `produccion`) y, si se usa el SDK, nada más. La URL pública sale del dominio ya configurado. Ninguna llave va al navegador. Dependencia nueva opcional: el SDK oficial de Node de Mercado Pago, o llamar a la API con `fetch` y no sumar nada; **a decidir con el dueño antes de instalar**.

### 6.6 Cómo probar sin cobrar de verdad

Mercado Pago ofrece una etapa de prueba antes de pasar a producción dentro de su flujo de integración y cuentas de prueba (documentación de suscripciones). Qué tarjetas de prueba y cómo se simula un rechazo o el paso de un mes en suscripciones: **POR CONFIRMAR** en su documentación. Regla de Eli: el sandbox sólo en staging (cerrado y sin datos reales) y nunca contra la base de producción; pruebas automáticas con la pasarela simulada (firmas falsas, eventos repetidos y desordenados).

### 6.7 Cómo se conecta con lo que ya existe

- **`lib/precios.ts`:** `calcularPrecio(personas, plan)` sigue siendo la única fuente del neto. Agregar una función hermana que calcule IVA y total con **una sola regla de redondeo** (IVA = neto × 19 % redondeado al peso). Hoy produce 11.888, 41.638 y 59.452 en los ejemplos de arriba.
- **`Business.plan` y `teamSize`:** hoy se cambian sin pasar por plata (`app/api/configuracion/plan/route.ts`, `lib/cambio-de-plan-servidor.ts`). Con cobro, un cambio que sube el monto debe pasar por `/api/suscripcion/cambiar`. Hay que decidir y probar que nadie "suba" de plan sin que se cobre (regla de seguridad, no de comodidad).
- **`teamSize` y "también atiende":** el interruptor del encargado, pendiente según `PRODUCTO.md`, cambia el monto. Depende de ese trabajo. Además, hay que resolver cuándo se manda el cambio de monto a la pasarela (en cada renovación, desde el valor que `teamSize` tenga a cierre de período; coherente con "cobro desde el mes siguiente").
- **`puedeCambiarDePlan`** (`lib/permisos.ts`, hoy igual a `esDueño`): se reutiliza para iniciar, cambiar y cancelar. Sumar `puedeVerCobro` o dejar el mismo.
- **Correos de la prueba** (`lib/email.ts`, tipos `bienvenida`, `consejo`, `quedan-3-dias`, `termina-hoy`; cron `/api/cron/correos-de-prueba`): hoy dicen que "el cobro llega pronto". Hay que cambiar los textos y el botón, y agregar los nuevos: plan activo, comprobante, pago fallido (día 0, 3 y 6), plan vencido, cancelación confirmada. Se reutiliza Resend y la regla "uno de cada tipo".
- **Modo sólo lectura:** es la parte más larga. Cada endpoint que escribe debe consultar el estado de cobro; es una etapa propia, con su test. La página pública de reservas debe decidir qué muestra.
- **Cron:** el repo ya tiene crons con `CRON_SECRET` y cuidado de que Vercel no es producción; el nuevo se agrega al servidor y a `deploy/`.
- **Referidos y prueba extendida:** `pruebaTerminaEl` ya incluye los días extra; el cobro empieza ahí.

### 6.8 Seguridad (resumen)

Sin datos de tarjeta en Eli, ni en logs. Credenciales sólo en el servidor. Firma verificada y recurso vuelto a consultar. Rate limit en todos los endpoints, incluido el webhook (con un tope generoso por IP). Pruebas de aislamiento: un negocio no puede ver ni cancelar la suscripción de otro (404, nunca 403). Los registros de eventos no guardan datos personales de la tarjeta. Un negocio en `vencida` no pierde nada.

### 6.9 Orden sugerido de construcción (para acordar el alcance)

1. Estados y `estadoDeCobro` + pantalla de Configuración › Plan (sin pasarela, con un "pasarela simulada").
2. Integración Mercado Pago en sandbox: iniciar, webhook, reconciliación.
3. Correos del ciclo de cobro y cambio de textos de la prueba.
4. Modo sólo lectura.
5. Boletas (según lo que decida el contador).
6. Staging, pruebas con tarjeta real del dueño y salida.

---

## 7. Decisiones que necesita el dueño

1. **Pasarela.** Recomiendo **Mercado Pago**. Antes: consultar a Flow si, con la SpA constituida, su cargo automático ya sirve; si Flow responde bien y su tarifa es claramente menor, hay que compararlas.
2. **Cuándo empieza el cobro: ¿tras los 7 días, o desde que activa?** Recomiendo **cobrar recién al terminar la prueba**, aunque active antes.
3. **Regla de cambios.** Recomiendo **desde la próxima renovación** para subir y bajar (sin prorrateo ni devoluciones parciales).
4. **Plazo de gracia si la tarjeta falla.** Recomiendo **7 días**, con avisos en los días 0, 3 y 6, y luego sólo lectura.
5. **¿Sólo lectura o corte total al vencer?** Recomiendo **sólo lectura**, sin borrar nada, y la página pública pausada.
6. **Boletas y facturas.** Con el contador: opción A al principio (a mano, gratis), y facturador con API apenas pasen de 10 clientes; si ofrecemos factura o sólo boleta.
7. **Texto legal.** Hace falta publicar **Términos y Política de privacidad** antes de cobrar (hoy no existen según `PRODUCTO.md`); incluir la política de cancelación y reembolso. Las pasarelas suelen pedirlos.
8. **¿Qué pasa con los negocios que ya están en prueba?** Recomiendo avisarles con anticipación y no cortar a nadie sin el aviso de 3 días.
9. **Precios.** Siguen "en revisión". Al cobrar con IVA conviene decidir si el precio publicado se muestra con o sin IVA en la landing (hoy sin IVA).

### Qué debe hacer el dueño, paso a paso

1. **Constituir la SpA y dejar el inicio de actividades al día** en el SII (con el contador). Sin eso ninguna pasarela ni boleta funciona bien. Pedirle al contador el **giro** y el **código de actividad** correctos.
2. **Juntar los documentos** (los pide cualquier pasarela; la lista exacta de Mercado Pago es **POR CONFIRMAR** al registrarse): RUT de la SpA, cédula del representante legal, copia de la constitución y certificado de vigencia, datos de la cuenta bancaria **a nombre de la SpA**, comprobante de domicilio, correo de la empresa.
3. **Abrir la cuenta de vendedor de Mercado Pago** con el RUT de la SpA (no con un RUT personal, para no mezclar la plata). Crear una **aplicación** en "Tus integraciones" para obtener las credenciales. **No pasarme las credenciales por chat**: se cargan en `eli.env` del servidor (regla 4 y 5).
4. **Preguntarle a Mercado Pago** (soporte) y anotarlo: la comisión exacta por cobro de suscripción con tarjeta de crédito y de débito y por plazo de liberación; cuánto cuesta y cuánto demora pasar la plata al banco; cuántos reintentos hace si una tarjeta falla y en qué días; y si exige RUT de empresa.
5. **Pedir cotización** a dos facturadores (por ejemplo Haulmer y Bsale) y la opinión del contador sobre la sección 4.
6. **Consultar a Flow** (soporte@flow.cl) si la SpA puede contratar Cargo Automático, a qué tarifa, y qué reintentos hace.
7. **Publicar Términos y Política de privacidad.**
8. Con eso, avisarme y se acuerda el alcance de la primera etapa técnica (6.9).

---

## 8. Fuentes

Todas consultadas por búsqueda; las páginas completas no se pudieron abrir. Las marcadas "blog" no son fuentes oficiales.

**Mercado Pago**
- Suscripciones, página comercial Chile: https://www.mercadopago.cl/herramientas-para-vender/suscripciones
- Documentación de suscripciones Chile: https://www.mercadopago.cl/developers/es/docs/subscriptions/overview
- Requisitos previos de planes de suscripción: https://www.mercadopago.cl/developers/es/docs/subscription-plans/prerequisites
- Notificaciones (webhooks y firma): https://www.mercadopago.cl/developers/es/docs/checkout-api-orders/optional-notifications.md
- Integrar marketplace (OAuth y comisión): https://www.mercadopago.cl/developers/es/docs/checkout-pro-preferences/how-tos/integrate-marketplace.md
- Plazos de liberación (indicados en la página de lectores Point de Chile): https://www.mercadopago.cl/herramientas-para-vender/lectores-point
- Comparativas con cifras de comisión (blog, no oficial): https://bestsolution.cl/mejor-pasarela-pago-chile/ y https://www.etagency.cl/blog/webpay-plus-vs-mercadopago-chile-tienda-online-2026

**Transbank**
- Documentación de Oneclick: https://www.transbankdevelopers.cl/documentacion/oneclick
- Producto Webpay Oneclick: https://publico.transbank.cl/productos-y-servicios/soluciones-para-ventas-internet/webpay-oneclick
- Servicios y tarifas a comercios: https://publico.transbank.cl/documents/20129/36826/02.-+PDF+-+Servicios+y+Tarifas+a+Establecimientos+de+Comercios+%281%29.pdf
- Preguntas frecuentes (requisitos de apertura): https://privado.transbank.cl/documents/20129/642820/3-preguntas_frecuentes-tips-argumentario.pdf
- Tarifas en disputa legal (Corte Suprema, enero 2026): https://chocale.cl/2026/01/corte-suprema-ratifica-nuevo-esquema-tarifario-de-transbank/
- Cifras de comisión Oneclick (blog): https://erpsync.app/blog/comisiones-transbank-2026

**Flow**
- Cargo Automático: https://web.flow.cl/en-cl/preguntas-frecuentes/cargo-automatico/
- Manual de suscripciones: https://web.flow.cl/manual-suscripciones-flowpagos.pdf
- Comparativa (blog): https://paymentproviders.io/country/cl

**Otras**
- Kushki, Oneclick programado: https://docs.kushki.com/cl/recurring-payments/scheduled-payments-webpay/webpay-oneclick y comisiones: https://www.kushkipagos.com/en/fees-and-commissions
- Fintoc, cobros recurrentes por PAC: https://docs.fintoc.com/docs/payments/accept-recurring-payments.md
- Stripe, documentación de impuestos en Chile: https://docs.stripe.com/tax/supported-countries/latin-america/chile ; disponibilidad contradictoria (blog): https://www.global66.com/blog/?p=18569 y https://incorpuk.com/blog/how-to-open-stripe-account-in-chile/ ; confirmar en https://stripe.com/es/global
- Payku (ficha Shopify, sin tarifas): https://apps.shopify.com/webpay-1

**Boletas e impuestos**
- SII, sistema gratuito de boleta electrónica: https://www.sii.cl/destacados/boleta_electronica_voucher/ y guía de inscripción: https://www.sii.cl/servicios_online/guia_inscripcion_be.pdf
- Integración de boletas automáticas con Haulmer, Simple API y Bsale (ficha de app, sin precios del facturador): https://apps.shopify.com/e-boleta
- OpenFactura (Haulmer): https://workspace.google.com/marketplace/app/openfactura/228901650785

**Interno:** `docs/PRODUCTO.md` (secciones 4 y 10), `lib/precios.ts`, `lib/planes.ts`, `lib/permisos.ts` (`puedeCambiarDePlan`), `lib/email.ts` (correos de la prueba), `prisma/schema.prisma` (`Business`).
