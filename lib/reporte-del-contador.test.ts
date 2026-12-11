import { describe, it, expect } from "vitest"
import { leerCsv, escribirCsv } from "@/lib/csv"
import { vocabularioDe } from "@/lib/vocabulario"
import {
  cabeceraDeCobros,
  diasDelMes,
  esMes,
  filasDeCobros,
  filasDeDevoluciones,
  filasDePagos,
  leerMesPedido,
  mesAnterior,
  mesEnCurso,
  mesSiguiente,
  mesesParaElegir,
  nombreDelMes,
  rangoDelMes,
  resumirMes,
  type CobroDelMes,
  type DevolucionDelMes,
  type LineaCobrada,
  type LiquidacionDelMes,
} from "./reporte-del-contador"

const ZONA = "America/Santiago"
const c = (pesos: number) => Math.round(pesos * 100)

function linea(datos: Partial<LineaCobrada> = {}): LineaCobrada {
  return {
    serviceId: "s-corte",
    productId: null,
    serviceName: "Corte",
    memberId: "m-carla",
    byOwner: false,
    professionalName: "Carla Profesional",
    priceCents: c(8000),
    tipo: "servicio",
    usoDePaquete: null,
    paqueteVendido: null,
    ...datos,
  }
}

function cobro(id: string, datos: Partial<CobroDelMes> = {}): CobroDelMes {
  return {
    id,
    customerName: "María González",
    paidAt: new Date("2026-10-06T13:00:00.000Z"),
    totalCents: c(8000),
    services: [linea()],
    payments: [{ method: "efectivo", amountCents: c(8000) }],
    propinas: [],
    ...datos,
  }
}

const sinLiquidaciones = null
const base = { mes: "2026-10", devoluciones: [], liquidaciones: sinLiquidaciones, cierresDeCaja: [] }

describe("meses", () => {
  it("valida el formato", () => {
    expect(esMes("2026-10")).toBe(true)
    expect(esMes("2026-13")).toBe(false)
    expect(esMes("2026-00")).toBe(false)
    expect(esMes("2026-1")).toBe(false)
    expect(esMes("2026-10-01")).toBe(false)
    expect(esMes(null)).toBe(false)
  })

  it("mes anterior y siguiente cruzan el año", () => {
    expect(mesAnterior("2026-01")).toBe("2025-12")
    expect(mesSiguiente("2026-12")).toBe("2027-01")
    expect(mesSiguiente("2026-10")).toBe("2026-11")
  })

  it("el mes en curso es el del negocio, no el de UTC", () => {
    // 1 de noviembre 00:30 UTC es todavía 31 de octubre en Santiago.
    expect(mesEnCurso(new Date("2026-11-01T00:30:00.000Z"), ZONA)).toBe("2026-10")
    expect(mesEnCurso(new Date("2026-11-01T03:00:00.000Z"), ZONA)).toBe("2026-11")
  })

  it("sin mes pedido, el último mes cerrado; el actual se acepta, el futuro no", () => {
    const hoy = new Date("2026-12-11T15:00:00.000Z")
    expect(leerMesPedido(null, hoy, ZONA)).toEqual({ ok: true, mes: "2026-11", enCurso: false })
    expect(leerMesPedido("", hoy, ZONA)).toEqual({ ok: true, mes: "2026-11", enCurso: false })
    expect(leerMesPedido("2026-12", hoy, ZONA)).toEqual({ ok: true, mes: "2026-12", enCurso: true })
    expect(leerMesPedido("2027-01", hoy, ZONA).ok).toBe(false)
    expect(leerMesPedido("hola", hoy, ZONA).ok).toBe(false)
  })

  it("ofrece el mes en curso marcado y los 12 anteriores", () => {
    const meses = mesesParaElegir(new Date("2026-12-11T15:00:00.000Z"), ZONA)
    expect(meses).toHaveLength(13)
    expect(meses[0]).toEqual({ valor: "2026-12", texto: "diciembre de 2026 (en curso)", enCurso: true })
    expect(meses[1]).toMatchObject({ valor: "2026-11", texto: "noviembre de 2026", enCurso: false })
    expect(meses[12].valor).toBe("2025-12")
  })

  it("el rango del mes va de las 00:00 del día 1 del negocio a las 00:00 del 1 siguiente", () => {
    // Octubre de 2026 en Santiago: UTC-3 (horario de verano).
    expect(rangoDelMes("2026-10", ZONA)).toEqual({
      desde: new Date("2026-10-01T03:00:00.000Z"),
      hasta: new Date("2026-11-01T03:00:00.000Z"),
    })
    // Diciembre pasa de año.
    expect(rangoDelMes("2026-12", ZONA).hasta).toEqual(new Date("2027-01-01T03:00:00.000Z"))
  })

  it("23:30 del último día en la zona del negocio cae en ese mes aunque en UTC sea el siguiente", () => {
    const { desde, hasta } = rangoDelMes("2026-10", ZONA)
    const ultimoMinuto = new Date("2026-11-01T02:30:00.000Z") // 31 de octubre, 23:30 en Santiago
    const primerDeNoviembre = new Date("2026-11-01T03:00:00.000Z") // 1 de noviembre, 00:00
    expect(ultimoMinuto >= desde && ultimoMinuto < hasta).toBe(true)
    expect(primerDeNoviembre < hasta).toBe(false)
  })

  it("días del mes y nombre", () => {
    expect(diasDelMes("2026-02")).toEqual({ primero: "2026-02-01", ultimo: "2026-02-28", siguiente: "2026-03-01" })
    expect(diasDelMes("2026-12").ultimo).toBe("2026-12-31")
    expect(nombreDelMes("2026-03")).toBe("marzo de 2026")
  })
})

