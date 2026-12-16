# Casos de uso del cobro y los códigos

Para el dueño (no técnico). Cada caso dice qué pasa, qué se ve y qué prueba
automática lo cubre. Las pruebas se corren con `npm test`; si una de estas
deja de pasar, algo de lo que aquí se promete se rompió.

Cada sección la escribe quien construyó esa parte.

---

## Panel de la plataforma

Es tu zona privada, en `eliagenda.com/plataforma`. Ahí ves quiénes usan Eli y
creas códigos para regalar meses. Sólo entra una persona: la del correo que
pongas en la variable `ADMIN_PLATAFORMA_EMAIL`.

**Para activarla:** (0) si ya existe una cuenta con `arodriguez@sistemaone.com`,
cámbiale la contraseña con "¿Olvidaste tu contraseña?" desde tu casilla: la
migración de la confirmación de correo dio por confirmadas todas las cuentas
que ya existían, aunque las hubiera creado otra persona; (1) si no existía,
crea tu cuenta en Eli con ese correo como cualquier persona (queda con un
negocio de prueba), (2) abre el correo "Confirma tu correo" y confírmalo, (3)
carga `ADMIN_PLATAFORMA_EMAIL` en el servidor y reinícialo. Mientras la
variable esté vacía, nadie entra. Los pasos completos están en
`docs/publicacion.md`, 10.4.

Las pruebas están en `app/api/plataforma/casos-de-uso.test.ts` (la puerta y las
pantallas), `lib/plataforma-estados.test.ts` (el estado de cada negocio),
`lib/plataforma-codigos.test.ts` (cómo se arma un código) y `proxy.test.ts`
(que la zona no pida negocio activo).

| # | Caso | Qué ves | Qué prueba lo cubre |
|---|---|---|---|
| 1 | Entras tú, con tu correo ya confirmado | Se abre el panel con las pestañas "Suscriptores" y "Códigos", la marca "Administración de Eli" y el botón "Volver al panel". Funciona aunque no tengas un negocio elegido y aunque escribas tu correo con otras mayúsculas | "el administrador verificado entra aunque su sesión no tenga negocio activo…" |
| 2 | Alguien se registra con tu correo antes que tú y no lo confirma | Nada: para esa persona `/plataforma` es una página que no existe (404). No ve error de permisos, para que ni sepa que la zona existe | "el correo del administrador SIN verificar: 404…" |
| 3 | Una dueña de negocio, una profesional o alguien sin sesión prueba la dirección | Una página que no existe (404), en la pantalla y en todas las rutas. No se crea ni se cambia nada | "sin sesión: 404…", "un negocio normal y un profesional: 404…" |
| 4 | Alguien con un correo parecido al tuyo (otras mayúsculas con espacios, otro dominio como `.cl`, tu dominio dentro de otro, una letra de más) | 404 | "un correo parecido al del administrador…" |
| 5 | Una sesión con tu correo pero una cuenta que en la base es de otra persona, o una cuenta que ya no existe | 404 (el token no basta: se mira la base en cada pedido) | "la verificación se lee de la base en cada pedido…", "una cuenta que ya no existe: 404" |
| 6 | La variable `ADMIN_PLATAFORMA_EMAIL` está vacía o no existe | Para todos, incluido tú, 404. Es el interruptor de apagado de toda la zona | "variable ausente o vacía: nadie es administrador…" |
| 7 | Miras los suscriptores | Arriba, cinco tarjetas: negocios, en prueba, con código, pagando y sin acceso. Debajo, la lista de 25 por página: negocio, rubro, plan, fecha de alta, estado de acceso ("En prueba hasta el 19 de diciembre", "Con código hasta… (12 meses)", "Suscripción activa (renueva el…)", "Pago fallido", "Cancelada hasta…", "Sin acceso"), cuántas personas hay y el nombre y correo de la dueña | "el estado de acceso de cada negocio y las tarjetas de resumen", "las personas son la dueña más el equipo…" |
| 8 | Qué NO ves nunca de un negocio | Clientes, citas, cobros, montos, fichas, notas, teléfonos, direcciones, contraseñas. Tampoco hay forma de "entrar como" un negocio. La prueba siembra esos datos a propósito y comprueba que no aparecen en la respuesta, y que la consulta pide campo por campo | "trae sólo los campos permitidos y nada del interior de un negocio" |
| 9 | Buscas un negocio o filtras | Por nombre del negocio o por correo de la dueña (sin importar mayúsculas), y por estado. Con 60 negocios, páginas de 25, 25 y 10; nadie puede pedir páginas más grandes ni una página absurda | "paginación y búsqueda" |
| 10 | Creas un código de 12 meses | Escribes "Nombre del negocio o persona" (2 a 60 letras) y eliges 1, 3, 6 o 12 meses. Aparece en grande, por ejemplo `ELI-BARBERIALOPEZ-12M-7K3Q`, con "Copiar código" y un mensaje listo ("Hola, este es tu código para activar 12 meses de Eli… Vale hasta el 23 de diciembre…") con "Copiar mensaje". Es del plan Equipo, se puede canjear durante 7 días, y queda guardado tu correo | "el administrador crea uno de 12 meses…", `lib/plataforma-codigos.test.ts` |
| 11 | Escribes un nombre muy corto, una duración rara o un pedido roto | Un mensaje claro y no se crea nada | "rechaza … con 400 y no guarda nada" |
| 12 | El azar justo repite un código que ya existe | No lo notas: Eli prueba con otro. Si fallara 5 veces seguidas, te dice que lo intentes de nuevo y no guarda nada | "si el código choca con uno que ya existe, se reintenta…", "si el azar choca todas las veces…" |
| 13 | Intentas crear más de 30 códigos en una hora | El 31 dice "Ya creaste muchos códigos en esta hora" y no se crea (protege si alguien se apoderara de tu sesión) | "la creación número 31 en una hora responde 429…" |
| 14 | Ves la lista de códigos | Cada uno dice si está **disponible** (hasta cuándo), **vencido**, **canjeado** (por qué negocio y cuándo) o **anulado** (por quién y cuándo). Filtras por estado y buscas por nombre o por código | "la lista de códigos…" |
| 15 | Das de baja un código que nadie canjeó | Te pregunta "¿Dar de baja este código?"; al confirmar, queda anulado con tu correo y la hora, y nadie puede canjearlo | "uno disponible se anula, con quién y cuándo", "se anula en un solo paso…" |
| 16 | Das de baja un código justo cuando alguien lo canjeó | Dice "Ya se canjeó", no se toca y la lista se actualiza. Uno ya anulado dice "Ya estaba dado de baja" | "uno canjeado responde 409…", "uno que no existe es 404; uno ya anulado, 409" |
| 17 | Lo ves en el celular | Las filas se apilan, los botones miden lo suficiente para el dedo, el confirmar sube como hoja y mientras carga se ven bloques grises (no una pantalla en blanco) | Sin prueba automática: se revisa en el navegador antes de publicar |

