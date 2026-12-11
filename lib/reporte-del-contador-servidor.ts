import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { ATENCIONES_MAXIMAS_POR_EXPORTACION } from "@/lib/exportar"
import {
  puedeVerPagosAlEquipoParaElContador,
  puedeVerResumenParaElContador,
  whereDeAtenciones,
  whereDeCierresDeCaja,
  whereDeLiquidaciones,
  whereDePropinas,
  type Actor,
} from "@/lib/permisos"
import {
  diasDelMes,
  rangoDelMes,
  resumirMes,
  type CobroDelMes,
  type DevolucionDelMes,
  type LiquidacionDelMes,
  type ResumenDelMes,
} from "@/lib/reporte-del-contador"

/**
 * Las lecturas de "Para el contador" (`lib/reporte-del-contador.ts`): siempre
 * del negocio de la sesión (`actor.businessId`, vía los `where` de
 * `lib/permisos.ts`, que fallan cerrado) y de un solo mes. Quien no puede ver
 * los ingresos del negocio no recibe nada: ni se consulta.
 */

type Db = Pick<typeof prisma, "visit" | "paqueteDeCliente" | "liquidacion" | "cierreDeCaja">

const SELECCION_DE_COBRO = (actor: Actor) =>
  ({
    id: true,
    customerName: true,
    paidAt: true,
    totalCents: true,
    services: {
      select: {
        serviceId: true,
        productId: true,
        serviceName: true,
        memberId: true,
        byOwner: true,
        professionalName: true,
        priceCents: true,
        tipo: true,
        usoDePaquete: { select: { id: true } },
        paqueteVendido: { select: { id: true } },
      },
      orderBy: { id: "asc" },
    },
    payments: { select: { method: true, amountCents: true }, orderBy: { createdAt: "asc" } },
    propinas: { where: whereDePropinas(actor), select: { method: true, amountCents: true } },
  }) satisfies Prisma.VisitSelect

/**
 * Las atenciones cobradas en el mes, de la más vieja a la más nueva, con el
 * mismo criterio que Reportes (`finalizada`, por `paidAt`, borde [desde,
 * hasta)). Trae una de más que el tope para saber si el mes se pasa de él.
 */
export async function leerCobrosDelMes(
  actor: Actor,
  mes: string,
  zona: string,
  db: Db = prisma
): Promise<{ cobros: CobroDelMes[]; truncado: boolean }> {
  if (!puedeVerResumenParaElContador(actor)) return { cobros: [], truncado: false }
  const { desde, hasta } = rangoDelMes(mes, zona)
  const leidas = await db.visit.findMany({
    where: whereDeAtenciones(actor, { status: "finalizada", paidAt: { gte: desde, lt: hasta } }),
    select: SELECCION_DE_COBRO(actor),
    orderBy: [{ paidAt: "asc" }, { id: "asc" }],
    take: ATENCIONES_MAXIMAS_POR_EXPORTACION + 1,
  })
  const truncado = leidas.length > ATENCIONES_MAXIMAS_POR_EXPORTACION
  const cobros = leidas.slice(0, ATENCIONES_MAXIMAS_POR_EXPORTACION).flatMap((visita) => (visita.paidAt ? [{ ...visita, paidAt: visita.paidAt }] : []))
  return { cobros, truncado }
}

/** Los paquetes de sesiones devueltos en el mes (por la hora de la devolución). */
export async function leerDevolucionesDelMes(
  actor: Actor,
  mes: string,
  zona: string,
  db: Db = prisma
): Promise<DevolucionDelMes[]> {
  if (!puedeVerResumenParaElContador(actor)) return []
  const { desde, hasta } = rangoDelMes(mes, zona)
  const devueltos = await db.paqueteDeCliente.findMany({
    where: { businessId: actor.businessId, devueltoAt: { gte: desde, lt: hasta } },
    select: {
      devueltoAt: true,
      devueltoCents: true,
      devueltoMedio: true,
      devueltoPorNombre: true,
      serviceId: true,
      serviceName: true,
      sesiones: true,
      priceCents: true,
      customer: { select: { name: true, lastName: true } },
    },
    orderBy: { devueltoAt: "asc" },
    take: ATENCIONES_MAXIMAS_POR_EXPORTACION,
  })
  return devueltos.flatMap((paquete) =>
    paquete.devueltoAt && paquete.devueltoCents && paquete.devueltoMedio
      ? [
          {
            devueltoAt: paquete.devueltoAt,
            devueltoCents: paquete.devueltoCents,
            devueltoMedio: paquete.devueltoMedio,
            serviceId: paquete.serviceId,
            serviceName: paquete.serviceName,
            clienteNombre: [paquete.customer?.name, paquete.customer?.lastName].filter(Boolean).join(" "),
            sesiones: paquete.sesiones,
            priceCents: paquete.priceCents,
            devueltoPorNombre: paquete.devueltoPorNombre,
          },
        ]
      : []
  )
}

