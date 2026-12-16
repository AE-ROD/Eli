import { Ratelimit } from "@upstash/ratelimit"
import { Redis } from "@upstash/redis"
import type { NextRequest } from "next/server"
import { TOPE_DE_WHATSAPP_POR_TELEFONO, TOPE_DIARIO_DE_WHATSAPP } from "@/lib/whatsapp-cuotas"

const redisConfigurado =
  !!process.env.UPSTASH_REDIS_REST_URL && !!process.env.UPSTASH_REDIS_REST_TOKEN

const redis = redisConfigurado
  ? new Redis({
      url: process.env.UPSTASH_REDIS_REST_URL!,
      token: process.env.UPSTASH_REDIS_REST_TOKEN!,
    })
  : null

let avisoMostrado = false

function esProduccion(): boolean {
  return process.env.NODE_ENV === "production"
}

/**
 * Cuánto se espera a Upstash antes de darlo por caído. La librería trae 5 s
 * por defecto y, al vencer, deja pasar la petición (`success: true` con
 * `reason: "timeout"`); acá se acorta para no colgar el login ni la reserva, y
 * `verificarLimite` trata ese vencimiento como un error más.
 */
const TIMEOUT_UPSTASH_MS = 1500

function crearLimitador(prefix: string, tokens: number, ventana: `${number} ${"s" | "m" | "h"}`) {
  if (!redis) return null
  return new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(tokens, ventana),
    prefix: `eli:${prefix}`,
    timeout: TIMEOUT_UPSTASH_MS,
  })
}

