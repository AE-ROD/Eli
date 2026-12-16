import type { TipoCorreoDePrueba } from "@/lib/email"
import { accesoDelNegocio, suscripcionVigente, type SuscripcionParaAcceso } from "@/lib/acceso"
import { diasEntre, fechaYMinutosEn, zonaDelNegocio } from "@/lib/zona-horaria"

/**
 * Qué correo del ciclo de prueba le toca hoy a un negocio. Puro: sin base ni
 * envío; lo usa el cron `app/api/cron/correos-de-prueba`.
 *
 * Los días se cuentan en el calendario de la zona del negocio, no en horas:
 * "el día 3" es el tercer día calendario después del día en que se creó el
 * negocio, según su reloj, aunque haya pasado un cambio de horario.
 *
 * Cada tipo tiene una ventana y no un único día, salvo "termina-hoy": si un
 * envío falla, su fila de `CorreoDeCuenta` se borra y el cron lo reintenta al
 * día siguiente, mientras la ventana siga abierta.
 *
 * - "bienvenida": se manda cuando la dueña confirma su correo
 *   (`lib/verificacion-de-correo-servidor.ts`), o al crear el negocio si la
 *   cuenta ya lo tenía confirmado. El cron sólo la reintenta desde el día
 *   siguiente si aquel envío falló, y mientras falten más de 3 días para el
 *   fin (después ya no tiene sentido darla).
 *
 * A quién se le manda no se decide acá: el cron sólo trae negocios de dueñas
 * con el correo confirmado.
 * - "consejo": desde el día 3 contado desde la creación, mientras falten más
 *   de 3 días para el fin (para no llegar junto con el aviso de fin).
 * - "quedan-3-dias": cuando faltan 3, 2 o 1 días para el último día de la
 *   prueba (el correo dice cuántos quedan de verdad).
 * - "termina-hoy": sólo el último día de la prueba, aunque a esa hora la
 *   prueba ya haya vencido.
 *
 * - "plan-gratis-7-dias": sólo con el cobro encendido y un código canjeado.
 *   Un plan gratis largo (de 1 a 12 meses) termina de verdad: se avisa una vez
 *   cuando faltan entre 4 y 7 días (los 3 últimos los cubre "quedan-3-dias").
 *
 * Todo cuenta desde `pruebaTerminaEl`, nunca desde la creación: una prueba
 * extendida (un referido o un código corren `pruebaTerminaEl`) mueve las
 * ventanas de los avisos de fin, y con un código de 12 meses no sale "termina
 * hoy" a los 7 días. Si "quedan-3-dias" o "termina-hoy" ya se mandaron antes
 * de una extensión por referido no se repiten: el candado es uno por negocio y
 * tipo. Con un código no: su fin es un fin de verdad (con el cobro encendido,
 * el negocio queda en sólo lectura), así que esos dos avisos van una vez por
 * período (`claveDelCorreo`), aunque ya hayan salido al final de los 7 días.
 *
 * Quien ya paga un plan vigente (`yaPaga`) no recibe avisos de fin: su prueba
 * termina, pero su acceso no.
 *
 * Un día, un correo: si hay más de uno pendiente se manda el más urgente
 * ("termina-hoy" > "quedan-3-dias" > "plan-gratis-7-dias" > "bienvenida" >
 * "consejo") y el resto queda para el día siguiente, si su ventana sigue abierta.
 */

/** Desde qué día (contado desde la creación, 0 = el mismo día) va el consejo. */
export const DIA_DEL_CONSEJO = 3

/** Cuántos días antes del último día de la prueba se abre el aviso de fin. */
export const DIAS_DE_AVISO_DE_FIN = 3

/** Cuántos días antes del fin se avisa a quien tiene un plan gratis por código. */
export const DIAS_DE_AVISO_DEL_PLAN_GRATIS = 7

