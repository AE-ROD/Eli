import type { Prisma } from "@prisma/client"

import {
  DIAS_DE_GRACIA_DE_PAGO,
  DIAS_DE_GRACIA_INICIAL,
  DIAS_DE_MARGEN_DE_RENOVACION,
  finDeLaSuscripcion,
  suscripcionAlDia,
  suscripcionVigente,
} from "@/lib/acceso"

/**
 * El estado de acceso de un negocio, como lo ve el administrador de la
 * plataforma en `/plataforma`.
 *
 * Usa las MISMAS reglas y plazos que `accesoDelNegocio` (`lib/acceso.ts`):
 * una suscripción activa vale hasta `periodoHasta` más el margen de la
 * renovación (sin fecha no vale), el pago fallido tiene sus 7 días de gracia
 * desde `periodoHasta` (después ya no da acceso), la cancelada vale hasta
 * `periodoHasta`, la prueba o el código hasta `pruebaTerminaEl`, y la gracia
 * inicial de los negocios que existían al encender el cobro. Con el cobro
 * encendido, "tiene acceso" en un lado es "no es sin-acceso" en el otro (el
 * test lo compara caso por caso).
 *
 * Lo que cambia es el NOMBRE cuando valen varias cosas a la vez: acá manda la
 * suscripción (al administrador le importa quién paga), y entre la prueba y la
 * gracia inicial, la que dura más, como en el acceso. Y se puede FILTRAR en la
 * base (`dondeDeEstado`). Con el cobro apagado no hay gracia inicial (nadie
 * queda sin acceso, pero el administrador ve en qué estaría cada negocio).
 *
 * La regla: suscripción activa al día > pago fallido en su gracia > cancelada
 * vigente > prueba (con código si el negocio canjeó uno) o gracia inicial, la
 * que dure más > sin acceso.
 *
 * Lo que clasifica sale de cuatro lugares: `Business.pruebaTerminaEl` (que el
 * canje de un código corre), `Business.createdAt`, la `Suscripcion` del
 * negocio y los códigos que canjeó; más `COBRO_ACTIVO_DESDE`.
 */

export const ESTADOS_DE_ACCESO = [
  "prueba",
  "codigo",
  "gracia-inicial",
  "activa",
  "pago-fallido",
  "cancelada",
  "sin-acceso",
] as const
export type EstadoDeAcceso = (typeof ESTADOS_DE_ACCESO)[number]

export function esEstadoDeAcceso(valor: unknown): valor is EstadoDeAcceso {
  return typeof valor === "string" && (ESTADOS_DE_ACCESO as readonly string[]).includes(valor)
}

export interface DatosParaElEstado {
  pruebaTerminaEl: Date
  /** `Business.createdAt`: decide la gracia inicial. */
  createdAt: Date
  suscripcion: { estado: string; periodoHasta: Date | null } | null
  /** Los códigos que este negocio canjeó (sólo `meses` y cuándo). */
  codigosCanjeados: { meses: number; canjeadoEn: Date | null }[]
}

export interface EstadoDelNegocio {
  tipo: EstadoDeAcceso
  /** Hasta cuándo vale lo que dice el estado (ISO), si tiene un fin. En una activa, cuándo renueva. */
  hasta: string | null
  /** Con código: por cuántos meses era. */
  meses: number | null
}

const UN_DIA_MS = 24 * 60 * 60 * 1000

/** El fin de la gracia inicial, si el cobro está encendido. */
function finDeLaGracia(cobroDesde: Date | null): Date | null {
  return cobroDesde ? new Date(cobroDesde.getTime() + DIAS_DE_GRACIA_INICIAL * UN_DIA_MS) : null
}

/** El código canjeado más reciente, si hay alguno. */
function ultimoCodigo(codigos: DatosParaElEstado["codigosCanjeados"]) {
  return [...codigos].sort((a, b) => (b.canjeadoEn?.getTime() ?? 0) - (a.canjeadoEn?.getTime() ?? 0))[0] ?? null
}

/**
 * En qué está el negocio. `cobroDesde` es `cobroActivoDesde()`: sin él no hay
 * gracia inicial.
 */