// Login: 10 intentos por minuto por IP
const limitadorLogin = crearLimitador("login", 10, "1 m")
// Login por cuenta (el correo normalizado, en hash; ver `lib/auth.ts`): 30
// intentos por 15 minutos. Más amplio que el de IP a propósito: este balde lo
// puede gastar cualquiera que escriba el correo de otra persona, así que si
// fuera igual de estrecho (10), un tercero con 10 intentos dejaba a la dueña
// de la cuenta fuera del panel. Con 30 por 15 minutos, quien rota IPs sigue
// probando a lo más 2 contraseñas por minuto contra una misma cuenta, y quien
// se equivoca de verdad no llega nunca al tope. Una sola IP se corta antes
// por su propio balde (10 por minuto).
const limitadorLoginPorCuenta = crearLimitador("login-cuenta", 30, "15 m")
// Registro y recuperación de contraseña: 5 por 10 minutos por IP
const limitadorAuth = crearLimitador("auth", 5, "10 m")
// Recuperar la contraseña, por correo de destino (en hash): 3 por hora. El de
// `auth` cuenta por IP; sin éste, alguien que rota IPs podía llenarle la
// bandeja a una persona de enlaces de recuperación. Al pasarse, el endpoint
// responde lo mismo que siempre y no manda nada (no revela que el tope existe).
const limitadorRecuperacionPorCorreo = crearLimitador("recuperacion-correo", 3, "1 h")
// Reserva pública: 20 por hora por IP
const limitadorReserva = crearLimitador("reserva", 20, "1 h")
// Lectura pública, sin sesión (las horas libres de la página de reservas): 60
// por minuto por IP. Cada día que se toca en el calendario, y cada cambio de
// servicio, es una consulta. Quien elige turno recorre unos cuantos días y ni
// apurado llega a una por segundo, así que sobra margen para varias personas
// detrás de la misma IP (el wifi del local, una operadora móvil). El de
// `reserva` (20 por hora) cortaría a alguien que revisa tres semanas. A un
// script lo deja en una consulta por segundo, y cada una son 3 o 4 lecturas
// a la base.
const limitadorLecturaPublica = crearLimitador("lectura-publica", 60, "1 m")
// Panel autenticado, lectura (GET): un calendario abierto dispara varias
// consultas por minuto sin que sea abuso — el límite es alto a propósito,
// bien por encima del uso normal.
const limitadorPanelLectura = crearLimitador("panel-lectura", 200, "1 m")
// Panel autenticado, escritura (POST/PUT/PATCH/DELETE): crear o editar una
// fila es más caro que leerla, así que el tope es menor que el de lectura,
// pero sigue siendo generoso frente al uso real de un negocio.
const limitadorPanelEscritura = crearLimitador("panel-escritura", 60, "1 m")
// Solicitudes de soporte (/api/soporte): 5 por hora, por usuario si hay
// sesión (así un local con wifi compartido no se bloquea entre sí) y por IP
// si no. Cada una manda dos correos (a soporte y el acuse), así
// que el tope es bajo: nadie reporta más de un puñado de fallas por hora.
const limitadorSoporte = crearLimitador("soporte", 5, "1 h")
// Acuses de soporte: 2 por hora por correo de destino. El de `soporte` cuenta
// por quien envía; este, por quien recibe. Sin él, alguien que rota IPs podía
// mandarle acuses en serie a la casilla de un tercero. Al pasarse, la
// solicitud se guarda igual y sólo se omite el acuse (ver /api/soporte).
const limitadorAcuseDeSoporte = crearLimitador("soporte-acuse", 2, "1 h")
// Reenviar una invitación al equipo (o reemplazar una vencida): 3 por hora por
// negocio y correo de destino. Cada reenvío manda un correo a una casilla de
// otra persona; el límite del panel (60 por minuto) dejaría llenarle la
// bandeja. Tres alcanzan para "no le llegó, reenviala" un par de veces.
const limitadorReenvioDeInvitacion = crearLimitador("reenvio-invitacion", 3, "1 h")
// Importar clientes desde un CSV: 5 por hora por negocio. Cada una lee la base
// de clientes entera y puede escribir hasta 5.000 filas; nadie importa su base
// más de un par de veces (la primera, y la que corrige lo que falló).
const limitadorImportacion = crearLimitador("importacion-clientes", 5, "1 h")
// Exportar clientes o atenciones a CSV: 20 por hora por negocio. Cada una lee
// miles de filas de una vez; el límite de lectura del panel (200 por minuto)
// dejaría descargar la base entera en bucle.
const limitadorExportacion = crearLimitador("exportacion", 20, "1 h")
// El enlace para cancelar o reagendar una cita sin cuenta: 60 por hora por
// token (se cuenta por el hash, nunca por el token en claro). Además del de
// IP de cada pedido: mirar la cita y recorrer días para reagendar son unas
// pocas consultas, y un enlace filtrado no se puede usar en bucle.
const limitadorGestionDeCita = crearLimitador("gestion-cita", 60, "1 h")
// Inscribirse en la lista de espera de un negocio: 5 por hora por negocio y
// email (además del de `reserva` por IP). Cada inscripción puede terminar en
// correos a esa casilla, que la escribe un anónimo: no se puede llenar la
// bandeja de un tercero rotando IPs.
const limitadorListaDeEspera = crearLimitador("lista-de-espera", 5, "1 h")
// Inscripciones de un mismo email en la lista de espera, sumando TODOS los
// negocios: 10 por día. El de `listaDeEspera` cuenta por negocio, así que
// alguien que rota IPs podía anotar la casilla de un tercero en la lista de
// muchos negocios y llenarle la bandeja de avisos. Al pasarse, el endpoint
// responde como un alta normal y no crea nada (no revela que el tope existe).
const limitadorListaDeEsperaPorEmail = crearLimitador("lista-de-espera-email", 10, "24 h")
// Bajas por token, sin sesión: "Dejar de recibir estos correos" de un cliente
// y "Salir de la lista de espera". 30 por 10 minutos por IP. Generoso a
// propósito: la baja en un clic de Gmail y Apple (RFC 8058) llega desde los
// servidores del proveedor, y varias personas pueden salir por la misma IP.
const limitadorBajaPorToken = crearLimitador("baja-por-token", 30, "10 m")
// Anotarse en la fila virtual de un negocio (#85), sin sesión. Dos baldes:
// - por IP: 10 por hora, descontado en cada intento. Nadie se anota más de un
//   par de veces (se anota, sale por error, vuelve), pero los clientes en el
//   wifi del local comparten IP y suman; el tope del negocio corta antes.
// - por negocio: 60 por hora. Una fila de 15 a la vez no recibe 60 personas
//   nuevas en una hora; lo que pase de ahí es alguien llenándola con nombres
//   inventados rotando IPs. Se descuenta antes de anotar, en un solo paso
//   atómico (`verificarLimite`), y se devuelve si al final no quedó anotada
//   (`devolverLimite`): si cada intento rechazado (local cerrado, fila llena)
//   lo gastara, unas pocas IPs lo agotarían y dejarían a la gente real sin
//   poder anotarse una hora.
const limitadorFilaVirtual = crearLimitador("fila-virtual", 10, "1 h")
const limitadorFilaVirtualPorNegocio = crearLimitador("fila-virtual-negocio", 60, "1 h")
// Mirar la posición en la fila desde el celular (polling), por hash del token:
// 240 por hora. Generoso a propósito: el celular pregunta cada ~20 s durante
// una espera que puede pasar de una hora, y cortarlo dejaría a la persona sin
// saber cuándo le toca. A un enlace filtrado lo deja en una consulta cada 15 s.
const limitadorPosicionEnFila = crearLimitador("fila-posicion", 240, "1 h")
// Subir o quitar una foto (logo, portada, foto de un integrante): 20 por hora
// por sesión. Cada subida decodifica una imagen de hasta 5 MB, la reencoda y
// escribe en el almacenamiento externo (R2): es de lo más caro que hace la
// API, y el límite de escritura del panel (60 por minuto) dejaría llenar el
// bucket y gastar CPU en bucle. Nadie cambia el logo, la portada y la foto de
// cada profesional más de un puñado de veces por hora.
const limitadorFotos = crearLimitador("fotos", 20, "1 h")
// Leer una foto (`GET /fotos/...`), sin sesión: 600 por minuto por IP. La
// página pública de un negocio carga su portada, su logo y la foto de cada
// profesional, y los celulares de un local comparten la misma IP; las fotos
// son inmutables y el navegador las cachea un año, así que el tope sólo corta
// a quien las pide en bucle (cada lectura es un pedido al almacenamiento).
const limitadorFotosPublicas = crearLimitador("fotos-publicas", 600, "1 m")
// Escrituras masivas de servicios (`/api/configuracion/servicios/lote` y
// `/categorias`): 20 por hora por usuario. Cada una toca hasta 100 o 200
// filas de una vez y el límite de escritura del panel (60 por minuto) dejaría
// repetirlas en bucle. Es un solo balde para las tres rutas: crear está
// acotado además por el tope de servicios del negocio, y ordenar un catálogo
// (mover grupos a una categoría, renombrar, unir) son una docena de pasos
// seguidos la primera vez, así que 10 se quedaban cortos para el uso normal.
const limitadorServiciosEnLote = crearLimitador("servicios-en-lote", 20, "1 h")
// Reenviar el enlace de "Confirma tu correo": 3 por hora por cuenta. Cada
// reenvío manda un correo a la casilla con que se registró la cuenta, que
// todavía nadie comprobó que sea suya: el límite de escritura del panel (60
// por minuto) dejaría llenarle la bandeja a un tercero. Tres alcanzan para
// "no me llegó, mándalo de nuevo" un par de veces.
const limitadorReenvioDeVerificacion = crearLimitador("reenvio-verificacion", 3, "1 h")

