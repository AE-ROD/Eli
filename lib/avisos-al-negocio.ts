import { prisma } from "@/lib/prisma"
import { enviarAvisoNoPuedeIr } from "@/lib/email"
import { nombreCompletoDeCliente } from "@/lib/nombre-de-cliente"
import { registrarError } from "@/lib/registro-de-errores"
import { SELECCION_DE_LA_SEDE_DE_LA_CITA, lugarDeLaSede } from "@/lib/sede-de-la-reserva"
import { SELECCION_DE_SERVICIOS_DE_LA_CITA, serviciosDeLaCita } from "@/lib/servicios-de-la-reserva"
import { urlBase } from "@/lib/url-base"
import { fechaYMinutosEn, zonaDelNegocio } from "@/lib/zona-horaria"
import { minutosAHora } from "@/lib/horario-dia"

/**
 * A quién le llegan los avisos de la reserva pública al negocio (nueva
 * reserva, el cliente canceló o reagendó con su enlace): a la dueña y al
 * profesional de la cita, con el correo de su usuario (#114, #104).
 */

const mismaCasilla = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * El correo del usuario del profesional, leído por id Y negocio: un
 * `memberId` de otro negocio no da correo. Sin profesional, o si la lectura
 * falla, null: el cambio ya está hecho y la dueña igual se entera.
 */
export async function correoDelProfesional(negocioId: string, memberId: string | null): Promise<string | null> {
  if (!memberId) return null
  try {
    const miembro = await prisma.businessMember.findFirst({
      where: { id: memberId, businessId: negocioId },
      select: { user: { select: { email: true } } },
    })
    return miembro?.user?.email || null
  } catch (error) {
    registrarError("leyendo el correo del profesional para un aviso", error)
    return null
  }
}

/**
 * La dueña y los profesionales (sin los que no hay), una sola vez cada
 * casilla: si la dueña también es la profesional, o al reagendar el
 * profesional no cambió, le llega un solo correo.
 */
export function destinatariosDelAviso(correoDeLaDueña: string, correosDeProfesionales: (string | null)[]): string[] {
  const destinatarios = [correoDeLaDueña]
  for (const correo of correosDeProfesionales) {
    if (correo && !destinatarios.some((otro) => mismaCasilla(otro, correo))) destinatarios.push(correo)
  }
  return destinatarios
}

/**
 * Los correos de la dueña y de los profesionales de esos `memberIds` (al
 * reagendar, el de antes y el de ahora), sin repetir.
 */
export async function correosDelAviso(
  negocioId: string,
  correoDeLaDueña: string,
  memberIds: (string | null)[]
): Promise<string[]> {
  const distintos = [...new Set(memberIds.filter((id): id is string => Boolean(id)))]
  const correos = await Promise.all(distintos.map((memberId) => correoDelProfesional(negocioId, memberId)))
  return destinatariosDelAviso(correoDeLaDueña, correos)
}

/**
 * Aviso al negocio de que la clienta respondió "No puedo ir" al recordatorio
 * (lib/whatsapp-webhook.ts): un correo al profesional de la cita y a la dueña,
 * sin repetir si son la misma persona, con un botón a la agenda de ese día. La
 * hora NO se cancela: el correo dice que decida el negocio.
 *
 * Todo se lee acotado a `businessId`. NUNCA lanza: el webhook responde 200 igual
 * y un correo que falla sólo queda en el registro de errores. Devuelve cuántos
 * correos salieron sin error (para los tests).
 */
export async function avisarAlNegocioQueNoPuedeIr(citaId: string, businessId: string): Promise<number> {
  try {
    const cita = await prisma.appointment.findFirst({
      where: { id: citaId, businessId },
      select: {
        id: true,
        title: true,
        startTime: true,
        memberId: true,
        customer: { select: { name: true, lastName: true } },
        member: { select: { user: { select: { name: true } } } },
        service: { select: { id: true, name: true, duration: true, active: true } },
        servicios: SELECCION_DE_SERVICIOS_DE_LA_CITA,
        sede: { select: SELECCION_DE_LA_SEDE_DE_LA_CITA },
        business: { select: { name: true, type: true, timezone: true, user: { select: { email: true } } } },
      },
    })
    if (!cita) return 0

    const zona = zonaDelNegocio(cita.business.timezone)
    const { fecha, minutos } = fechaYMinutosEn(cita.startTime, zona)
    const destinatarios = await correosDelAviso(businessId, cita.business.user.email, [cita.memberId])
    const lugar = cita.sede ? lugarDeLaSede(cita.sede) : null
    const datos = {
      rubro: cita.business.type,
      nombreNegocio: cita.business.name,
      nombreCliente: (cita.customer && nombreCompletoDeCliente(cita.customer)) || "Una clienta",
      servicio: serviciosDeLaCita(cita).nombre,
      profesional: cita.member?.user?.name ?? null,
      fecha,
      hora: minutosAHora(minutos),
      ...(lugar && { lugar }),
      enlaceDeLaAgenda: `${urlBase()}/dashboard/agenda?dia=${fecha}`,
    }
    const resultados = await Promise.all(
      destinatarios.map((emailNegocio) =>
        Promise.resolve().then(() => enviarAvisoNoPuedeIr({ ...datos, emailNegocio })).then(
          () => true,
          (error) => {
            registrarError("avisando al negocio que una clienta no puede ir", error)
            return false
          }
        )
      )
    )
    return resultados.filter(Boolean).length
  } catch (error) {
    registrarError("avisando al negocio que una clienta no puede ir", error)
    return 0
  }
}