**Dónde queda la huella:** cada código guarda el correo de quien lo creó y, si se
dio de baja, el de quien lo anuló y cuándo. Los errores se registran con un
texto fijo, sin correos ni códigos.

---

## Cobro con Mercado Pago

Eli cobra el plan cada mes a la tarjeta de la dueña, con **Mercado Pago
(Suscripciones)**. La tarjeta se escribe siempre en la página de Mercado Pago,
nunca en Eli: de ellos sólo guardamos el número de la suscripción. Todo está
**apagado** hasta que se carguen las dos variables del servidor
(`MERCADOPAGO_ACCESS_TOKEN` y `MERCADOPAGO_WEBHOOK_SECRET`; paso a paso en
`docs/mercadopago-pasos.md`). Sin ellas, "pagar" y "dar de baja" responden "El
pago todavía no está disponible" y Eli no le habla a nadie afuera.

Los precios son sin IVA; a la tarjeta se le cobra el total con 19 % de IVA,
redondeado al peso (Independiente $11.888; Equipo con 5 personas $41.638; con 7
personas $53.514). **El monto lo calcula siempre el servidor**: lo que mande el
navegador se ignora.

Las pruebas están en `app/api/suscripcion/casos-de-uso.test.ts` (los casos) y
`lib/pasarela/pasarela.test.ts` (la firma, el monto y las llamadas a Mercado
Pago, con Mercado Pago simulado: ninguna prueba cobra de verdad).

