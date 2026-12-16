import { enviarPagoFallido, enviarPlanActivo, enviarPlanDadoDeBaja } from "@/lib/email"
import { nombreDePlan, planConocido, type PlanId } from "@/lib/planes"
import { prisma } from "@/lib/prisma"
import { registrarError } from "@/lib/registro-de-errores"
import { urlBase } from "@/lib/url-base"
import { cancelarSuscripcion, leerPagoDeSuscripcion, leerSuscripcion } from "@/lib/pasarela/mercadopago"
import { contratadoDe } from "@/lib/pasarela/monto"

/**
 * (servidor) Qué hace Eli con un aviso de Mercado Pago, YA con la firma
 * verificada (`app/api/pasarela/mercadopago/webhook/route.ts`).
 *
 * NO SE CREE EL CONTENIDO del aviso: de él sólo se toma el tipo y un id. Con el
 * id se consulta la suscripción real a la API (con el access token), y se
 * decide con lo que ella devuelve. El negocio sale de `external_reference`
 * (que puso Eli al crearla) y tiene que ser uno que exista: nunca se crea uno.
 *
 * Tabla de equivalencias (estado en Mercado Pago -> `Suscripcion.estado`):
 *
 * | Mercado Pago                                          | Eli                                   |
 * |-------------------------------------------------------|---------------------------------------|
 * | `pending` (todavía sin tarjeta)                       | nada: no se escribe                   |
 * | `authorized`                                          | `activa`                              |
 * | `authorized` + cobro recurrente rechazado/reintento   | `pago-fallido`                        |
 * | `paused` (Mercado Pago la pausó tras reintentar)      | `pago-fallido`                        |
 * | `cancelled`                                           | `cancelada` (acceso hasta `periodoHasta`) |
 *
 * `periodoHasta` = la fecha del próximo cobro (`next_payment_date`) mientras
 * está `activa`; en `pago-fallido` y `cancelada` se CONSERVA la ya pagada (el
 * acceso y los 7 días de gracia cuentan desde ahí, `lib/acceso.ts`). Sólo un
 * cobro aprobado lo hace avanzar o saca de `pago-fallido`: un aviso de la
 * suscripción misma no, porque Mercado Pago corre `next_payment_date` también
 * con un intento rechazado.
 *
 * Una suscripción nueva que reemplaza a la guardada (la dueña pagó con otra
 * tarjeta estando en pago fallido) cancela la vieja en Mercado Pago antes de
 * guardarse: si no, el reintento de la vieja se cobraba encima.
 *
 * Mercado Pago reenvía y puede desordenar: todo es un upsert por negocio que
 * deja la misma fila, y los correos sólo salen cuando el estado cambia (o el
 * período avanza, que es una renovación pagada).
 */

export type ResultadoDelAviso =
  /** Se procesó (o ya estaba procesado). */
  | "listo"
  /** No sirve para nada y reintentarlo tampoco ayudaría. Igual se responde 200. */
  | "ignorado"
  /** Falló algo pasajero (la API, la base): conviene que Mercado Pago lo reenvíe. */
  | "reintentar"

export interface AvisoDeMercadoPago {
  /** `subscription_preapproval` o `subscription_authorized_payment`; otros se ignoran. */
  tipo: string | null
  /** `data.id` del aviso. */
  id: string | null
}

type EstadoDeEli = "activa" | "pago-fallido" | "cancelada"

const AVISAR = (texto: string, id?: string) => console.warn(`[pasarela] ${texto}`, id ? { suscripcion: id } : "")

export async function procesarAvisoDeMercadoPago(aviso: AvisoDeMercadoPago, ahora: Date = new Date()): Promise<ResultadoDelAviso> {
  try {
    return await procesar(aviso, ahora)
  } catch (error) {
    registrarError("procesando un aviso de Mercado Pago", error)
    return "reintentar"
  }
}

