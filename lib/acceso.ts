/**
 * Quién tiene acceso a Eli y por qué. Puro: sin base, sin reloj ni variables de
 * entorno propias (todo entra por parámetro); lo lee `lib/acceso-servidor.ts`.
 *
 * La red de seguridad: `COBRO_ACTIVO_DESDE` (fecha ISO). Vacía, ausente o
 * inválida = el cobro está APAGADO y todos tienen acceso siempre, nada se
 * bloquea. Con ella encendida, tiene acceso quien cumple alguna de estas:
 *
 * - **Prueba o código:** está dentro de `pruebaTerminaEl`. Un código canjeado
 *   corre ese mismo campo, así que ambos son "estar dentro de la prueba"; el
 *   motivo es `codigo` si el negocio canjeó alguno.
 * - **Suscripción activa** con `periodoHasta` vigente.
 * - **Pago fallido:** 7 días de gracia después de `periodoHasta`.
 * - **Cancelada:** hasta `periodoHasta` (lo pagado se respeta).
 * - **Gracia inicial:** los negocios que ya existían al encender el cobro
 *   (`creadoEl` < `COBRO_ACTIVO_DESDE`) tienen `DIAS_DE_GRACIA_INICIAL` días
 *   desde esa fecha, para que nadie se entere un lunes de que quedó afuera.
 *
 * Si varias valen a la vez, manda la que dura más. Todo son instantes UTC (la
 * zona horaria no importa) y el fin NO está dentro: en el instante exacto en
 * que algo vence, ya no vale.
 */

/** Cuántos días de gracia tienen los negocios que existían al encender el cobro. El dueño aún no confirmó el número. */
export const DIAS_DE_GRACIA_INICIAL = 30

/** Cuántos días más se mantiene el acceso tras un cobro fallido, desde el fin del período pagado. */
export const DIAS_DE_GRACIA_DE_PAGO = 7

const UN_DIA_MS = 24 * 60 * 60 * 1000

export type MotivoDeAcceso =
  | "prueba"
  | "codigo"
  | "suscripcion"
  | "gracia-inicial"
  | "gracia-de-pago"
  | "sin-acceso"
  /** El cobro está apagado: nadie queda sin acceso (no es un estado del negocio). */
  | "cobro-apagado"

export interface SuscripcionParaAcceso {
  /** `activa`, `pago-fallido` o `cancelada`. Cualquier otro valor no da acceso (falla cerrado). */
  estado: string
  periodoHasta: Date | null
}

export interface EntradaDeAcceso {
  pruebaTerminaEl: Date
  suscripcion: SuscripcionParaAcceso | null
  /** `Business.createdAt`. */
  creadoEl: Date
  ahora: Date
  /** `cobroActivoDesde()`: `null` = el cobro está apagado. */
  cobroDesde: Date | null
  /** El negocio canjeó un código promocional (`CodigoPromocional.canjeadoPorId`). */
  codigoCanjeado?: boolean
}

export interface AccesoDelNegocio {
  tiene: boolean
  motivo: MotivoDeAcceso
  /**
   * Hasta cuándo vale (el instante en que deja de valer). Sin acceso: cuándo
   * terminó lo último que tuvo, o `null` si nunca tuvo nada. Con el cobro
   * apagado: `null`.
   */
  hasta: Date | null
  /** Días que faltan para `hasta`, redondeados hacia arriba; 0 sin acceso; `null` si no hay fecha. */
  diasRestantes: number | null
}

/**
 * La fecha en que se enciende el cobro, de la variable `COBRO_ACTIVO_DESDE`.
 * Vacía, con sólo espacios o que no es una fecha: `null` (cobro apagado, que
 * es el lado seguro).
 */
export function cobroActivoDesde(valor: string | undefined = process.env.COBRO_ACTIVO_DESDE): Date | null {
  const texto = valor?.trim()
  if (!texto) return null
  const fecha = new Date(texto)
  return Number.isNaN(fecha.getTime()) ? null : fecha
}

/** Días hasta `hasta`, hacia arriba, nunca negativos. */
export function diasHasta(hasta: Date, ahora: Date): number {
  return Math.max(0, Math.ceil((hasta.getTime() - ahora.getTime()) / UN_DIA_MS))
}

interface Candidato {
  motivo: Exclude<MotivoDeAcceso, "sin-acceso" | "cobro-apagado">
  hasta: Date
}

/** Cada cosa que podría dar acceso, con su fin; todavía sin saber si ya venció. */
function candidatos(entrada: EntradaDeAcceso & { cobroDesde: Date }): Candidato[] {
  const { pruebaTerminaEl, suscripcion, creadoEl, cobroDesde, codigoCanjeado } = entrada
  // El orden desempata: si dos duran lo mismo, gana la primera (lo pagado, después la prueba, al final la gracia).
  const lista: Candidato[] = []

  const periodoHasta = suscripcion?.periodoHasta ?? null
  if (suscripcion && periodoHasta) {
    if (suscripcion.estado === "activa" || suscripcion.estado === "cancelada") {
      lista.push({ motivo: "suscripcion", hasta: periodoHasta })
    } else if (suscripcion.estado === "pago-fallido") {
      lista.push({ motivo: "gracia-de-pago", hasta: new Date(periodoHasta.getTime() + DIAS_DE_GRACIA_DE_PAGO * UN_DIA_MS) })
    }
  }

  lista.push({ motivo: codigoCanjeado ? "codigo" : "prueba", hasta: pruebaTerminaEl })

  if (creadoEl.getTime() < cobroDesde.getTime()) {
    lista.push({ motivo: "gracia-inicial", hasta: new Date(cobroDesde.getTime() + DIAS_DE_GRACIA_INICIAL * UN_DIA_MS) })
  }
  return lista
}

/** Si el negocio tiene acceso ahora, por qué y hasta cuándo. */
export function accesoDelNegocio(entrada: EntradaDeAcceso): AccesoDelNegocio {
  const { cobroDesde, ahora } = entrada
  if (!cobroDesde) return { tiene: true, motivo: "cobro-apagado", hasta: null, diasRestantes: null }

  const todos = candidatos({ ...entrada, cobroDesde })
  const vigentes = todos.filter((candidato) => candidato.hasta.getTime() > ahora.getTime())

  if (vigentes.length > 0) {
    // El que dura más; en un empate, el primero de la lista.
    const mejor = vigentes.reduce((a, b) => (b.hasta.getTime() > a.hasta.getTime() ? b : a))
    return { tiene: true, motivo: mejor.motivo, hasta: mejor.hasta, diasRestantes: diasHasta(mejor.hasta, ahora) }
  }

  const ultimo = todos.reduce((a, b) => (b.hasta.getTime() > a.hasta.getTime() ? b : a))
  return { tiene: false, motivo: "sin-acceso", hasta: ultimo.hasta, diasRestantes: 0 }
}
