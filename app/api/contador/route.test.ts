import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import type { NextRequest } from "next/server"
import { crearBaseFalsa } from "@/pruebas/base-falsa"
import { NEGOCIO, OTRO_NEGOCIO, atencion, centavos, datosBase, linea, lineaDeProducto, pago, propina, sesiones } from "@/pruebas/datos"
import { leerCsv } from "@/lib/csv"

const mockGetServerSession = vi.fn()
vi.mock("next-auth", () => ({ getServerSession: (...args: unknown[]) => mockGetServerSession(...args) }))
vi.mock("@/lib/auth", () => ({ authOptions: {} }))

const mockVerificarLimite = vi.fn(async (..._args: unknown[]) => ({ permitido: true, restantes: 10 }))
vi.mock("@/lib/rate-limit", () => ({ verificarLimite: (...args: unknown[]) => mockVerificarLimite(...args) }))

const base = crearBaseFalsa()
vi.mock("@/lib/prisma", () => ({ prisma: base.prisma }))

const pedido = (ruta: string, consulta = "mes=2026-10") =>
  ({ url: `http://localhost/api/contador/${ruta}?${consulta}` }) as unknown as NextRequest

const AHORA = new Date("2026-12-11T15:00:00.000Z")

/** Una atención cobrada en octubre, con su línea y su pago. */
function cobrada(id: string, paidAt: string, monto: number, datos: Record<string, unknown> = {}) {
  return atencion(id, { status: "finalizada", totalCents: centavos(monto), paidAt: new Date(paidAt), ...datos })
}

/** Una liquidación consistente con los CHECK de la base: bruto = comisiones + propinas; total = bruto − adelantos ± ajustes. */
function liquidacion(id: string, memberId: string, memberName: string, datos: Record<string, unknown> = {}) {
  return {
    id,
    businessId: NEGOCIO,
    memberId,
    memberName,
    periodo: "mensual",
    desde: new Date("2026-09-01T00:00:00.000Z"),
    hasta: new Date("2026-09-30T00:00:00.000Z"),
    zona: "America/Santiago",
    estado: "pagada",
    comisionServiciosCents: centavos(80000),
    comisionProductosCents: centavos(5000),
    comisionProtesisCents: 0,
    propinasCents: centavos(3000),
    adelantosCents: centavos(10000),
    ajustesCents: centavos(-2000),
    brutoCents: centavos(88000),
    totalCents: centavos(76000),
    cerradaAt: new Date("2026-10-01T15:00:00.000Z"),
    cerradaPorId: "u-duena",
    cerradaPorNombre: "Ana Dueña",
    pagadaAt: new Date("2026-10-05T15:00:00.000Z"),
    pagadaPorId: "u-duena",
    pagadaPorNombre: "Ana Dueña",
    medioDePago: "transferencia",
    ...datos,
  }
}

function devuelto(n: string, devueltoAt: string, monto: number, datos: Record<string, unknown> = {}) {
  const ajeno = datos.businessId === OTRO_NEGOCIO
  return {
    linea: linea(`l-venta-${n}`, ajeno ? "v-ajena" : "v-sept", {
      serviceId: ajeno ? "s-ajeno" : "s-color",
      serviceName: "Paquete de 6: Color",
      priceCents: centavos(150000),
      ...(ajeno && { memberId: "m-ajeno" }),
    }),
    paquete: {
      id: `pq-${n}`,
      businessId: NEGOCIO,
      customerId: "c-maria",
      serviceId: "s-color",
      serviceName: "Color",
      sesiones: 6,
      priceCents: centavos(150000),
      valorPorSesionCents: centavos(25000),
      lineaDeVentaId: `l-venta-${n}`,
      vendidoAt: new Date("2026-09-01T15:00:00.000Z"),
      devueltoAt: new Date(devueltoAt),
      devueltoCents: centavos(monto),
      devueltoMedio: "efectivo",
      devueltoPorId: "u-duena",
      devueltoPorNombre: "Ana Dueña",
      ...datos,
    },
  }
}