async function procesar({ tipo, id }: AvisoDeMercadoPago, ahora: Date): Promise<ResultadoDelAviso> {
  if (!id) return "ignorado"

  let suscripcionId: string
  let cobro: "aprobado" | "rechazado" | "otro" | null = null

  if (tipo === "subscription_preapproval") {
    suscripcionId = id
  } else if (tipo === "subscription_authorized_payment") {
    const pago = await leerPagoDeSuscripcion(id)
    if (!pago.ok) return pago.motivo === "error" ? "reintentar" : "ignorado"
    suscripcionId = pago.pago.suscripcionId
    cobro = pago.pago.resultado
  } else {
    return "ignorado"
  }

  const leida = await leerSuscripcion(suscripcionId)
  if (!leida.ok) return leida.motivo === "error" ? "reintentar" : "ignorado"
  const remota = leida.suscripcion

  // El negocio: el que Eli puso al crearla, y que exista de verdad.
  const referencia = remota.referenciaExterna
  const negocio =
    referencia && referencia.length <= 64
      ? await prisma.business.findUnique({ where: { id: referencia }, select: { id: true, plan: true, teamSize: true, userId: true } })
      : null
  if (!negocio) {
    AVISAR("aviso de una suscripción sin negocio válido: se ignora.", suscripcionId)
    return "ignorado"
  }

  // Un id de suscripción ya asociado a OTRO negocio nunca se reasigna.
  const dueñoDelId = await prisma.suscripcion.findUnique({ where: { proveedorSuscripcionId: suscripcionId }, select: { businessId: true } })
  if (dueñoDelId && dueñoDelId.businessId !== negocio.id) {
    AVISAR("suscripción ya asociada a otro negocio: se ignora.", suscripcionId)
    return "ignorado"
  }

  const actual = await prisma.suscripcion.findUnique({ where: { businessId: negocio.id } })

  const contratado = contratadoDe(remota.descripcion, remota.monto)
  const plan: PlanId | null = contratado?.plan ?? planConocido(actual?.plan)
  const personas = contratado?.personas ?? actual?.personas ?? null
  if (!plan || personas === null) {
    // Un negocio real con una suscripción de Eli cuyo monto no cuadra (por ejemplo, la abrió antes de un
    // cambio de precio y pagó después): puede estar cobrándose sin dar acceso. Que se vea en el registro de
    // errores, no sólo en un aviso de consola, para resolverlo con la dueña.
    registrarError("con un aviso de Mercado Pago cuyo monto no cuadra con ningún plan (revisar con la dueña)", new Error("monto-no-cuadra"))
    AVISAR("el monto no cuadra con ningún plan de Eli: se ignora.", suscripcionId)
    return "ignorado"
  }

  // La misma suscripción que Eli ya tiene guardada.
  const esLaGuardada = !!actual && actual.proveedorSuscripcionId === suscripcionId

  // El estado de Eli según lo que dice Mercado Pago.
  let estado: EstadoDeEli | null = null
  if (remota.estado === "cancelled") estado = "cancelada"
  else if (remota.estado === "paused") estado = "pago-fallido"
  else if (remota.estado === "authorized") {
    if (cobro === "rechazado") estado = "pago-fallido"
    else if (cobro === "aprobado") estado = "activa"
    else if (cobro === null) {
      // Aviso de la suscripción misma, sin un cobro. NO saca de `pago-fallido`:
      // Mercado Pago corre `next_payment_date` también cuando el intento se
      // RECHAZA, así que "el próximo cobro avanzó" no prueba que se pagó. Sólo
      // un cobro aprobado (`subscription_authorized_payment`) la vuelve a activa.
      estado = esLaGuardada && actual?.estado === "pago-fallido" ? "pago-fallido" : "activa"
    }
  }
  if (!estado) return "ignorado" // `pending`, o un cobro que aún no se resolvió.

  // Una suscripción que no es la que Eli tiene guardada.
  const otraQueLaGuardada = !!actual?.proveedorSuscripcionId && actual.proveedorSuscripcionId !== suscripcionId
  if (otraQueLaGuardada) {
    if (estado !== "activa") {
      AVISAR("aviso de una suscripción anterior: se ignora.", suscripcionId)
      return "ignorado"
    }
    if (actual?.estado === "activa") {
      // Pagó dos veces: la que sobra se cancela para que no la sigan cobrando. Si ya cobró, hay que
      // devolverle ese cobro: que quede en el registro de errores, no sólo en la consola.
      registrarError("con un cobro doble: una segunda suscripción del mismo negocio (se cancela; revisar si hay que devolver)", new Error("cobro-doble"))
      AVISAR("segunda suscripción activa del mismo negocio: se cancela la nueva.", suscripcionId)
      const baja = await cancelarSuscripcion(suscripcionId)
      return baja.ok || baja.motivo !== "error" ? "ignorado" : "reintentar"
    }
    // La nueva reemplaza a la guardada (que estaba en pago fallido o vencida): la vieja se cancela en Mercado
    // Pago ANTES de guardar la nueva, para que su reintento no se cobre encima de la nueva. Una cancelada ya
    // lo está. Si Mercado Pago no responde, nada se escribe y el aviso se reintenta.
    if (actual?.estado !== "cancelada" && actual?.proveedorSuscripcionId) {
      const bajaDeLaVieja = await cancelarSuscripcion(actual.proveedorSuscripcionId)
      if (!bajaDeLaVieja.ok && bajaDeLaVieja.motivo === "error") return "reintentar"
    }
  }

  // `periodoHasta` sólo avanza con un cobro: un aviso de la suscripción misma (sin cobro) conserva el que ya
  // estaba guardado, aunque `next_payment_date` haya avanzado por un intento rechazado.
  const conservaElPeriodo = esLaGuardada && cobro === null && !!actual?.periodoHasta
  const periodoHasta =
    estado === "activa" ? (conservaElPeriodo ? (actual?.periodoHasta ?? null) : (remota.proximoCobro ?? (otraQueLaGuardada ? null : (actual?.periodoHasta ?? null))))
    : estado === "pago-fallido" ? (otraQueLaGuardada ? null : (actual?.periodoHasta ?? null))
    : (actual?.periodoHasta ?? remota.proximoCobro)
  const canceladaEn = estado === "cancelada" ? (actual?.canceladaEn ?? ahora) : null

  const datos = { estado, proveedor: "mercadopago", proveedorSuscripcionId: suscripcionId, plan, personas, periodoHasta, canceladaEn }
  await prisma.suscripcion.upsert({
    where: { businessId: negocio.id },
    create: { businessId: negocio.id, ...datos },
    update: datos,
  })

  const eraActiva = actual?.estado === "activa" && !otraQueLaGuardada
  if (estado === "activa" && !eraActiva) await fijarElPlanDelNegocio(negocio, plan, personas)

  const renovo = !!periodoHasta && !!actual?.periodoHasta && periodoHasta > actual.periodoHasta
  const debeAvisar =
    (estado === "activa" && (!eraActiva || renovo)) ||
    (estado === "pago-fallido" && actual?.estado !== "pago-fallido") ||
    (estado === "cancelada" && !!actual && actual.estado !== "cancelada")
  if (debeAvisar) await avisarALaDueña(negocio.userId, estado, plan, periodoHasta)

  return "listo"
}