export interface NegocioEnPrueba {
  createdAt: Date
  pruebaTerminaEl: Date
  /** `Business.timezone`; una zona inválida cae en el default. */
  timezone: string | null
  /** El negocio canjeó un código promocional (`CodigoPromocional.canjeadoPorId`). */
  conCodigo?: boolean
  /** El cobro está encendido (`COBRO_ACTIVO_DESDE`). Sin él no hay aviso de "plan gratis": nada termina. */
  cobroActivo?: boolean
  /** Paga un plan vigente (`cobroEnLosCorreos`): los avisos de fin de prueba no le corresponden. */
  yaPaga?: boolean
}

export interface CorreoQueToca {
  tipo: TipoCorreoDePrueba
  /** Último día de la prueba, "AAAA-MM-DD" en la zona del negocio. */
  ultimoDia: string
  /** Días calendario de hoy al último día (0 = hoy es el último). */
  diasRestantes: number
}

/** Los avisos de fin que, para quien canjeó un código, van una vez por período y no una vez en la vida. */
const AVISOS_POR_PERIODO: ReadonlySet<string> = new Set<TipoCorreoDePrueba>(["quedan-3-dias", "termina-hoy"])

/**
 * Con qué `CorreoDeCuenta.tipo` se guarda (y se busca) un correo: el tipo, salvo
 * "quedan-3-dias" y "termina-hoy" de quien canjeó un código, que llevan el
 * último día del período ("termina-hoy:2027-04-16"). Así el aviso del fin del
 * código sale aunque el de los 7 días de prueba ya haya salido.
 */
export function claveDelCorreo(tipo: TipoCorreoDePrueba, ultimoDia: string, conCodigo?: boolean): string {
  return conCodigo && AVISOS_POR_PERIODO.has(tipo) ? `${tipo}:${ultimoDia}` : tipo
}

/** Un aviso de fin guardado sin el día (antes de `claveDelCorreo`) cuenta para el período si salió en sus últimos días. */
const VENTANA_DE_UN_AVISO_SIN_DIA_MS = (DIAS_DE_AVISO_DE_FIN + 2) * 24 * 60 * 60 * 1000

/**
 * Lo ya enviado, como lo busca `correoQueTocaHoy`. Las filas viejas de
 * "quedan-3-dias" o "termina-hoy" sin día, de quien canjeó un código, cuentan
 * para el período actual sólo si salieron cerca de su fin (un código dura por
 * lo menos un mes, así que las del fin de los 7 días quedan lejos).
 */
export function correosYaEnviados(
  negocio: Pick<NegocioEnPrueba, "pruebaTerminaEl" | "timezone" | "conCodigo">,
  filas: ReadonlyArray<{ tipo: string; enviadoAt?: Date | null }>,
): Set<string> {
  const enviados = new Set(filas.map((fila) => fila.tipo))
  if (!negocio.conCodigo) return enviados
  const ultimoDia = fechaYMinutosEn(negocio.pruebaTerminaEl, zonaDelNegocio(negocio.timezone)).fecha
  const desde = negocio.pruebaTerminaEl.getTime() - VENTANA_DE_UN_AVISO_SIN_DIA_MS
  for (const fila of filas) {
    if (AVISOS_POR_PERIODO.has(fila.tipo) && fila.enviadoAt && fila.enviadoAt.getTime() >= desde) {
      enviados.add(claveDelCorreo(fila.tipo as TipoCorreoDePrueba, ultimoDia, true))
    }
  }
  return enviados
}

export interface CobroEnLosCorreos {
  /** Paga un plan vigente (`suscripcionVigente`): los avisos de fin de prueba no le corresponden. */
  yaPaga: boolean
  /** El cobro está encendido (`COBRO_ACTIVO_DESDE` con fecha). */
  cobroActivo: boolean
  /**
   * Si al terminar la prueba el negocio sigue con acceso por la gracia inicial
   * (existía antes de encender el cobro), hasta cuándo. Entonces los avisos de
   * fin no pueden decir que queda en sólo lectura ese día.
   */
  graciaHasta: Date | null
}

