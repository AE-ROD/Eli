import { aCentavos } from "@/lib/atenciones"
import { fechaYHora, montoParaPlanilla } from "@/lib/exportar"
import { nombreDeMedio } from "@/lib/medios-de-pago"
import { MEDIO_PAQUETE } from "@/lib/paquetes"
import { restarDevoluciones, resumirAtenciones, type AtencionParaReporte, type LineaParaReporte } from "@/lib/reportes"
import { conMayuscula, vocabularioDe, type PalabrasDelRubro } from "@/lib/vocabulario"
import { AÑO_MAXIMO, AÑO_MINIMO, fechaYMinutosEn, rangoDelDiaEn } from "@/lib/zona-horaria"

/**
 * "Para el contador" (Reportes): lo que el contador necesita al cerrar el mes,
 * ordenado. Eli registra lo cobrado; no emite boletas ni facturas ni retiene
 * impuestos (docs/PRODUCTO.md, secciones 8 y 10). Los precios están en pesos
 * sin separar IVA: acá no se inventa ninguna tasa ni desglose.
 *
 * Todo puro, sin base: `lib/reporte-del-contador-servidor.ts` lee los datos
 * del negocio de la sesión y esto los suma. El dinero va en centavos enteros.
 * El mes es el del negocio (su zona horaria), no el del servidor: el cobro de
 * las 23:30 del último día es de ese mes aunque en UTC ya sea el siguiente.
 */

// ─── Meses ───────────────────────────────────────────────────────────────────

const NOMBRES_DE_MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
]

const FORMA_DE_MES = /^(\d{4})-(0[1-9]|1[0-2])$/

/** Si es un mes "AAAA-MM" que existe. */
export function esMes(texto: unknown): texto is string {
  if (typeof texto !== "string") return false
  const partes = FORMA_DE_MES.exec(texto)
  if (!partes) return false
  const año = Number(partes[1])
  return año >= AÑO_MINIMO && año < AÑO_MAXIMO
}

function partesDelMes(mes: string): { año: number; mes: number } {
  const [año, numero] = mes.split("-").map(Number)
  return { año, mes: numero }
}

function armarMes(año: number, mes: number): string {
  return `${String(año).padStart(4, "0")}-${String(mes).padStart(2, "0")}`
}

export function mesSiguiente(mes: string): string {
  const { año, mes: numero } = partesDelMes(mes)
  return numero === 12 ? armarMes(año + 1, 1) : armarMes(año, numero + 1)
}

export function mesAnterior(mes: string): string {
  const { año, mes: numero } = partesDelMes(mes)
  return numero === 1 ? armarMes(año - 1, 12) : armarMes(año, numero - 1)
}

/** El mes en curso para el negocio: el de su reloj, no el del servidor. */
export function mesEnCurso(ahora: Date, zona: string): string {
  return fechaYMinutosEn(ahora, zona).fecha.slice(0, 7)
}

/** "noviembre de 2026". */
export function nombreDelMes(mes: string): string {
  const { año, mes: numero } = partesDelMes(mes)
  return `${NOMBRES_DE_MESES[numero - 1]} de ${año}`
}

/**
 * [desde, hasta) del mes en la zona del negocio: del primer instante del día 1
 * al primero del día 1 del mes siguiente. Se arma con el calendario y no
 * sumando 30 días, y no con UTC: los meses del negocio no son los de UTC.
 */
export function rangoDelMes(mes: string, zona: string): { desde: Date; hasta: Date } {
  return { desde: rangoDelDiaEn(`${mes}-01`, zona).desde, hasta: rangoDelDiaEn(`${mesSiguiente(mes)}-01`, zona).desde }
}

