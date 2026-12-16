# Política de privacidad de Eli

> **BORRADOR — no publicar sin revisión de un abogado.**
> Este texto no es asesoría legal. Describe lo que Eli hace hoy con los datos
> según el repositorio (ver `docs/legal/LEEME.md`). Los datos entre dobles
> corchetes, como `Sistema One SpA`, faltan y están listados en ese archivo.

**Vigencia:** desde el [[FECHA DE VIGENCIA]].

---

## 1. Quién es quién

Eli (eliagenda.com) es un servicio de Sistema One SpA, RUT 78.545.693-9, con
domicilio en Av. Irarrázaval N.º 2401, Of. 607, comuna de Ñuñoa, Región Metropolitana. Contacto de privacidad: admin@sistemaone.com.

Eli es un programa que usan salones, barberías, salones de uñas, centros de
estética y clínicas dentales para llevar su agenda, sus clientes y sus cobros.
Por eso esta política le habla a **dos grupos distintos**, y la respuesta a
"¿quién responde por mis datos?" no es la misma para cada uno:

| Si eres… | Quién decide sobre tus datos (responsable) | Qué hace Eli | Lee |
|---|---|---|---|
| **Quien tiene una cuenta en Eli** (dueña o dueño de un negocio, encargado o profesional de un equipo) | **Eli**, por los datos de tu cuenta | Los usa para darte el servicio | Parte A |
| **Quien reserva o se atiende en un negocio que usa Eli** (cliente o paciente) | **El negocio** donde reservaste | Guarda y procesa tus datos por encargo de ese negocio, siguiendo sus instrucciones | Parte B |

Las partes C a H aplican a los dos grupos.

**Marco legal.** Esta política se redactó considerando la Ley N.º 19.628 sobre
protección de la vida privada y la Ley N.º 21.719, que la reforma y crea la
Agencia de Protección de Datos Personales.

> POR CONFIRMAR por el abogado: la Ley 21.719 se publicó el 13 de diciembre de
> 2024 y, según su disposición transitoria, entra en vigencia el primer día del
> mes siguiente a los 24 meses de su publicación, es decir, el **1 de diciembre
> de 2026**. Confirmar la fecha y revisar este texto contra la ley vigente el
> día de la publicación.

---

## Parte A — Si tienes una cuenta en Eli

### A.1 Qué datos guardamos

**De tu cuenta**

- Nombre y correo electrónico.
- Tu contraseña, guardada sólo como una huella cifrada (hash): no podemos
  leerla. Si entras con Google, no guardamos contraseña.
- Si entras con Google: Google nos entrega tu nombre, tu correo y la
  confirmación de que ese correo está verificado. No accedemos a tu Gmail, tus
  contactos ni tu calendario.
- Una foto de perfil, si la subes. Se guarda sin los metadatos del archivo
  (sin ubicación ni datos de la cámara).
- Si elegiste dejar de recibir los correos del período de prueba.

**De tu negocio** (si eres dueña o dueño)

- Nombre, rubro, plan, dirección, comuna, WhatsApp, Instagram, horarios, sedes,
  logo y portada, servicios y precios, medios de pago que aceptas.
- Si llegaste por la invitación de otro negocio, cuál fue.

**De tu trabajo en un equipo** (si eres encargado o profesional)

- Tu rol, tu especialidad, tu foto de integrante, tu horario y los servicios
  que haces.
- Tus porcentajes de comisión, tus atenciones, propinas, adelantos, vales,
  ajustes y liquidaciones.

  Estos datos los define y los carga el negocio para el que trabajas. Respecto
  de ellos **el responsable es ese negocio**, y Eli los guarda por su encargo.

**De lo que haces en el panel**

- Eli deja registro de quién hizo ciertas acciones sensibles: cambios de
  porcentajes de comisión, cobros, anulaciones, cierres de caja, liquidaciones
  y, en clínicas, quién escribió en la ficha.

**Si pides soporte**

- Tu nombre, tu correo, lo que escribiste y el tipo de navegador que usabas.

**Datos técnicos**

