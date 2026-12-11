import { describe, it, expect, vi, beforeEach } from "vitest"
import { crearBaseFalsa } from "@/pruebas/base-falsa"
import { NEGOCIO, OTRO_NEGOCIO, atencion, centavos, datosBase, linea, pago, propina } from "@/pruebas/datos"
import { actorDeSesion } from "@/lib/permisos"
import { sesiones } from "@/pruebas/datos"

const base = crearBaseFalsa()
vi.mock("@/lib/prisma", () => ({ prisma: base.prisma }))

// Después del mock de la base: el módulo la importa al cargarse.
const leerResumenDelMes = async (...args: Parameters<typeof import("./reporte-del-contador-servidor").leerResumenDelMes>) =>
  (await import("./reporte-del-contador-servidor")).leerResumenDelMes(...args)

const ZONA = "America/Santiago"
const actor = (sesion: unknown) => actorDeSesion(sesion as Parameters<typeof actorDeSesion>[0])!

function liquidacion(id: string, memberId: string, memberName: string, datos: Record<string, unknown> = {}) {
  return {
    id,
    businessId: NEGOCIO,
    memberId,
    memberName,
    periodo: "mensual",
    desde: new Date("2026-09-01T00:00:00.000Z"),
    hasta: new Date("2026-09-30T00:00:00.000Z"),
    zona: ZONA,
    estado: "cerrada",
    comisionServiciosCents: centavos(10000),
    comisionProductosCents: 0,
    comisionProtesisCents: 0,
    propinasCents: 0,
    adelantosCents: 0,
    ajustesCents: 0,
    brutoCents: centavos(10000),
    totalCents: centavos(10000),
    cerradaAt: new Date("2026-10-01T15:00:00.000Z"),
    cerradaPorId: "u-duena",
    cerradaPorNombre: "Ana Dueña",
    ...datos,
  }
}

const pagada = { estado: "pagada", pagadaAt: new Date("2026-10-05T15:00:00.000Z"), pagadaPorId: "u-duena", pagadaPorNombre: "Ana Dueña", medioDePago: "efectivo" }

function cierre(id: string, fecha: string, diferencia: number, businessId = NEGOCIO) {
  const esperado = centavos(10000)
  return {
    id,
    businessId,
    desde: new Date(`${fecha}T03:00:00.000Z`),
    hasta: new Date(`${fecha}T22:00:00.000Z`),
    fecha: new Date(fecha),
    zona: ZONA,
    fondoInicialCents: 0,
    efectivoCobradoCents: esperado,
    propinasEfectivoCents: 0,
    efectivoEsperadoCents: esperado,
    efectivoContadoCents: esperado + centavos(diferencia),
    diferenciaCents: centavos(diferencia),
    cerradoPorId: "u-duena",
    cerradoPorNombre: "Ana Dueña",
  }
}

beforeEach(() => {
  const datos = datosBase()
  base.reiniciar({
    ...datos,
    visit: [
      atencion("a1", { status: "finalizada", totalCents: centavos(8000), paidAt: new Date("2026-10-06T13:00:00.000Z") }),
      atencion("a-borde", { status: "finalizada", totalCents: centavos(5000), paidAt: new Date("2026-11-01T02:30:00.000Z") }),
      atencion("a-nov", { status: "finalizada", totalCents: centavos(4000), paidAt: new Date("2026-11-01T03:00:00.000Z") }),
      atencion("a-ajena", { businessId: OTRO_NEGOCIO, customerId: "c-ajeno", status: "finalizada", totalCents: centavos(77000), paidAt: new Date("2026-10-06T13:00:00.000Z") }),
    ],
    visitService: [
      linea("l1", "a1", { priceCents: centavos(8000) }),
      linea("l2", "a-borde", { priceCents: centavos(5000) }),
      linea("l3", "a-nov", { priceCents: centavos(4000) }),
      linea("l4", "a-ajena", { priceCents: centavos(77000), memberId: "m-ajeno", serviceId: "s-ajeno" }),
    ],
    visitPayment: [
      pago("p1", "a1", "efectivo", 8000),
      pago("p2", "a-borde", "transferencia", 5000),
      pago("p3", "a-nov", "efectivo", 4000),
      pago("p4", "a-ajena", "efectivo", 77000),
    ],
    propinaDeAtencion: [propina("t1", "a1")],
    liquidacion: [
      liquidacion("pagada-oct", "m-carla", "Carla Profesional", pagada),
      // Cerrada en octubre y pagada en noviembre: al terminar octubre estaba pendiente.
      liquidacion("pagada-nov", "m-pedro", "Pedro Profesional", { ...pagada, pagadaAt: new Date("2026-11-03T15:00:00.000Z"), totalCents: centavos(30000), brutoCents: centavos(30000), comisionServiciosCents: centavos(30000), desde: new Date("2026-10-01T00:00:00.000Z"), hasta: new Date("2026-10-31T00:00:00.000Z") }),
      // Cerrada y todavía sin pagar.
      liquidacion("cerrada", "m-carla", "Carla Profesional", { cerradaAt: new Date("2026-10-20T15:00:00.000Z"), desde: new Date("2026-08-01T00:00:00.000Z"), hasta: new Date("2026-08-31T00:00:00.000Z"), totalCents: centavos(20000), brutoCents: centavos(20000), comisionServiciosCents: centavos(20000) }),
      // Cerrada después de terminado octubre: no estaba pendiente al cierre.
      liquidacion("cerrada-nov", "m-pedro", "Pedro Profesional", { cerradaAt: new Date("2026-11-02T15:00:00.000Z"), desde: new Date("2026-07-01T00:00:00.000Z"), hasta: new Date("2026-07-31T00:00:00.000Z") }),
      liquidacion("ajena", "m-ajeno", "Carla Ajena", { businessId: OTRO_NEGOCIO, ...pagada, totalCents: centavos(555000), brutoCents: centavos(555000), comisionServiciosCents: centavos(555000) }),
    ],
    cierreDeCaja: [
      cierre("c1", "2026-10-10", -500),
      cierre("c2", "2026-10-31", 200),
      cierre("c-sept", "2026-09-30", -9000),
      cierre("c-nov", "2026-11-01", 9000),
      cierre("c-ajeno", "2026-10-10", 123, OTRO_NEGOCIO),
    ],
  })
})