| # | Caso | Qué ve la persona | Qué prueba lo cubre |
|---|---|---|---|
| 1 | La dueña elige Equipo con 7 personas y pulsa pagar | Va a la página de Mercado Pago a poner su tarjeta, por $53.514 al mes (34.990 + 2 × 4.990 + IVA). Si alguien intentara mandar otro monto desde el navegador, no cambia nada | "Equipo con 7 personas: 34.990 + 2 × 4.990 + IVA…" |
| 2 | Pide Independiente con 9 personas, o un plan o una cantidad rara (0, 201, 2,5) | Independiente siempre es 1 persona ($11.888). Lo raro recibe un mensaje claro y no se llama a Mercado Pago | "Independiente siempre es 1 persona…", "rechaza un plan o unas personas inválidos…" |
| 3 | Mercado Pago confirma el pago | El plan queda **activo** hasta la fecha del próximo cobro, el negocio queda con el plan y las personas que pagó y le llega el correo "Tu plan Equipo está activo; se renueva el …". Si Mercado Pago avisa dos veces, queda una sola suscripción y un solo correo | "crea la Suscripción activa con periodoHasta…" |
| 4 | Alguien le manda a Eli un aviso falso que dice "pagó" | Nada: Eli exige la firma secreta de Mercado Pago (si no está o es mala, responde 401 sin tocar nada), y aun con firma buena no cree lo que dice el aviso: vuelve a preguntarle a Mercado Pago cómo está la suscripción | "firma inválida o ausente: 401 y nada cambia", "no se cree lo que trae el aviso…" |
| 5 | Llega un aviso de un negocio que no existe, o con un monto que no es de ningún plan de Eli | Se ignora y se anota en el registro. Nunca se crea un negocio ni se activa un plan | "el negocio de la referencia no existe", "un monto que no corresponde a ningún plan…" |
| 6 | La tarjeta es rechazada al renovar | El plan pasa a **pago fallido**: sigue funcionando 7 días contados desde el último día pagado; le llega "No pudimos cobrar tu tarjeta; tienes 7 días". Un solo correo aunque Mercado Pago repita el aviso. Si después el cobro sale bien, vuelve a activo | "un cobro rechazado…", "cuando el cobro se aprueba vuelve a activa…" |
| 7 | La dueña da de baja su plan | Mercado Pago deja de cobrar. El plan figura **cancelado**, pero sigue funcionando hasta el último día ya pagado, y le llega "Diste de baja tu plan; sigue hasta el …". Si pulsa dos veces, o Mercado Pago avisa después, no se repite nada | "cancela en Mercado Pago, marca cancelada…", "el aviso posterior de Mercado Pago…" |
| 8 | La dueña da de baja desde Mercado Pago | Eli lo nota por el aviso: queda cancelado con lo ya pagado respetado | "si la baja la hace la dueña desde Mercado Pago…" |
| 9 | Mercado Pago no responde justo al pagar o al dar de baja | "No pudimos… Intenta de nuevo en un momento." Nada cambia: nunca se dice "listo" si se seguiría cobrando | "si Mercado Pago no responde…" (iniciar y cancelar), "el webhook ante fallas pasajeras" |
| 10 | La encargada o una profesional intenta ver, pagar o dar de baja el plan | "El plan lo cambia la dueña." No se llama a Mercado Pago | "quién puede, y el negocio sale siempre de la sesión" |
| 11 | El dueño de otro negocio prueba tocar el plan de ésta | No puede: todo sale de su propia sesión, no de un número que escriba. Ve su propio plan y sólo puede dar de baja el suyo | "el dueño de otro negocio sólo ve y toca lo suyo" |
| 12 | Todavía no están las variables de Mercado Pago | "El pago todavía no está disponible" en pagar, dar de baja y en el aviso; la pantalla sabe que no puede ofrecer pagar | "sin las variables de Mercado Pago el cobro está apagado" |
| 13 | Paga dos veces por error, o llega un aviso atrasado de una suscripción vieja | Una suscripción nunca pasa de un negocio a otro. Una segunda suscripción activa del mismo negocio se cancela sola en Mercado Pago para que no se cobre doble; un aviso viejo no pisa a la nueva | "un id de suscripción ya usado por otro negocio no se reasigna" |
| 14 | Ya tiene plan activo y vuelve a pulsar pagar | "Ya tienes un plan activo." y no se abre otro pago | "con un plan ya activo, 409" |

**Pendiente de confirmar con Mercado Pago real (sandbox):** las formas exactas
de la respuesta de Mercado Pago están marcadas **POR CONFIRMAR** en
`docs/mercadopago-pasos.md`; las pruebas usan las formas documentadas, pero sólo
un cobro de prueba de punta a punta las confirma.

**Dónde queda la huella:** cada cambio queda en la fila de suscripción del
negocio (estado, fecha pagada hasta, cuándo se dio de baja). Los errores y
avisos ignorados se registran con un texto fijo, sin correos, tokens ni datos
de tarjeta.

---

## Códigos y acceso