- Tu dirección IP se usa, en el momento, para limitar los intentos repetidos
  (por ejemplo, de inicio de sesión). Queda en contadores temporales del
  proveedor que lleva esos límites; no se guarda en tu cuenta. Cuando el
  contador se lleva por correo (por ejemplo, al pedir recuperar la contraseña),
  se guarda una huella del correo y no el correo.

  > POR CONFIRMAR: si el servidor web (Caddy) guarda registros de acceso con
  > direcciones IP y por cuánto tiempo. La guía de despliegue deja los
  > registros del sistema con un tope de 500 MB, pero no documenta qué contienen.

**No guardamos** datos de tarjetas ni de cuentas bancarias: hoy Eli no cobra.

### A.2 Para qué los usamos y con qué base

| Para qué | Base de licitud |
|---|---|
| Crear tu cuenta, darte acceso y prestar el servicio | Ejecución del contrato (los Términos) |
| Enviarte correos necesarios: recuperar contraseña, invitaciones, avisos de reservas y cambios de tus clientes, respuestas de soporte | Ejecución del contrato |
| Enviarte los correos del período de prueba (bienvenida, un consejo, avisos de fin de prueba) | Interés legítimo en acompañar el inicio; puedes darte de baja en un clic |
| Seguridad: limitar intentos, detectar abuso, registrar quién hizo acciones sobre dinero | Interés legítimo y cumplimiento de deberes de seguridad |
| Cumplir obligaciones legales (por ejemplo, tributarias cuando exista cobro) | Obligación legal |

> POR CONFIRMAR por el abogado: las bases de licitud, en especial el uso de
> "interés legítimo" bajo la Ley 19.628 vigente frente a la Ley 21.719.

No usamos tus datos para publicidad de terceros ni los vendemos. No tomamos
decisiones automatizadas que te afecten ni hacemos perfiles.

### A.2 bis. Qué ve el administrador de Eli de tu negocio

> POR CONFIRMAR CON EL ABOGADO: toda esta sección.

El administrador de la plataforma (el equipo de Sistema One SpA que opera Eli)
tiene una zona privada donde ve, de cada negocio que usa Eli:

- el nombre del negocio, su rubro y su plan;
- la fecha en que se creó la cuenta;
- **el nombre y el correo de la persona que administra el negocio** (la dueña o
  el dueño);
- cuántas personas hay en el equipo;
- el **estado del plan**: en prueba, con un código promocional, con una
  suscripción activa, con un pago fallido, cancelada o sin acceso, y hasta
  cuándo.

Lo usa para darte seguimiento y soporte, y para acompañarte mientras usas Eli.
**No ve** tus clientes, tus citas, tus cobros, los montos de tus ventas, las
fichas ni las notas, ni los teléfonos de nadie, y no puede entrar a tu negocio
como si fuera tú.

Para acompañarte, Eli también puede enviarte correos de seguimiento durante el
uso del servicio (por ejemplo, para ayudarte a dejar tu negocio listo o
preguntarte cómo te va). Cada uno trae un enlace para dejar de recibirlos.

### A.3 Cuánto tiempo los guardamos

- Mientras tengas la cuenta.
- Al cerrar la cuenta: ver la parte E.
- Los enlaces de recuperar contraseña y de invitación son de un solo uso y
  vencen; de ellos sólo se guarda una huella, no el enlace.
- Si te sacan de un equipo, pierdes el acceso a ese negocio, pero tu nombre
  sigue apareciendo en las atenciones, comisiones y liquidaciones pasadas de ese
  negocio (y, en una clínica, como autora o autor de lo que escribiste en las
  fichas). Es parte de la contabilidad y del historial clínico del negocio.

---

## Parte B — Si reservaste o te atiendes en un negocio que usa Eli

### B.1 Quién responde por tus datos

**El negocio donde reservaste.** Ese negocio decide qué datos te pide, para qué
los usa y cuánto los guarda. Eli sólo le presta el programa: guarda tus datos
por encargo de ese negocio y no los usa para fines propios. Para reservar no
necesitas crear una cuenta en Eli.

Cada negocio tiene su propia lista de clientes. Si reservas en dos negocios que
usan Eli, cada uno tiene sus propios datos tuyos y ninguno ve los del otro.

### B.2 Qué datos se guardan

**Al reservar una hora en la página pública**

- Nombre y apellido.
- Correo electrónico y teléfono (según lo que la página te pida; el teléfono es
  opcional).
- Lo que elegiste: servicio o motivo, profesional, sede, día y hora, y el
  precio.
