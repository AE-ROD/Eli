import { Resend } from "resend"
import { al, concordar, el, ese, un } from "@/lib/concordancia"
import { formatearMonto } from "@/lib/dinero"
import { nombreDelRol } from "@/lib/nombres-de-roles"
import { enlaceDeWhatsapp, enlacesDeMapa } from "@/lib/pagina-del-negocio"
import {
  DIAS_DE_PRUEBA,
  PERSONAS_INCLUIDAS_EQUIPO,
  PRECIO_EQUIPO,
  PRECIO_INDEPENDIENTE,
  PRECIO_PERSONA_ADICIONAL,
  formatearPesos,
} from "@/lib/precios"
import type { DatosAcuseDeSoporte, DatosAvisoASoporte } from "@/lib/soporte"
import { conMayuscula, vocabularioDe, type Genero, type Sustantivo } from "@/lib/vocabulario"

const FROM = process.env.RESEND_FROM_EMAIL ?? "Eli <no-reply@eli.app>"

/** La dirección de envío de `FROM`, sin el nombre visible: `no-reply@eli.app`. */
function direccionDeEnvio(): string {
  return /<([^<>]+)>\s*$/.exec(FROM)?.[1]?.trim() ?? FROM.trim()
}

/** Largo máximo del nombre del negocio en el remitente: los clientes de correo lo cortan igual. */
const LARGO_MAXIMO_DEL_REMITENTE = 60

/**
 * El remitente visible de un correo a un cliente: `"Salón Ana vía Eli"
 * <no-reply@eli.app>`. Sólo cambia el nombre visible; la dirección de envío es
 * siempre la de `FROM`. El nombre del negocio lo escribió una persona y va a
 * un encabezado: se le sacan los saltos de línea, los caracteres de control y
 * todo lo que podría cerrar las comillas o abrir otra dirección (`"`, `\`,
 * `<`, `>`). También los controles C1 (`\u0085` es un salto de línea para
 * algunos lectores) y los que invierten el sentido del texto (`\u202e`), que
 * harían que el nombre visible se lea distinto de lo que dice. El corte al
 * largo máximo va por caracteres y no por unidades de UTF-16: un emoji en el
 * borde no queda partido en una mitad suelta. Si no queda nada, el remitente
 * de siempre.
 */