export function estadoDelNegocio(negocio: DatosParaElEstado, ahora: Date, cobroDesde: Date | null = null): EstadoDelNegocio {
  const { suscripcion } = negocio
  if (suscripcion && suscripcionAlDia(suscripcion, ahora)) {
    return suscripcion.estado === "activa"
      ? { tipo: "activa", hasta: suscripcion.periodoHasta?.toISOString() ?? null, meses: null }
      : // Pago fallido: hasta cuándo dura su gracia (el administrador ve la fecha en que queda sin acceso).
        { tipo: "pago-fallido", hasta: finDeLaSuscripcion(suscripcion)?.toISOString() ?? null, meses: null }
  }
  if (suscripcion && suscripcionVigente(suscripcion, ahora)) {
    return { tipo: "cancelada", hasta: suscripcion.periodoHasta?.toISOString() ?? null, meses: null }
  }

  const finGracia = finDeLaGracia(cobroDesde)
  const conGracia = !!cobroDesde && !!finGracia && negocio.createdAt < cobroDesde && finGracia > ahora
  // Entre la prueba y la gracia, la que dura más; si empatan, la prueba (como en `accesoDelNegocio`).
  if (conGracia && finGracia && negocio.pruebaTerminaEl < finGracia) {
    return { tipo: "gracia-inicial", hasta: finGracia.toISOString(), meses: null }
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
 * siete (el test lo comprueba contra `estadoDelNegocio`).
 */
export function dondeDeEstado(estado: EstadoDeAcceso, ahora: Date, cobroDesde: Date | null = null): Prisma.BusinessWhereInput {
  const haceDias = (dias: number) => new Date(ahora.getTime() - dias * UN_DIA_MS)
  // Los mismos plazos que `finDeLaSuscripcion`, despejados para comparar `periodoHasta` con una fecha fija.
  const activa: Prisma.BusinessWhereInput = {
    suscripcion: { is: { estado: "activa", periodoHasta: { gt: haceDias(DIAS_DE_MARGEN_DE_RENOVACION) } } },
  }
  const pagoFallido: Prisma.BusinessWhereInput = {
    suscripcion: { is: { estado: "pago-fallido", periodoHasta: { gt: haceDias(DIAS_DE_GRACIA_DE_PAGO) } } },
  }
  const cancelada: Prisma.BusinessWhereInput = {
    suscripcion: { is: { estado: "cancelada", periodoHasta: { gt: ahora } } },
  }
  const sinSuscripcionVigente: Prisma.BusinessWhereInput = { NOT: [activa, pagoFallido, cancelada] }
  const conPrueba: Prisma.BusinessWhereInput = { pruebaTerminaEl: { gt: ahora } }

  const finGracia = finDeLaGracia(cobroDesde)
  const hayGracia = !!cobroDesde && !!finGracia && finGracia > ahora
  /** La gracia inicial le gana a la prueba: existía antes del cobro y su prueba termina antes que la gracia. */
  const ganaLaGracia: Prisma.BusinessWhereInput =
    hayGracia && cobroDesde && finGracia
      ? { createdAt: { lt: cobroDesde }, pruebaTerminaEl: { lt: finGracia } }
      : { id: { in: [] } }
  /** Tiene gracia inicial vigente (le gane o no a la prueba). */
  const conGracia: Prisma.BusinessWhereInput = hayGracia && cobroDesde ? { createdAt: { lt: cobroDesde } } : { id: { in: [] } }

  switch (estado) {
    case "activa":
      return activa
    case "pago-fallido":
      // Una activa vencida no es pago fallido, pero una pago-fallido nunca es activa: son estados distintos de la misma fila.
      return pagoFallido
    case "cancelada":
      return cancelada
    case "gracia-inicial":
      return { AND: [sinSuscripcionVigente, ganaLaGracia] }
    case "codigo":
      return {
        AND: [sinSuscripcionVigente, conPrueba, { NOT: ganaLaGracia }, { codigosCanjeados: { some: { canjeadoEn: { not: null } } } }],
      }
    case "prueba":
      return {
        AND: [sinSuscripcionVigente, conPrueba, { NOT: ganaLaGracia }, { codigosCanjeados: { none: { canjeadoEn: { not: null } } } }],
      }
    case "sin-acceso":
      return { AND: [sinSuscripcionVigente, { pruebaTerminaEl: { lte: ahora } }, { NOT: conGracia }] }
  }
}