- Los comentarios que escribas.
- Si marcaste "Quiero recibir novedades por correo" o "Quiero recibir
  recordatorios por WhatsApp", la fecha en que lo marcaste y desde dónde. Las
  dos casillas vienen sin marcar.
- En una clínica dental: si es tu primera vez.

**Si te anotas en la lista de espera:** nombre, apellido, correo y, si quieres,
teléfono, para el día y servicio que elegiste.

**Si te anotas en la fila virtual** (atención por orden de llegada): tu nombre
y, si quieres, tu correo. En la pantalla del local se ve tu número y tu nombre
con la inicial del apellido; nunca tu correo ni tu teléfono.

**Lo que el negocio anota sobre ti en su panel**

- Tus datos de contacto, tu cédula de identidad (si el negocio la registra),
  etiquetas y notas internas.
- Tu historial: citas, inasistencias, atenciones, lo que pagaste y con qué
  medio (efectivo, tarjeta, transferencia…), y tus paquetes de sesiones.
  Eli no guarda datos de tu tarjeta: el pago lo haces directamente al negocio.
- El negocio también puede cargar tus datos por su cuenta (por ejemplo,
  importando su lista de clientes).

**En una clínica dental, además, tu ficha clínica:** fecha de nacimiento,
previsión, alergias, enfermedades o medicamentos, odontograma, evoluciones,
plan de tratamiento y prótesis. Son **datos sensibles de salud** y tienen reglas
propias: ver la parte B.6 y el Anexo para clínicas dentales.

### B.3 Para qué se usan

- Para tomar, confirmar, recordar, cambiar o cancelar tu hora.
- Para que el negocio te atienda, lleve tu historial y registre lo cobrado.
- Para avisarte lo que pediste: que se liberó una hora, que ya casi es tu turno
  en la fila, o cuántas sesiones te quedan de un paquete.
- **Sólo si marcaste la casilla de novedades por correo** (o el negocio registró
  tu consentimiento): para que el negocio te envíe "Ya te toca volver" y un
  pedido de reseña. Cada uno de esos correos trae un enlace para darte de baja
  en un clic. Después de la baja no te llega ninguno de los dos.
- Si faltaste varias veces a un mismo negocio y ese negocio lo activó, tu
  próxima reserva puede quedar "por confirmar" hasta que el local la acepte.
  Se revisa sólo con tu correo y sólo dentro de ese negocio.

**Mensajes por WhatsApp:** hoy Eli no envía mensajes automáticos por WhatsApp.
La casilla sólo deja registrado que aceptas recibirlos. El negocio sí puede
escribirte por su cuenta, desde su propio teléfono.

Base de licitud: la decide cada negocio como responsable. Normalmente es la
ejecución del servicio que le pediste (la reserva y la atención) y tu
consentimiento para las comunicaciones promocionales y para los datos de salud.

### B.4 Correos que te pueden llegar

Los correos salen con el nombre del negocio, enviados a través de Eli.

| Correo | Cuándo | ¿Se puede dar de baja? |
|---|---|---|
| Confirmación de la reserva | Al reservar | No: es parte del servicio que pediste |
| Reserva confirmada por el local | Si tu reserva quedó por confirmar y el local la aceptó | No |
| Recordatorio | El día anterior a la hora | No |
| Aviso de lista de espera | Cuando se libera una hora del día que esperabas | Sí: "Salir de la lista" en cada correo |
| "Ya casi es tu turno" | En la fila virtual, si dejaste tu correo | No: se envía una sola vez |
| "Te queda 1 sesión" / "Terminaste tu paquete" | Tras usar un paquete de sesiones | No |
| "Ya te toca volver" y pedido de reseña en Google | Sólo si aceptaste novedades | Sí: baja en un clic |

El correo de confirmación trae un enlace personal para cancelar o cambiar tu
hora sin crear cuenta, dentro del plazo que fija cada negocio. Quien tenga ese
enlace puede ver y cambiar esa hora: no lo compartas.

### B.5 Cuánto tiempo se guardan

Lo decide el negocio. Lo que el programa hace hoy es:

- **Tus datos quedan en la lista de clientes del negocio hasta que el negocio
  te elimine** o cierre su cuenta. Eli no los borra por antigüedad.