// El webhook de WhatsApp (`/api/whatsapp/webhook`), sin sesión: lo llama Meta.
// 600 por minuto por IP: generoso a propósito, porque Meta manda desde pocas
// IPs y cada respuesta de una clienta es un aviso; cortarlo haría que Meta
// reintente y se acumule. La barrera real es la firma `X-Hub-Signature-256`
// (HMAC del cuerpo con el app secret); este tope sólo frena a quien golpea la
// ruta sin firma válida, que igual recibe 401 sin tocar la base.
const limitadorWebhookDeWhatsapp = crearLimitador("webhook-whatsapp", 600, "1 m")

// La sala de espera por enlace (`/api/sala/publica/[slug]/[token]`), sin
// sesión: la pide un televisor o una tablet cada ~15 s, o sea 4 por minuto. 30
// por minuto por IP deja pasar a varias pantallas detrás del mismo wifi del
// local y corta a quien prueba tokens o golpea la ruta en bucle (cada pedido
// son 6 lecturas a la base). Cuenta por IP, aun con un token inventado.
const limitadorSalaPublica = crearLimitador("sala-publica", 30, "1 m")

// Crear un código promocional (`POST /api/plataforma/codigos`): 30 por hora por
// administrador. Es un solo usuario con acceso (el dueño de la plataforma) y
// cada código regala meses de plan: el límite de escritura del panel (60 por
// minuto) dejaría generar miles seguidos si alguien se hiciera con su sesión.
const limitadorPlataformaCrearCodigo = crearLimitador("plataforma-crear-codigo", 30, "1 h")