describe("resumirMes", () => {
  it("un mes sin movimientos da ceros y no rompe", () => {
    const resumen = resumirMes({ ...base, cobros: [], liquidaciones: { pagadas: [], pendientes: [] } })
    expect(resumen.sinMovimientos).toBe(true)
    expect(resumen.ingresos).toEqual({ totalCents: 0, atenciones: 0, porMedio: [] })
    expect(resumen.ventas).toEqual({ serviciosCents: 0, productosCents: 0, paquetesCents: 0, otrosCents: 0 })
    expect(resumen.paquetes).toMatchObject({ vendidos: 0, vendidosCents: 0, devoluciones: 0, devueltoCents: 0, devueltoPorMedio: [] })
    expect(resumen.propinas).toEqual({ cantidad: 0, totalCents: 0, porMedio: [] })
    expect(resumen.cierresDeCaja).toEqual({ cantidad: 0, diferenciaCents: 0 })
    expect(resumen.pagosAProfesionales?.pagado).toMatchObject({ totalCents: 0, cantidad: 0, porProfesional: [], liquidaciones: [] })
    expect(resumen.pagosAProfesionales?.pendiente).toMatchObject({ totalCents: 0, cantidad: 0 })
  })

  it("suma lo cobrado por medio de pago y cuenta las atenciones", () => {
    const resumen = resumirMes({
      ...base,
      cobros: [
        cobro("a"),
        cobro("b", { totalCents: c(20000), services: [linea({ priceCents: c(20000) })], payments: [{ method: "tarjeta-debito", amountCents: c(12000) }, { method: "efectivo", amountCents: c(8000) }] }),
        cobro("c", { totalCents: c(5000), services: [linea({ priceCents: c(5000) })], payments: [{ method: "transferencia", amountCents: c(5000) }] }),
      ],
    })
    expect(resumen.ingresos.totalCents).toBe(c(33000))
    expect(resumen.ingresos.atenciones).toBe(3)
    expect(resumen.ingresos.porMedio).toEqual([
      { medio: "tarjeta-debito", nombre: "Tarjeta de débito", cents: c(12000) },
      { medio: "efectivo", nombre: "Efectivo", cents: c(16000) },
      { medio: "transferencia", nombre: "Transferencia", cents: c(5000) },
    ].sort((a, b) => b.cents - a.cents))
  })

  it("las devoluciones de paquetes restan del total y de su medio; el medio interno 'paquete' no cuenta", () => {
    const devolucion: DevolucionDelMes = {
      devueltoAt: new Date("2026-10-20T14:00:00.000Z"),
      devueltoCents: c(3000),
      devueltoMedio: "efectivo",
      serviceId: "s-color",
      serviceName: "Color",
      clienteNombre: "María González",
      sesiones: 6,
      priceCents: c(150000),
      devueltoPorNombre: "Ana Dueña",
    }
    const resumen = resumirMes({
      ...base,
      devoluciones: [devolucion],
      cobros: [
        cobro("a"),
        // Una sesión pagada con paquete: el total congelado es 25.000, pero 25.000 se pagaron con el paquete.
        cobro("b", {
          totalCents: c(25000),
          services: [linea({ serviceId: "s-color", serviceName: "Color", priceCents: c(25000), usoDePaquete: { id: "uso" } })],
          payments: [{ method: "paquete", amountCents: c(25000) }],
        }),
      ],
    })
    expect(resumen.ingresos.totalCents).toBe(c(8000) - c(3000))
    expect(resumen.ingresos.porMedio).toEqual([{ medio: "efectivo", nombre: "Efectivo", cents: c(8000) - c(3000) }])
    expect(resumen.ingresos.porMedio.some((m) => m.medio === "paquete")).toBe(false)
    expect(resumen.paquetes).toMatchObject({ devoluciones: 1, devueltoCents: c(3000) })
    expect(resumen.paquetes.devueltoPorMedio).toEqual([{ medio: "efectivo", nombre: "Efectivo", cents: c(3000) }])
    // La sesión usada no suma a servicios (vale 0 ese día).
    expect(resumen.ventas.serviciosCents).toBe(c(8000))
  })

  it("la venta de un paquete es ingreso del día y va en su propia línea", () => {
    const resumen = resumirMes({
      ...base,
      cobros: [
        cobro("venta", {
          totalCents: c(150000),
          services: [linea({ serviceName: "Paquete de 6 sesiones: Color", priceCents: c(150000), paqueteVendido: { id: "pq" } })],
          payments: [{ method: "transferencia", amountCents: c(150000) }],
        }),
      ],
    })
    expect(resumen.ingresos.totalCents).toBe(c(150000))
    expect(resumen.paquetes).toMatchObject({ vendidos: 1, vendidosCents: c(150000) })
    expect(resumen.ventas).toMatchObject({ serviciosCents: 0, paquetesCents: c(150000), otrosCents: 0 })
  })

  it("las propinas van aparte, por medio, y no suman a los ingresos", () => {
    const resumen = resumirMes({
      ...base,
      cobros: [
        cobro("a", { propinas: [{ method: "efectivo", amountCents: c(2000) }] }),
        cobro("b", { propinas: [{ method: "tarjeta-credito", amountCents: c(1500) }, { method: "efectivo", amountCents: c(500) }] }),
      ],
    })
    expect(resumen.ingresos.totalCents).toBe(c(16000))
    expect(resumen.propinas.cantidad).toBe(3)
    expect(resumen.propinas.totalCents).toBe(c(4000))
    expect(resumen.propinas.porMedio).toEqual([
      { medio: "efectivo", nombre: "Efectivo", cents: c(2500) },
      { medio: "tarjeta-credito", nombre: "Tarjeta de crédito", cents: c(1500) },
    ])
  })

  it("separa productos de servicios, aunque el producto ya no esté en el catálogo", () => {
    const resumen = resumirMes({
      ...base,
      cobros: [
        cobro("a", {
          totalCents: c(20000),
          services: [
            linea(),
            linea({ serviceId: null, productId: "p-shampoo", serviceName: "Shampoo", tipo: "producto", priceCents: c(7000) }),
            linea({ serviceId: null, productId: null, serviceName: "Tónico", tipo: "producto", priceCents: c(5000) }),
          ],
          payments: [{ method: "efectivo", amountCents: c(20000) }],
        }),
      ],
    })
    expect(resumen.ventas).toMatchObject({ serviciosCents: c(8000), productosCents: c(12000), paquetesCents: 0, otrosCents: 0 })
    expect(resumen.ventas.serviciosCents + resumen.ventas.productosCents).toBe(resumen.ingresos.totalCents)
  })

  it("pagos a profesionales: lo pagado en el mes y lo pendiente, por persona", () => {
    const liquidacion = (id: string, memberId: string, memberName: string, total: number, datos: Partial<LiquidacionDelMes> = {}): LiquidacionDelMes => ({
      id,
      memberId,
      memberName,
      periodo: "mensual",
      desde: new Date("2026-09-01T00:00:00.000Z"),
      hasta: new Date("2026-09-30T00:00:00.000Z"),
      estado: "pagada",
      comisionServiciosCents: c(total),
      comisionProductosCents: 0,
      comisionProtesisCents: 0,
      propinasCents: 0,
      adelantosCents: 0,
      ajustesCents: 0,
      brutoCents: c(total),
      totalCents: c(total),
      cerradaAt: new Date("2026-10-01T15:00:00.000Z"),
      pagadaAt: new Date("2026-10-05T15:00:00.000Z"),
      medioDePago: "transferencia",
      ...datos,
    })
    const resumen = resumirMes({
      ...base,
      cobros: [],
      liquidaciones: {
        pagadas: [liquidacion("l1", "m-carla", "Carla", 100000), liquidacion("l2", "m-pedro", "Pedro", 60000), liquidacion("l3", "m-carla", "Carla", 40000)],
        pendientes: [liquidacion("l4", "m-pedro", "Pedro", 30000, { estado: "cerrada", pagadaAt: null, medioDePago: null })],
      },
    })
    const pagos = resumen.pagosAProfesionales!
    expect(pagos.pagado.totalCents).toBe(c(200000))
    expect(pagos.pagado.porProfesional).toEqual([
      { clave: "miembro:m-carla", nombre: "Carla", cantidad: 2, totalCents: c(140000) },
      { clave: "miembro:m-pedro", nombre: "Pedro", cantidad: 1, totalCents: c(60000) },
    ])
    expect(pagos.pagado.liquidaciones).toHaveLength(3)
    expect(pagos.pendiente).toMatchObject({ cantidad: 1, totalCents: c(30000) })
    expect(resumen.sinMovimientos).toBe(false)
  })

  it("quien no ve los pagos a profesionales recibe null, no ceros", () => {
    expect(resumirMes({ ...base, cobros: [cobro("a")] }).pagosAProfesionales).toBeNull()
  })

  it("cierres de caja: cuántos y la diferencia total", () => {
    const resumen = resumirMes({ ...base, cobros: [], cierresDeCaja: [{ diferenciaCents: c(-500) }, { diferenciaCents: c(200) }, { diferenciaCents: 0 }] })
    expect(resumen.cierresDeCaja).toEqual({ cantidad: 3, diferenciaCents: c(-300) })
    expect(resumen.sinMovimientos).toBe(false)
  })
})