/**
 * Lo que los correos del ciclo de prueba tienen que saber del cobro de ESTE
 * negocio, con la misma regla que el acceso (`lib/acceso.ts`): no basta con
 * que el cobro esté encendido para anunciar el modo sólo lectura.
 */
export function cobroEnLosCorreos(
  negocio: { createdAt: Date; pruebaTerminaEl: Date; conCodigo?: boolean; suscripcion?: SuscripcionParaAcceso | null },
  ahora: Date,
  cobroDesde: Date | null,
): CobroEnLosCorreos {
  const suscripcion = negocio.suscripcion ?? null
  const yaPaga = suscripcionVigente(suscripcion, ahora)
  if (!cobroDesde) return { yaPaga, cobroActivo: false, graciaHasta: null }
  // El acceso en el instante en que termina la prueba (o ahora, si ya terminó).
  const alTerminar = new Date(Math.max(ahora.getTime(), negocio.pruebaTerminaEl.getTime()))
  const despues = accesoDelNegocio({
    pruebaTerminaEl: negocio.pruebaTerminaEl,
    suscripcion,
    creadoEl: negocio.createdAt,
    ahora: alTerminar,
    cobroDesde,
    codigoCanjeado: negocio.conCodigo,
  })
  const graciaHasta = despues.tiene && despues.motivo === "gracia-inicial" ? despues.hasta : null
  return { yaPaga, cobroActivo: true, graciaHasta }
}

/**
 * El correo que le toca hoy (`ahora`) al negocio, o `null` si ninguno. `enviados`
 * son las claves que ya tienen fila en `CorreoDeCuenta` (`correosYaEnviados`).
 */
export function correoQueTocaHoy(
  negocio: NegocioEnPrueba,
  enviados: ReadonlySet<string>,
  ahora: Date,
): CorreoQueToca | null {
  const zona = zonaDelNegocio(negocio.timezone)
  const hoy = fechaYMinutosEn(ahora, zona).fecha
  const diaDeCreacion = fechaYMinutosEn(negocio.createdAt, zona).fecha
  const ultimoDia = fechaYMinutosEn(negocio.pruebaTerminaEl, zona).fecha

  const diasDesdeCreacion = diasEntre(diaDeCreacion, hoy)
  const diasRestantes = diasEntre(hoy, ultimoDia)
  const vencida = ahora.getTime() >= negocio.pruebaTerminaEl.getTime()

  // Un reloj corrido o un negocio "del futuro": no se adivina nada.
  if (diasDesdeCreacion < 0 || diasRestantes < 0) return null

  const pendiente = (tipo: TipoCorreoDePrueba) => !enviados.has(claveDelCorreo(tipo, ultimoDia, negocio.conCodigo))
  const toca = (tipo: TipoCorreoDePrueba): CorreoQueToca => ({ tipo, ultimoDia, diasRestantes })
  // Quien ya paga no recibe avisos de fin: su acceso no termina con la prueba.
  const avisaElFin = !negocio.yaPaga

  if (diasRestantes === 0) {
    return avisaElFin && pendiente("termina-hoy") ? toca("termina-hoy") : null
  }

  // De acá en adelante, sólo con la prueba vigente.
  if (vencida) return null

  if (diasRestantes <= DIAS_DE_AVISO_DE_FIN) {
    return avisaElFin && pendiente("quedan-3-dias") ? toca("quedan-3-dias") : null
  }

  if (
    avisaElFin &&
    negocio.cobroActivo &&
    negocio.conCodigo &&
    diasRestantes <= DIAS_DE_AVISO_DEL_PLAN_GRATIS &&
    pendiente("plan-gratis-7-dias")
  ) {
    return toca("plan-gratis-7-dias")
  }

  if (diasDesdeCreacion >= 1 && pendiente("bienvenida")) return toca("bienvenida")
  if (diasDesdeCreacion >= DIA_DEL_CONSEJO && pendiente("consejo")) return toca("consejo")
  return null
}