// Canjear un código promocional (`POST /api/cuenta/codigo`): 5 por hora por
// negocio y 20 por hora por IP. Cada intento es una adivinanza contra una tabla
// de códigos: el de negocio frena a quien prueba códigos desde una cuenta, y el
// de IP a quien rota cuentas desde un mismo lugar (por eso es más amplio: un
// local con wifi compartido puede tener varias dueñas legítimas).
const limitadorCanjeDeCodigo = crearLimitador("canje-codigo", 5, "1 h")
const limitadorCanjeDeCodigoPorIp = crearLimitador("canje-codigo-ip", 20, "1 h")

// Iniciar el cobro de la suscripción (`POST /api/suscripcion/iniciar`): 10 por
// hora por negocio. Cada una llama a Mercado Pago; una dueña indecisa abre la
// página de pago un par de veces, no diez.
const limitadorIniciarSuscripcion = crearLimitador("iniciar-suscripcion", 10, "1 h")

// El webhook de Mercado Pago (`/api/pasarela/mercadopago/webhook`), sin sesión:
// lo llama Mercado Pago. 600 por minuto por IP, generoso como el de WhatsApp: la
// barrera real es la firma `x-signature`; este tope sólo frena a quien golpea la
// ruta sin firma válida, que igual recibe 401 sin tocar la base.
const limitadorWebhookDePagos = crearLimitador("webhook-pagos", 600, "1 m")

// Plantillas de WhatsApp a UN mismo número, sumando todos los negocios: 3 por
// 24 horas (`TOPE_DE_WHATSAPP_POR_TELEFONO`). Cuenta por un HMAC del teléfono,
// nunca por el número en claro (`lib/whatsapp-topes.ts`). Quien reserva
// escribe el teléfono sin que nadie compruebe que es suyo: esto evita que una
// reserva con el celular de otra persona le llene el WhatsApp.
const limitadorWhatsappPorTelefono = crearLimitador("whatsapp-telefono", TOPE_DE_WHATSAPP_POR_TELEFONO, "24 h")
// Plantillas de WhatsApp de toda la plataforma: 2000 por 24 horas
// (`TOPE_DIARIO_DE_WHATSAPP`). Cada una la paga Eli: es el techo de lo que un
// abuso puede gastar en un día, aunque se reparta entre muchos negocios.
const limitadorWhatsappGlobal = crearLimitador("whatsapp-global", TOPE_DIARIO_DE_WHATSAPP, "24 h")

export type TipoLimite =
  | "login"
  | "loginPorCuenta"
  | "auth"
  | "recuperacionPorCorreo"
  | "reserva"
  | "lecturaPublica"
  | "panelLectura"
  | "panelEscritura"
  | "soporte"
  | "acuseDeSoporte"
  | "reenvioDeInvitacion"
  | "importacionDeClientes"
  | "exportacion"
  | "gestionDeCita"
  | "listaDeEspera"
  | "listaDeEsperaPorEmail"
  | "bajaPorToken"
  | "filaVirtual"
  | "filaVirtualPorNegocio"
  | "posicionEnFila"
  | "fotos"
  | "fotosPublicas"
  | "serviciosEnLote"
  | "reenvioDeVerificacion"
  | "webhookDeWhatsapp"
  | "salaPublica"
  | "canjeDeCodigo"
  | "canjeDeCodigoPorIp"
  | "iniciarSuscripcion"
  | "webhookDePagos"
  | "plataformaCrearCodigo"
  | "whatsappPorTelefono"
  | "whatsappGlobal"

