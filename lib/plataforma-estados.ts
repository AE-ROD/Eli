import type { Prisma } from "@prisma/client"

/**
 * El estado de acceso de un negocio, como lo ve el administrador de la
 * plataforma en `/plataforma`.
 *
 * Es a propósito una clasificación propia y no `accesoDelNegocio`
 * (`lib/acceso.ts`): esa función responde "¿puede usar Eli ahora?" y depende de
 * `COBRO_ACTIVO_DESDE` (con el cobro apagado todos son "cobro-apagado"; con él
 * encendido suma la gracia inicial y los 7 días del pago fallido), mientras que
 * el administrador necesita ver en qué está cada negocio (en prueba, con
 * código, pagando, con el pago fallido, cancelado) sin importar si el cobro
 * está encendido, y necesita poder FILTRAR por ello en la base (`dondeDeEstado`).
 * Las dos leen los mismos datos y coinciden en lo que importa (la prueba o el
 * código corren `pruebaTerminaEl`; una suscripción activa o cancelada vale
 * hasta `periodoHasta`), pero si cambia una regla de acceso hay que revisar
 * también ésta.
 *
 * La regla: suscripción activa vigente > pago fallido > cancelada vigente >
 * prueba vigente (con código si el negocio canjeó uno) > sin acceso.
 *
 * Lo que clasifica sale de tres lugares: `Business.pruebaTerminaEl` (que el
 * canje de un código corre), la `Suscripcion` del negocio y los códigos que
 * canjeó.
 */

export const ESTADOS_DE_ACCESO = ["prueba", "codigo", "activa", "pago-fallido", "cancelada", "sin-acceso"] as const
export type EstadoDeAcceso = (typeof ESTADOS_DE_ACCESO)[number]

export function esEstadoDeAcceso(valor: unknown): valor is EstadoDeAcceso {
  return typeof valor === "string" && (ESTADOS_DE_ACCESO as readonly string[]).includes(valor)
}

export interface DatosParaElEstado {
  pruebaTerminaEl: Date
  suscripcion: { estado: string; periodoHasta: Date | null } | null
  /** Los códigos que este negocio canjeó (sólo `meses` y cuándo). */
  codigosCanjeados: { meses: number; canjeadoEn: Date | null }[]
}

export interface EstadoDelNegocio {
  tipo: EstadoDeAcceso
  /** Hasta cuándo vale lo que dice el estado (ISO), si tiene un fin. */
  hasta: string | null
  /** Con código: por cuántos meses era. */
  meses: number | null
}

/** Una suscripción "activa" sin fecha de fin se toma como al día: la fecha la pone el webhook de la pasarela. */
function activaVigente(suscripcion: DatosParaElEstado["suscripcion"], ahora: Date): boolean {
  return !!suscripcion && suscripcion.estado === "activa" && (!suscripcion.periodoHasta || suscripcion.periodoHasta > ahora)
}

function canceladaVigente(suscripcion: DatosParaElEstado["suscripcion"], ahora: Date): boolean {
  return (
    !!suscripcion && suscripcion.estado === "cancelada" && !!suscripcion.periodoHasta && suscripcion.periodoHasta > ahora
  )
}

/** El código canjeado más reciente, si hay alguno. */
function ultimoCodigo(codigos: DatosParaElEstado["codigosCanjeados"]) {
  return [...codigos].sort((a, b) => (b.canjeadoEn?.getTime() ?? 0) - (a.canjeadoEn?.getTime() ?? 0))[0] ?? null
}

export function estadoDelNegocio(negocio: DatosParaElEstado, ahora: Date): EstadoDelNegocio {
  const { suscripcion } = negocio
  if (activaVigente(suscripcion, ahora)) {
    return { tipo: "activa", hasta: suscripcion?.periodoHasta?.toISOString() ?? null, meses: null }
  }
  if (suscripcion?.estado === "pago-fallido") {
    return { tipo: "pago-fallido", hasta: suscripcion.periodoHasta?.toISOString() ?? null, meses: null }
  }
  if (canceladaVigente(suscripcion, ahora)) {
    return { tipo: "cancelada", hasta: suscripcion?.periodoHasta?.toISOString() ?? null, meses: null }
  }
  if (negocio.pruebaTerminaEl > ahora) {
    const codigo = ultimoCodigo(negocio.codigosCanjeados)
    return codigo
      ? { tipo: "codigo", hasta: negocio.pruebaTerminaEl.toISOString(), meses: codigo.meses }
      : { tipo: "prueba", hasta: negocio.pruebaTerminaEl.toISOString(), meses: null }
  }
  return { tipo: "sin-acceso", hasta: null, meses: null }
}

/**
 * El mismo clasificador, como `where` de Prisma: para filtrar y contar en la
 * base sin traer todos los negocios. Cada negocio cae en exactamente UNO de los
 * seis (el test lo comprueba contra `estadoDelNegocio`).
 */
export function dondeDeEstado(estado: EstadoDeAcceso, ahora: Date): Prisma.BusinessWhereInput {
  const activa: Prisma.BusinessWhereInput = {
    suscripcion: { is: { estado: "activa", OR: [{ periodoHasta: null }, { periodoHasta: { gt: ahora } }] } },
  }
  const pagoFallido: Prisma.BusinessWhereInput = { suscripcion: { is: { estado: "pago-fallido" } } }
  const cancelada: Prisma.BusinessWhereInput = {
    suscripcion: { is: { estado: "cancelada", periodoHasta: { gt: ahora } } },
  }
  const sinSuscripcionVigente: Prisma.BusinessWhereInput = { NOT: [activa, pagoFallido, cancelada] }
  const conPrueba: Prisma.BusinessWhereInput = { pruebaTerminaEl: { gt: ahora } }

  switch (estado) {
    case "activa":
      return activa
    case "pago-fallido":
      // Una activa vencida no es pago fallido, pero una pago-fallido nunca es activa: son estados distintos de la misma fila.
      return pagoFallido
    case "cancelada":
      return cancelada
    case "codigo":
      return { AND: [sinSuscripcionVigente, conPrueba, { codigosCanjeados: { some: { canjeadoEn: { not: null } } } }] }
    case "prueba":
      return { AND: [sinSuscripcionVigente, conPrueba, { codigosCanjeados: { none: { canjeadoEn: { not: null } } } }] }
    case "sin-acceso":
      return { AND: [sinSuscripcionVigente, { pruebaTerminaEl: { lte: ahora } }] }
  }
}