/**
 * Al activarse (o reactivarse) el plan, el negocio queda con el plan y las
 * personas que se pagaron. `Business.plan` pasa por los triggers de sedes y de
 * equipo (`negocios_cambio_de_plan`): si rechazan el cambio (pasar a Equipo con
 * sedes activas, o a Independiente con integrantes), NO se fuerza nada: el
 * pago queda registrado y se avisa en el log para resolverlo con la dueña.
 */
async function fijarElPlanDelNegocio(negocio: { id: string; plan: string; teamSize: number }, plan: PlanId, personas: number) {
  try {
    if (negocio.plan !== plan) await prisma.business.update({ where: { id: negocio.id }, data: { plan } })
    const teamSize = plan === "independiente" ? 1 : personas
    if (negocio.teamSize !== teamSize) await prisma.business.update({ where: { id: negocio.id }, data: { teamSize } })
  } catch (error) {
    registrarError("fijando el plan pagado del negocio", error)
  }
}

async function avisarALaDueña(userId: string, estado: EstadoDeEli, plan: PlanId, hasta: Date | null) {
  try {
    const dueña = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, name: true } })
    if (!dueña) return
    const datos = {
      emailUsuario: dueña.email,
      nombreUsuario: dueña.name,
      nombreDelPlan: nombreDePlan(plan),
      hasta,
      enlaceDelPlan: `${urlBase()}/dashboard/plan`,
    }
    if (estado === "activa") await enviarPlanActivo(datos)
    else if (estado === "pago-fallido") await enviarPagoFallido(datos)
    else await enviarPlanDadoDeBaja(datos)
  } catch (error) {
    registrarError("avisando a la dueña del cobro", error)
  }
}