describe("leerResumenDelMes", () => {
  it("la dueña ve todo el mes de su negocio y nada de otro", async () => {
    const { resumen, truncado } = (await leerResumenDelMes(actor(sesiones.dueña), "2026-10", ZONA))!

    expect(truncado).toBe(false)
    // 8.000 + 5.000 (el del 31 a las 23:30, que en UTC ya es noviembre); no el de las 00:00 de noviembre ni el del otro negocio.
    expect(resumen.ingresos.totalCents).toBe(centavos(13000))
    expect(resumen.ingresos.atenciones).toBe(2)
    expect(resumen.ingresos.porMedio.map((m) => [m.medio, m.cents])).toEqual([
      ["efectivo", centavos(8000)],
      ["transferencia", centavos(5000)],
    ])
    expect(resumen.propinas.totalCents).toBe(centavos(2000))
    expect(resumen.cierresDeCaja).toEqual({ cantidad: 2, diferenciaCents: centavos(-300) })
    expect(resumen.pagosAProfesionales!.pagado).toMatchObject({ cantidad: 1, totalCents: centavos(10000) })
    // Al terminar octubre seguían sin pagar: la que se pagó el 3 de noviembre y la que sigue cerrada. No la cerrada en noviembre.
    expect(resumen.pagosAProfesionales!.pendiente).toMatchObject({ cantidad: 2, totalCents: centavos(50000) })
    expect(JSON.stringify(resumen)).not.toContain("Ajena")
  })

  it("noviembre arranca a las 00:00 del negocio", async () => {
    const { resumen } = (await leerResumenDelMes(actor(sesiones.dueña), "2026-11", ZONA))!
    expect(resumen.ingresos.totalCents).toBe(centavos(4000))
    expect(resumen.cierresDeCaja).toEqual({ cantidad: 1, diferenciaCents: centavos(9000) })
  })

  it("el encargado ve los ingresos pero no los pagos a profesionales (null, no ceros)", async () => {
    const { resumen } = (await leerResumenDelMes(actor(sesiones.encargado), "2026-10", ZONA))!
    expect(resumen.ingresos.totalCents).toBe(centavos(13000))
    expect(resumen.cierresDeCaja.cantidad).toBe(2)
    expect(resumen.pagosAProfesionales).toBeNull()
  })

  it("el profesional no recibe nada", async () => {
    expect(await leerResumenDelMes(actor(sesiones.carla), "2026-10", ZONA)).toBeNull()
    expect(await leerResumenDelMes(actor(sesiones.sinMiembro), "2026-10", ZONA)).toBeNull()
  })

  it("el dueño del otro negocio sólo ve lo suyo", async () => {
    const { resumen } = (await leerResumenDelMes(actor(sesiones.dueñoAjeno), "2026-10", ZONA))!
    expect(resumen.ingresos.totalCents).toBe(centavos(77000))
    expect(resumen.pagosAProfesionales!.pagado.totalCents).toBe(centavos(555000))
    expect(resumen.cierresDeCaja).toEqual({ cantidad: 1, diferenciaCents: centavos(123) })
  })

  it("un mes sin movimientos da ceros, sin romper", async () => {
    const { resumen } = (await leerResumenDelMes(actor(sesiones.dueña), "2026-01", ZONA))!
    expect(resumen.sinMovimientos).toBe(true)
    expect(resumen.ingresos.totalCents).toBe(0)
    expect(resumen.pagosAProfesionales!.pagado.cantidad).toBe(0)
  })
})