/** El primer y el último día del mes como fechas de calendario ("2026-10-01", "2026-10-31"). */
export function diasDelMes(mes: string): { primero: string; ultimo: string; siguiente: string } {
  const siguiente = `${mesSiguiente(mes)}-01`
  const ultimo = new Date(Date.parse(`${siguiente}T00:00:00.000Z`) - 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  return { primero: `${mes}-01`, ultimo, siguiente }
}

export type MesPedido = { ok: true; mes: string; enCurso: boolean } | { ok: false; error: string }

/**
 * El mes que se pide (`?mes=2026-10`). Sin mes, el último mes cerrado (el
 * anterior al de hoy: es el que el contador pide). Un mes que no existe o que
 * todavía no empezó no se acepta.
 */
export function leerMesPedido(pedido: string | null | undefined, ahora: Date, zona: string): MesPedido {
  const actual = mesEnCurso(ahora, zona)
  if (pedido === null || pedido === undefined || pedido === "") return { ok: true, mes: mesAnterior(actual), enCurso: false }
  if (!esMes(pedido)) return { ok: false, error: "Elige un mes válido." }
  if (pedido > actual) return { ok: false, error: "Ese mes todavía no empieza." }
  return { ok: true, mes: pedido, enCurso: pedido === actual }
}

/** Los meses que se ofrecen: el en curso y los 12 anteriores, del más nuevo al más viejo. */
export function mesesParaElegir(ahora: Date, zona: string, cantidad = 13): { valor: string; texto: string; enCurso: boolean }[] {
  const actual = mesEnCurso(ahora, zona)
  const meses: { valor: string; texto: string; enCurso: boolean }[] = []
  for (let mes = actual, i = 0; i < cantidad; mes = mesAnterior(mes), i++) {
    const enCurso = mes === actual
    meses.push({ valor: mes, texto: enCurso ? `${nombreDelMes(mes)} (en curso)` : nombreDelMes(mes), enCurso })
  }
  return meses
}

// ─── Lo que se lee de la base ────────────────────────────────────────────────

/** Una línea de una atención cobrada, como sale de la base. */
export interface LineaCobrada {
  serviceId: string | null
  productId: string | null
  serviceName: string
  memberId: string | null
  byOwner: boolean
  professionalName: string
  priceCents: number
  /** "servicio" | "producto". */
  tipo: string
  /** Con valor: la línea usó una sesión de un paquete (ya estaba pagada). */
  usoDePaquete: unknown
  /** Con valor: la línea es la venta de un paquete. */
  paqueteVendido: unknown
}

/** Una atención cobrada en el mes, con sus líneas, pagos y propinas. */
export interface CobroDelMes {
  id: string
  customerName: string
  paidAt: Date
  totalCents: number | null
  services: readonly LineaCobrada[]
  payments: readonly { method: string; amountCents: number }[]
  propinas: readonly { method: string; amountCents: number }[]
}

/** Un paquete de sesiones que se devolvió en el mes. */
export interface DevolucionDelMes {
  devueltoAt: Date
  devueltoCents: number
  devueltoMedio: string
  serviceId: string
  serviceName: string
  clienteNombre: string
  sesiones: number
  priceCents: number
  devueltoPorNombre: string | null
}

/** Una liquidación (congelada) de un profesional. */
export interface LiquidacionDelMes {
  id: string
  memberId: string
  memberName: string
  periodo: string
  desde: Date
  hasta: Date
  estado: string
  comisionServiciosCents: number
  comisionProductosCents: number
  comisionProtesisCents: number
  propinasCents: number
  adelantosCents: number
  ajustesCents: number
  brutoCents: number
  totalCents: number
  cerradaAt: Date
  pagadaAt: Date | null
  medioDePago: string | null
}

// ─── Resumen del mes ─────────────────────────────────────────────────────────

export interface MontoPorMedio {
  medio: string
  nombre: string
  cents: number
}

export interface PagoPorProfesional {
  /** Única: sirve de `key`. */
  clave: string
  nombre: string
  cantidad: number
  totalCents: number
}

/** Una liquidación pagada en el mes, para listarla con su fecha de pago y su medio. */
export interface PagoDelMes {
  id: string
  nombre: string
  /** Los días que cubre, "AAAA-MM-DD". */
  desde: string
  hasta: string
  pagadaAt: Date | null
  medioDePago: string | null
  totalCents: number
}

export interface PagosAProfesionales {
  /** Liquidaciones pagadas dentro del mes. */
  pagado: { totalCents: number; cantidad: number; porProfesional: PagoPorProfesional[]; liquidaciones: PagoDelMes[] }
  /** Liquidaciones ya cerradas (montos congelados) que al terminar el mes seguían sin pagarse. */
  pendiente: { totalCents: number; cantidad: number; porProfesional: PagoPorProfesional[] }
}

export interface ResumenDelMes {
  mes: string
  ingresos: {
    /** Lo cobrado menos las devoluciones de paquetes, sin contar lo pagado con sesiones de paquete. */
    totalCents: number
    /** Atenciones cobradas. */
    atenciones: number
    /** Por medio, con las devoluciones restadas en el medio con que se devolvieron. */
    porMedio: MontoPorMedio[]
  }
  /** Con qué se compone lo cobrado antes de las devoluciones. */
  ventas: { serviciosCents: number; productosCents: number; paquetesCents: number; otrosCents: number }
  paquetes: {
    vendidos: number
    vendidosCents: number
    devoluciones: number
    devueltoCents: number
    devueltoPorMedio: MontoPorMedio[]
  }
  propinas: { cantidad: number; totalCents: number; porMedio: MontoPorMedio[] }
  /** `null`: quien mira no puede verlo (sólo la dueña). */
  pagosAProfesionales: PagosAProfesionales | null
  cierresDeCaja: { cantidad: number; diferenciaCents: number }
  /** No hubo nada que contar en el mes. */
  sinMovimientos: boolean
}

const sumar = (valores: readonly number[]) => valores.reduce((suma, valor) => suma + valor, 0)

function porMedio(montos: readonly { method: string; amountCents: number }[]): MontoPorMedio[] {
  const grupos = new Map<string, number>()
  for (const { method, amountCents } of montos) grupos.set(method, (grupos.get(method) ?? 0) + amountCents)
  return [...grupos.entries()]
    .map(([medio, cents]) => ({ medio, nombre: nombreDeMedio(medio), cents }))
    .sort((a, b) => b.cents - a.cents || a.nombre.localeCompare(b.nombre, "es"))
}

/**
 * La línea como la ven los reportes (`app/api/reportes/route.ts`): una sesión
 * pagada con un paquete vale 0 ese día (el paquete entró cuando se vendió).
 */
function lineaParaReporte(linea: LineaCobrada): LineaParaReporte {
  const base = {
    serviceId: linea.serviceId,
    productId: linea.productId,
    serviceName: linea.serviceName,
    memberId: linea.memberId,
    byOwner: linea.byOwner,
    professionalName: linea.professionalName,
  }
  if (linea.usoDePaquete) return { ...base, priceCents: 0, paquete: "uso" }
  if (linea.paqueteVendido) return { ...base, priceCents: linea.priceCents, paquete: "venta" }
  return { ...base, priceCents: linea.priceCents }
}

/** Lo que se cobró de verdad de la atención: el total congelado menos lo pagado con sesiones de paquete. */
function cobradoDeLaAtencion(cobro: CobroDelMes): number {
  const prepago = sumar(cobro.payments.filter((pago) => pago.method === MEDIO_PAQUETE).map((pago) => pago.amountCents))
  return (cobro.totalCents ?? sumar(cobro.services.map((linea) => linea.priceCents))) - prepago
}

function porProfesional(liquidaciones: readonly LiquidacionDelMes[]): PagoPorProfesional[] {
  const grupos = new Map<string, PagoPorProfesional>()
  for (const liquidacion of liquidaciones) {
    const clave = `miembro:${liquidacion.memberId}`
    const grupo = grupos.get(clave) ?? { clave, nombre: liquidacion.memberName, cantidad: 0, totalCents: 0 }
    grupo.cantidad += 1
    grupo.totalCents += liquidacion.totalCents
    grupos.set(clave, grupo)
  }
  return [...grupos.values()].sort((a, b) => b.totalCents - a.totalCents || a.nombre.localeCompare(b.nombre, "es"))
}

/** Las liquidaciones que se pagaron en el mes y las que seguían sin pagar al terminarlo. */
export function pagosAProfesionales(pagadas: readonly LiquidacionDelMes[], pendientes: readonly LiquidacionDelMes[]): PagosAProfesionales {
  return {
    pagado: {
      totalCents: sumar(pagadas.map((l) => l.totalCents)),
      cantidad: pagadas.length,
      porProfesional: porProfesional(pagadas),
      liquidaciones: [...pagadas]
        .sort((a, b) => (a.pagadaAt?.getTime() ?? 0) - (b.pagadaAt?.getTime() ?? 0) || a.memberName.localeCompare(b.memberName, "es"))
        .map((l) => ({
          id: l.id,
          nombre: l.memberName,
          desde: l.desde.toISOString().slice(0, 10),
          hasta: l.hasta.toISOString().slice(0, 10),
          pagadaAt: l.pagadaAt,
          medioDePago: l.medioDePago,
          totalCents: l.totalCents,
        })),
    },
    pendiente: {
      totalCents: sumar(pendientes.map((l) => l.totalCents)),
      cantidad: pendientes.length,
      porProfesional: porProfesional(pendientes),
    },
  }
}

export interface DatosDelMes {
  mes: string
  cobros: readonly CobroDelMes[]
  devoluciones: readonly DevolucionDelMes[]
  /** `null`: quien mira no ve los pagos a profesionales. */
  liquidaciones: { pagadas: readonly LiquidacionDelMes[]; pendientes: readonly LiquidacionDelMes[] } | null
  cierresDeCaja: readonly { diferenciaCents: number }[]
}

/**
 * El resumen del mes. Los ingresos salen de las mismas funciones que los
 * Reportes (`resumirAtenciones` y `restarDevoluciones`): lo cobrado de las
 * atenciones finalizadas del mes, sin el medio interno "paquete", menos lo
 * devuelto de paquetes. No se vuelve a calcular a mano.
 */
export function resumirMes(datos: DatosDelMes): ResumenDelMes {
  const atenciones: AtencionParaReporte[] = datos.cobros.map((cobro) => ({
    paidAt: cobro.paidAt,
    totalCents: cobradoDeLaAtencion(cobro),
    lineas: cobro.services.map(lineaParaReporte),
    pagos: cobro.payments.filter((pago) => pago.method !== MEDIO_PAQUETE).map((pago) => ({ method: pago.method, amountCents: pago.amountCents })),
  }))

  const resumen = restarDevoluciones(
    resumirAtenciones(atenciones),
    datos.devoluciones.map(({ devueltoAt, devueltoCents, devueltoMedio, serviceId }) => ({ devueltoAt, devueltoCents, devueltoMedio, serviceId }))
  )

  // Con qué se compone lo cobrado. Se mira el `tipo` de la línea (y no su `productId`): un producto borrado del catálogo sigue siendo un producto.
  const lineas = datos.cobros.flatMap((cobro) => cobro.services)
  const ventasDePaquete = lineas.filter((l) => !l.usoDePaquete && l.paqueteVendido)
  const delDia = lineas.filter((l) => !l.usoDePaquete && !l.paqueteVendido)
  const serviciosCents = sumar(delDia.filter((l) => l.tipo !== "producto").map((l) => l.priceCents))
  const productosCents = sumar(delDia.filter((l) => l.tipo === "producto").map((l) => l.priceCents))
  const paquetesCents = sumar(ventasDePaquete.map((l) => l.priceCents))
  const cobradoCents = sumar(atenciones.map((atencion) => atencion.totalCents))

  const devueltoCents = sumar(datos.devoluciones.map((d) => d.devueltoCents))
  const propinas = datos.cobros.flatMap((cobro) => cobro.propinas)
  const cierres = datos.cierresDeCaja

  const resumenDelMes: ResumenDelMes = {
    mes: datos.mes,
    ingresos: {
      totalCents: aCentavos(resumen.ingresos),
      atenciones: resumen.cantidad,
      porMedio: (resumen.porMedio ?? []).map(({ medio, nombre, monto }) => ({ medio, nombre, cents: aCentavos(monto) })),
    },
    ventas: {
      serviciosCents,
      productosCents,
      paquetesCents,
      // Si algún día el total de una atención no coincide con la suma de sus líneas, la diferencia se ve en vez de esconderse.
      otrosCents: cobradoCents - serviciosCents - productosCents - paquetesCents,
    },
    paquetes: {
      vendidos: ventasDePaquete.length,
      vendidosCents: paquetesCents,
      devoluciones: datos.devoluciones.length,
      devueltoCents,
      devueltoPorMedio: porMedio(datos.devoluciones.map((d) => ({ method: d.devueltoMedio, amountCents: d.devueltoCents }))),
    },
    propinas: { cantidad: propinas.length, totalCents: sumar(propinas.map((p) => p.amountCents)), porMedio: porMedio(propinas) },
    pagosAProfesionales: datos.liquidaciones ? pagosAProfesionales(datos.liquidaciones.pagadas, datos.liquidaciones.pendientes) : null,
    cierresDeCaja: { cantidad: cierres.length, diferenciaCents: sumar(cierres.map((c) => c.diferenciaCents)) },
    sinMovimientos: false,
  }
  resumenDelMes.sinMovimientos =
    datos.cobros.length === 0 &&
    datos.devoluciones.length === 0 &&
    cierres.length === 0 &&
    (datos.liquidaciones?.pagadas.length ?? 0) === 0 &&
    (datos.liquidaciones?.pendientes.length ?? 0) === 0
  return resumenDelMes
}

// ─── Planillas ───────────────────────────────────────────────────────────────

const PALABRAS_NEUTRAS = vocabularioDe(null).palabras

type Fila = (string | null)[]

/** El aviso que cierra una planilla cortada por el tope: se lee en la última fila, no se calla. */
export function avisoDeTruncado(maximo: number): string {
  return `AVISO: el mes tiene más de ${maximo} atenciones y este archivo trae sólo las primeras ${maximo}. Falta el resto: el total del mes no coincide con el resumen.`
}

export function cabeceraDeCobros(palabras: PalabrasDelRubro = PALABRAS_NEUTRAS): string[] {
  return [
    "Fecha y hora del cobro",
    "N° de atención",
    conMayuscula(palabras.cliente.singular),
    conMayuscula(palabras.servicio.plural),
    "Productos",
    conMayuscula(palabras.profesional.plural),
    "Medio de pago",
    "Monto cobrado (pesos)",
    "Propina (pesos)",
    "Estado",
  ]
}

/**
 * Una fila por PAGO de lo cobrado en el mes, de la misma fuente que lo cobrado
 * de Reportes: atenciones finalizadas, sin el medio interno "paquete". La
 * venta de un paquete es una fila más (con "Venta de paquete" en la columna de
 * servicios). Las propinas van en la fila del pago del mismo medio; si no hay
 * un pago de ese medio, en una fila aparte con monto 0: la suma de la columna
 * coincide con el resumen. El N° de atención es el correlativo de este
 * archivo: una atención con varios pagos repite su número.
 */
export function filasDeCobros(cobros: readonly CobroDelMes[], zona: string, palabras: PalabrasDelRubro = PALABRAS_NEUTRAS): Fila[] {
  const ordenados = [...cobros].sort((a, b) => a.paidAt.getTime() - b.paidAt.getTime() || a.id.localeCompare(b.id))
  const filas: Fila[] = [cabeceraDeCobros(palabras)]
  let numero = 0

  for (const cobro of ordenados) {
    const pagos = cobro.payments.filter((pago) => pago.method !== MEDIO_PAQUETE)
    const propinasPorMedio = new Map<string, number>()
    for (const propina of cobro.propinas) {
      propinasPorMedio.set(propina.method, (propinasPorMedio.get(propina.method) ?? 0) + propina.amountCents)
    }
    if (pagos.length === 0 && propinasPorMedio.size === 0) continue
    numero += 1

    const servicios = cobro.services
      .filter((linea) => linea.tipo !== "producto")
      .map((linea) => (linea.paqueteVendido ? `Venta de paquete: ${linea.serviceName}` : linea.usoDePaquete ? `${linea.serviceName} (con paquete)` : linea.serviceName))
      .join(", ")
    const productos = cobro.services
      .filter((linea) => linea.tipo === "producto")
      .map((linea) => linea.serviceName)
      .join(", ")
    const profesionales = [...new Set(cobro.services.map((linea) => linea.professionalName))].join(", ")
    const fecha = fechaYHora(cobro.paidAt, zona)
    const fila = (medio: string, montoCents: number, propinaCents: number): Fila => [
      fecha,
      String(numero),
      cobro.customerName,
      servicios,
      productos,
      profesionales,
      nombreDeMedio(medio),
      montoParaPlanilla(montoCents),
      montoParaPlanilla(propinaCents),
      "Cobrada",
    ]

    // Un pago por medio y por línea de pago; la propina de cada medio sale una sola vez, en el primero.
    const propinasPendientes = new Map(propinasPorMedio)
    for (const pago of pagos) {
      const propina = propinasPendientes.get(pago.method) ?? 0
      propinasPendientes.delete(pago.method)
      filas.push(fila(pago.method, pago.amountCents, propina))
    }
    for (const [medio, propina] of propinasPendientes) filas.push(fila(medio, 0, propina))
  }
  return filas
}

export function cabeceraDeDevoluciones(palabras: PalabrasDelRubro = PALABRAS_NEUTRAS): string[] {
  return [
    "Fecha y hora de la devolución",
    conMayuscula(palabras.cliente.singular),
    conMayuscula(palabras.servicio.singular),
    "Sesiones del paquete",
    "Precio del paquete (pesos)",
    "Monto devuelto (pesos)",
    "Medio de devolución",
    "Devuelto por",
  ]
}

/** Una fila por paquete de sesiones devuelto en el mes: plata que salió del negocio. */
export function filasDeDevoluciones(devoluciones: readonly DevolucionDelMes[], zona: string, palabras: PalabrasDelRubro = PALABRAS_NEUTRAS): Fila[] {
  return [
    cabeceraDeDevoluciones(palabras),
    ...[...devoluciones]
      .sort((a, b) => a.devueltoAt.getTime() - b.devueltoAt.getTime())
      .map((d) => [
        fechaYHora(d.devueltoAt, zona),
        d.clienteNombre,
        d.serviceName,
        String(d.sesiones),
        montoParaPlanilla(d.priceCents),
        montoParaPlanilla(d.devueltoCents),
        nombreDeMedio(d.devueltoMedio),
        d.devueltoPorNombre,
      ]),
  ]
}

export interface OpcionesDePagos {
  /** Clínica dental: hay una columna con la parte de las prótesis. */
  conProtesis?: boolean
  /** Una clínica sin propinas no las muestra. */
  conPropinas?: boolean
}

export function cabeceraDePagos(palabras: PalabrasDelRubro = PALABRAS_NEUTRAS, opciones: OpcionesDePagos = {}): string[] {
  return [
    conMayuscula(palabras.profesional.singular),
    "Período desde",
    "Período hasta",
    "Comisiones por " + palabras.servicio.plural + " (pesos)",
    "Comisiones por productos (pesos)",
    ...(opciones.conProtesis ? ["Comisiones por prótesis (pesos)"] : []),
    ...(opciones.conPropinas === false ? [] : ["Propinas (pesos)"]),
    "Total bruto (pesos)",
    "Adelantos y vales descontados (pesos)",
    "Ajustes que suman (pesos)",
    "Ajustes que descuentan (pesos)",
    "Total pagado (pesos)",
    "Fecha y hora del pago",
    "Medio de pago",
  ]
}

/**
 * Una fila por liquidación PAGADA en el mes: los montos congelados al cerrarla,
 * sin recalcular. Los ajustes llevan signo en la base; acá van en dos columnas
 * sin signo (los que suman y los que descuentan), porque una planilla lee un
 * número negativo escrito como texto.
 */
export function filasDePagos(
  liquidaciones: readonly LiquidacionDelMes[],
  zona: string,
  palabras: PalabrasDelRubro = PALABRAS_NEUTRAS,
  opciones: OpcionesDePagos = {}
): Fila[] {
  return [
    cabeceraDePagos(palabras, opciones),
    ...[...liquidaciones]
      .sort((a, b) => (a.pagadaAt?.getTime() ?? 0) - (b.pagadaAt?.getTime() ?? 0) || a.memberName.localeCompare(b.memberName, "es"))
      .map((l) => [
        l.memberName,
        l.desde.toISOString().slice(0, 10),
        l.hasta.toISOString().slice(0, 10),
        montoParaPlanilla(l.comisionServiciosCents),
        montoParaPlanilla(l.comisionProductosCents),
        ...(opciones.conProtesis ? [montoParaPlanilla(l.comisionProtesisCents)] : []),
        ...(opciones.conPropinas === false ? [] : [montoParaPlanilla(l.propinasCents)]),
        montoParaPlanilla(l.brutoCents),
        montoParaPlanilla(l.adelantosCents),
        montoParaPlanilla(Math.max(l.ajustesCents, 0)),
        montoParaPlanilla(Math.max(-l.ajustesCents, 0)),
        montoParaPlanilla(l.totalCents),
        fechaYHora(l.pagadaAt, zona),
        l.medioDePago ? nombreDeMedio(l.medioDePago) : "",
      ]),
  ]
}