Esta parte cuenta quién puede usar Eli, quién queda en "sólo lectura" y cómo se
canjea un código que tú regalas. Todo depende de **un interruptor**: la variable
`COBRO_ACTIVO_DESDE` del servidor. **Vacía = el cobro está apagado: todos
tienen acceso siempre, nada se bloquea** (es la red de seguridad, y es como
funciona Eli hoy). Con una fecha puesta (por ejemplo `2027-01-10T00:00:00Z`),
desde ese momento rigen las reglas de abajo.

"Sólo lectura" quiere decir: la dueña y su equipo pueden mirar todo (agenda,
clientes, reportes), pero no agendar, cobrar ni cambiar nada. **Nunca se borra
ningún dato.** Lo que siempre sigue funcionando, aunque no haya acceso: entrar,
escribirnos por soporte, canjear un código, pagar el plan, los avisos y
recordatorios automáticos, y las páginas públicas de reserva, fila y sala (tus
clientes no pagan por la deuda de la dueña).

Las pruebas están en `app/api/cuenta/codigo/casos-de-uso.test.ts` (el canje),
`lib/acceso.casos.test.ts` (el camino completo hasta la puerta de la API),
`lib/acceso.test.ts` (cada regla y cada borde de fecha), `proxy.test.ts` y
`lib/auth.test.ts` (el bloqueo y la marca en la sesión).