- **Cuando el negocio te elimina, tus datos se anonimizan** y eso no se deshace:
  - tu nombre pasa a "Cliente eliminado" y se borran apellido, correo, teléfono,
    cédula, notas y etiquetas;
  - se borran las notas y los comentarios de tus citas, y las notas de tus
    atenciones;
  - se borran tus consentimientos (WhatsApp y novedades) y tus inscripciones en
    la lista de espera de ese negocio;
  - **se conservan, ya sin tu nombre**, las fechas, los servicios, los precios y
    los pagos, porque el negocio los necesita para su contabilidad, sus
    comisiones y sus reportes.

  > POR CONFIRMAR (límites conocidos del producto): una cita creada desde el
  > panel con un título escrito a mano, sin servicio del catálogo, conserva ese
  > título. Y una inscripción en la fila virtual no está unida a la ficha del
  > cliente, así que eliminar al cliente no la toca. Ver LEEME, "Diferencias".

- **Lista de espera:** tus datos se borran cuando la inscripción vence (al día
  siguiente), cuando reservas o cuando sales de la lista.
- **Correos ya enviados:** quedan en el historial del proveedor de correo
  (Resend) según sus propios plazos, fuera de la base de Eli.
- **Copias de seguridad:** ver la parte E.
- **Ficha clínica:** tiene un plazo legal de conservación. Ver B.6.

### B.6 Si eres paciente de una clínica dental

- Tu ficha clínica es un dato sensible y reservado (Ley N.º 20.584 sobre
  derechos y deberes de los pacientes, y Ley 19.628).
- **La responsable de tu ficha es la clínica** (el prestador). La ley la obliga
  a conservarla por al menos 15 años. Eli sólo la almacena por encargo de la
  clínica.
- Por eso, si pides que te eliminen, la clínica puede borrar tus datos de
  contacto y dejar de escribirte, pero **no necesariamente puede borrar tu ficha
  clínica** antes de ese plazo.
- Dentro de la clínica, no todos ven lo mismo: la recepción sólo ve la alerta de
  alergias y el plan de tratamiento; la ficha completa la ven la dueña o el
  dueño y los odontólogos de la clínica.
- La página pública de reservas no muestra ni recibe nada de tu ficha.
- Más detalle en el Anexo para clínicas dentales.

### B.7 Cómo ejercer tus derechos

Como el responsable es el negocio, **pídeselo primero al negocio** donde
reservaste: es quien puede ver, corregir o eliminar tu ficha desde su panel.

Además, sin pedirle nada a nadie, puedes:

- cancelar o cambiar tu hora con el enlace del correo de confirmación;
- darte de baja de las novedades con el enlace de cada correo;
- salir de la lista de espera o de la fila con su enlace.

Si el negocio no te responde, o no sabes cuál es, escríbenos a
admin@sistemaone.com. Eli no modifica por su cuenta los datos que un
negocio tiene de sus clientes, pero le hará llegar tu solicitud y le prestará la
ayuda técnica que necesite para responderte.

> POR CONFIRMAR por el abogado: qué hace Eli si el negocio ya no existe o no
> responde, y en qué plazo.

---

## Parte C — Con quién se comparten los datos

Eli no vende datos ni los entrega para publicidad. Para funcionar usa estos
proveedores, que tratan los datos por cuenta de Eli:

| Proveedor | Para qué | Qué datos pasan por él | Dónde |
|---|---|---|---|
| **Hostinger** | Servidor donde corre Eli y donde se guardan las copias de seguridad | Todos | [[UBICACIÓN DEL SERVIDOR]] |
| **Neon** | Base de datos | Todos los datos guardados, incluidas las fichas clínicas | [[REGIÓN DE LA BASE DE DATOS]] |
| **Resend** | Envío de correos | Correo de destino, nombre y el contenido del correo (por ejemplo, negocio, servicio, día y hora de la reserva) | Estados Unidos (POR CONFIRMAR) |
| **Upstash** | Contadores para limitar intentos repetidos | Dirección IP e identificadores técnicos; los correos, sólo como huella | [[REGIÓN DE UPSTASH]] |
| **Cloudflare (R2)** | Almacén de fotos: logo y portada del negocio, fotos del equipo y de perfil | Sólo esas imágenes, sin metadatos | [[REGIÓN DE R2]] |
| **Google** | Inicio de sesión con Google, sólo para quien lo elige | Google sabe que entraste a Eli; Eli recibe tu nombre y tu correo | Estados Unidos y otros países |