const limitadores: Record<TipoLimite, Ratelimit | null> = {
  login: limitadorLogin,
  loginPorCuenta: limitadorLoginPorCuenta,
  auth: limitadorAuth,
  recuperacionPorCorreo: limitadorRecuperacionPorCorreo,
  reserva: limitadorReserva,
  lecturaPublica: limitadorLecturaPublica,
  panelLectura: limitadorPanelLectura,
  panelEscritura: limitadorPanelEscritura,
  soporte: limitadorSoporte,
  acuseDeSoporte: limitadorAcuseDeSoporte,
  reenvioDeInvitacion: limitadorReenvioDeInvitacion,
  importacionDeClientes: limitadorImportacion,
  exportacion: limitadorExportacion,
  gestionDeCita: limitadorGestionDeCita,
  listaDeEspera: limitadorListaDeEspera,
  listaDeEsperaPorEmail: limitadorListaDeEsperaPorEmail,
  bajaPorToken: limitadorBajaPorToken,
  filaVirtual: limitadorFilaVirtual,
  filaVirtualPorNegocio: limitadorFilaVirtualPorNegocio,
  posicionEnFila: limitadorPosicionEnFila,
  fotos: limitadorFotos,
  fotosPublicas: limitadorFotosPublicas,
  serviciosEnLote: limitadorServiciosEnLote,
  reenvioDeVerificacion: limitadorReenvioDeVerificacion,
  webhookDeWhatsapp: limitadorWebhookDeWhatsapp,
  salaPublica: limitadorSalaPublica,
  canjeDeCodigo: limitadorCanjeDeCodigo,
  canjeDeCodigoPorIp: limitadorCanjeDeCodigoPorIp,
  iniciarSuscripcion: limitadorIniciarSuscripcion,
  webhookDePagos: limitadorWebhookDePagos,
  plataformaCrearCodigo: limitadorPlataformaCrearCodigo,
  whatsappPorTelefono: limitadorWhatsappPorTelefono,
  whatsappGlobal: limitadorWhatsappGlobal,
}

/**
 * Qué hacer si Upstash falla en ejecución (error o timeout).
 *
 * Los tipos que un anónimo puede abusar —login, registro/recuperación/
 * invitaciones, reserva pública y solicitudes de soporte (cada una manda
 * correos a una dirección que escribe quien la envía)— fallan CERRADO: si no se puede contar, no se
 * deja pasar, porque una caída del proveedor no puede abrir la puerta a fuerza
 * bruta ni a reservas en masa. El resto falla abierto: las lecturas (página
 * pública de horas libres y GET del panel) y también las escrituras del panel,
 * que exigen sesión y ya están acotadas por usuario y por permisos; cortarlas
 * dejaría a un negocio sin cobrar ni agendar por una caída ajena.
 */