describe("planilla de cobros", () => {
  const palabras = vocabularioDe(null).palabras

  it("una fila por pago, con la hora del negocio, N° de atención, monto y propina", () => {
    const filas = filasDeCobros(
      [
        cobro("a", {
          // 31 de octubre 23:30 en Santiago (02:30 UTC del 1 de noviembre).
          paidAt: new Date("2026-11-01T02:30:00.000Z"),
          totalCents: c(20000),
          services: [linea(), linea({ serviceName: "Color", professionalName: "Pedro Profesional", priceCents: c(12000) })],
          payments: [{ method: "tarjeta-debito", amountCents: c(12000) }, { method: "efectivo", amountCents: c(8000) }],
          propinas: [{ method: "efectivo", amountCents: c(1000) }],
        }),
        cobro("b", { paidAt: new Date("2026-10-06T13:00:00.000Z") }),
      ],
      ZONA,
      palabras
    )
    expect(filas[0]).toEqual(cabeceraDeCobros(palabras))
    expect(filas[0]).toEqual(["Fecha y hora del cobro", "N° de atención", "Cliente", "Servicios", "Productos", "Profesionales", "Medio de pago", "Monto cobrado (pesos)", "Propina (pesos)", "Estado"])
    // "b" es anterior: va primero y es la atención 1.
    expect(filas[1]).toEqual(["2026-10-06 10:00", "1", "María González", "Corte", "", "Carla Profesional", "Efectivo", "8000", "0", "Cobrada"])
    expect(filas[2]).toEqual(["2026-10-31 23:30", "2", "María González", "Corte, Color", "", "Carla Profesional, Pedro Profesional", "Tarjeta de débito", "12000", "0", "Cobrada"])
    // La propina de efectivo va con el pago en efectivo.
    expect(filas[3].slice(6, 9)).toEqual(["Efectivo", "8000", "1000"])
    expect(filas[3][1]).toBe("2")
  })

  it("excluye el medio 'paquete', marca las sesiones con paquete y muestra la venta de un paquete como fila normal", () => {
    const filas = filasDeCobros(
      [
        cobro("uso", {
          totalCents: c(25000),
          services: [linea({ serviceName: "Color", priceCents: c(25000), usoDePaquete: { id: "u" } })],
          payments: [{ method: "paquete", amountCents: c(25000) }],
        }),
        cobro("venta", {
          totalCents: c(150000),
          services: [linea({ serviceName: "Paquete de 6 sesiones: Color", priceCents: c(150000), paqueteVendido: { id: "p" } })],
          payments: [{ method: "transferencia", amountCents: c(150000) }],
        }),
      ],
      ZONA,
      palabras
    )
    expect(filas).toHaveLength(2)
    expect(filas[1][3]).toBe("Venta de paquete: Paquete de 6 sesiones: Color")
    expect(filas[1][6]).toBe("Transferencia")
    expect(filas[1][7]).toBe("150000")
  })

  it("una propina sin un pago del mismo medio sale en su fila, con monto 0: la columna suma lo mismo que el resumen", () => {
    const cobros = [
      cobro("a", { propinas: [{ method: "transferencia", amountCents: c(700) }] }),
      cobro("solo-paquete", {
        totalCents: c(25000),
        services: [linea({ priceCents: c(25000), usoDePaquete: { id: "u" } })],
        payments: [{ method: "paquete", amountCents: c(25000) }],
        propinas: [{ method: "efectivo", amountCents: c(300) }],
      }),
    ]
    const filas = filasDeCobros(cobros, ZONA, palabras).slice(1)
    expect(filas).toHaveLength(3)
    const suma = (columna: number) => filas.reduce((total, fila) => total + Number(String(fila[columna]).replace(",", ".")), 0)
    const resumen = resumirMes({ ...base, cobros })
    expect(Math.round(suma(7) * 100)).toBe(resumen.ingresos.totalCents)
    expect(Math.round(suma(8) * 100)).toBe(resumen.propinas.totalCents)
  })

  it("usa las palabras del rubro en la cabecera", () => {
    const cabecera = filasDeCobros([], ZONA, vocabularioDe("odontologia").palabras)[0]
    expect(cabecera).toContain("Paciente")
    expect(cabecera).toContain("Prestaciones")
    expect(cabecera).toContain("Odontólogos")
  })

  it("el CSV lleva BOM, separador ';', decimales con coma, y escapa comillas y separadores", () => {
    const filas = filasDeCobros(
      [
        cobro("a", {
          customerName: 'Ana "la jefa"; Pérez, Soto',
          totalCents: 800050,
          services: [linea({ serviceName: 'Corte "premium", con lavado', priceCents: 800050 })],
          payments: [{ method: "efectivo", amountCents: 800050 }],
        }),
      ],
      ZONA,
      palabras
    )
    const csv = escribirCsv(filas)
    expect(csv.startsWith("﻿")).toBe(true)
    expect(csv).toContain("8000,5")
    expect(csv).toContain('"Ana ""la jefa""; Pérez, Soto"')
    // Se vuelve a leer igual: nada se corrió de columna.
    const leidas = leerCsv(csv.slice(1))
    expect(leidas[1][2]).toBe('Ana "la jefa"; Pérez, Soto')
    expect(leidas[1][3]).toBe('Corte "premium", con lavado')
    expect(leidas[1]).toHaveLength(leidas[0].length)
  })

  it("un cliente que se llama como una fórmula no se vuelve una fórmula", () => {
    const csv = escribirCsv(filasDeCobros([cobro("a", { customerName: '=HYPERLINK("http://x")' })], ZONA, palabras))
    expect(csv).toContain("'=HYPERLINK")
  })
})