function escenario() {
  const datos = datosBase()
  const dev = devuelto("ok", "2026-10-20T14:00:00.000Z", 3000)
  const devAjena = devuelto("ajena", "2026-10-20T14:00:00.000Z", 90000, { businessId: OTRO_NEGOCIO, customerId: "c-ajeno", serviceId: "s-ajeno" })
  const devFuera = devuelto("fuera", "2026-11-01T03:00:00.000Z", 70000)
  base.reiniciar({
    ...datos,
    visit: [
      cobrada("a-efectivo", "2026-10-06T13:00:00.000Z", 8000),
      // Con producto, dos medios y propina.
      cobrada("a-mixta", "2026-10-07T13:00:00.000Z", 20000, { customerName: 'Beto "el jefe"', customerId: "c-beto" }),
      // 31 de octubre, 23:30 en Santiago: es octubre aunque en UTC ya sea noviembre.
      cobrada("a-borde", "2026-11-01T02:30:00.000Z", 5000),
      // 1 de noviembre 00:00 en Santiago: ya es noviembre.
      cobrada("a-noviembre", "2026-11-01T03:00:00.000Z", 9999),
      // 30 de septiembre 23:59 en Santiago.
      cobrada("a-septiembre", "2026-10-01T02:59:00.000Z", 7777),
      atencion("a-abierta"),
      atencion("a-anulada", { status: "anulada", totalCents: centavos(1234), paidAt: new Date("2026-10-08T13:00:00.000Z"), voidedAt: new Date("2026-10-09T13:00:00.000Z") }),
      cobrada("a-ajena", "2026-10-06T13:00:00.000Z", 99999, { businessId: OTRO_NEGOCIO, customerId: "c-ajeno", customerName: "Ajena" }),
      atencion("v-sept", { status: "finalizada", totalCents: centavos(150000), paidAt: new Date("2026-09-01T15:00:00.000Z") }),
      atencion("v-ajena", { businessId: OTRO_NEGOCIO, customerId: "c-ajeno", status: "finalizada", totalCents: 1, paidAt: new Date("2026-09-01T15:00:00.000Z") }),
    ],
    visitService: [
      linea("l1", "a-efectivo"),
      linea("l2", "a-mixta", { priceCents: centavos(8000) }),
      lineaDeProducto("l3", "a-mixta", { priceCents: centavos(12000) }),
      linea("l4", "a-borde", { priceCents: centavos(5000) }),
      linea("l5", "a-noviembre", { priceCents: centavos(9999) }),
      linea("l6", "a-septiembre", { priceCents: centavos(7777) }),
      linea("l7", "a-anulada", { priceCents: centavos(1234) }),
      linea("l8", "a-ajena", { priceCents: centavos(99999), memberId: "m-ajeno", serviceId: "s-ajeno" }),
      dev.linea,
      devAjena.linea,
      devFuera.linea,
    ],
    visitPayment: [
      pago("p1", "a-efectivo", "efectivo", 8000),
      pago("p2", "a-mixta", "tarjeta-debito", 12000),
      pago("p3", "a-mixta", "efectivo", 8000),
      pago("p4", "a-borde", "transferencia", 5000),
      pago("p5", "a-noviembre", "efectivo", 9999),
      pago("p6", "a-septiembre", "efectivo", 7777),
      pago("p7", "a-anulada", "efectivo", 1234),
      pago("p8", "a-ajena", "efectivo", 99999),
    ],
    propinaDeAtencion: [propina("t1", "a-mixta", { method: "efectivo", amountCents: centavos(1000) })],
    paqueteDeCliente: [dev.paquete, devAjena.paquete, devFuera.paquete],
    liquidacion: [
      liquidacion("liq-carla", "m-carla", "Carla Profesional"),
      // Pagada en noviembre: no es de octubre.
      liquidacion("liq-pedro-nov", "m-pedro", "Pedro Profesional", {
        desde: new Date("2026-10-01T00:00:00.000Z"),
        hasta: new Date("2026-10-31T00:00:00.000Z"),
        pagadaAt: new Date("2026-11-01T03:00:00.000Z"),
      }),
      // Cerrada y sin pagar: no es un pago.
      liquidacion("liq-cerrada", "m-pedro", "Pedro Profesional", {
        estado: "cerrada",
        pagadaAt: null,
        pagadaPorId: null,
        pagadaPorNombre: null,
        medioDePago: null,
        desde: new Date("2026-08-01T00:00:00.000Z"),
        hasta: new Date("2026-08-31T00:00:00.000Z"),
      }),
      liquidacion("liq-ajena", "m-ajeno", "Carla Ajena", { businessId: OTRO_NEGOCIO, totalCents: centavos(76000) }),
    ],
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(AHORA)
  escenario()
})

afterEach(() => {
  vi.useRealTimers()
})

const RUTAS = {
  cobros: () => import("./cobros/route"),
  "pagos-a-profesionales": () => import("./pagos-a-profesionales/route"),
  devoluciones: () => import("./devoluciones/route"),
}

async function descargar(ruta: keyof typeof RUTAS, sesion: unknown, consulta?: string) {
  const { GET } = await RUTAS[ruta]()
  mockGetServerSession.mockResolvedValueOnce(sesion)
  return GET(pedido(ruta, consulta))
}

/** Los bytes del CSV: empiezan con el BOM de UTF-8 (`res.text()` lo descartaría sin avisar). */
async function textoConBom(res: Response) {
  const bytes = new Uint8Array(await res.arrayBuffer())
  expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
  return new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes)
}