> POR CONFIRMAR: la ubicación de cada proveedor no está en el repositorio. Hay
> que revisarla en el panel de cada servicio y completar los marcadores.

> POR CONFIRMAR: los correos no llevan fichas clínicas ni datos de salud, pero
> el correo de una reserva dental sí dice el "motivo" de la hora (por ejemplo,
> "Endodoncia"). El abogado debe decidir si eso se trata como dato de salud.

**Enlaces a otros servicios.** La página de un negocio puede tener botones a
WhatsApp, Instagram, Google Maps o Waze, y la opción de agregar la hora a tu
calendario. Eli no les envía tus datos; si los tocas, sales de Eli y aplica la
política de ese servicio.

**Otros casos.** Podemos entregar datos si una ley o una orden de un tribunal o
de una autoridad competente lo exige. Si Eli se vendiera o se fusionara, los
datos pasarían al nuevo titular con las mismas obligaciones, y se avisaría
antes.

### Transferencia internacional

Varios de estos proveedores están fuera de Chile, así que los datos pueden
guardarse o procesarse en otros países. Eli contrata con ellos bajo sus
condiciones de tratamiento de datos.

> POR CONFIRMAR por el abogado: si esas condiciones bastan bajo la Ley 21.719
> para transferir datos (en especial los de salud) a cada país, y qué hay que
> informar o firmar. Hoy en el repositorio no hay constancia de contratos de
> tratamiento de datos firmados con los proveedores.

---

## Parte D — Cookies y tecnologías similares

- **Cookies de sesión.** Eli usa cookies sólo para mantener abierta tu sesión y
  proteger el inicio de sesión. Son necesarias: sin ellas no puedes entrar al
  panel. La sesión dura 7 días como máximo. Quien sólo reserva una hora no
  inicia sesión.
- **Almacenamiento del navegador.** Eli guarda en tu propio navegador algunos
  datos mínimos para funcionar: tu turno en la fila virtual (para mostrarte tu
  número si vuelves a abrir la página), que ya viste la bienvenida del panel y
  con qué negocio estás trabajando. No salen de tu dispositivo con fines de
  seguimiento.
- **Sin publicidad.** Eli no usa cookies de publicidad ni de redes sociales.
- **Medición de visitas.**

  > POR CONFIRMAR antes de publicar: el código carga en producción el componente
  > de medición de visitas de Vercel (Vercel Analytics, `components/analitica.tsx`),
  > que cuenta páginas vistas sin cookies y al que se le quitan los códigos
  > personales de los enlaces. Pero Eli ya no corre en Vercel sino en un
  > servidor propio, y esa medición depende de la infraestructura de Vercel: lo
  > más probable es que hoy no envíe nada. Hay que comprobarlo y escribir aquí
  > una de dos frases: "Eli no usa herramientas de medición de visitas", o
  > "Eli cuenta las visitas con Vercel Analytics, sin cookies y sin
  > identificarte", agregando a Vercel a la tabla de proveedores.

---

## Parte E — Conservación, cierre de cuenta y copias de seguridad

- **Mientras la cuenta del negocio existe**, sus datos se conservan.
- **Al cerrar la cuenta de un negocio**, sus datos se eliminan de la base activa
  pasado un plazo de [[PLAZO TRAS CIERRE]] días, salvo lo que la ley obligue a
  conservar. En clínicas dentales, ver el Anexo.

  > POR CONFIRMAR: hoy el cierre de cuenta no existe como función del panel; se
  > haría a pedido y a mano. El plazo lo debe fijar el abogado.

- **Copias de seguridad.** Una vez al día se hace una copia completa de la base
  de datos, que se guarda 14 días y luego se borra. Por eso un dato eliminado o
  anonimizado puede seguir existiendo en copias de seguridad hasta 14 días más.
  Esas copias sólo se usan para recuperar el servicio ante una falla.

  > POR CONFIRMAR: (1) el proveedor de la base de datos (Neon) guarda además su
  > propio historial, con un plazo que depende del plan contratado; (2) la guía
  > de despliegue sugiere copiar los respaldos a un computador del dueño, donde
  > se acumulan si no se borran a mano; (3) Hostinger puede hacer sus propias
  > copias del servidor. Los tres casos alargan el plazo real y hay que
  > declararlos o eliminarlos.

- **Solicitudes de soporte:** se conservan con su número de caso.

  > POR CONFIRMAR: hoy no tienen plazo de borrado.