describe("planilla de pagos a profesionales", () => {
  const liquidacion = (datos: Partial<LiquidacionDelMes> = {}): LiquidacionDelMes => ({
    id: "l1",
    memberId: "m-carla",
    memberName: "Carla Profesional",
    periodo: "mensual",
    desde: new Date("2026-09-01T00:00:00.000Z"),
    hasta: new Date("2026-09-30T00:00:00.000Z"),
    estado: "pagada",
    comisionServiciosCents: c(80000),
    comisionProductosCents: c(5000),
    comisionProtesisCents: 0,
    propinasCents: c(3000),
    adelantosCents: c(10000),
    ajustesCents: c(-2000),
    brutoCents: c(88000),
    totalCents: c(76000),
    cerradaAt: new Date("2026-10-01T15:00:00.000Z"),
    pagadaAt: new Date("2026-11-01T02:45:00.000Z"),
    medioDePago: "transferencia",
    ...datos,
  })

  it("una fila por liquidación pagada, con los montos congelados y la fecha de pago en la hora del negocio", () => {
    const filas = filasDePagos([liquidacion()], ZONA, vocabularioDe(null).palabras)
    expect(filas[0]).toEqual([
      "Profesional",
      "Período desde",
      "Período hasta",
      "Comisiones por servicios (pesos)",
      "Comisiones por productos (pesos)",
      "Propinas (pesos)",
      "Total bruto (pesos)",
      "Adelantos y vales descontados (pesos)",
      "Ajustes que suman (pesos)",
      "Ajustes que descuentan (pesos)",
      "Total pagado (pesos)",
      "Fecha y hora del pago",
      "Medio de pago",
    ])
    expect(filas[1]).toEqual(["Carla Profesional", "2026-09-01", "2026-09-30", "80000", "5000", "3000", "88000", "10000", "0", "2000", "76000", "2026-10-31 23:45", "Transferencia"])
  })

  it("un ajuste a favor va en su columna y ningún monto sale con signo (una planilla lo leería como texto)", () => {
    const filas = filasDePagos([liquidacion({ ajustesCents: c(1500) })], ZONA)
    expect(filas[1].slice(8, 10)).toEqual(["1500", "0"])
    expect(filas[1].every((celda) => !String(celda).startsWith("-"))).toBe(true)
  })

  it("una clínica ve la columna de prótesis y no la de propinas si no hubo", () => {
    const cabecera = filasDePagos([liquidacion({ propinasCents: 0 })], ZONA, vocabularioDe("odontologia").palabras, { conProtesis: true, conPropinas: false })[0]
    expect(cabecera).toContain("Comisiones por prótesis (pesos)")
    expect(cabecera).not.toContain("Propinas (pesos)")
    expect(cabecera[0]).toBe("Odontólogo")
  })
})

describe("planilla de devoluciones", () => {
  it("una fila por devolución, con el monto devuelto y el medio", () => {
    const filas = filasDeDevoluciones(
      [
        {
          devueltoAt: new Date("2026-10-20T14:00:00.000Z"),
          devueltoCents: c(3000),
          devueltoMedio: "efectivo",
          serviceId: "s-color",
          serviceName: "Color",
          clienteNombre: "María González",
          sesiones: 6,
          priceCents: c(150000),
          devueltoPorNombre: "Ana Dueña",
        },
      ],
      ZONA
    )
    expect(filas[0][0]).toBe("Fecha y hora de la devolución")
    expect(filas[1]).toEqual(["2026-10-20 11:00", "María González", "Color", "6", "150000", "3000", "Efectivo", "Ana Dueña"])
  })
})