/** El CSV sin BOM, leído de vuelta: filas de celdas. */
async function filasDe(res: Response) {
  return leerCsv((await textoConBom(res)).slice(1))
}

describe("GET /api/contador/cobros", () => {
  it("una fila por pago de octubre, en la hora del negocio, con BOM y ';' (Excel en español)", async () => {
    const res = await descargar("cobros", sesiones.dueña)

    expect(res.status).toBe(200)
    expect(res.headers.get("Content-Type")).toBe("text/csv; charset=utf-8")
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="cobros-2026-10.csv"')
    expect(res.headers.get("Cache-Control")).toBe("no-store")
    const filas = await filasDe(res)

    expect(filas[0]).toEqual(["Fecha y hora del cobro", "N° de atención", "Cliente", "Servicios", "Productos", "Profesionales", "Medio de pago", "Monto cobrado (pesos)", "Propina (pesos)", "Estado"])
    expect(filas.slice(1).map((fila) => [fila[0], fila[1], fila[6], fila[7], fila[8]])).toEqual([
      ["2026-10-06 10:00", "1", "Efectivo", "8000", "0"],
      ["2026-10-07 10:00", "2", "Tarjeta de débito", "12000", "0"],
      ["2026-10-07 10:00", "2", "Efectivo", "8000", "1000"],
      // El 31 de octubre a las 23:30: octubre, aunque en UTC sea el 1 de noviembre.
      ["2026-10-31 23:30", "3", "Transferencia", "5000", "0"],
    ])
    // Producto aparte de servicio; el nombre con comillas se lee igual.
    expect(filas[2][2]).toBe('Beto "el jefe"')
    expect(filas[2][3]).toBe("Corte")
    expect(filas[2][4]).toBe("Shampoo")
  })

  it("no trae lo de noviembre ni septiembre, ni lo anulado, ni lo abierto, ni nada de otro negocio", async () => {
    const texto = await (await descargar("cobros", sesiones.dueña)).text()
    for (const ajeno of ["9999", "7777", "1234", "99999", "Ajena"]) expect(texto).not.toContain(ajeno)
  })

  it("el encargado también lo descarga (ve los ingresos)", async () => {
    const res = await descargar("cobros", sesiones.encargado)
    expect(res.status).toBe(200)
  })

  it("un profesional, o sin sesión, recibe 401 y no se consulta nada", async () => {
    for (const sesion of [sesiones.carla, sesiones.sinMiembro, null]) {
      const res = await descargar("cobros", sesion)
      expect(res.status).toBe(401)
    }
    expect(mockVerificarLimite).not.toHaveBeenCalled()
  })

  it("usa el límite de exportación del negocio, y responde 429 si se pasó", async () => {
    await descargar("cobros", sesiones.dueña)
    expect(mockVerificarLimite).toHaveBeenCalledWith("exportacion", `negocio:${NEGOCIO}`)

    mockVerificarLimite.mockResolvedValueOnce({ permitido: false, restantes: 0 })
    expect((await descargar("cobros", sesiones.dueña)).status).toBe(429)
  })

  it("el dueño del otro negocio sólo ve lo suyo", async () => {
    const texto = await (await descargar("cobros", sesiones.dueñoAjeno)).text()
    expect(texto).toContain("99999")
    expect(texto).not.toContain("8000")
    expect(texto).not.toContain("Beto")
  })

  it("sin ?mes= baja el último mes cerrado (noviembre) y rechaza meses inválidos o futuros", async () => {
    const res = await descargar("cobros", sesiones.dueña, "")
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="cobros-2026-11.csv"')
    const filas = await filasDe(res)
    expect(filas.slice(1).map((fila) => fila[7])).toEqual(["9999"])

    for (const mes of ["2026-13", "hola", "2027-01"]) {
      expect((await descargar("cobros", sesiones.dueña, `mes=${mes}`)).status).toBe(400)
    }
  })

  it("un mes sin cobros baja sólo la cabecera, sin romper", async () => {
    const filas = await filasDe(await descargar("cobros", sesiones.dueña, "mes=2026-01"))
    expect(filas).toHaveLength(1)
  })
})