| # | Caso | Qué ve la persona | Qué prueba lo cubre |
|---|---|---|---|
| 1 | Una dueña en prueba canjea un código de 12 meses | Una pantalla de carga de más de un segundo y luego "¡Bienvenido a Eli! Tu plan Equipo por 12 meses · Vale hasta el 16 de diciembre de 2027" con el botón "Ir a mi panel". Su negocio queda en el plan Equipo y con acceso por 12 meses desde hoy | "(i) una dueña en prueba canjea un código de 12 meses" |
| 2 | Escribe el código con minúsculas, espacios o barras (`eli/barberialopez_12m-7k3q`) | Funciona igual: Eli lo ordena. Los meses los toma de lo que tú creaste, nunca de lo que diga el texto del código | "lo escrito a mano vale", "los meses salen de la columna" |
| 3 | Aprieta dos veces "Canjear" o se le cortó el internet y reintenta | Ve lo mismo y **no se gasta otro código** | "un reintento tras el éxito responde lo mismo…", "el mismo negocio con dos pedidos a la vez…" |
| 4 | Otro negocio intenta usar un código que ya se usó | "Este código no es válido o ya se usó". Nada cambia | "(ii) el segundo canje, de otro negocio, se rechaza" |
| 5 | Código vencido (pasó el final del día que dice el mensaje, 7 días después de crearlo, hora de Chile), dado de baja o que no existe | **Exactamente el mismo mensaje** que el caso 4, para que nadie averigüe cuáles códigos existen | "(iii) vencido, anulado, inexistente o ya usado: el MISMO mensaje" |
| 6 | Dos personas canjean el mismo código en el mismo instante | Una gana y la otra recibe "Este código no es válido o ya se usó". Nunca los dos | "(iv) dos canjes del mismo código a la vez: sólo uno gana" |
| 7 | Un negocio que ya usó un código intenta con otro | "Tu negocio ya usó un código promocional". Los códigos no se acumulan | "(v) un negocio, un código" |
| 8 | Un negocio que ya paga con tarjeta intenta un código | "Tu negocio ya tiene un plan pagado". Si ya había dado de baja su plan, sí puede | "(vi) un negocio con suscripción activa no necesita el código" |
| 9 | Un negocio Independiente con sedes activas canjea | "Primero pasa a Equipo desde Configuración › Plan, eligiendo qué sede queda". El código no se gasta. Sin sedes, pasa directo a Equipo | "(vii) un Independiente con sedes primero elige la sede" |
| 10 | La encargada o una profesional prueba canjear (o alguien sin sesión) | "No autorizado". No se toca nada: canjear es sólo de la dueña | "(viii) sólo la dueña canjea" |
| 11 | Alguien prueba muchos códigos seguidos | Después de 5 intentos por hora por negocio (o 20 por IP) dice "Demasiados intentos" y no se mira ningún código | "límite de intentos" |
| 12 | El cobro está apagado (variable vacía o con basura) | Todo igual que siempre, aunque la prueba hubiera terminado hace años: ninguna escritura se bloquea y ni se consulta el acceso | "(ix) con el cobro apagado nadie queda sin acceso, nunca", "con el cobro apagado no consulta el acceso…" |
| 13 | Cobro encendido, la prueba terminó y no activó nada | Franja arriba: "Tu prueba terminó. Activa tu plan para seguir agendando; tus datos están a salvo" (si lo que venció fue un código, "Tu plan gratis terminó"; si fue un plan pagado, "Tu plan terminó"; si fue la gracia de un pago fallido, "No pudimos cobrar tu tarjeta"). Puede mirar todo; al intentar agendar o cobrar recibe "Tu negocio está en modo sólo lectura. Activa tu plan para seguir agendando; tus datos están a salvo" (código 402). Entrar a «Activar mi plan», canjear un código o escribir a soporte sí funcionan | "(x) prueba vencida sin plan: escribir da 402, leer da 200", "sin acceso igual puede canjear un código, pagar y escribir a soporte" |
| 14 | Cobro encendido, la tarjeta falló | Franja "No pudimos cobrar tu tarjeta. Tienes N días para resolverlo" y botón "Resolver mi pago", con acceso normal durante 7 días desde el último día pagado. Al día 7 exacto queda en sólo lectura. Sólo un cobro aprobado la saca de ese estado (un aviso de Mercado Pago sin cobro no) | "pago fallido: dentro de los 7 días de gracia tiene acceso", "pasados los 7 días no", "un aviso de la suscripción con next_payment_date avanzado NO saca de pago-fallido sin un cobro aprobado" (`app/api/suscripcion/casos-de-uso.test.ts`) |
| 14 b | Paga con otra tarjeta (por ejemplo, tras un pago fallido) | Se cobra ese día y la suscripción anterior se cancela en Mercado Pago, para que no se cobre dos veces. Si Mercado Pago no responde, Eli reintenta el aviso y no da por buena la nueva hasta cancelar la vieja | "pagar con otra tarjeta estando en pago fallido cancela la suscripción vieja…", "si Mercado Pago no responde al cancelar la vieja…" (`app/api/suscripcion/casos-de-uso.test.ts`) |
| 14 c | El día de la renovación mensual | Sigue con acceso 3 días más mientras llega el aviso del cobro (`DIAS_DE_MARGEN_DE_RENOVACION`); si el cobro se rechaza, pasa a pago fallido. Una suscripción "activa" cuyo plazo ya pasó deja volver a pagar o canjear un código | "activa con periodoHasta recién vencido…: sigue con acceso" (`lib/acceso.test.ts`), "una 'activa' cuyo período venció hace más que el margen… deja volver a pagar" (`app/api/suscripcion/casos-de-uso.test.ts`) |
| 15 | Un negocio que ya existía cuando se encendió el cobro | Tiene 30 días de gracia desde `COBRO_ACTIVO_DESDE` aunque su prueba hubiera terminado (**el 30 es provisorio: falta que lo confirmes**) | "negocio que ya existía al encender el cobro" |
| 16 | La dueña estaba en sólo lectura y canjea un código | Vuelve a poder agendar en el acto: el panel renueva la sesión al canjear (y si no alcanza, a los 5 minutos como máximo) | "(xi) un código canjeado después del fin de la prueba reabre el acceso" |
| 17 | Una dueña con un plan gratis por código se acerca al fin | Un correo "Tu plan gratis termina en N días" (una sola vez, sólo con el cobro encendido), luego los de "quedan 3 días" y "termina hoy" con "Activa tu plan para seguir", aunque ya los hubiera recibido al final de sus 7 días de prueba (van una vez por período). Nunca "termina hoy" a los 7 días de creado si el código corrió el fin. Si su negocio todavía tiene gracia inicial después de ese día, el correo dice hasta cuándo sigue todo en vez de anunciar el sólo lectura. Quien ya paga un plan no recibe estos avisos | `lib/correos-de-prueba.test.ts`, `lib/enviar-correo-de-prueba.test.ts`, `lib/email.test.ts` |
| 18 | Lo ve en el celular | Las pantallas se apilan, los botones miden lo que un dedo necesita y mientras carga se ven bloques grises (no una pantalla en blanco), con "reducir movimiento" el brillo queda quieto | Sin prueba automática: se revisa en el navegador antes de publicar |

**Un cabo suelto a propósito:** con el cobro encendido, la página pública de
reservas de un negocio sin acceso **sigue recibiendo reservas** (no dice "este
negocio no recibe reservas por ahora"); quedan en su agenda para cuando active
el plan. Si prefieres que la página lo diga, es un cambio chico aparte.