export function remitenteDelNegocio(nombreNegocio: string | null | undefined): string {
  const limpio = limpiarAsunto(nombreNegocio ?? "")
    .replace(/[\x80-\x9f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    // Lo mismo que admite el nombre de un negocio (lib/nombre-del-negocio.ts):
    // un negocio creado antes de esa regla con @ u otros símbolos no los muestra
    // en el remitente, así nunca parece un correo de otra dirección.
    .replace(/[\u200d\ufe00-\ufe0f]/g, "")
    .replace(/[^\p{L}\p{M}\p{N} &.,'’()\-]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
  const nombre = Array.from(limpio).slice(0, LARGO_MAXIMO_DEL_REMITENTE).join("").trim()
  return nombre ? `"${nombre} vía Eli" <${direccionDeEnvio()}>` : FROM
}

let cliente: Resend | null = null

/**
 * Se crea al primer envío, no al importar el módulo: con la clave ausente,
 * construirlo arriba rompía el build en cualquier entorno sin `RESEND_API_KEY`.
 */
function resend(): Resend | null {
  const clave = process.env.RESEND_API_KEY
  if (!clave) return null
  return (cliente ??= new Resend(clave))
}

/**
 * HTML que ya pasó por `html` y es seguro para insertar en el correo tal
 * cual. Es un tipo opaco (no un `string`) a propósito: no hay forma de
 * producir uno excepto llamando a `html`, así que un `intro`/`cierre` armado
 * a mano con un template literal común ni siquiera compila. La protección
 * no depende de que quien agregue un correo se acuerde de escapar.
 */
type HtmlSeguro = { readonly __marca: "HtmlSeguro"; readonly valor: string }

/** Escapa lo mínimo necesario para texto o atributos HTML. */
function escaparHtml(valor: unknown): string {
  return String(valor)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

/**
 * Tagged template para armar HTML de correo. El texto literal de la
 * plantilla (donde puede ir `<strong>`, escrito por nosotros) se preserva
 * tal cual; cada valor interpolado —el dato que escribió una persona— se
 * escapa siempre. Es la única forma marcada de producir un `HtmlSeguro`.
 */
function html(partes: TemplateStringsArray, ...valores: unknown[]): HtmlSeguro {
  const texto = partes.reduce(
    (acc, parte, i) => acc + parte + (i < valores.length ? escaparHtml(valores[i]) : ""),
    "",
  )
  return { __marca: "HtmlSeguro", valor: texto }
}

/**
 * Asunto de correo ya libre de saltos de línea y caracteres de control. Es un
 * tipo opaco (no un `string`) a propósito, mismo patrón que `HtmlSeguro`: no
 * hay forma de producir uno excepto llamando a `asunto`, así que un asunto
 * nuevo armado a mano con un template literal común ni siquiera compila. La
 * protección no depende de que quien lo escriba se acuerde de limpiarlo.
 */
type AsuntoSeguro = { readonly __marca: "AsuntoSeguro"; readonly valor: string }

/**
 * Quita del asunto todo lo que un encabezado de correo no debería llevar:
 * `\r`, `\n`, los separadores de línea/párrafo de Unicode (`U+2028` y
 * `U+2029`, que algunos consumidores tratan como salto de línea aunque no
 * sean `\r`/`\n`) y el resto de los caracteres de control (incluido `DEL`).
 * Sin esto, un nombre con un `\r\n` podría agregar un encabezado falso —un
 * `Bcc:`, por ejemplo— al correo.
 */
function limpiarAsunto(valor: unknown): string {
  return String(valor).replace(/[\r\n\u2028\u2029\x00-\x1f\x7f]/g, "")
}

/**
 * Tagged template para armar el asunto de un correo. El texto literal de la
 * plantilla (fijo, escrito por nosotros) se preserva tal cual; cada valor
 * interpolado —el dato que escribió una persona— se limpia siempre. Es la
 * única forma marcada de producir un `AsuntoSeguro`.
 */
function asunto(partes: TemplateStringsArray, ...valores: unknown[]): AsuntoSeguro {
  const texto = partes.reduce(
    (acc, parte, i) => acc + parte + (i < valores.length ? limpiarAsunto(valores[i]) : ""),
    "",
  )
  return { __marca: "AsuntoSeguro", valor: texto }
}

/** Nombre fijo de cada correo, para los logs: nunca lleva datos de personas. */
type TipoCorreo =
  | "confirmacion-cliente"
  | "aviso-profesional"
  | "aviso-cancelada"
  | "aviso-reagendada"
  | "aviso-no-puede-ir"
  | "recordatorio"
  | "recuperacion-contrasena"
  | "verificacion-de-correo"
  | "invitacion-trabajador"
  | "aviso-a-soporte"
  | "acuse-de-soporte"
  | "aviso-lista-de-espera"
  | "te-toca"
  | "pedir-resena"
  | "reserva-confirmada-por-el-local"
  | "aviso-fila-virtual"
  | "turno-en-la-fila"
  | "saldo-de-paquete"
  | "plan-activo"
  | "pago-fallido"
  | "plan-dado-de-baja"
  | TipoCorreoDePrueba

/**
 * Los correos del ciclo de prueba al dueño de un negocio. Cada uno se manda
 * una sola vez por negocio: el nombre es el `tipo` de `CorreoDeCuenta`.
 */
export type TipoCorreoDePrueba = "bienvenida" | "consejo" | "quedan-3-dias" | "termina-hoy" | "plan-gratis-7-dias"

interface Correo {
  tipo: TipoCorreo
  para: string
  asunto: AsuntoSeguro
  /** Siempre un texto fijo que escribimos nosotros, nunca un dato de persona. */
  titulo: string
  intro: HtmlSeguro
  /** Pasos numerados, de texto fijo: lo que hay que hacer, en orden. */
  pasos?: Array<{ titulo: string; texto: string }>
  /** Pares etiqueta/valor de la tarjeta destacada. Se escapan acá adentro, no en el llamador. */
  detalle?: Array<[string, string]>
  destacado?: boolean
  /** `texto` es siempre fijo; `enlace` lo arma el servidor. */
  boton?: { texto: string; enlace: string }
  cierre?: HtmlSeguro
  /**
   * Enlace del pie para dejar de recibir estos correos: los del ciclo de
   * prueba (`lib/baja-de-correos.ts`), los promocionales a clientes
   * (`lib/baja-de-clientes.ts`) y salir de la lista de espera. Lo arma el
   * servidor.
   */
  enlaceDeBaja?: string
  /** El texto de ese enlace, fijo. Por defecto "Dejar de recibir estos correos". */
  textoDeBaja?: string
  /**
   * La URL de la baja en un clic (RFC 8058): con ella el correo lleva los
   * encabezados `List-Unsubscribe` y `List-Unsubscribe-Post`, y Gmail y Apple
   * muestran "Cancelar suscripción" junto al remitente. Tiene que aceptar un
   * POST con el cuerpo `List-Unsubscribe=One-Click`. La arma el servidor.
   */
  bajaEnUnClic?: string
  /** Reply-To: a quién le llega si se responde el correo. */
  responderA?: string
  /**
   * El nombre del negocio, en los correos a sus CLIENTES: va en el encabezado
   * en vez de "Eli", el remitente visible es "<Negocio> vía Eli" y el pie no
   * vende Eli ("Agenda y cobros para tu negocio" es para dueños y equipos).
   * Sin él, el correo es de Eli al dueño o al equipo.
   */
  negocio?: string
  /** Enlaces secundarios bajo el botón ("Cómo llegar", "Escribir por WhatsApp"). Textos fijos; los enlaces los arma el servidor. */
  enlaces?: Array<{ texto: string; enlace: string }>
}

/*
 * La marca de Eli en un correo (`docs/diseno/README.md`): fondo crema, tarjeta
 * blanca con borde, texto navy y secundario, botón navy y radios generosos.
 * Los clientes de correo no cargan Geist ni Fraunces: el texto va en la pila
 * sans del sistema y los titulares en Georgia, que es el eco más cercano de
 * Fraunces que tienen todos. Todo con estilos en línea y tablas, que es lo
 * único que Outlook y Gmail respetan igual.
 */
const COLOR = {
  crema: "#FCFBF8",
  superficie: "#F5F3EE",
  tarjeta: "#FFFFFF",
  navy: "#071A31",
  texto2: "#5F6D77",
  borde: "#E7E3DA",
  azulSuave: "#D5E8FE",
} as const

const FUENTE = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
const FUENTE_TITULAR = "Georgia, 'Times New Roman', Times, serif"

/** El HTML completo del correo. Todo lo que no es fijo llega escapado o como `HtmlSeguro`. */
function armarHtml({ asunto: asuntoSeguro, titulo, intro, pasos, detalle, destacado, boton, enlaces, cierre, enlaceDeBaja, textoDeBaja, negocio }: Correo): string {
  const parrafo = `margin: 0; font-family: ${FUENTE}; font-size: 16px; line-height: 1.55; color: ${COLOR.texto2};`

  const bloquePasos = pasos?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin: 0 0 28px;">
        ${pasos
          .map(
            (paso, i) => `<tr>
              <td valign="top" width="40" style="padding: 0 0 16px;">
                <div style="width: 28px; height: 28px; line-height: 28px; border-radius: 14px; background: ${COLOR.superficie}; color: ${COLOR.navy}; font-family: ${FUENTE}; font-size: 14px; font-weight: 600; text-align: center;">${i + 1}</div>
              </td>
              <td valign="top" style="padding: 2px 0 16px;">
                <p style="margin: 0 0 2px; font-family: ${FUENTE}; font-size: 16px; line-height: 1.4; font-weight: 600; color: ${COLOR.navy};">${escaparHtml(paso.titulo)}</p>
                <p style="${parrafo} font-size: 15px;">${escaparHtml(paso.texto)}</p>
              </td>
            </tr>`,
          )
          .join("")}
      </table>`
    : ""

  const bloqueDetalle = detalle?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin: 0 0 28px;">
        <tr><td style="background: ${destacado ? COLOR.azulSuave : COLOR.superficie}; border-radius: 20px; padding: 20px 24px;">
          ${detalle
            .map(
              ([etiqueta, valor]) =>
                `<p style="margin: 0 0 6px; font-family: ${FUENTE}; font-size: 15px; line-height: 1.5; color: ${COLOR.navy}; white-space: pre-wrap;"><strong>${escaparHtml(etiqueta)}:</strong> ${escaparHtml(valor)}</p>`,
            )
            .join("")}
        </td></tr>
      </table>`
    : ""

  const bloqueBoton = boton
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin: 0 0 8px;">
        <tr><td style="background: ${COLOR.navy}; border-radius: 16px;">
          <a href="${escaparHtml(boton.enlace)}" style="display: inline-block; padding: 14px 26px; border-radius: 16px; font-family: ${FUENTE}; font-size: 16px; font-weight: 600; line-height: 1.2; color: #FFFFFF; text-decoration: none;">${escaparHtml(boton.texto)}</a>
        </td></tr>
      </table>`
    : ""

  const bloqueEnlaces = enlaces?.length
    ? `<p style="margin: 16px 0 0; font-family: ${FUENTE}; font-size: 15px; line-height: 1.5; color: ${COLOR.navy};">${enlaces
        .map(
          ({ texto, enlace }) =>
            `<a href="${escaparHtml(enlace)}" style="color: ${COLOR.navy}; font-weight: 600; text-decoration: underline;">${escaparHtml(texto)}</a>`,
        )
        .join(" &nbsp;·&nbsp; ")}</p>`
    : ""

  const bloqueCierre = cierre ? `<p style="${parrafo} font-size: 15px; margin-top: 24px;">${cierre.valor}</p>` : ""

  const bloqueBaja = enlaceDeBaja
    ? `<p style="margin: 8px 0 0; font-family: ${FUENTE}; font-size: 12px; line-height: 1.5; color: ${COLOR.texto2};"><a href="${escaparHtml(enlaceDeBaja)}" style="color: ${COLOR.texto2}; text-decoration: underline;">${escaparHtml(textoDeBaja ?? "Dejar de recibir estos correos")}</a></p>`
    : ""

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escaparHtml(asuntoSeguro.valor)}</title>
</head>
<body style="margin: 0; padding: 0; background: ${COLOR.crema};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background: ${COLOR.crema};">
  <tr><td align="center" style="padding: 32px 12px 40px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 560px;">
      <tr><td style="padding: 0 12px 20px; font-family: ${FUENTE_TITULAR}; font-size: 30px; line-height: 1; font-weight: 500; letter-spacing: -0.5px; color: ${COLOR.navy};">${escaparHtml(negocio?.trim() || "Eli")}</td></tr>
      <tr><td style="background: ${COLOR.tarjeta}; border: 1px solid ${COLOR.borde}; border-radius: 32px; padding: 40px 32px;">
        <h1 style="margin: 0 0 12px; font-family: ${FUENTE_TITULAR}; font-size: 28px; line-height: 1.2; font-weight: 500; letter-spacing: -0.5px; color: ${COLOR.navy};">${escaparHtml(titulo)}</h1>
        <p style="${parrafo} margin-bottom: 28px;">${intro.valor}</p>
        ${bloquePasos}
        ${bloqueDetalle}
        ${bloqueBoton}
        ${bloqueEnlaces}
        ${bloqueCierre}
      </td></tr>
      <tr><td style="padding: 24px 12px 0;">
        <p style="margin: 0; font-family: ${FUENTE}; font-size: 12px; line-height: 1.5; color: ${COLOR.texto2};">${negocio ? "Enviado por Eli · Correo automático: no lo respondas" : "Enviado por Eli · Agenda y cobros para tu negocio · Correo automático: no lo respondas"}</p>
        ${bloqueBaja}
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`
}

/** Lo que devuelve un envío: la respuesta de Resend, o `null` si no hay clave configurada. */
export type ResultadoDeEnvio = Awaited<ReturnType<Resend["emails"]["send"]>> | null

/**
 * Los encabezados de la baja en un clic (RFC 8058). La URL la arma el servidor,
 * pero va a un encabezado: si trae algo que pueda cortarlo o salirse de los
 * `<>` (espacios, saltos de línea, `<`, `>`, comas), no se manda el correo en
 * vez de mandarlo sin una baja que funcione.
 */
function encabezadosDeBaja(url: string): Record<string, string> {
  if (!/^https?:\/\/[^\s<>,]+$/.test(url)) throw new Error("URL de baja en un clic inválida")
  return {
    "List-Unsubscribe": `<${url}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  }
}

/** Sin clave configurada no se envía nada, igual que el rate limit sin Upstash. */
async function enviar(correo: Correo): Promise<ResultadoDeEnvio> {
  const headers = correo.bajaEnUnClic ? encabezadosDeBaja(correo.bajaEnUnClic) : undefined
  const api = resend()
  if (!api) {
    // Sólo el tipo: el asunto lleva nombres de clientes o negocios y `para`
    // es un correo personal, y los logs no son lugar para datos personales.
    console.warn(`[email] RESEND_API_KEY no configurada: no se envió un correo de tipo "${correo.tipo}".`)
    return null
  }

  return api.emails.send({
    from: correo.negocio ? remitenteDelNegocio(correo.negocio) : FROM,
    to: correo.para,
    subject: correo.asunto.valor,
    html: armarHtml(correo),
    ...(correo.responderA ? { replyTo: correo.responderA } : {}),
    ...(headers ? { headers } : {}),
  })
}

/**
 * "AAAA-MM-DD" es una fecha calendario: `new Date` la lee como la medianoche
 * UTC, así que se escribe en UTC. Con la zona del servidor, al oeste de UTC
 * salía el día anterior.
 */
function fechaLegible(fechaISO: string): string {
  return new Date(fechaISO).toLocaleDateString("es-CL", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  })
}

/*
 * Las palabras del rubro en los correos (`lib/vocabulario.ts`). Cada plantilla
 * pide las suyas con `palabrasDelCorreo(rubro)` y arma las frases con los
 * helpers de `lib/concordancia.ts`, así que una clínica dental lee "paciente",
 * "odontólogo" y "a la clínica" y un salón "estilista", "hora" y "al salón",
 * con el artículo y el adjetivo que corresponden. El rubro llega siempre desde
 * `Business.type`, nunca desde datos del navegador.
 *
 * Un rubro desconocido, `null` o ausente (los viejos `salud`, `fitness` y
 * `otro`, o un negocio sin rubro) deja los correos con las palabras de antes
 * del vocabulario, sin un cambio: el vocabulario neutro dice "cita" y los
 * correos de siempre decían "hora" donde se habla de la hora que se reserva o
 * se libera ("Se liberó una hora", "Reservar mi hora") y "el local" donde
 * nombran al negocio, así que el rubro sin palabras propias conserva esas dos
 * (`hora` y `local`). Los rubros con palabras propias siguen el vocabulario.
 */

const PALABRAS_NEUTRAS = vocabularioDe(null).palabras

/** La hora como cosa que se reserva o se libera: la palabra con que hablaban los correos de siempre. */
const HORA: Sustantivo = { singular: "hora", plural: "horas", genero: "f" }

/** El negocio como lugar al que se va: la palabra con que hablaban los correos de siempre. */
const LOCAL: Sustantivo = { singular: "local", plural: "locales", genero: "m" }

/** "lo" / "la": el pronombre de un sustantivo. `lib/concordancia.ts` todavía no tiene pronombres. */
const PRONOMBRE: Record<Genero, string> = { m: "lo", f: "la" }

interface PalabrasDelCorreo {
  /** Quien se atiende (panel): cliente / paciente. */
  cliente: Sustantivo
  /** Quien atiende (panel): estilista / barbero / manicurista / odontólogo / profesional. */
  profesional: Sustantivo
  /** Lo que se atiende, en los correos al negocio (panel): servicio / prestación. */
  servicio: Sustantivo
  /** Lo que eligió quien reserva, en los correos al cliente: servicio / motivo. */
  servicioDeLaReserva: Sustantivo
  /** La reserva, en los correos al negocio (panel): hora / cita. */
  citaDelPanel: Sustantivo
  /** La reserva, en los correos a quien reservó: hora / cita. */
  cita: Sustantivo
  /** La hora que se reserva o se libera: siempre "hora", salvo que el vocabulario diga otra cosa. */
  hora: Sustantivo
  /** El negocio como lugar: "el salón", "la clínica", y "el local" si el rubro no tiene palabras propias. */
  local: Sustantivo
  /** Tu negocio, en el título de bienvenida: salón / barbería / salón de uñas / clínica / negocio. */
  negocio: Sustantivo
  /** El aviso de que le toca volver: "Te toca volver" / "Control". */
  seguimiento: string
}

function palabrasDelCorreo(rubro: string | null | undefined): PalabrasDelCorreo {
  const palabras = vocabularioDe(rubro).palabras
  const sinPalabrasPropias = palabras.negocio.singular === PALABRAS_NEUTRAS.negocio.singular
  return {
    cliente: palabras.cliente,
    profesional: palabras.profesional,
    servicio: palabras.servicio,
    servicioDeLaReserva: palabras.servicioDeLaReserva,
    citaDelPanel: palabras.cita,
    cita: palabras.citaParaElCliente,
    hora: sinPalabrasPropias ? HORA : palabras.citaParaElCliente,
    local: sinPalabrasPropias ? LOCAL : palabras.negocio,
    negocio: palabras.negocio,
    seguimiento: palabras.etiquetas.seguimiento,
  }
}

/**
 * El sustantivo con su adjetivo antepuesto y concordado ("nueva hora", "próxima
 * cita"), con el mismo género, para pasarlo a `un` o `el`: "una nueva hora".
 */
function conAdjetivoAntes(adjetivo: string, sustantivo: Sustantivo): Sustantivo {
  return {
    singular: `${concordar(adjetivo, sustantivo)} ${sustantivo.singular}`,
    plural: `${concordar(adjetivo, sustantivo, "plural")} ${sustantivo.plural}`,
    genero: sustantivo.genero,
  }
}

/** "Cita confirmada" / "Hora confirmada": la reserva con su participio concordado, para un asunto. */
function conParticipio(participio: string, cita: Sustantivo): string {
  return `${conMayuscula(cita.singular)} ${concordar(participio, cita)}`
}

/**
 * Hasta cuándo se puede cambiar una reserva sin plazo: "hasta la hora de la
 * cita", o "hasta que llegue la hora" si la reserva ya se llama hora ("la hora
 * de la hora" no se dice).
 */
function hastaLaHoraDe(cita: Sustantivo): string {
  return cita.singular === HORA.singular ? "hasta que llegue la hora" : `hasta la hora de ${el(cita)}`
}

/** "la cita" en "...y la cita aparece en tu agenda"; si la reserva ya se llama hora, "esa hora" ("y la hora aparece" repite lo recién dicho). */
function laReservaEnLaAgenda(cita: Sustantivo): string {
  return cita.singular === HORA.singular ? ese(cita) : el(cita)
}

/** "la hora de su cita", o "su hora" si la reserva ya se llama hora ("la hora de su hora" no se dice). */
function laHoraDeSuCita(cita: Sustantivo): string {
  return cita.singular === HORA.singular ? "su hora" : `la hora de su ${cita.singular}`
}

/*
 * Las etiquetas de las tablas salen de las palabras del rubro con
 * `conMayuscula` ("Servicio" / "Motivo", "Cliente" / "Paciente", "Profesional"
 * / "Odontólogo"), salvo dos. "Hora" es la hora del reloj ("Hora: 10:00"), no
 * el nombre de la reserva, así que no cambia con el rubro. "Con" ("Con: Carla")
 * es una preposición y no tiene palabra en el vocabulario.
 */

/**
 * Dónde queda una hora concreta (`lugarParaElCorreo`, `lib/lugar-de-la-cita.ts`):
 * la sede de la cita (plan Independiente, con su nombre) o, si la hora no
 * tiene sede, la dirección y la comuna del negocio, sin nombre. Sin `lugar`
 * (un negocio sin dirección), el correo sale exactamente como siempre.
 */
export interface LugarEnElCorreo {
  /** El nombre de la sede. */
  nombre?: string | null
  direccion?: string | null
  comuna?: string | null
}

/**
 * La fila "Dónde" del bloque de la hora: `<nombre> · <dirección>, <comuna>`,
 * con lo que haya de cada parte. `null` (sin fila) si no hay `lugar` o no trae
 * nada que decir. Como el resto del detalle, se escapa al armar el HTML.
 */
function filaDeLugar(lugar: LugarEnElCorreo | null | undefined): [string, string] | null {
  if (!lugar) return null
  const direccion = [lugar.direccion, lugar.comuna]
    .map((parte) => parte?.trim())
    .filter((parte): parte is string => !!parte)
    .join(", ")
  const texto = [lugar.nombre?.trim(), direccion].filter(Boolean).join(" · ")
  return texto ? ["Dónde", texto] : null
}

/** Suma la fila "Dónde" al detalle, si hay `lugar` que decir. */
function conLugar(detalle: Array<[string, string]>, lugar: LugarEnElCorreo | null | undefined): void {
  const fila = filaDeLugar(lugar)
  if (fila) detalle.push(fila)
}

/**
 * Los enlaces de ayuda bajo el botón de un correo a un cliente: "Cómo llegar"
 * (Google Maps, sólo si el lugar tiene calle: la comuna sola lleva al centro
 * de la comuna) y "Escribir por WhatsApp" (sólo si el negocio tiene un número
 * que se puede leer). Sin nada, `undefined`: el correo no suma la línea.
 */
function enlacesParaElCliente({
  lugar,
  whatsapp,
  cancelarOCambiar,
}: {
  lugar?: LugarEnElCorreo | null
  whatsapp?: string | null
  /** "Cancelar o cambiar mi hora": va primero, bajo el botón de confirmar. */
  cancelarOCambiar?: { texto: string; enlace: string } | null
}): Array<{ texto: string; enlace: string }> | undefined {
  const enlaces: Array<{ texto: string; enlace: string }> = []
  if (cancelarOCambiar) enlaces.push(cancelarOCambiar)
  const mapa = lugar ? enlacesDeMapa(lugar.direccion, lugar.comuna) : null
  if (mapa) enlaces.push({ texto: "Cómo llegar", enlace: mapa.googleMaps })
  const chat = enlaceDeWhatsapp(whatsapp)
  if (chat) enlaces.push({ texto: "Escribir por WhatsApp", enlace: chat })
  return enlaces.length ? enlaces : undefined
}

/** El botón de los correos con el enlace de la cita: lleva a la página donde la clienta confirma con un toque. */
const TEXTO_CONFIRMAR_MI_HORA = "Confirmar mi hora"

/** Si el correo ofrece también "Cancelar o cambiar": hay enlace y la cita todavía está dentro del plazo. */
function puedeCambiarDesdeElCorreo(datos: { enlaceDeGestion?: string | null; sePuedeCambiar?: boolean }): boolean {
  return Boolean(datos.enlaceDeGestion) && datos.sePuedeCambiar !== false
}

/**
 * "jue 15 de nov" de una fecha calendario "AAAA-MM-DD", para el asunto: corto,
 * para que quepa en la bandeja junto a la hora. Se lee en UTC, como
 * `fechaLegible`. Una fecha que no se puede leer sale tal cual: con una fecha
 * inválida `formatToParts` lanza, y lanzaría ANTES de devolver la promesa del
 * envío, por fuera del `.catch` de quien manda el correo.
 */
function fechaCorta(fechaISO: string): string {
  const instante = new Date(fechaISO)
  if (Number.isNaN(instante.getTime())) return limpiarAsunto(fechaISO)
  const partes = new Intl.DateTimeFormat("es-CL", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  }).formatToParts(instante)
  const parte = (tipo: Intl.DateTimeFormatPartTypes) =>
    (partes.find((p) => p.type === tipo)?.value ?? "").replace(/\.$/, "")
  return `${parte("weekday")} ${parte("day")} de ${parte("month")}`
}

export interface DatosConfirmacionCliente {
  /**
   * El rubro del negocio (`Business.type`): pone las palabras del correo
   * ("hora" o "cita", "servicio" o "motivo", "al salón" o "a la clínica").
   * Sin rubro, las de siempre.
   */
  rubro?: string | null
  emailCliente: string
  nombreCliente: string
  nombreNegocio: string
  servicio: string
  fecha: string
  hora: string
  duracion: number
  /** Quién atiende, si la reserva quedó asignada. */
  profesional?: string | null
  /**
   * El enlace para cancelar o reagendar sin cuenta (lleva el token en claro:
   * sólo viaja en este correo). Sin él, el correo dice que se contacte al local.
   */
  enlaceDeGestion?: string | null
  /** Hasta cuántas horas antes se puede cambiar con el enlace. */
  plazoHoras?: number
  /**
   * `false` si la cita ya quedó dentro del plazo al reservarla
   * (`dentroDelPlazo`): el enlace no la dejaría cancelar ni cambiar, así que
   * el correo no ofrece el botón y dice que se contacte al local (QA#8).
   */
  sePuedeCambiar?: boolean
  /**
   * La reserva entró por confirmar (#84): el correo dice que el local la
   * confirmará, sin decir por qué. La pantalla de la reserva no lo dice.
   */
  porConfirmar?: boolean
  /** El precio de la cita, ya con la rebaja de hora valle si la tuvo. Sin precio, no se muestra. */
  precio?: number | null
  /** Con hora valle (#89c, #138): el total sin la rebaja, para mostrar las dos. Sin rebaja, null. */
  precioNormal?: number | null
  /** Algún servicio no tiene precio: el total suma los que sí y dice "+ a consultar". */
  precioIncompleto?: boolean
  /**
   * Dónde queda la hora (`lugarParaElCorreo`): la sede de la hora o, sin sede,
   * la dirección del negocio. Sin él, el correo no lo dice. Con calle, suma
   * "Cómo llegar".
   */
  lugar?: LugarEnElCorreo | null
  /**
   * El WhatsApp público del negocio (`Business.whatsapp`): con un número que se
   * pueda leer, el correo suma "Escribir por WhatsApp". Sin él, no.
   */
  whatsapp?: string | null
}

/**
 * La fila "Precio" del correo: el de la cita, y con hora valle también el
 * normal (#138), como lo muestra la reserva. `null` si no hay precio.
 */
function filaDePrecio(datos: Pick<DatosConfirmacionCliente, "precio" | "precioNormal" | "precioIncompleto">): [string, string] | null {
  if (datos.precio === null || datos.precio === undefined) return null
  let texto = formatearMonto(datos.precio)
  if (datos.precioIncompleto) texto += " + a consultar"
  if (datos.precioNormal !== null && datos.precioNormal !== undefined && datos.precioNormal > datos.precio) {
    texto += ` (hora valle; precio normal ${formatearMonto(datos.precioNormal)})`
  }
  return ["Precio", texto]
}

export function enviarConfirmacionCliente(datos: DatosConfirmacionCliente) {
  const palabras = palabrasDelCorreo(datos.rubro)
  const { cita } = palabras
  const alLocal = al(palabras.local)
  const detalle: Array<[string, string]> = [[conMayuscula(palabras.servicioDeLaReserva.singular), datos.servicio]]
  if (datos.profesional) detalle.push(["Con", datos.profesional])
  detalle.push(["Fecha", fechaLegible(datos.fecha)], ["Hora", datos.hora], ["Duración", `${datos.duracion} minutos`])
  conLugar(detalle, datos.lugar)
  const precio = filaDePrecio(datos)
  if (precio) detalle.push(precio)
  return enviar({
    tipo: "confirmacion-cliente",
    para: datos.emailCliente,
    negocio: datos.nombreNegocio,
    enlaces: enlacesParaElCliente({
      ...datos,
      cancelarOCambiar: puedeCambiarDesdeElCorreo(datos) ? { texto: `Cancelar o cambiar mi ${cita.singular}`, enlace: datos.enlaceDeGestion! } : null,
    }),
    ...(datos.porConfirmar
      ? {
          asunto: asunto`Recibimos tu solicitud — ${datos.nombreNegocio}`,
          titulo: "Recibimos tu reserva",
          intro: html`Hola <strong>${datos.nombreCliente}</strong>, <strong>${datos.nombreNegocio}</strong> confirmará tu reserva y te avisaremos por correo cuando lo haga.`,
        }
      : {
          asunto: asunto`${conMayuscula(concordar("confirmado", cita))}: ${fechaCorta(datos.fecha)}, ${datos.hora} — ${datos.nombreNegocio}`,
          titulo: `¡Tu ${cita.singular} está ${concordar("confirmado", cita)}!`,
          intro: html`Hola <strong>${datos.nombreCliente}</strong>, te esperamos en <strong>${datos.nombreNegocio}</strong>.`,
        }),
    detalle,
    ...(datos.enlaceDeGestion && datos.sePuedeCambiar === false
      ? {
          boton: { texto: TEXTO_CONFIRMAR_MI_HORA, enlace: datos.enlaceDeGestion },
          cierre: html`Tu ${palabras.hora.singular} es en menos de ${datos.plazoHoras ?? 0} ${datos.plazoHoras === 1 ? "hora" : "horas"}, así que no se puede cancelar ni cambiar por el enlace. Si lo necesitas, contacta directamente ${alLocal}.`,
        }
      : datos.enlaceDeGestion
      ? {
          boton: { texto: TEXTO_CONFIRMAR_MI_HORA, enlace: datos.enlaceDeGestion },
          cierre:
            datos.plazoHoras && datos.plazoHoras > 0
              ? html`Puedes cancelar o cambiar tu ${cita.singular} con el enlace hasta ${datos.plazoHoras} ${datos.plazoHoras === 1 ? "hora" : "horas"} antes. Después, contacta directamente ${alLocal}.`
              : html`Puedes cancelar o cambiar tu ${cita.singular} con el enlace ${hastaLaHoraDe(cita)}.`,
        }
      : { cierre: html`Si necesitas cancelar o cambiar tu ${cita.singular}, contacta ${alLocal} con anticipación.` }),
  })
}

export interface DatosAvisoProfesional {
  /** El rubro del negocio (`Business.type`): las palabras del panel ("paciente", "prestación", "cita"). Sin rubro, las de siempre. */
  rubro?: string | null
  emailProfesional: string
  nombreNegocio: string
  nombreCliente: string
  servicio: string
  fecha: string
  hora: string
  comentarios?: string | null
  /** A quién quedó asignada; sin dar, no se muestra. */
  profesional?: string | null
  /** Entró por confirmar (#84): el aviso pide confirmarla o cancelarla en el panel. */
  porConfirmar?: boolean
  /** Dónde queda la hora: si la hora tiene sede (`LugarEnElCorreo`). Sin él, el correo no lo dice. */
  lugar?: LugarEnElCorreo | null
}

export function enviarAvisoProfesional(datos: DatosAvisoProfesional) {
  const palabras = palabrasDelCorreo(datos.rubro)
  const cita = palabras.citaDelPanel
  const detalle: Array<[string, string]> = [
    [conMayuscula(palabras.cliente.singular), datos.nombreCliente],
    [conMayuscula(palabras.servicio.singular), datos.servicio],
    ...(datos.profesional ? [[conMayuscula(palabras.profesional.singular), datos.profesional] as [string, string]] : []),
    ["Fecha", fechaLegible(datos.fecha)],
    ["Hora", datos.hora],
  ]
  conLugar(detalle, datos.lugar)
  if (datos.comentarios) detalle.push(["Comentarios", datos.comentarios])

  return enviar({
    tipo: "aviso-profesional",
    para: datos.emailProfesional,
    asunto: datos.porConfirmar
      ? asunto`Reserva por confirmar — ${datos.nombreCliente}`
      : asunto`Nueva reserva — ${datos.nombreCliente}`,
    titulo: datos.porConfirmar ? "Nueva reserva por confirmar" : "Nueva reserva recibida",
    intro: html`Tienes ${un(conAdjetivoAntes("nuevo", cita))} en <strong>${datos.nombreNegocio}</strong>.`,
    detalle,
    destacado: true,
    cierre: datos.porConfirmar
      ? html`Este contacto faltó a ${cita.plural} ${concordar("anterior", cita, "plural")}. Entra a la agenda de tu panel para confirmar la reserva o cancelarla.`
      : html`Revisa tu calendario en tu panel para ver todos los detalles.`,
  })
}

export interface DatosReservaConfirmadaPorElLocal {
  /** El rubro del negocio (`Business.type`): las palabras del correo a quien reservó. Sin rubro, las de siempre. */
  rubro?: string | null
  emailCliente: string
  nombreCliente: string
  nombreNegocio: string
  servicio: string
  /** `AAAA-MM-DD` y `HH:MM`, en el reloj del negocio. */
  fecha: string
  hora: string
  profesional?: string | null
  /** El precio guardado en la cita: el rebajado, si se reservó en hora valle (#138). */
  precio?: number | null
  /** Dónde queda la hora (`lugarParaElCorreo`). Sin él, el correo no lo dice. Con calle, suma "Cómo llegar". */
  lugar?: LugarEnElCorreo | null
  /**
   * El WhatsApp público del negocio (`Business.whatsapp`): con un número que se
   * pueda leer, el correo suma "Escribir por WhatsApp". Sin él, no.
   */
  whatsapp?: string | null
}

/** Al cliente: el local confirmó la reserva que había entrado por confirmar (#84). */
export function enviarReservaConfirmadaPorElLocal(datos: DatosReservaConfirmadaPorElLocal) {
  const palabras = palabrasDelCorreo(datos.rubro)
  const detalle: Array<[string, string]> = [[conMayuscula(palabras.servicioDeLaReserva.singular), datos.servicio]]
  if (datos.profesional) detalle.push(["Con", datos.profesional])
  detalle.push(["Fecha", fechaLegible(datos.fecha)], ["Hora", datos.hora])
  conLugar(detalle, datos.lugar)
  const precio = filaDePrecio({ precio: datos.precio })
  if (precio) detalle.push(precio)
  return enviar({
    tipo: "reserva-confirmada-por-el-local",
    para: datos.emailCliente,
    negocio: datos.nombreNegocio,
    asunto: asunto`${conMayuscula(concordar("confirmado", palabras.cita))}: ${fechaCorta(datos.fecha)}, ${datos.hora} — ${datos.nombreNegocio}`,
    titulo: "¡Tu reserva está confirmada!",
    intro: html`Hola <strong>${datos.nombreCliente}</strong>, <strong>${datos.nombreNegocio}</strong> confirmó tu reserva. Te esperamos.`,
    detalle,
    enlaces: enlacesParaElCliente(datos),
    cierre: html`Si necesitas cancelar o cambiar tu ${palabras.cita.singular}, usa el enlace del correo de tu reserva o contacta ${al(palabras.local)}.`,
  })
}

export interface DatosAvisoDeCambioDelCliente {
  /** El rubro del negocio (`Business.type`): las palabras del panel ("paciente", "prestación", "cita"). Sin rubro, las de siempre. */
  rubro?: string | null
  tipo: "cancelo" | "reagendo"
  emailNegocio: string
  nombreNegocio: string
  nombreCliente: string
  servicio: string
  profesional?: string | null
  /**
   * Si reagendó y cambió de profesional: quien la tenía antes. El correo lo dice
   * en "Antes" y "Ahora" (si sólo cambió la persona, la fecha y la hora son las
   * mismas y sin esto las dos filas serían iguales).
   */
  profesionalAnterior?: string | null
  /** La fecha y hora de la cita (la nueva, si reagendó), en el reloj del negocio. */
  fecha: string
  hora: string
  /** Si reagendó: la que tenía antes. */
  fechaAnterior?: string
  horaAnterior?: string
  /** Dónde queda la hora (la de ahora, si reagendó): si la hora tiene sede (`LugarEnElCorreo`). */
  lugar?: LugarEnElCorreo | null
}

/** Aviso al negocio: el cliente canceló o reagendó con su enlace. */
export function enviarAvisoDeCambioDelCliente(datos: DatosAvisoDeCambioDelCliente) {
  const reagendo = datos.tipo === "reagendo"
  const palabras = palabrasDelCorreo(datos.rubro)
  const cita = palabras.citaDelPanel
  const detalle: Array<[string, string]> = [
    [conMayuscula(palabras.cliente.singular), datos.nombreCliente],
    [conMayuscula(palabras.servicio.singular), datos.servicio],
  ]
  if (datos.profesional) detalle.push([conMayuscula(palabras.profesional.singular), datos.profesional])
  if (reagendo && datos.fechaAnterior && datos.horaAnterior) {
    // Sólo cuando de verdad cambió de persona (y se sabe quién era): si no, las filas son las de siempre.
    const cambioDePersona = Boolean(
      datos.profesionalAnterior && datos.profesional && datos.profesionalAnterior !== datos.profesional
    )
    detalle.push([
      "Antes",
      `${fechaLegible(datos.fechaAnterior)}, ${datos.horaAnterior}${cambioDePersona ? ` · con ${datos.profesionalAnterior}` : ""}`,
    ])
    detalle.push([
      "Ahora",
      `${fechaLegible(datos.fecha)}, ${datos.hora}${cambioDePersona ? ` · con ${datos.profesional}` : ""}`,
    ])
  } else {
    detalle.push(["Fecha", fechaLegible(datos.fecha)], ["Hora", datos.hora])
  }
  conLugar(detalle, datos.lugar)

  return enviar({
    tipo: reagendo ? "aviso-reagendada" : "aviso-cancelada",
    para: datos.emailNegocio,
    asunto: reagendo
      ? asunto`${conParticipio("reagendado", cita)} — ${datos.nombreCliente}`
      : asunto`${conParticipio("cancelado", cita)} — ${datos.nombreCliente}`,
    titulo: `${conMayuscula(un(palabras.cliente))} ${reagendo ? "cambió" : "canceló"} su ${cita.singular}`,
    intro: reagendo
      ? html`<strong>${datos.nombreCliente}</strong> cambió ${laHoraDeSuCita(cita)} en <strong>${datos.nombreNegocio}</strong> desde su enlace.`
      : html`<strong>${datos.nombreCliente}</strong> canceló su ${cita.singular} en <strong>${datos.nombreNegocio}</strong> desde su enlace. El horario quedó libre.`,
    detalle,
    destacado: true,
    cierre: html`Revisa tu agenda en el panel.`,
  })
}

export interface DatosAvisoNoPuedeIr {
  /** El rubro del negocio (`Business.type`): las palabras del panel. Sin rubro, las de siempre. */
  rubro?: string | null
  emailNegocio: string
  nombreNegocio: string
  nombreCliente: string
  servicio: string
  profesional?: string | null
  /** La fecha `AAAA-MM-DD` y la hora `HH:MM` de la cita, en el reloj del negocio. */
  fecha: string
  hora: string
  /** Dónde queda la hora: si la hora tiene sede (`LugarEnElCorreo`). */
  lugar?: LugarEnElCorreo | null
  /** A la agenda de ese día: lo arma el servidor. */
  enlaceDeLaAgenda: string
}

/** "viernes" de una fecha calendario "AAAA-MM-DD" (en UTC, como `fechaLegible`); vacío si no se lee. */
function diaDeLaSemana(fechaISO: string): string {
  const instante = new Date(fechaISO)
  if (Number.isNaN(instante.getTime())) return ""
  return instante.toLocaleDateString("es-CL", { timeZone: "UTC", weekday: "long" })
}

/**
 * Aviso al negocio: la clienta respondió "No puedo ir" al recordatorio de
 * WhatsApp. La hora NO se canceló: el correo pide decidir si se cancela o se
 * mantiene.
 */
export function enviarAvisoNoPuedeIr(datos: DatosAvisoNoPuedeIr) {
  const palabras = palabrasDelCorreo(datos.rubro)
  const cita = palabras.citaDelPanel
  const dia = diaDeLaSemana(datos.fecha)
  const delDia = dia ? ` del ${dia}` : ""
  const detalle: Array<[string, string]> = [
    [conMayuscula(palabras.cliente.singular), datos.nombreCliente],
    [conMayuscula(palabras.servicio.singular), datos.servicio],
  ]
  if (datos.profesional) detalle.push([conMayuscula(palabras.profesional.singular), datos.profesional])
  detalle.push(["Fecha", fechaLegible(datos.fecha)], ["Hora", datos.hora])
  conLugar(detalle, datos.lugar)

  return enviar({
    tipo: "aviso-no-puede-ir",
    para: datos.emailNegocio,
    asunto: asunto`${datos.nombreCliente} avisó que no puede ir a su ${cita.singular}${delDia} a las ${datos.hora}`,
    titulo: `${conMayuscula(un(palabras.cliente))} avisó que no puede ir`,
    intro: html`<strong>${datos.nombreCliente}</strong> respondió "No puedo ir" al recordatorio de ${laHoraDeSuCita(cita)} en <strong>${datos.nombreNegocio}</strong>.`,
    detalle,
    destacado: true,
    boton: { texto: "Ver la agenda del día", enlace: datos.enlaceDeLaAgenda },
    cierre: html`La hora sigue agendada. Decide si la cancelas o la mantienes.`,
  })
}

export interface DatosRecordatorio {
  /** El rubro del negocio (`Business.type`): las palabras del correo a quien reservó. Sin rubro, las de siempre. */
  rubro?: string | null
  emailCliente: string
  nombreCliente: string
  nombreNegocio: string
  servicio: string
  fecha: string
  hora: string
  /**
   * El enlace para cancelar o reagendar sin cuenta, sólo para las reservas
   * públicas de antes de la etapa 1, que no lo tenían (#106): se genera al
   * mandar el recordatorio. Lleva el token en claro.
   */
  enlaceDeGestion?: string | null
  /** Hasta cuántas horas antes se puede cambiar con el enlace. */
  plazoHoras?: number
  /**
   * `false` si la cita ya está dentro del plazo (`dentroDelPlazo`): el
   * enlace no la dejaría cancelar ni cambiar, así que no se ofrece el botón,
   * como en la confirmación (#164).
   */
  sePuedeCambiar?: boolean
  /** Dónde queda la hora (`lugarParaElCorreo`). Sin él, el correo no lo dice. Con calle, suma "Cómo llegar". */
  lugar?: LugarEnElCorreo | null
  /**
   * El WhatsApp público del negocio (`Business.whatsapp`): con un número que se
   * pueda leer, el correo suma "Escribir por WhatsApp". Sin él, no.
   */
  whatsapp?: string | null
}

export function enviarRecordatorio(datos: DatosRecordatorio) {
  const palabras = palabrasDelCorreo(datos.rubro)
  const { cita } = palabras
  const alLocal = al(palabras.local)
  const detalle: Array<[string, string]> = [
    [conMayuscula(palabras.servicioDeLaReserva.singular), datos.servicio],
    ["Fecha", fechaLegible(datos.fecha)],
    ["Hora", datos.hora],
  ]
  conLugar(detalle, datos.lugar)
  return enviar({
    tipo: "recordatorio",
    para: datos.emailCliente,
    negocio: datos.nombreNegocio,
    enlaces: enlacesParaElCliente({
      ...datos,
      cancelarOCambiar: puedeCambiarDesdeElCorreo(datos) ? { texto: `Cancelar o cambiar mi ${cita.singular}`, enlace: datos.enlaceDeGestion! } : null,
    }),
    asunto: asunto`Mañana ${datos.hora} en ${datos.nombreNegocio}`,
    titulo: `Tu ${cita.singular} es mañana`,
    intro: html`Hola <strong>${datos.nombreCliente}</strong>, te recordamos que tienes ${un(cita)} mañana en <strong>${datos.nombreNegocio}</strong>.`,
    detalle,
    ...(datos.sePuedeCambiar === false
      ? {
          ...(datos.enlaceDeGestion && { boton: { texto: TEXTO_CONFIRMAR_MI_HORA, enlace: datos.enlaceDeGestion } }),
          cierre: html`¡Te esperamos! Si no puedes asistir, contacta directamente ${alLocal}.`,
        }
      : datos.enlaceDeGestion
      ? {
          boton: { texto: TEXTO_CONFIRMAR_MI_HORA, enlace: datos.enlaceDeGestion },
          cierre:
            datos.plazoHoras && datos.plazoHoras > 0
              ? html`¡Te esperamos! Si no puedes asistir, cancela o cambia tu ${cita.singular} con el enlace hasta ${datos.plazoHoras} ${datos.plazoHoras === 1 ? "hora" : "horas"} antes. Después, contacta directamente ${alLocal}.`
              : html`¡Te esperamos! Si no puedes asistir, cancela o cambia tu ${cita.singular} con el enlace ${hastaLaHoraDe(cita)}.`,
        }
      : { cierre: html`¡Te esperamos! Si no puedes asistir, por favor avísale ${alLocal} con anticipación.` }),
  })
}

export interface DatosRecuperacionContrasena {
  emailUsuario: string
  nombreUsuario: string
  enlaceRestablecer: string
}

export function enviarRecuperacionContrasena(datos: DatosRecuperacionContrasena) {
  return enviar({
    tipo: "recuperacion-contrasena",
    para: datos.emailUsuario,
    asunto: asunto`Restablece tu contraseña — Eli`,
    titulo: "Restablece tu contraseña",
    intro: html`Hola <strong>${datos.nombreUsuario}</strong>, recibimos una solicitud para restablecer tu contraseña.`,
    boton: { texto: "Crear nueva contraseña", enlace: datos.enlaceRestablecer },
    cierre: html`Este enlace expira en 1 hora. Si no solicitaste este cambio, ignora este correo: tu contraseña actual sigue siendo válida.`,
  })
}

export interface DatosVerificacionDeCorreo {
  emailUsuario: string
  nombreUsuario: string
  enlaceConfirmar: string
}

/**
 * "Confirma tu correo", al crear la cuenta con correo y contraseña y al pedir
 * otro enlace desde el panel. Es un correo de la cuenta, no del ciclo de
 * prueba: no lleva enlace de baja ni depende de `correosDesactivados`.
 */
export function enviarVerificacionDeCorreo(datos: DatosVerificacionDeCorreo) {
  return enviar({
    tipo: "verificacion-de-correo",
    para: datos.emailUsuario,
    asunto: asunto`Confirma tu correo — Eli`,
    titulo: "Confirma tu correo",
    intro: html`Hola <strong>${datos.nombreUsuario}</strong>, ¡qué bueno tenerte en Eli! Confirma que este correo es tuyo y te vamos a mandar aquí los avisos de tu prueba gratis.`,
    boton: { texto: "Confirmar mi correo", enlace: datos.enlaceConfirmar },
    cierre: html`Este enlace expira en 48 horas. Tu cuenta ya funciona aunque no lo confirmes. Si no creaste una cuenta en Eli, ignora este correo.`,
  })
}

export interface DatosInvitacionTrabajador {
  emailTrabajador: string
  nombreTrabajador: string
  nombreNegocio: string
  rol: string
  /** El rubro del negocio: en una clínica dental el rol dice "Odontólogo" y la tabla "Clínica". */
  rubro?: string | null
  enlaceAceptar: string
}

export function enviarInvitacionTrabajador(datos: DatosInvitacionTrabajador) {
  const rol = nombreDelRol(datos.rol, datos.rubro)
  const palabras = palabrasDelCorreo(datos.rubro)

  return enviar({
    tipo: "invitacion-trabajador",
    para: datos.emailTrabajador,
    asunto: asunto`Te invitaron a unirte a ${datos.nombreNegocio} en Eli`,
    titulo: "Tienes una invitación",
    intro: html`Hola <strong>${datos.nombreTrabajador}</strong>, te invitaron a formar parte de <strong>${datos.nombreNegocio}</strong> como <strong>${rol}</strong>.`,
    detalle: [
      [conMayuscula(palabras.negocio.singular), datos.nombreNegocio],
      ["Tu rol", rol],
    ],
    destacado: true,
    boton: { texto: "Aceptar invitación", enlace: datos.enlaceAceptar },
    cierre: html`Este enlace expira en 7 días. Si no esperabas esta invitación, ignora este correo.`,
  })
}

// ─── Ciclo de prueba ─────────────────────────────────────────────────────────

export interface DatosCorreoDePrueba {
  /**
   * El rubro del negocio (`Business.type`): la bienvenida y el consejo hablan
   * con las palabras del panel ("pacientes", "prestaciones"). Sin rubro, las
   * de siempre.
   */
  rubro?: string | null
  emailDueno: string
  nombreDueno: string
  nombreNegocio: string
  /** `${NEXTAUTH_URL}/dashboard`. */
  enlacePanel: string
  /** `${NEXTAUTH_URL}/reservar/${slug}`: la página pública de reservas. */
  enlaceReservas: string
  /** La página de baja con el token del dueño (`lib/baja-de-correos.ts`). */
  enlaceDeBaja: string
  /** Último día de la prueba, "AAAA-MM-DD" en la zona del negocio. */
  ultimoDia: string
  /** Días calendario que faltan para `ultimoDia` (0 = hoy). */
  diasRestantes: number
  /**
   * El cobro está encendido (`COBRO_ACTIVO_DESDE`): los avisos de fin dicen
   * "activa tu plan para seguir" en vez de "todavía no se cobra". Sin este
   * dato (o falso), los textos son los de siempre.
   */
  cobroActivo?: boolean
  /**
   * Con el cobro encendido, si al terminar la prueba el negocio sigue con
   * acceso por la gracia inicial (existía antes de encender el cobro): su
   * último día, "AAAA-MM-DD" en la zona del negocio. Los avisos de fin dicen
   * entonces hasta cuándo sigue todo, en vez de "queda en sólo lectura".
   */
  graciaHasta?: string
  /** El negocio canjeó un código promocional: su "prueba" es un plan Equipo gratis y los textos lo dicen. */
  conCodigo?: boolean
  /** `${NEXTAUTH_URL}/dashboard/plan`: «Activar mi plan». Sin él, el botón lleva al panel. */
  enlacePlan?: string
}

/**
 * "sábado 24 de octubre" de una fecha calendario. Se lee en UTC a propósito:
 * la fecha ya viene calculada en la zona del negocio, y leerla en la zona
 * del servidor podría correrla un día.
 */
function diaLegible(fecha: string): string {
  const [año, mes, dia] = fecha.split("-").map(Number)
  return new Date(Date.UTC(año, mes - 1, dia)).toLocaleDateString("es-CL", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  })
}

/** Los dos planes, de `lib/precios.ts`. Sólo dice cuánto costaría: todavía no se cobra. */
function detalleDePlanes(): Array<[string, string]> {
  return [
    ["Independiente", `${formatearPesos(PRECIO_INDEPENDIENTE)} al mes, si atiendes solo`],
    [
      "Equipo",
      `${formatearPesos(PRECIO_EQUIPO)} al mes con ${PERSONAS_INCLUIDAS_EQUIPO} personas que atienden, y ${formatearPesos(PRECIO_PERSONA_ADICIONAL)} por cada persona adicional`,
    ],
  ]
}

/** Lo honesto mientras no exista el cobro: no hay nada que pagar todavía. */
const SIN_COBRO_TODAVIA = html`Todavía no se cobra nada y no tienes que hacer nada por ahora. Muy pronto vas a poder activar tu plan desde el panel. Los precios no incluyen IVA (se les suma el 19 %).`

/** Con el cobro encendido: qué pasa si no se activa el plan, dicho sin asustar (los datos nunca se borran). */
const ACTIVA_TU_PLAN = html`Activa tu plan para seguir agendando. Si no lo haces, tu negocio queda en modo sólo lectura: puedes mirar todo, pero no agendar ni cobrar, y tus datos están a salvo. Los precios no incluyen IVA (se les suma el 19 %).`

/** Con el cobro encendido pero la gracia inicial por delante: al terminar la prueba no queda en sólo lectura todavía. */
const conGraciaHasta = (dia: string) =>
  html`Tu negocio sigue con todas sus funciones hasta el ${diaLegible(dia)}. Activa tu plan antes de esa fecha para seguir agendando; si no, queda en modo sólo lectura: puedes mirar todo, pero no agendar ni cobrar, y tus datos están a salvo. Los precios no incluyen IVA (se les suma el 19 %).`

/**
 * El cierre de los avisos de fin de prueba: "activa tu plan" con el cobro
 * encendido, hasta cuándo sigue todo si le queda gracia inicial, y "todavía
 * no se cobra" sin cobro.
 */
const cierreDeLaPrueba = (datos: DatosCorreoDePrueba) =>
  datos.cobroActivo ? (datos.graciaHasta ? conGraciaHasta(datos.graciaHasta) : ACTIVA_TU_PLAN) : SIN_COBRO_TODAVIA

/** El botón de los avisos de fin de prueba: lleva a activar el plan con el cobro encendido. */
const botonDeLaPrueba = (datos: DatosCorreoDePrueba) =>
  datos.cobroActivo
    ? { texto: "Activar mi plan", enlace: datos.enlacePlan ?? datos.enlacePanel }
    : { texto: "Ir a mi panel", enlace: datos.enlacePanel }

function correoDePrueba(tipo: TipoCorreoDePrueba, datos: DatosCorreoDePrueba): Correo {
  const base = { tipo, para: datos.emailDueno, enlaceDeBaja: datos.enlaceDeBaja }
  const palabras = palabrasDelCorreo(datos.rubro)
  const clientes = palabras.cliente.plural

  switch (tipo) {
    case "bienvenida":
      return {
        ...base,
        asunto: asunto`Te damos la bienvenida a Eli`,
        titulo: `Tu ${palabras.negocio.singular} ya está en Eli`,
        // Quien ya canjeó un código no tiene "7 días de prueba": tiene su plan Equipo gratis hasta el fin del código.
        intro: datos.conCodigo
          ? html`Hola <strong>${datos.nombreDueno}</strong>, <strong>${datos.nombreNegocio}</strong> ya tiene su espacio en Eli, con tu plan Equipo gratis hasta el ${diaLegible(datos.ultimoDia)}. Para empezar a recibir reservas, te faltan tres pasos:`
          : html`Hola <strong>${datos.nombreDueno}</strong>, <strong>${datos.nombreNegocio}</strong> ya tiene su espacio en Eli. Tienes ${DIAS_DE_PRUEBA} días de prueba gratis, sin tarjeta. Para empezar a recibir reservas, te faltan tres pasos:`,
        pasos: [
          { titulo: "Define tu horario", texto: `Los días y las horas en que atiendes. Tus ${clientes} solo ven horas libres dentro de ese horario.` },
          { titulo: `Agrega tus ${palabras.servicio.plural}`, texto: "Qué ofreces, cuánto dura y cuánto cuesta." },
          {
            titulo: "Comparte tu enlace de reservas",
            texto: `Tus ${clientes} eligen ${el(palabras.servicioDeLaReserva)} y la hora, y ${laReservaEnLaAgenda(palabras.citaDelPanel)} aparece en tu agenda.`,
          },
        ],
        boton: { texto: "Ir a mi panel", enlace: datos.enlacePanel },
      }

    case "consejo":
      return {
        ...base,
        asunto: asunto`Un consejo para recibir tus primeras reservas`,
        titulo: "Pon tu enlace donde ya te buscan",
        intro: html`Hola <strong>${datos.nombreDueno}</strong>, la forma más rápida de llenar tu agenda es que tus ${clientes} reserven solos. Pega tu enlace de reservas en la biografía de Instagram y compártelo por WhatsApp: en tu estado, o como respuesta cuando alguien te pregunte por ${un(palabras.hora)}.`,
        detalle: [["Tu enlace", datos.enlaceReservas]],
        boton: { texto: "Ver mi página de reservas", enlace: datos.enlaceReservas },
        cierre: html`Cada reserva que llegue por ahí aparece en tu agenda, sin que tengas que anotarla.`,
      }

    case "quedan-3-dias":
      return {
        ...base,
        asunto: datos.conCodigo
          ? datos.diasRestantes === 1
            ? asunto`Mañana termina tu plan gratis en Eli`
            : asunto`Te quedan ${datos.diasRestantes} días de plan gratis en Eli`
          : datos.diasRestantes === 1
            ? asunto`Mañana termina tu prueba de Eli`
            : asunto`Te quedan ${datos.diasRestantes} días de prueba en Eli`,
        titulo: datos.conCodigo ? "Tu plan gratis termina pronto" : "Tu prueba gratis termina pronto",
        intro: datos.conCodigo
          ? html`Hola <strong>${datos.nombreDueno}</strong>, el plan Equipo gratis de <strong>${datos.nombreNegocio}</strong> termina el ${diaLegible(datos.ultimoDia)}. Hasta ese día puedes seguir usando todas las funciones. Estos son los planes:`
          : html`Hola <strong>${datos.nombreDueno}</strong>, la prueba gratis de <strong>${datos.nombreNegocio}</strong> termina el ${diaLegible(datos.ultimoDia)}. Hasta ese día puedes seguir usando todas las funciones. Estos son los planes:`,
        detalle: detalleDePlanes(),
        boton: botonDeLaPrueba(datos),
        cierre: cierreDeLaPrueba(datos),
      }

    case "termina-hoy":
      return {
        ...base,
        asunto: datos.conCodigo ? asunto`Hoy termina tu plan gratis en Eli` : asunto`Hoy termina tu prueba de Eli`,
        titulo: datos.conCodigo ? "Hoy termina tu plan gratis" : "Hoy termina tu prueba gratis",
        intro: datos.conCodigo
          ? html`Hola <strong>${datos.nombreDueno}</strong>, hoy es el último día del plan Equipo gratis de <strong>${datos.nombreNegocio}</strong>. Gracias por usar Eli. Estos son los planes:`
          : html`Hola <strong>${datos.nombreDueno}</strong>, hoy es el último día de la prueba gratis de <strong>${datos.nombreNegocio}</strong>. Gracias por probar Eli. Estos son los planes:`,
        detalle: detalleDePlanes(),
        boton: botonDeLaPrueba(datos),
        cierre: cierreDeLaPrueba(datos),
      }

    // Sólo para quien llegó con un código, y sólo con el cobro encendido: un plan gratis largo termina de verdad, y se avisa con tiempo.
    case "plan-gratis-7-dias":
      return {
        ...base,
        // Los días de verdad: el aviso sale entre 4 y 7 días antes (un reintento o un correo confirmado tarde lo corren).
        asunto: asunto`Tu plan gratis termina en ${datos.diasRestantes} días`,
        titulo: `Tu plan gratis termina en ${datos.diasRestantes} días`,
        intro: html`Hola <strong>${datos.nombreDueno}</strong>, el plan Equipo gratis de <strong>${datos.nombreNegocio}</strong> termina el ${diaLegible(datos.ultimoDia)}. Hasta ese día usas Eli completo. Para seguir después, puedes activar tu plan de pago. Estos son los planes:`,
        detalle: detalleDePlanes(),
        boton: botonDeLaPrueba(datos),
        cierre: datos.graciaHasta ? conGraciaHasta(datos.graciaHasta) : ACTIVA_TU_PLAN,
      }
  }
}

/**
 * Manda uno de los correos del ciclo de prueba al dueño. No decide si toca ni
 * lleva la cuenta de lo enviado: eso es de `lib/enviar-correo-de-prueba.ts`.
 */
export function enviarCorreoDePrueba(tipo: TipoCorreoDePrueba, datos: DatosCorreoDePrueba) {
  return enviar(correoDePrueba(tipo, datos))
}

// ─── Soporte ─────────────────────────────────────────────────────────────────

/**
 * El aviso a la casilla de soporte (`SOPORTE_EMAIL`) con todos los datos de la
 * solicitud. Responderlo le contesta directo a quien la mandó.
 */
export function enviarSolicitudASoporte(datos: DatosAvisoASoporte) {
  return enviar({
    tipo: "aviso-a-soporte",
    para: datos.para,
    responderA: datos.responderA,
    asunto: asunto`[Soporte ${datos.numero}] ${datos.tipo} · ${datos.area} — ${datos.asunto}`,
    titulo: "Nueva solicitud de soporte",
    intro: html`Llegó la solicitud <strong>${datos.numero}</strong>. Responde este correo para contestarle directo a quien la envió.`,
    detalle: datos.detalle,
    destacado: true,
  })
}

/**
 * El acuse a quien mandó la solicitud. Sin plazos de respuesta, y sin el texto
 * que escribió la persona (ver `correosDeSolicitud` en `lib/soporte.ts`).
 */
export function enviarAcuseDeSoporte(datos: DatosAcuseDeSoporte) {
  return enviar({
    tipo: "acuse-de-soporte",
    para: datos.para,
    ...(datos.responderA ? { responderA: datos.responderA } : {}),
    asunto: asunto`Recibimos tu solicitud ${datos.numero}`,
    titulo: "Recibimos tu solicitud",
    intro: html`Hola, tu solicitud quedó registrada con el número <strong>${datos.numero}</strong>. Guárdalo por si necesitas mencionarla.`,
    detalle: datos.detalle,
    cierre: html`Te vamos a responder por correo a esta misma dirección. Si no enviaste esta solicitud, puedes ignorar este correo.`,
  })
}

// ─── Mensajes a clientes (etapa 3) ───────────────────────────────────────────
//
// Cuándo se manda cada uno, el candado contra duplicados y el registro son de
// `lib/envios-a-clientes.ts` y de cada trabajo (`lib/lista-de-espera.ts`,
// `lib/te-toca.ts`, `lib/resenas.ts`); acá sólo se arma el correo. Los
// promocionales ("te toca" y reseña) exigen los dos enlaces de baja
// (`enlacesDeBajaDeCliente`): sin ellos no compila.

export interface DatosAvisoListaDeEspera {
  /** El rubro del negocio (`Business.type`): las palabras del correo a quien reservó. Sin rubro, las de siempre. */
  rubro?: string | null
  emailCliente: string
  nombreCliente: string
  nombreNegocio: string
  servicio: string
  /** Con quién, si se inscribió para un profesional; null es "cualquiera". */
  profesional?: string | null
  /** El día de la inscripción, "AAAA-MM-DD" en la zona del negocio. */
  fecha: string
  /** La página de reservas ya llenada con servicio, profesional y fecha. */
  enlaceReservar: string
  /** La página "Salir de la lista" con el token de la inscripción. */
  enlaceSalir: string
  /** El POST de un clic que la saca de la lista (RFC 8058). */
  enlaceSalirEnUnClic: string
  /**
   * El WhatsApp público del negocio (`Business.whatsapp`): con un número que se
   * pueda leer, el correo suma "Escribir por WhatsApp". Sin él, no.
   */
  whatsapp?: string | null
}

/**
 * "Se liberó una hora" (#74). Es de servicio: lo pidió la persona al
 * inscribirse. Se avisa a todos los que esperaban ese día y la hora es de
 * quien reserve primero, así que el correo lo dice.
 */
export function enviarAvisoListaDeEspera(datos: DatosAvisoListaDeEspera) {
  const palabras = palabrasDelCorreo(datos.rubro)
  const { hora } = palabras
  const seLibero = `se liberó ${un(hora)}`
  const detalle: Array<[string, string]> = [[conMayuscula(palabras.servicioDeLaReserva.singular), datos.servicio]]
  if (datos.profesional) detalle.push(["Con", datos.profesional])
  detalle.push(["Día", fechaLegible(datos.fecha)])
  return enviar({
    tipo: "aviso-lista-de-espera",
    para: datos.emailCliente,
    negocio: datos.nombreNegocio,
    enlaces: enlacesParaElCliente(datos),
    asunto: asunto`${conMayuscula(seLibero)} — ${datos.nombreNegocio}`,
    titulo: conMayuscula(seLibero),
    intro: html`Hola <strong>${datos.nombreCliente}</strong>, ${seLibero} en <strong>${datos.nombreNegocio}</strong> el día que estabas esperando.`,
    detalle,
    destacado: true,
    boton: { texto: `Reservar ${el(hora)}`, enlace: datos.enlaceReservar },
    cierre: html`Les avisamos a todas las personas que esperaban este día: ${el(hora)} es de quien reserve primero. Si ya no ${PRONOMBRE[hora.genero]} necesitas, puedes salir de la lista.`,
    enlaceDeBaja: datos.enlaceSalir,
    textoDeBaja: "Salir de la lista de espera",
    bajaEnUnClic: datos.enlaceSalirEnUnClic,
  })
}

export interface DatosTeToca {
  /** El rubro del negocio (`Business.type`): las palabras del correo a quien reservó. Sin rubro, las de siempre. */
  rubro?: string | null
  emailCliente: string
  nombreCliente: string
  nombreNegocio: string
  /** El último servicio que se hizo, si se sabe. */
  servicio?: string | null
  /** La página de reservas del negocio (con el servicio elegido, si se sabe). */
  enlaceReservar: string
  /** `enlacesDeBajaDeCliente(customerId)` (`lib/baja-de-clientes.ts`). */
  enlaceDeBaja: string
  enlaceDeBajaEnUnClic: string
  /**
   * El WhatsApp público del negocio (`Business.whatsapp`): con un número que se
   * pueda leer, el correo suma "Escribir por WhatsApp". Sin él, no.
   */
  whatsapp?: string | null
}

/** "Te toca" (#75). Promocional: sólo con consentimiento vigente. */
export function enviarTeToca(datos: DatosTeToca) {
  const palabras = palabrasDelCorreo(datos.rubro)
  const { hora } = palabras
  const proxima = `${concordar("próximo", hora)} ${hora.singular}`
  // "Te toca volver" es una frase y no cabe tras "Ya": un rubro que la
  // cambia por un sustantivo ("Control") la usa como "Ya te toca tu control".
  const toca =
    palabras.seguimiento === PALABRAS_NEUTRAS.etiquetas.seguimiento
      ? "Ya te toca volver"
      : `Ya te toca tu ${palabras.seguimiento.toLocaleLowerCase("es-CL")}`
  return enviar({
    tipo: "te-toca",
    para: datos.emailCliente,
    negocio: datos.nombreNegocio,
    enlaces: enlacesParaElCliente(datos),
    asunto: asunto`¿Agendamos tu ${proxima}? — ${datos.nombreNegocio}`,
    titulo: toca,
    intro: datos.servicio
      ? html`Hola <strong>${datos.nombreCliente}</strong>, ya pasó un tiempo desde tu último <strong>${datos.servicio}</strong> en <strong>${datos.nombreNegocio}</strong>. Cuando quieras, reserva tu ${proxima}.`
      : html`Hola <strong>${datos.nombreCliente}</strong>, ya pasó un tiempo desde tu última visita a <strong>${datos.nombreNegocio}</strong>. Cuando quieras, reserva tu ${proxima}.`,
    boton: { texto: `Reservar mi ${hora.singular}`, enlace: datos.enlaceReservar },
    cierre: html`Te escribimos porque aceptaste recibir avisos y novedades de ${datos.nombreNegocio}. Puedes dejar de recibirlos cuando quieras.`,
    enlaceDeBaja: datos.enlaceDeBaja,
    bajaEnUnClic: datos.enlaceDeBajaEnUnClic,
  })
}

export interface DatosPedirResena {
  /** El rubro del negocio (`Business.type`): las palabras del correo a quien reservó. Sin rubro, las de siempre. */
  rubro?: string | null
  emailCliente: string
  nombreCliente: string
  nombreNegocio: string
  /** `Business.enlaceResenas`, ya validado (https y un dominio de Google). */
  enlaceResenas: string
  /** `enlacesDeBajaDeCliente(customerId)` (`lib/baja-de-clientes.ts`). */
  enlaceDeBaja: string
  enlaceDeBajaEnUnClic: string
  /**
   * El WhatsApp público del negocio (`Business.whatsapp`): con un número que se
   * pueda leer, el correo suma "Escribir por WhatsApp". Sin él, no.
   */
  whatsapp?: string | null
}

/**
 * Pedir una reseña en Google (#77), el día siguiente a la visita. A todos por
 * igual, sin filtrar por satisfacción. Promocional: sólo con consentimiento
 * vigente (decisión del dueño).
 */
export function enviarPedirResena(datos: DatosPedirResena) {
  const { local } = palabrasDelCorreo(datos.rubro)
  return enviar({
    tipo: "pedir-resena",
    para: datos.emailCliente,
    negocio: datos.nombreNegocio,
    enlaces: enlacesParaElCliente(datos),
    asunto: asunto`¿Cómo te fue en ${datos.nombreNegocio}?`,
    titulo: "Gracias por tu visita",
    intro: html`Hola <strong>${datos.nombreCliente}</strong>, gracias por venir a <strong>${datos.nombreNegocio}</strong>. Si tienes un minuto, contar cómo te fue en Google ayuda a que más personas ${PRONOMBRE[local.genero]} conozcan.`,
    boton: { texto: "Dejar mi reseña", enlace: datos.enlaceResenas },
    cierre: html`Te escribimos porque aceptaste recibir avisos y novedades de ${datos.nombreNegocio}. Puedes dejar de recibirlos cuando quieras.`,
    enlaceDeBaja: datos.enlaceDeBaja,
    bajaEnUnClic: datos.enlaceDeBajaEnUnClic,
  })
}

export interface DatosAvisoFilaVirtual {
  /** El rubro del negocio (`Business.type`): "Acércate al salón", "a la clínica". Sin rubro, "al local". */
  rubro?: string | null
  emailCliente: string
  /** El nombre con que se anotó en la fila. */
  nombreCliente: string
  nombreNegocio: string
  /** Su número de turno del día. */
  numero: number
  /** El WhatsApp público del negocio (`Business.whatsapp`): con número, suma "Escribir por WhatsApp". */
  whatsapp?: string | null
}

/**
 * "Ya casi es tu turno" (#85): a quien se anotó en la fila virtual con su
 * correo, cuando queda 1 persona adelante (o ninguna). De servicio: lo pidió
 * al anotarse, y se manda una sola vez por turno. Sin enlace al turno: la
 * base guarda sólo el hash del token del celular, así que el correo no puede
 * reconstruirlo; el enlace le llegó en el correo de cuando se anotó
 * (`enviarTurnoEnLaFila`), y la persona suele tener la página abierta.
 */
export function enviarAvisoFilaVirtual(datos: DatosAvisoFilaVirtual) {
  return enviar({
    tipo: "aviso-fila-virtual",
    para: datos.emailCliente,
    negocio: datos.nombreNegocio,
    enlaces: enlacesParaElCliente(datos),
    asunto: asunto`Ya casi es tu turno — ${datos.nombreNegocio}`,
    titulo: "Ya casi es tu turno",
    intro: html`Hola <strong>${datos.nombreCliente}</strong>, en <strong>${datos.nombreNegocio}</strong> ya casi es tu turno: queda a lo más una persona antes que tú.`,
    detalle: [["Tu número", String(datos.numero)]],
    destacado: true,
    cierre: html`Acércate ${al(palabrasDelCorreo(datos.rubro).local)} para no perderlo. Si ya no puedes ir, sal de la fila desde la página de tu turno: el enlace está en el correo que te llegó al anotarte.`,
  })
}

export interface DatosTurnoEnLaFila extends DatosAvisoFilaVirtual {
  /**
   * La página de su turno (`/fila/<slug>/<token>`, con la URL completa). Lleva
   * el token en claro: viaja sólo en este correo y en la respuesta a quien se
   * anotó. La base guarda su hash.
   */
  enlaceTurno: string
}

/**
 * "Tu lugar en la fila" (#85): apenas alguien se anota en la fila virtual con
 * su correo, su número y el enlace a su turno, para volver a verlo si cierra
 * la página. De servicio: lo pidió al dejar su correo. Uno por anotarse: lo
 * acotan los mismos límites de la fila (`filaVirtual` por IP y
 * `filaVirtualPorNegocio`).
 */
export function enviarTurnoEnLaFila(datos: DatosTurnoEnLaFila) {
  return enviar({
    tipo: "turno-en-la-fila",
    para: datos.emailCliente,
    negocio: datos.nombreNegocio,
    enlaces: enlacesParaElCliente(datos),
    asunto: asunto`Tu lugar en la fila de ${datos.nombreNegocio}`,
    titulo: "Ya estás en la fila",
    intro: html`Hola <strong>${datos.nombreCliente}</strong>, quedaste en la fila de <strong>${datos.nombreNegocio}</strong>. Te escribimos de nuevo cuando ya casi sea tu turno.`,
    detalle: [["Tu número", String(datos.numero)]],
    destacado: true,
    boton: { texto: "Ver mi turno", enlace: datos.enlaceTurno },
    cierre: html`Con el botón ves cuántas personas hay antes que tú, o sales de la fila si ya no puedes ir.`,
  })
}

export interface DatosSaldoDePaquete {
  emailCliente: string
  nombreCliente: string
  nombreNegocio: string
  servicio: string
  sesiones: number
  /** 1 o 0: se avisa cuando queda la última y cuando se usó. */
  restantes: number
  /** La página de reservas del negocio (URL completa), para agendar la que sigue. */
  enlaceReservar: string | null
}

/**
 * "Te queda 1 sesión" / "Usaste la última sesión" de un paquete, después de
 * cobrar la atención donde se usó. De servicio: es el saldo de algo que la
 * clienta compró, no una promoción, así que no pide consentimiento ni lleva
 * baja. A lo más dos por paquete (la penúltima y la última sesión).
 */
export function enviarSaldoDePaquete(datos: DatosSaldoDePaquete) {
  const queda = datos.restantes > 0
  return enviar({
    tipo: "saldo-de-paquete",
    para: datos.emailCliente,
    negocio: datos.nombreNegocio,
    asunto: queda ? asunto`Te queda 1 sesión de tu paquete — ${datos.nombreNegocio}` : asunto`Usaste la última sesión de tu paquete — ${datos.nombreNegocio}`,
    titulo: queda ? "Te queda 1 sesión" : "Terminaste tu paquete",
    intro: queda
      ? html`Hola <strong>${datos.nombreCliente}</strong>, a tu paquete de <strong>${datos.servicio}</strong> en <strong>${datos.nombreNegocio}</strong> le queda una sesión.`
      : html`Hola <strong>${datos.nombreCliente}</strong>, ya usaste todas las sesiones de tu paquete de <strong>${datos.servicio}</strong> en <strong>${datos.nombreNegocio}</strong>.`,
    detalle: [
      ["Paquete", `${datos.sesiones} sesiones de ${datos.servicio}`],
      ["Te quedan", String(datos.restantes)],
    ],
    ...(datos.enlaceReservar ? { boton: { texto: queda ? "Reservar mi sesión" : "Reservar una hora", enlace: datos.enlaceReservar } } : {}),
    cierre: queda
      ? html`Si quieres seguir, pregunta por un paquete nuevo en tu próxima visita.`
      : html`Si quieres seguir, pregunta por un paquete nuevo cuando vuelvas.`,
  })
}

// ─── Cobro de la suscripción (Mercado Pago) ──────────────────────────────────
// Correos de servicio a la dueña. Son de la cuenta, no del ciclo de prueba: sin
// enlace de baja. Nunca llevan datos de la tarjeta (Eli no los tiene).

export interface DatosCorreoDeCobro {
  emailUsuario: string
  nombreUsuario: string
  /** "Independiente" o "Equipo". */
  nombreDelPlan: string
  /** Hasta cuándo está pagado (se renueva ese día, o sigue el acceso si es la baja). */
  hasta: Date | null
  enlaceDelPlan: string
}

function fechaDelCobro(fecha: Date | null): string | null {
  return fecha
    ? fecha.toLocaleDateString("es-CL", { timeZone: "America/Santiago", weekday: "long", day: "numeric", month: "long", year: "numeric" })
    : null
}

/** "Tu plan está activo": el primer pago, o cada renovación. */
export function enviarPlanActivo(datos: DatosCorreoDeCobro) {
  const hasta = fechaDelCobro(datos.hasta)
  return enviar({
    tipo: "plan-activo",
    para: datos.emailUsuario,
    asunto: asunto`Tu plan ${datos.nombreDelPlan} está activo — Eli`,
    titulo: "Pago confirmado",
    intro: html`Hola <strong>${datos.nombreUsuario}</strong>, recibimos tu pago. Tu plan <strong>${datos.nombreDelPlan}</strong> está activo${hasta ? html` y se renueva el ${hasta}` : html``}.`,
    boton: { texto: "Ver mi plan", enlace: datos.enlaceDelPlan },
    cierre: html`Cobramos cada mes a la tarjeta que ingresaste en Mercado Pago; Eli nunca la guarda. Puedes darte de baja cuando quieras desde tu plan.`,
  })
}

/** "No pudimos cobrar tu tarjeta": tiene 7 días antes de que el negocio quede en sólo lectura. */
export function enviarPagoFallido(datos: DatosCorreoDeCobro) {
  return enviar({
    tipo: "pago-fallido",
    para: datos.emailUsuario,
    asunto: asunto`No pudimos cobrar tu tarjeta — Eli`,
    titulo: "No pudimos cobrar tu tarjeta",
    intro: html`Hola <strong>${datos.nombreUsuario}</strong>, no pudimos cobrar tu plan <strong>${datos.nombreDelPlan}</strong> a tu tarjeta. Tienes 7 días para resolverlo sin perder nada.`,
    boton: { texto: "Resolver mi pago", enlace: datos.enlaceDelPlan },
    // Lo mismo que dice la pantalla del plan: Mercado Pago reintenta solo con la misma tarjeta, o se paga con otra
    // desde Eli (se cobra hoy y la suscripción anterior se cancela, para que no se cobre dos veces).
    cierre: html`Mercado Pago vuelve a intentar el cobro solo: revisa que tu tarjeta tenga saldo y siga vigente. Si prefieres pagar con otra tarjeta, hazlo desde tu plan en Eli: se cobra ese día y la suscripción anterior se cancela, para que no se cobre dos veces. Pasado el plazo, tu negocio queda en sólo lectura: no se borra nada y se reactiva apenas se pague.`,
  })
}

/** "Diste de baja tu plan": sigue hasta el fin del período ya pagado. */
export function enviarPlanDadoDeBaja(datos: DatosCorreoDeCobro) {
  const hasta = fechaDelCobro(datos.hasta)
  return enviar({
    tipo: "plan-dado-de-baja",
    para: datos.emailUsuario,
    asunto: asunto`Diste de baja tu plan — Eli`,
    titulo: "Diste de baja tu plan",
    intro: html`Hola <strong>${datos.nombreUsuario}</strong>, diste de baja tu plan <strong>${datos.nombreDelPlan}</strong>. ${hasta ? html`Sigue activo hasta el ${hasta}` : html`Sigue activo hasta el fin del período ya pagado`}, y no te volveremos a cobrar.`,
    boton: { texto: "Volver a activar mi plan", enlace: datos.enlaceDelPlan },
    cierre: html`Después de esa fecha tu negocio queda en sólo lectura: tus datos se conservan y puedes reactivar el plan cuando quieras.`,
  })
}