describe("GET /api/contador/pagos-a-profesionales", () => {
  it("una fila por liquidación pagada en el mes, con montos congelados, fecha de pago y medio", async () => {
    const res = await descargar("pagos-a-profesionales", sesiones.dueña)

    expect(res.status).toBe(200)
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="pagos-a-profesionales-2026-10.csv"')
    const filas = await filasDe(res)
    expect(filas[0][0]).toBe("Profesional")
    expect(filas).toHaveLength(2)
    expect(filas[1]).toEqual(["Carla Profesional", "2026-09-01", "2026-09-30", "80000", "5000", "3000", "88000", "10000", "0", "2000", "76000", "2026-10-05 12:00", "Transferencia"])
  })

  it("la pagada el 1 de noviembre a las 00:00 del negocio es de noviembre", async () => {
    const filas = await filasDe(await descargar("pagos-a-profesionales", sesiones.dueña, "mes=2026-11"))
    expect(filas.slice(1).map((fila) => fila[0])).toEqual(["Pedro Profesional"])
  })

  it("el encargado recibe 401: es lo que gana cada persona y sólo lo ve la dueña", async () => {
    expect((await descargar("pagos-a-profesionales", sesiones.encargado)).status).toBe(401)
    expect((await descargar("pagos-a-profesionales", sesiones.carla)).status).toBe(401)
    expect((await descargar("pagos-a-profesionales", null)).status).toBe(401)
  })

  it("no trae liquidaciones de otro negocio", async () => {
    const texto = await (await descargar("pagos-a-profesionales", sesiones.dueña)).text()
    expect(texto).not.toContain("Carla Ajena")
    const delOtro = await (await descargar("pagos-a-profesionales", sesiones.dueñoAjeno)).text()
    expect(delOtro).toContain("Carla Ajena")
    expect(delOtro).not.toContain("Carla Profesional")
  })
})

describe("GET /api/contador/devoluciones", () => {
  it("una fila por devolución del mes, del negocio de la sesión", async () => {
    const res = await descargar("devoluciones", sesiones.dueña)

    expect(res.status).toBe(200)
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="devoluciones-2026-10.csv"')
    const filas = await filasDe(res)
    expect(filas).toHaveLength(2)
    expect(filas[1]).toEqual(["2026-10-20 11:00", "María González", "Color", "6", "150000", "3000", "Efectivo", "Ana Dueña"])
  })

  it("la devuelta el 1 de noviembre 00:00 del negocio no es de octubre; el encargado puede, el profesional no", async () => {
    expect(((await filasDe(await descargar("devoluciones", sesiones.encargado)))).length).toBe(2)
    expect((await descargar("devoluciones", sesiones.carla)).status).toBe(401)
    const noviembre = await filasDe(await descargar("devoluciones", sesiones.dueña, "mes=2026-11"))
    expect(noviembre.slice(1).map((fila) => fila[5])).toEqual(["70000"])
  })
})