const fallaAbiertoSiUpstashFalla: Record<TipoLimite, boolean> = {
  login: false,
  loginPorCuenta: false,
  auth: false,
  // Cerrado: sin sesión, y manda un correo a una casilla que escribe un anónimo.
  recuperacionPorCorreo: false,
  reserva: false,
  soporte: false,
  // Cerrado sólo omite el acuse: la solicitud se guarda igual.
  acuseDeSoporte: false,
  // Cerrado como el acuse: manda correos a una dirección ajena. Exige sesión
  // de dueño o encargado, así que una caída sólo demora un reenvío.
  reenvioDeInvitacion: false,
  // Cerrado: es una escritura masiva, y una caída del proveedor sólo demora
  // una importación que se puede hacer después.
  importacionDeClientes: false,
  // Cerrado: sin sesión, y cancela o mueve citas.
  gestionDeCita: false,
  // Cerrado: sin sesión, y termina en correos a una casilla que escribe un anónimo.
  listaDeEspera: false,
  // Cerrado por lo mismo: sin sesión, correos a una casilla ajena.
  listaDeEsperaPorEmail: false,
  // Cerrado: sin sesión, y escribe en la base. Una caída sólo demora una baja.
  bajaPorToken: false,
  // Cerrado: sin sesión, y escribe en la base y en la pantalla del local.
  filaVirtual: false,
  filaVirtualPorNegocio: false,
  // Cerrado: sin sesión. Una caída del proveedor deja a la persona sin
  // actualizar su posición unos segundos; el siguiente intento la trae.
  posicionEnFila: false,
  // Cerrado: es una escritura cara (decodifica y reencoda una imagen y escribe
  // en R2). Exige sesión de dueño, encargado o profesional, así que una caída
  // del proveedor sólo demora el cambio de una foto.
  fotos: false,
  // Cerrado: es una escritura masiva (hasta 100 o 200 filas por pedido). Exige
  // sesión de dueño o encargado, así que una caída del proveedor sólo demora una
  // carga o un reordenamiento del catálogo que se puede hacer después.
  serviciosEnLote: false,
  // Cerrado: manda un correo a una casilla que todavía no se comprobó. Una
  // caída del proveedor sólo demora un reenvío; la cuenta funciona igual.
  reenvioDeVerificacion: false,
  // Abierto: sin firma válida el webhook no toca nada (401), y cerrarlo ante una
  // caída de Upstash haría que Meta reintente y pierda avisos de las clientas.
  webhookDeWhatsapp: true,
  // Cerrado: sin sesión, y un token válido muestra el local entero. Una caída
  // del proveedor deja el televisor con lo último que tenía y se reintenta solo.
  salaPublica: false,
  // Cerrado los dos: sin el contador se podrían adivinar códigos sin tope. Una
  // caída del proveedor sólo demora un canje, que se puede hacer después.
  canjeDeCodigo: false,
  canjeDeCodigoPorIp: false,
  // Cerrado: llama a un servicio externo. Exige sesión de dueña, así que una
  // caída del proveedor sólo demora pagar un rato.
  iniciarSuscripcion: false,
  // Abierto, como el de WhatsApp: sin firma válida no toca nada (401), y cerrarlo
  // ante una caída de Upstash haría que Mercado Pago reintente y se acumule.
  webhookDePagos: true,
  // Cerrado: cada código regala meses de plan. Una caída del proveedor sólo
  // demora que el dueño genere uno.
  plataformaCrearCodigo: false,
  // Cerrados los dos: cada mensaje lo paga Eli y llega al celular de alguien.
  // Una caída del proveedor sólo deja ese WhatsApp sin salir; el correo sale igual.
  whatsappPorTelefono: false,
  whatsappGlobal: false,
  // Abierto, como las lecturas del panel: exige sesión de dueño o encargado y
  // cortarla dejaría al negocio sin sus datos por una caída ajena.
  exportacion: true,
  panelEscritura: true,
  lecturaPublica: true,
  panelLectura: true,
  // Abierto: es una lectura pública; cortarla dejaría a todos los negocios
  // sin fotos en su página por una caída ajena.
  fotosPublicas: true,
}

function primerValor(cabecera: string | null): string | null {
  const valor = cabecera?.split(",")[0].trim()
  return valor ? valor : null
}

/**
 * IP del cliente para el rate limit.
 *
 * SUPONE QUE EL DESPLIEGUE ESTÁ DETRÁS DE VERCEL. Vercel fija
 * `x-vercel-forwarded-for` y `x-real-ip` con la IP real y sobrescribe lo que
 * mande el cliente; `x-forwarded-for`, en cambio, puede traer valores que el
 * cliente inventó, así que sólo se usa como último recurso. Si algún día se
 * despliega en otro lado (o detrás de otro proxy), esta función debe revisarse:
 * sin un proxy de confianza que fije estas cabeceras, cualquiera elige su IP
 * y se salta el límite.
 */
