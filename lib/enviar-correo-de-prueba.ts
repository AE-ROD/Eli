import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { enviarCorreoDePrueba, type TipoCorreoDePrueba } from "@/lib/email"
import { tokenDeBaja } from "@/lib/baja-de-correos"
import { claveDelCorreo, cobroEnLosCorreos, type CorreoQueToca } from "@/lib/correos-de-prueba"
import { diasEntre, fechaYMinutosEn, zonaDelNegocio } from "@/lib/zona-horaria"
import { registrarError } from "@/lib/registro-de-errores"
import { cobroActivoDesde } from "@/lib/acceso"
import { urlBase } from "@/lib/url-base"

/**
 * (servidor) Manda un correo del ciclo de prueba y lleva la cuenta en
 * `CorreoDeCuenta`, cuyo único `(businessId, tipo)` es el candado (en `tipo`
 * va la clave de `claveDelCorreo`: el tipo, o el tipo con el día para los
 * avisos de fin de un código):
 *
 * 1. Se inserta la fila ANTES de enviar. Si ya existía (P2002), otro proceso
 *    lo mandó o lo está mandando: no se repite.
 * 2. Se envía. Fallo es: que lance, que Resend responda `{ error }`, o el
 *    `null` de cuando no hay `RESEND_API_KEY`.
 * 3. Si falló, se borra la fila: el cron lo reintenta al día siguiente
 *    mientras su ventana siga abierta (`lib/correos-de-prueba.ts`).
 *
 * Sólo a dueñas con el correo confirmado (`User.emailVerificadoEn`,
 * `lib/verificacion-de-correo-servidor.ts`): sin confirmar, la casilla puede
 * ser de un tercero. Lo filtran el cron en su consulta y `recibeCorreos`, y
 * `mandarCorreoDePrueba` lo vuelve a mirar antes de tocar nada.
 *
 * Nada de esto lanza, y a los logs no va ningún dato personal.
 */

/** Lo que hace falta leer de un negocio para decidir y armar su correo. */
export const SELECCION_PARA_CORREO = {
  id: true,
  name: true,
  slug: true,
  timezone: true,
  // El rubro: la bienvenida y el consejo hablan con las palabras del rubro (`lib/vocabulario.ts`).
  type: true,
  createdAt: true,
  pruebaTerminaEl: true,
  recibeCorreosDePrueba: true,
  user: { select: { id: true, name: true, email: true, correosDesactivados: true, emailVerificadoEn: true } },
  correosDeCuenta: { select: { tipo: true, enviadoAt: true } },
  // Para decir "plan gratis" y no "prueba" a quien llegó con un código.
  codigosCanjeados: { select: { id: true }, take: 1 },
  // Quien ya paga no recibe avisos de fin de prueba (`cobroEnLosCorreos`).
  suscripcion: { select: { estado: true, periodoHasta: true } },
} satisfies Prisma.BusinessSelect

export type NegocioParaCorreo = Prisma.BusinessGetPayload<{ select: typeof SELECCION_PARA_CORREO }>

export type ResultadoDeCorreo = "enviado" | "ya-enviado" | "fallido" | "sin-verificar"

/**
 * Si al negocio y a su dueño les llegan los correos del ciclo de prueba: no se
 * dieron de baja, y el dueño confirmó que el correo es suyo.
 */
export function recibeCorreos(negocio: NegocioParaCorreo): boolean {
  return negocio.recibeCorreosDePrueba && !negocio.user.correosDesactivados && !!negocio.user.emailVerificadoEn
}

export async function mandarCorreoDePrueba(
  negocio: NegocioParaCorreo,
  correo: CorreoQueToca,
): Promise<ResultadoDeCorreo> {
  const { tipo } = correo

  // Antes del candado: a un correo sin confirmar no se le manda ni se le
  // registra nada, así el correo sigue pendiente para cuando confirme.
  if (!negocio.user.emailVerificadoEn) return "sin-verificar"

  const conCodigo = (negocio.codigosCanjeados?.length ?? 0) > 0
  const clave = claveDelCorreo(tipo, correo.ultimoDia, conCodigo)

  try {
    await prisma.correoDeCuenta.create({ data: { businessId: negocio.id, tipo: clave }, select: { id: true } })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return "ya-enviado"
    registrarError(`guardando el correo de prueba "${tipo}"`, error)
    return "fallido"
  }

  let enviado = false
  try {
    const base = urlBase()
    // El cobro de ESTE negocio: con la gracia inicial por delante, el fin de la prueba no lo deja en sólo lectura.
    const cobro = cobroEnLosCorreos({ ...negocio, conCodigo }, new Date(), cobroActivoDesde())
    const resultado = await enviarCorreoDePrueba(tipo, {
      rubro: negocio.type,
      emailDueno: negocio.user.email,
      nombreDueno: negocio.user.name,
      nombreNegocio: negocio.name,
      enlacePanel: `${base}/dashboard`,
      enlaceReservas: `${base}/reservar/${negocio.slug}`,
      enlaceDeBaja: `${base}/baja-de-correos/${tokenDeBaja(negocio.user.id)}`,
      ultimoDia: correo.ultimoDia,
      diasRestantes: correo.diasRestantes,
      // Con el cobro apagado estos no cambian nada del texto de siempre (salvo "plan gratis" para quien canjeó un código).
      cobroActivo: cobro.cobroActivo,
      graciaHasta: cobro.graciaHasta ? fechaYMinutosEn(cobro.graciaHasta, zonaDelNegocio(negocio.timezone)).fecha : undefined,
      conCodigo,
      enlacePlan: `${base}/dashboard/plan`,
    })
    if (resultado?.error) {
      // Sólo el código de Resend: su mensaje puede repetir el destinatario.
      console.error(`Error enviando el correo de prueba "${tipo}":`, { name: resultado.error.name })
    }
    enviado = resultado !== null && !resultado.error
  } catch (error) {
    registrarError(`enviando el correo de prueba "${tipo}"`, error)
  }

  if (enviado) return "enviado"

  try {
    await prisma.correoDeCuenta.deleteMany({ where: { businessId: negocio.id, tipo: clave } })
  } catch (error) {
    registrarError(`liberando el correo de prueba "${tipo}"`, error)
  }
  return "fallido"
}

/** El último día de la prueba y cuántos faltan, en la zona del negocio. */
function finDeLaPruebaEnSuZona(negocio: NegocioParaCorreo, ahora: Date) {
  const zona = zonaDelNegocio(negocio.timezone)
  const ultimoDia = fechaYMinutosEn(negocio.pruebaTerminaEl, zona).fecha
  return { ultimoDia, diasRestantes: diasEntre(fechaYMinutosEn(ahora, zona).fecha, ultimoDia) }
}

/**
 * La bienvenida de un negocio recién creado (registro y completar perfil).
 * Pensada para correr después de responder (`after`): nunca lanza, y si
 * falla el cron la reintenta desde el día siguiente.
 */
export async function enviarBienvenida(businessId: string): Promise<ResultadoDeCorreo | "no-corresponde"> {
  try {
    const negocio = await prisma.business.findUnique({ where: { id: businessId }, select: SELECCION_PARA_CORREO })
    if (!negocio || !recibeCorreos(negocio)) return "no-corresponde"
    const tipo: TipoCorreoDePrueba = "bienvenida"
    return await mandarCorreoDePrueba(negocio, { tipo, ...finDeLaPruebaEnSuZona(negocio, new Date()) })
  } catch (error) {
    registrarError("preparando la bienvenida", error)
    return "fallido"
  }
}