---

## Parte F — Tus derechos

Tienes derecho a:

- **Acceso:** saber si se tratan datos tuyos y obtener una copia.
- **Rectificación:** corregir datos inexactos o incompletos.
- **Supresión (cancelación):** pedir que se eliminen cuando no haya una razón
  legal para conservarlos.
- **Oposición:** oponerte a un tratamiento, en particular a recibir
  comunicaciones promocionales.
- **Portabilidad:** recibir tus datos en un formato de uso común, en los casos
  que la ley contempla.
- **Bloqueo:** pedir que se suspenda temporalmente el tratamiento mientras se
  resuelve tu solicitud.
- No ser objeto de decisiones basadas sólo en un tratamiento automatizado. Eli
  no toma decisiones de ese tipo.

**Cómo ejercerlos**

- **Si tienes cuenta en Eli:** escribe a admin@sistemaone.com desde el
  correo de tu cuenta. Tu nombre y tu foto puedes cambiarlos tú en el panel.
- **Si eres cliente o paciente de un negocio:** primero ante ese negocio
  (parte B.7).
- Es gratis. Responderemos dentro de [[PLAZO DE RESPUESTA A DERECHOS]].
  Podemos pedirte que confirmes tu identidad.
- Si no quedas conforme, puedes reclamar ante los tribunales y, desde que
  entre en funciones, ante la Agencia de Protección de Datos Personales.

> POR CONFIRMAR por el abogado: plazos de respuesta (la Ley 19.628 vigente fija
> dos días hábiles; la Ley 21.719 fija 30 días corridos, prorrogables), y el
> alcance de la portabilidad. Hoy el producto sólo permite a un negocio
> descargar sus clientes y atenciones en CSV.

---

## Parte G — Seguridad y menores de edad

### Seguridad

Medidas que Eli aplica hoy:

- Toda la comunicación con Eli va cifrada (HTTPS).
- Las contraseñas se guardan como huella cifrada (hash), nunca en texto legible.
  Los enlaces personales (recuperar contraseña, invitaciones, cancelar una hora,
  lista de espera, fila) también se guardan sólo como huella.
- Cada negocio ve únicamente sus propios datos. Dentro de un negocio, cada rol
  ve sólo lo que le corresponde.
- Hay límites a los intentos repetidos de inicio de sesión y de uso de los
  formularios.
- Restablecer la contraseña cierra todas las sesiones abiertas.
- Las fotos se guardan sin metadatos y en un almacén privado.
- El servidor tiene cortafuegos, acceso sólo con llave y actualizaciones de
  seguridad automáticas.

Ningún sistema es infalible. Si ocurriera un incidente de seguridad que afecte
tus datos, avisaremos a los negocios afectados y a la autoridad, según exija la
ley.

> POR CONFIRMAR / no prometer: Eli no tiene certificaciones de seguridad. Según
> la guía de despliegue, el disco del servidor y las copias de seguridad **no
> están cifrados**; no se debe afirmar "cifrado en reposo" mientras eso no
> cambie. Tampoco hay verificación en dos pasos. El procedimiento ante una
> brecha no está escrito.

### Menores de edad

- Las cuentas de Eli son para mayores de 18 años.
- Un negocio puede atender a menores de edad (por ejemplo, un corte infantil o
  un paciente dental). En ese caso, la reserva debe hacerla su madre, padre o
  quien lo tenga a su cuidado, y es el negocio quien debe contar con su
  autorización para registrar sus datos.

> POR CONFIRMAR por el abogado: el producto no pregunta la edad ni registra
> quién autoriza por un menor. La Ley 21.719 tiene reglas especiales para datos
> de niños, niñas y adolescentes.

---

## Parte H — Cambios a esta política

Si cambiamos esta política, publicaremos la versión nueva con su fecha. Si el
cambio es importante (un proveedor nuevo que reciba datos, un uso nuevo de los
datos), avisaremos por correo a los negocios con cuenta con al menos
[[DÍAS DE AVISO DE CAMBIOS]] días de anticipación.

## Contacto

Sistema One SpA · Av. Irarrázaval N.º 2401, Of. 607, comuna de Ñuñoa, Región Metropolitana · admin@sistemaone.com

> POR CONFIRMAR por el abogado: si Eli debe o le conviene designar un delegado
> de protección de datos y publicar aquí su contacto.