export function obtenerIp(request: NextRequest | { headers: Headers }): string {
  return (
    primerValor(request.headers.get("x-vercel-forwarded-for")) ??
    primerValor(request.headers.get("x-real-ip")) ??
    primerValor(request.headers.get("x-forwarded-for")) ??
    "127.0.0.1"
  )
}

export interface ResultadoLimite {
  permitido: boolean
  restantes: number
}

/**
 * Aplica rate limiting si Upstash está configurado (UPSTASH_REDIS_REST_URL/TOKEN).
 *
 * Sin credenciales configuradas el comportamiento depende del entorno:
 * - En producción, falla CERRADO: no se puede dejar login/registro/restablecer
 *   contraseña sin ningún tope porque una variable desapareció de Vercel.
 * - Fuera de producción, falla abierto: no tiene sentido bloquear el desarrollo
 *   local ni los tests por no tener Upstash configurado.
 *
 * Si Upstash está configurado pero falla en tiempo de ejecución (caída, cuota
 * agotada, timeout) depende del tipo: ver `fallaAbiertoSiUpstashFalla`.
 */
export async function verificarLimite(tipo: TipoLimite, identificador: string): Promise<ResultadoLimite> {
  const limitador = limitadores[tipo]
  if (!limitador) return sinLimitador()

  try {
    const resultado = await limitador.limit(identificador)
    if (resultado.reason === "timeout") throw new Error(`Upstash no respondió en ${TIMEOUT_UPSTASH_MS} ms`)
    return { permitido: resultado.success, restantes: resultado.remaining }
  } catch (error) {
    return siUpstashFalla(tipo, error)
  }
}

/**
 * Devuelve al balde lo que descontó un `verificarLimite` permitido, para los
 * que se cobran sólo cuando la acción tuvo éxito: se descuenta antes (la
 * pregunta y el descuento son un solo paso en Upstash, así que dos pedidos a
 * la vez no pasan los dos con el último cupo) y se devuelve si al final no
 * se hizo. Sin Upstash no hay nada que devolver. Nunca lanza: si Upstash
 * falla, el cupo queda gastado, que es el lado estricto.
 */
export async function devolverLimite(tipo: TipoLimite, identificador: string): Promise<void> {
  const limitador = limitadores[tipo]
  if (!limitador) return
  try {
    // Una tasa negativa suma al balde en vez de descontar (`@upstash/ratelimit` ≥ 2).
    await limitador.limit(identificador, { rate: -1 })
  } catch (error) {
    console.error(`[rate-limit] No se pudo devolver el cupo de "${tipo}"; queda gastado.`, error)
  }
}

function siUpstashFalla(tipo: TipoLimite, error: unknown): ResultadoLimite {
  const abierto = fallaAbiertoSiUpstashFalla[tipo]
  console.error(
    `[rate-limit] Error consultando Upstash para "${tipo}": ` +
      (abierto ? "se deja pasar la petición (fail-open)." : "se bloquea la petición (fail-closed)."),
    error,
  )
  return abierto ? { permitido: true, restantes: Infinity } : { permitido: false, restantes: 0 }
}

/** Sin Upstash configurado: cerrado en producción, abierto en desarrollo y en los tests. */
function sinLimitador(): ResultadoLimite {
  if (!avisoMostrado) {
    console.error(
      "[rate-limit] CONFIGURACIÓN FALTANTE: UPSTASH_REDIS_REST_URL/TOKEN no están definidos. " +
        (esProduccion()
          ? "Entorno de PRODUCCIÓN: se bloquean las peticiones hasta que se configure (fail-closed)."
          : "Entorno de desarrollo: se deja pasar sin límite (fail-open).")
    )
    avisoMostrado = true
  }
  return esProduccion() ? { permitido: false, restantes: 0 } : { permitido: true, restantes: Infinity }
}