const SELECCION_DE_LIQUIDACION = {
  id: true,
  memberId: true,
  memberName: true,
  periodo: true,
  desde: true,
  hasta: true,
  estado: true,
  comisionServiciosCents: true,
  comisionProductosCents: true,
  comisionProtesisCents: true,
  propinasCents: true,
  adelantosCents: true,
  ajustesCents: true,
  brutoCents: true,
  totalCents: true,
  cerradaAt: true,
  pagadaAt: true,
  medioDePago: true,
} satisfies Prisma.LiquidacionSelect

/**
 * Las liquidaciones pagadas en el mes (por `pagadaAt`). Sólo la dueña
 * (`puedeVerPagosAlEquipoParaElContador`): para el resto, ninguna.
 */
export async function leerPagosDelMes(actor: Actor, mes: string, zona: string, db: Db = prisma): Promise<LiquidacionDelMes[]> {
  if (!puedeVerPagosAlEquipoParaElContador(actor)) return []
  const { desde, hasta } = rangoDelMes(mes, zona)
  return db.liquidacion.findMany({
    where: whereDeLiquidaciones(actor, { estado: "pagada", pagadaAt: { gte: desde, lt: hasta } }),
    select: SELECCION_DE_LIQUIDACION,
    orderBy: [{ pagadaAt: "asc" }, { id: "asc" }],
    take: ATENCIONES_MAXIMAS_POR_EXPORTACION,
  })
}

/**
 * Las liquidaciones ya cerradas (montos congelados) que al terminar el mes
 * seguían sin pagarse: cerradas antes del fin del mes y, hoy, todavía cerradas,
 * o pagadas / anuladas recién después del fin del mes. Sólo la dueña.
 */
async function leerPendientesAlCierre(actor: Actor, mes: string, zona: string, db: Db): Promise<LiquidacionDelMes[]> {
  if (!puedeVerPagosAlEquipoParaElContador(actor)) return []
  const { hasta } = rangoDelMes(mes, zona)
  return db.liquidacion.findMany({
    where: whereDeLiquidaciones(actor, {
      cerradaAt: { lt: hasta },
      OR: [
        { estado: "cerrada" },
        { estado: "pagada", pagadaAt: { gte: hasta } },
        { estado: "anulada", anuladaAt: { gte: hasta } },
      ],
    }),
    select: SELECCION_DE_LIQUIDACION,
    orderBy: [{ cerradaAt: "asc" }, { id: "asc" }],
    take: ATENCIONES_MAXIMAS_POR_EXPORTACION,
  })
}

/** Los cierres de caja del mes (por el día del negocio en que se hicieron). */
async function leerCierresDelMes(actor: Actor, mes: string, db: Db): Promise<{ diferenciaCents: number }[]> {
  const { primero, siguiente } = diasDelMes(mes)
  return db.cierreDeCaja.findMany({
    where: whereDeCierresDeCaja(actor, { fecha: { gte: new Date(`${primero}T00:00:00.000Z`), lt: new Date(`${siguiente}T00:00:00.000Z`) } }),
    select: { diferenciaCents: true },
    take: ATENCIONES_MAXIMAS_POR_EXPORTACION,
  })
}

/**
 * Todo lo de la pantalla: el resumen del mes y si el mes se pasó del tope de
 * atenciones (las cifras quedarían incompletas). Sin permiso para ver los
 * ingresos, `null`.
 */
export async function leerResumenDelMes(
  actor: Actor,
  mes: string,
  zona: string,
  db: Db = prisma
): Promise<{ resumen: ResumenDelMes; truncado: boolean } | null> {
  if (!puedeVerResumenParaElContador(actor)) return null
  const [{ cobros, truncado }, devoluciones, pagadas, pendientes, cierresDeCaja] = await Promise.all([
    leerCobrosDelMes(actor, mes, zona, db),
    leerDevolucionesDelMes(actor, mes, zona, db),
    leerPagosDelMes(actor, mes, zona, db),
    leerPendientesAlCierre(actor, mes, zona, db),
    leerCierresDelMes(actor, mes, db),
  ])
  const resumen = resumirMes({
    mes,
    cobros,
    devoluciones,
    liquidaciones: puedeVerPagosAlEquipoParaElContador(actor) ? { pagadas, pendientes } : null,
    cierresDeCaja,
  })
  return { resumen, truncado }
}
