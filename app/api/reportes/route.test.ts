import { describe, it, expect, vi, beforeEach } from "vitest"
import { crearBaseFalsa } from "@/pruebas/base-falsa"
import {
  NEGOCIO,
  OTRO_NEGOCIO,
  atencion,
  centavos,
  datosBase,
  linea,
  lineaDeLaDueña,
  pago,
  pedido,
  sesiones,
} from "@/pruebas/datos"

const mockGetServerSession = vi.fn()

vi.mock("next-auth", () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}))

vi.mock("@/lib/auth", () => ({ authOptions: {} }))

const base = crearBaseFalsa()

vi.mock("@/lib/prisma", () => ({ prisma: base.prisma }))

/** El 6 de octubre en Santiago (UTC-3): [03:00Z del 6, 03:00Z del 7). */
const DIA = "desde=2026-10-06T03:00:00.000Z&hasta=2026-10-07T03:00:00.000Z"
const reporte = (consulta = "") =>
  pedido(`http://localhost/api/reportes?${DIA}&zona=America/Santiago${consulta ? `&${consulta}` : ""}`)

const pedro = { memberId: "m-pedro", professionalName: "Pedro Profesional" }
const color = { serviceId: "s-color", serviceName: "Color", priceCents: centavos(25000) }
const cobrada = (id: string, paidAt: string, total: number, datos: Record<string, unknown> = {}) =>
  atencion(id, { status: "finalizada", paidAt: new Date(paidAt), totalCents: centavos(total), ...datos })
const anulada = (id: string, voidedAt: string, datos: Record<string, unknown> = {}) =>
  atencion(id, { status: "anulada", voidedAt: new Date(voidedAt), ...datos })

function escenario() {
  return {
    ...datosBase(),
    appointment: [
      { id: "cita-carla", businessId: NEGOCIO, customerId: "c-maria", memberId: "m-carla", title: "Corte", status: "completada", startTime: new Date("2026-10-06T14:00:00.000Z"), endTime: new Date("2026-10-06T14:30:00.000Z") },
    ],
    visit: [
      // 10:00 en Santiago: mañana. Corte de Carla + Color de la dueña, pagado en dos medios.
      cobrada("v-manana", "2026-10-06T13:00:00.000Z", 33000),
      // 14:30: tarde. Color de Pedro.
      cobrada("v-tarde", "2026-10-06T17:30:00.000Z", 25000, { customerId: "c-beto", customerName: "Beto" }),
      // 12:00 en punto: ya es tarde. Nació de una cita de Carla, pero la atendió Pedro.
      cobrada("v-mediodia", "2026-10-06T15:00:00.000Z", 12000, { appointmentId: "cita-carla" }),
      // 20:00: noche. Lo hizo alguien que ya no está en el equipo.
      cobrada("v-noche", "2026-10-06T23:00:00.000Z", 8000),
      // 22:30 del 6 en Santiago, pero ya 7 en UTC: sigue siendo noche del día 6.
      cobrada("v-casi-medianoche", "2026-10-07T01:30:00.000Z", 25000),
      cobrada("v-de-ayer", "2026-10-05T15:00:00.000Z", 8000),
      // Se cobró a las 13:00 de Santiago y la dueña la anuló a las 15:00: no suma en lo cobrado.
      anulada("v-anulada", "2026-10-06T18:00:00.000Z", {
        paidAt: new Date("2026-10-06T16:00:00.000Z"),
        totalCents: centavos(8000),
        voidedById: "u-duena",
        voidedByName: "Ana Dueña",
        voidReason: "Cobro duplicado",
      }),
      // Se fue sin ser atendida: nunca se cobró.
      anulada("v-anulada-sin-cobrar", "2026-10-06T14:00:00.000Z", {
        voidedById: "u-encargado",
        voidedByName: "Bruno Encargado",
        customerId: "c-beto",
        customerName: "Beto",
      }),
      // La anuló alguien que ya no está en el equipo (hoy es de otro negocio):
      // su id no se resuelve, pero el nombre quedó copiado al anular.
      anulada("v-anulada-por-quien-se-fue", "2026-10-06T20:00:00.000Z", { voidedById: "u-ajeno", voidedByName: "Juan Ex Encargado" }),
      anulada("v-anulada-ayer", "2026-10-05T20:00:00.000Z", { voidedById: "u-duena", voidedByName: "Ana Dueña" }),
      anulada("v-anulada-ajena", "2026-10-06T18:00:00.000Z", {
        businessId: OTRO_NEGOCIO,
        customerId: "c-ajeno",
        voidedById: "u-otro",
        voidedByName: "Otro Dueño",
      }),
      atencion("v-abierta", { status: "en-atencion" }),
      cobrada("v-ajena", "2026-10-06T16:00:00.000Z", 9000, { businessId: OTRO_NEGOCIO, customerId: "c-ajeno" }),
    ],
    visitService: [
      linea("l-manana-carla", "v-manana"),
      lineaDeLaDueña("l-manana-duena", "v-manana", color),
      linea("l-tarde", "v-tarde", { ...pedro, ...color }),
      linea("l-mediodia", "v-mediodia", { ...pedro, priceCents: centavos(12000) }),
      linea("l-noche", "v-noche", { memberId: null, professionalName: "Juan (ya no está)" }),
      linea("l-casi-medianoche", "v-casi-medianoche", color),
      linea("l-de-ayer", "v-de-ayer"),
      linea("l-anulada", "v-anulada"),
      linea("l-anulada-sin-cobrar", "v-anulada-sin-cobrar", { ...pedro, ...color }),
      linea("l-anulada-por-quien-se-fue", "v-anulada-por-quien-se-fue"),
      linea("l-anulada-ayer", "v-anulada-ayer"),
      linea("l-anulada-ajena", "v-anulada-ajena", { memberId: "m-ajeno", serviceId: "s-ajeno" }),
      linea("l-abierta", "v-abierta"),
      linea("l-ajena", "v-ajena", { memberId: "m-ajeno", serviceId: "s-ajeno", priceCents: centavos(9000) }),
    ],
    visitPayment: [
      pago("p-manana-1", "v-manana", "efectivo", 20000),
      pago("p-manana-2", "v-manana", "tarjeta-credito", 13000),
      pago("p-tarde", "v-tarde", "transferencia", 25000),
      pago("p-mediodia", "v-mediodia", "efectivo", 12000),
      pago("p-noche", "v-noche", "efectivo", 8000),
      pago("p-casi-medianoche", "v-casi-medianoche", "billetera-digital", 25000),
      pago("p-de-ayer", "v-de-ayer", "efectivo", 8000),
      pago("p-anulada", "v-anulada", "efectivo", 8000),
      pago("p-ajena", "v-ajena", "efectivo", 9000),
    ],
  }
}

const idsDeFilas = (data: { filas: { id: string }[] }) => data.filas.map((fila) => fila.id).sort()

async function pedir(sesion: unknown, consulta = "") {
  const { GET } = await import("./route")
  mockGetServerSession.mockResolvedValueOnce(sesion)
  const res = await GET(reporte(consulta))
  return { status: res.status, data: await res.json() }
}

beforeEach(() => {
  vi.clearAllMocks()
  base.reiniciar(escenario())
})

describe("GET /api/reportes: dueña y encargado", () => {
  it("las filas son las atenciones finalizadas del período, de la más reciente a la más vieja", async () => {
    const { status, data } = await pedir(sesiones.dueña)

    expect(status).toBe(200)
    expect(data.filas.map((fila: { id: string }) => fila.id)).toEqual([
      "v-casi-medianoche",
      "v-noche",
      "v-tarde",
      "v-mediodia",
      "v-manana",
    ])
    expect(data).toMatchObject({ alcance: "negocio", total: 5, pagina: 1, paginas: 1, truncado: false })
  })

  it("cada fila trae el cobro, el turno, el cliente, los servicios con su profesional, el total y los pagos", async () => {
    const { data } = await pedir(sesiones.encargado)
    const fila = data.filas.find((f: { id: string }) => f.id === "v-manana")

    expect(fila).toEqual({
      id: "v-manana",
      cobradaEn: "2026-10-06T13:00:00.000Z",
      turno: "manana",
      cliente: { id: "c-maria", nombre: "María González" },
      // Sin filtros de línea, todas coinciden.
      lineas: [
        { id: "l-manana-carla", tipo: "servicio", servicioId: "s-corte", productoId: null, servicio: "Corte", profesional: { id: "m-carla", nombre: "Carla Profesional" }, precio: 8000, coincide: true },
        { id: "l-manana-duena", tipo: "servicio", servicioId: "s-color", productoId: null, servicio: "Color", profesional: { id: "duenio", nombre: "Ana Dueña" }, precio: 25000, coincide: true },
      ],
      total: 33000,
      pagos: [
        { id: "p-manana-1", medio: "efectivo", nombreMedio: "Efectivo", monto: 20000 },
        { id: "p-manana-2", medio: "tarjeta-credito", nombreMedio: "Tarjeta de crédito", monto: 13000 },
      ],
    })
  })

  it("el resumen: ingresos, cantidad, ticket promedio y los tres desgloses", async () => {
    const { data } = await pedir(sesiones.dueña)

    expect(data.resumen).toEqual({
      ingresos: 103000,
      cantidad: 5,
      ticketPromedio: 20600,
      porMedio: [
        { medio: "efectivo", nombre: "Efectivo", monto: 40000 },
        { medio: "billetera-digital", nombre: "Billetera digital", monto: 25000 },
        { medio: "transferencia", nombre: "Transferencia", monto: 25000 },
        { medio: "tarjeta-credito", nombre: "Tarjeta de crédito", monto: 13000 },
      ],
      porProfesional: [
        { clave: "miembro:m-pedro", id: "m-pedro", nombre: "Pedro Profesional", monto: 37000, servicios: 2 },
        { clave: "miembro:m-carla", id: "m-carla", nombre: "Carla Profesional", monto: 33000, servicios: 2 },
        { clave: "duenio:Ana Dueña", id: "duenio", nombre: "Ana Dueña", monto: 25000, servicios: 1 },
        { clave: "ex-miembro:Juan (ya no está)", id: null, nombre: "Juan (ya no está)", monto: 8000, servicios: 1 },
      ],
      porServicio: [
        { clave: "servicio:s-color", id: "s-color", nombre: "Color", cantidad: 3, monto: 75000 },
        { clave: "servicio:s-corte", id: "s-corte", nombre: "Corte", cantidad: 3, monto: 28000 },
      ],
    })
  })

  it.each([
    ["turno=manana", ["v-manana"]],
    ["turno=tarde", ["v-mediodia", "v-tarde"]],
    ["turno=noche", ["v-casi-medianoche", "v-noche"]],
    ["profesional=m-carla", ["v-casi-medianoche", "v-manana"]],
    ["profesional=duenio", ["v-manana"]],
    ["servicio=s-color", ["v-casi-medianoche", "v-manana", "v-tarde"]],
    ["medio=efectivo", ["v-manana", "v-mediodia", "v-noche"]],
    // Profesional y servicio sobre la misma línea: Carla hizo Corte sólo a la mañana.
    ["profesional=m-carla&servicio=s-corte", ["v-manana"]],
    ["turno=noche&medio=efectivo", ["v-noche"]],
    // Un filtro vacío es un filtro que no se eligió.
    ["turno=&profesional=", ["v-casi-medianoche", "v-manana", "v-mediodia", "v-noche", "v-tarde"]],
  ])("filtra por %s", async (consulta, esperadas) => {
    const { data } = await pedir(sesiones.dueña, consulta)

    expect(idsDeFilas(data)).toEqual(esperadas)
    expect(data.total).toBe(esperadas.length)
  })

  it("el resumen sale de lo filtrado", async () => {
    const { data } = await pedir(sesiones.dueña, "turno=noche")

    expect(data.resumen).toMatchObject({ ingresos: 33000, cantidad: 2, ticketPromedio: 16500 })
  })

  it("lo anulado no suma, aunque se haya cobrado en el período y conserve sus pagos", async () => {
    const { data } = await pedir(sesiones.dueña)

    expect(idsDeFilas(data)).not.toContain("v-anulada")
    // 103.000 son las cinco finalizadas: los 8.000 de la anulada no están.
    expect(data.resumen.ingresos).toBe(103000)
    expect(data.resumen.porMedio.find((m: { medio: string }) => m.medio === "efectivo").monto).toBe(40000)
  })

  it("el turno se calcula en la zona que se pide: el cobro de las 12:00 de Santiago es de mañana en Caracas", async () => {
    const { GET } = await import("./route")
    mockGetServerSession.mockResolvedValueOnce(sesiones.dueña)

    const res = await GET(pedido(`http://localhost/api/reportes?${DIA}&zona=America/Caracas&turno=manana`))

    expect(idsDeFilas(await res.json())).toEqual(["v-manana", "v-mediodia"])
  })

  it("pagina de a 50", async () => {
    const muchas = Array.from({ length: 51 }, (_, i) =>
      cobrada(`v-${String(i).padStart(2, "0")}`, `2026-10-06T${String(10 + (i % 12)).padStart(2, "0")}:00:00.000Z`, 1000)
    )
    base.reiniciar({ ...datosBase(), visit: muchas })

    const primera = await pedir(sesiones.dueña)
    const segunda = await pedir(sesiones.dueña, "pagina=2")

    expect(primera.data.filas).toHaveLength(50)
    expect(segunda.data.filas).toHaveLength(1)
    expect(segunda.data).toMatchObject({ total: 51, pagina: 2, paginas: 2 })
    // El resumen es del período entero, no de la página.
    expect(segunda.data.resumen).toMatchObject({ ingresos: 51000, cantidad: 51 })
  })

  it("si el período supera el tope, lo dice con `truncado` en vez de callarlo", async () => {
    const muchas = Array.from({ length: 5001 }, (_, i) => cobrada(`v-${i}`, "2026-10-06T15:00:00.000Z", 1000))
    base.reiniciar({ ...datosBase(), visit: muchas })

    const { data } = await pedir(sesiones.dueña)

    expect(data.truncado).toBe(true)
    expect(data.total).toBe(5000)
  })

  it("el otro negocio no ve nada de este", async () => {
    const { data } = await pedir(sesiones.dueñoAjeno)

    expect(idsDeFilas(data)).toEqual(["v-ajena"])
    expect(data.resumen.ingresos).toBe(9000)
  })
})

describe("GET /api/reportes: qué suma cada filtro", () => {
  it("QA: con medio = efectivo, ingresos y por medio son sólo lo pagado en efectivo, no la atención entera", async () => {
    const { data } = await pedir(sesiones.dueña, "medio=efectivo")

    expect(idsDeFilas(data)).toEqual(["v-manana", "v-mediodia", "v-noche"])
    // 20.000 + 12.000 + 8.000. Sumando las atenciones enteras eran 53.000:
    // a la mañana se pagaron 13.000 con tarjeta.
    expect(data.resumen).toEqual({
      ingresos: 40000,
      cantidad: 3,
      ticketPromedio: 13333.33,
      porMedio: [{ medio: "efectivo", nombre: "Efectivo", monto: 40000 }],
      porProfesional: null,
      porServicio: null,
    })
  })

  it("QA: con profesional = Carla, ingresos y desgloses son sólo sus líneas, y por medio es null", async () => {
    const { data } = await pedir(sesiones.dueña, "profesional=m-carla")

    expect(idsDeFilas(data)).toEqual(["v-casi-medianoche", "v-manana"])
    // 8.000 del corte y 25.000 del color. Sumando las atenciones enteras eran
    // 58.000: a la mañana la dueña hizo un color de 25.000.
    expect(data.resumen).toEqual({
      ingresos: 33000,
      cantidad: 2,
      ticketPromedio: 16500,
      porMedio: null,
      porProfesional: [{ clave: "miembro:m-carla", id: "m-carla", nombre: "Carla Profesional", monto: 33000, servicios: 2 }],
      porServicio: [
        { clave: "servicio:s-color", id: "s-color", nombre: "Color", cantidad: 1, monto: 25000 },
        { clave: "servicio:s-corte", id: "s-corte", nombre: "Corte", cantidad: 1, monto: 8000 },
      ],
    })
  })

  it("cada línea de la fila dice si cumple los filtros de línea, para resaltarla; el total y los pagos son los de la atención", async () => {
    const { data } = await pedir(sesiones.dueña, "profesional=m-carla")
    const manana = data.filas.find((f: { id: string }) => f.id === "v-manana")

    expect(manana.lineas.map((l: { id: string; coincide: boolean }) => [l.id, l.coincide])).toEqual([
      ["l-manana-carla", true],
      ["l-manana-duena", false],
    ])
    expect(manana.total).toBe(33000)
    expect(manana.pagos).toHaveLength(2)
  })

  it("por servicio: sólo las líneas de ese servicio, de quien las haya hecho", async () => {
    const { data } = await pedir(sesiones.encargado, "servicio=s-color")

    expect(data.resumen).toMatchObject({ ingresos: 75000, cantidad: 3, ticketPromedio: 25000, porMedio: null })
    // Los tres hicieron un color de 25.000: a igual monto, por nombre.
    expect(data.resumen.porProfesional.map((p: { id: string }) => p.id)).toEqual(["duenio", "m-carla", "m-pedro"])
    const manana = data.filas.find((f: { id: string }) => f.id === "v-manana")
    expect(manana.lineas.map((l: { coincide: boolean }) => l.coincide)).toEqual([false, true])
  })

  it("medio y profesional: el medio sólo decide qué atenciones entran; las cifras son las líneas", async () => {
    const { data } = await pedir(sesiones.dueña, "medio=efectivo&profesional=m-carla")

    // Las tres atenciones con efectivo, pero sólo la de la mañana tiene una línea de Carla.
    expect(idsDeFilas(data)).toEqual(["v-manana"])
    expect(data.resumen).toMatchObject({ ingresos: 8000, cantidad: 1, ticketPromedio: 8000, porMedio: null })
    expect(data.resumen.porProfesional).toEqual([
      { clave: "miembro:m-carla", id: "m-carla", nombre: "Carla Profesional", monto: 8000, servicios: 1 },
    ])
  })

  it.each([
    ["profesional", "profesional"],
    ["servicio", "servicio"],
  ])("%s de más de 64 caracteres da 400; de 64, no", async (_caso, parametro) => {
    const largo = await pedir(sesiones.dueña, `${parametro}=${"x".repeat(65)}`)
    const justo = await pedir(sesiones.dueña, `${parametro}=${"x".repeat(64)}`)

    expect(largo.status).toBe(400)
    expect(justo.status).toBe(200)
  })
})

describe("GET /api/reportes?anuladas=1: el historial de lo anulado", () => {
  it("la dueña ve las anuladas del período, de la más reciente a la más vieja, con quién, cuándo y por qué", async () => {
    const { status, data } = await pedir(sesiones.dueña, "anuladas=1")

    expect(status).toBe(200)
    expect(data.filas.map((f: { id: string }) => f.id)).toEqual([
      "v-anulada-por-quien-se-fue",
      "v-anulada",
      "v-anulada-sin-cobrar",
    ])
    expect(data).toMatchObject({ total: 3, pagina: 1, paginas: 1, truncado: false })
    expect(data.filas[1]).toEqual({
      id: "v-anulada",
      anuladaEn: "2026-10-06T18:00:00.000Z",
      motivoDeAnulacion: "Cobro duplicado",
      anuladaPor: "Ana Dueña",
      estabaCobrada: true,
      cobradaEn: "2026-10-06T16:00:00.000Z",
      cliente: { id: "c-maria", nombre: "María González" },
      lineas: [{ id: "l-anulada", tipo: "servicio", servicioId: "s-corte", productoId: null, servicio: "Corte", profesional: { id: "m-carla", nombre: "Carla Profesional" }, precio: 8000 }],
      total: 8000,
      pagos: [{ id: "p-anulada", medio: "efectivo", nombreMedio: "Efectivo", monto: 8000 }],
    })
  })

  it("una que no se cobró: sin cobro ni pagos, con el total vivo de sus líneas; la anuló el encargado", async () => {
    const { data } = await pedir(sesiones.dueña, "anuladas=1")
    const sinCobrar = data.filas.find((f: { id: string }) => f.id === "v-anulada-sin-cobrar")

    expect(sinCobrar).toMatchObject({ estabaCobrada: false, cobradaEn: null, total: 25000, pagos: [], anuladaPor: "Bruno Encargado" })
  })

  it("quien anuló es el nombre copiado al anular: sigue ahí aunque ya no esté en el negocio", async () => {
    const { data } = await pedir(sesiones.dueña, "anuladas=1")
    const porQuienSeFue = data.filas.find((f: { id: string }) => f.id === "v-anulada-por-quien-se-fue")

    // `u-ajeno` hoy es de otro negocio y se llama "Carla Profesional": no se busca por id.
    expect(porQuienSeFue.anuladaPor).toBe("Juan Ex Encargado")
  })

  it("sin nombre copiado, null: no se adivina por el id", async () => {
    base.reiniciar({
      ...datosBase(),
      visit: [anulada("v-sin-nombre", "2026-10-06T18:00:00.000Z", { voidedById: "u-duena" })],
    })

    const { data } = await pedir(sesiones.dueña, "anuladas=1")

    expect(data.filas.map((f: { anuladaPor: string | null }) => f.anuladaPor)).toEqual([null])
  })

  it("el resumen: cuántas se anularon y cuánto de eso estaba cobrado", async () => {
    const { data } = await pedir(sesiones.encargado, "anuladas=1")

    expect(data.resumen).toEqual({ cantidad: 3, montoAnulado: 8000 })
  })

  it("el otro negocio ve sólo las suyas", async () => {
    const { data } = await pedir(sesiones.dueñoAjeno, "anuladas=1")

    expect(data.filas.map((f: { id: string }) => f.id)).toEqual(["v-anulada-ajena"])
    expect(data.filas[0].anuladaPor).toBe("Otro Dueño")
  })

  it("la profesional no lo ve: 401, sin consultar nada", async () => {
    const { status } = await pedir(sesiones.carla, "anuladas=1")

    expect(status).toBe(401)
    expect(base.prisma.visit.findMany).not.toHaveBeenCalled()
  })

  it("un valor que no es 1 da 400", async () => {
    const { status } = await pedir(sesiones.dueña, "anuladas=si")

    expect(status).toBe(400)
  })
})

describe("GET /api/reportes: la profesional", () => {
  it("ve sólo las atenciones con líneas suyas, y de cada una sólo sus líneas", async () => {
    const { data } = await pedir(sesiones.carla)

    // `v-mediodia` nació de su cita pero la atendió Pedro: en su reporte no suma nada.
    expect(idsDeFilas(data)).toEqual(["v-casi-medianoche", "v-manana"])
    const manana = data.filas.find((f: { id: string }) => f.id === "v-manana")
    expect(manana.lineas.map((l: { id: string }) => l.id)).toEqual(["l-manana-carla"])
  })

  it("no ve pagos ni totales del negocio, ni en las filas ni en el resumen", async () => {
    const { data } = await pedir(sesiones.carla)

    for (const fila of data.filas) {
      expect(fila).not.toHaveProperty("pagos")
      expect(fila).not.toHaveProperty("total")
    }
    expect(data.resumen).not.toHaveProperty("porMedio")
    expect(data.alcance).toBe("propio")
    // Ni un rastro de lo ajeno: pagos, medios, ni la línea de la dueña en la misma atención.
    expect(JSON.stringify(data)).not.toMatch(/p-manana|tarjeta-credito|efectivo|l-manana-duena|Ana Dueña/)
  })

  it("su resumen es lo suyo: lo que sumaron sus líneas", async () => {
    const { data } = await pedir(sesiones.carla)

    expect(data.resumen).toEqual({
      ingresos: 33000,
      cantidad: 2,
      ticketPromedio: 16500,
      porProfesional: [{ clave: "miembro:m-carla", id: "m-carla", nombre: "Carla Profesional", monto: 33000, servicios: 2 }],
      porServicio: [
        { clave: "servicio:s-color", id: "s-color", nombre: "Color", cantidad: 1, monto: 25000 },
        { clave: "servicio:s-corte", id: "s-corte", nombre: "Corte", cantidad: 1, monto: 8000 },
      ],
    })
  })

  it("no puede filtrar por medio de pago: le diría cómo pagó cada cliente, así que se ignora", async () => {
    const { data } = await pedir(sesiones.carla, "medio=transferencia")

    expect(idsDeFilas(data)).toEqual(["v-casi-medianoche", "v-manana"])
    // Ni las cifras cambian: siguen siendo sus líneas, con sus desgloses.
    expect(data.resumen).toMatchObject({ ingresos: 33000, cantidad: 2 })
    expect(data.resumen.porProfesional).toHaveLength(1)
  })

  it("con un filtro de servicio, suma sólo sus líneas de ese servicio y no ve las de nadie más", async () => {
    const { data } = await pedir(sesiones.carla, "servicio=s-color")

    expect(idsDeFilas(data)).toEqual(["v-casi-medianoche"])
    expect(data.resumen).toMatchObject({ ingresos: 25000, cantidad: 1 })
    expect(data.resumen).not.toHaveProperty("porMedio")
    // De la mañana, la dueña hizo un color: no le llega ni para resaltarlo.
    expect(JSON.stringify(data)).not.toMatch(/l-manana-duena|Ana Dueña/)
  })

  it("filtrar por un colega no le muestra nada del colega", async () => {
    const { data } = await pedir(sesiones.carla, "profesional=m-pedro")

    expect(data.filas).toEqual([])
    expect(data.resumen.ingresos).toBe(0)
    expect(data.resumen.ticketPromedio).toBeNull()
  })

  it("un profesional sin memberId no ve nada", async () => {
    const { data } = await pedir(sesiones.sinMiembro)

    expect(data.filas).toEqual([])
    expect(data.total).toBe(0)
  })
})

describe("GET /api/reportes: validación", () => {
  it.each([
    ["una zona que no existe", "zona=Mars/Olympus"],
    ["un desplazamiento en vez de una zona", "zona=-03:00"],
    ["sin zona", ""],
  ])("%s da 400 sin consultar", async (_caso, zona) => {
    const { GET } = await import("./route")
    mockGetServerSession.mockResolvedValueOnce(sesiones.dueña)

    const res = await GET(pedido(`http://localhost/api/reportes?${DIA}${zona ? `&${zona}` : ""}`))

    expect(res.status).toBe(400)
    expect(base.prisma.visit.findMany).not.toHaveBeenCalled()
  })

  it.each([
    ["un turno desconocido", "turno=madrugada"],
    ["un medio desconocido", "medio=cheque"],
    ["una página cero", "pagina=0"],
  ])("%s da 400", async (_caso, consulta) => {
    const { status } = await pedir(sesiones.dueña, consulta)

    expect(status).toBe(400)
  })

  it("un rango de más de 366 días da 400", async () => {
    const { GET } = await import("./route")
    mockGetServerSession.mockResolvedValueOnce(sesiones.dueña)

    const res = await GET(
      pedido("http://localhost/api/reportes?desde=2025-01-01T03:00:00.000Z&hasta=2026-01-03T03:00:00.000Z&zona=America/Santiago")
    )

    expect(res.status).toBe(400)
  })

  it("sin sesión recibe 401", async () => {
    const { status } = await pedir(null)

    expect(status).toBe(401)
  })
})

/** Un paquete devuelto, con la línea donde se vendió (en una atención de antes del período). */
function devuelto(n: string, devueltoAt: string, medio: string, monto: number, datos: Record<string, unknown> = {}) {
  const ajeno = datos.businessId === OTRO_NEGOCIO
  return {
    linea: linea(`l-venta-${n}`, ajeno ? "v-ajena" : "v-de-ayer", {
      serviceId: ajeno ? "s-ajeno" : "s-color",
      serviceName: "Paquete de 6 sesiones",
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
      vendidoAt: new Date("2026-08-01T15:00:00.000Z"),
      devueltoAt: new Date(devueltoAt),
      devueltoCents: centavos(monto),
      devueltoMedio: medio,
      devueltoPorId: "u-duena",
      devueltoPorNombre: "Ana Dueña",
      ...datos,
    },
  }
}

describe("GET /api/reportes: devoluciones de paquetes", () => {
  function conDevoluciones() {
    const devueltos = [
      // 11:00 en Santiago (mañana), en efectivo, paquete de Color.
      devuelto("efectivo", "2026-10-06T14:00:00.000Z", "efectivo", 10000),
      // 16:00 (tarde), por transferencia, paquete de Corte.
      devuelto("transferencia", "2026-10-06T19:00:00.000Z", "transferencia", 4000, { serviceId: "s-corte", serviceName: "Corte" }),
      // Por un medio sin cobros en el día: aparece en negativo.
      devuelto("debito", "2026-10-06T19:30:00.000Z", "tarjeta-debito", 1000),
      // Del día anterior: fuera del período.
      devuelto("ayer", "2026-10-05T15:00:00.000Z", "efectivo", 70000),
      // De otro negocio: jamás.
      devuelto("ajeno", "2026-10-06T14:00:00.000Z", "efectivo", 90000, { businessId: OTRO_NEGOCIO, customerId: "c-ajeno", serviceId: "s-ajeno" }),
    ]
    const datos = escenario()
    base.reiniciar({
      ...datos,
      visitService: [...datos.visitService, ...devueltos.map((d) => d.linea)],
      paqueteDeCliente: devueltos.map((d) => d.paquete),
    })
  }

  beforeEach(conDevoluciones)

  it("sin devoluciones en el período, el resumen no trae la clave", async () => {
    base.reiniciar(escenario())
    const { data } = await pedir(sesiones.dueña)
    expect(data.resumen).not.toHaveProperty("devoluciones")
    expect(data.resumen.ingresos).toBe(103000)
  })

  it("restan del total cobrado y de su medio; la cantidad y el ticket son de las atenciones", async () => {
    const { data } = await pedir(sesiones.dueña)

    // 103.000 cobrados − 10.000 − 4.000 − 1.000.
    expect(data.resumen.ingresos).toBe(88000)
    expect(data.resumen.devoluciones).toEqual({ monto: 15000, cantidad: 3 })
    expect(data.resumen.cantidad).toBe(5)
    expect(data.resumen.ticketPromedio).toBe(20600)
    const porMedio = Object.fromEntries(data.resumen.porMedio.map((m: { medio: string; monto: number }) => [m.medio, m.monto]))
    expect(porMedio).toEqual({
      efectivo: 30000,
      transferencia: 21000,
      "billetera-digital": 25000,
      "tarjeta-credito": 13000,
      "tarjeta-debito": -1000,
    })
    // Las filas siguen siendo atenciones: una devolución no es una fila.
    expect(data.total).toBe(5)
  })

  it("el encargado también las ve", async () => {
    const { data } = await pedir(sesiones.encargado)
    expect(data.resumen.devoluciones).toEqual({ monto: 15000, cantidad: 3 })
  })

  it("con filtro de medio: sólo las devueltas por ese medio", async () => {
    const { data } = await pedir(sesiones.dueña, "medio=efectivo")
    // 40.000 en efectivo − 10.000.
    expect(data.resumen.ingresos).toBe(30000)
    expect(data.resumen.porMedio).toEqual([{ medio: "efectivo", nombre: "Efectivo", monto: 30000 }])
    expect(data.resumen.devoluciones).toEqual({ monto: 10000, cantidad: 1 })
  })

  it("con filtro de turno: sólo las hechas en ese turno", async () => {
    const { data } = await pedir(sesiones.dueña, "turno=manana")
    expect(data.resumen.ingresos).toBe(33000 - 10000)
    expect(data.resumen.devoluciones).toEqual({ monto: 10000, cantidad: 1 })
  })

  it("con filtro de servicio: sólo las de paquetes de ese servicio", async () => {
    const { data } = await pedir(sesiones.dueña, "servicio=s-corte")
    const sinDevoluciones = (base.reiniciar(escenario()), (await pedir(sesiones.dueña, "servicio=s-corte")).data.resumen.ingresos)
    expect(data.resumen.ingresos).toBe(sinDevoluciones - 4000)
    expect(data.resumen.devoluciones).toEqual({ monto: 4000, cantidad: 1 })
    expect(data.resumen.porMedio).toBeNull()
  })

  it("con filtro de profesional no se restan ni se muestran: una devolución no es de un profesional", async () => {
    const { data } = await pedir(sesiones.dueña, "profesional=m-carla")
    base.reiniciar(escenario())
    const sin = await pedir(sesiones.dueña, "profesional=m-carla")
    expect(data.resumen).toEqual(sin.data.resumen)
    expect(data.resumen).not.toHaveProperty("devoluciones")
  })

  it("la profesional no ve devoluciones ni se le restan, y no se consultan", async () => {
    const { data } = await pedir(sesiones.carla)
    expect(data.resumen).not.toHaveProperty("devoluciones")
    expect(base.prisma.paqueteDeCliente.findMany).not.toHaveBeenCalled()
    base.reiniciar(escenario())
    expect(data.resumen).toEqual((await pedir(sesiones.carla)).data.resumen)
  })

  it("el otro negocio ve sólo la suya", async () => {
    const { data } = await pedir(sesiones.dueñoAjeno)
    expect(data.resumen.devoluciones).toEqual({ monto: 90000, cantidad: 1 })
    expect(data.resumen.ingresos).toBe(9000 - 90000)
  })
})

describe("GET /api/reportes?anuladas=1: lo pagado con paquete no es plata anulada", () => {
  it("el monto anulado no cuenta lo que estaba pagado con una sesión de paquete", async () => {
    const datos = escenario()
    base.reiniciar({
      ...datos,
      visit: [
        ...datos.visit,
        // Corte de 8.000 pagado con una sesión de paquete + 5.000 en efectivo por otra cosa.
        anulada("v-anulada-con-paquete", "2026-10-06T19:00:00.000Z", {
          paidAt: new Date("2026-10-06T16:30:00.000Z"),
          totalCents: centavos(13000),
          voidedById: "u-duena",
          voidedByName: "Ana Dueña",
        }),
      ],
      visitService: [...datos.visitService, linea("l-anulada-con-paquete", "v-anulada-con-paquete")],
      visitPayment: [
        ...datos.visitPayment,
        pago("p-anulada-paquete", "v-anulada-con-paquete", "paquete", 8000),
        pago("p-anulada-efectivo", "v-anulada-con-paquete", "efectivo", 5000),
      ],
    })

    const { data } = await pedir(sesiones.dueña, "anuladas=1")

    // 8.000 de la que ya estaba + 5.000 en efectivo de ésta; los 8.000 con paquete nunca entraron ese día.
    expect(data.resumen).toEqual({ cantidad: 4, montoAnulado: 13000 })
  })
})

describe("GET /api/reportes: la venta y las sesiones de un paquete (lo que encontró la prueba en navegador)", () => {
  /** Una clienta compró 6 Cortes (42.000) y usó una sesión en esa misma atención + otra, hoy. */
  function conPaquete() {
    const datos = escenario()
    return {
      ...datos,
      visit: [...datos.visit, cobrada("v-paquete", "2026-10-06T13:30:00.000Z", 42000 + 7000 - 7000)],
      visitService: [
        ...datos.visitService,
        linea("l-venta", "v-paquete", { serviceName: "Paquete de 6 sesiones: Corte", priceCents: centavos(42000) }),
        linea("l-sesion", "v-paquete", { priceCents: centavos(7000) }),
      ],
      visitPayment: [...datos.visitPayment, pago("p-paq-efectivo", "v-paquete", "efectivo", 42000), pago("p-paq-uso", "v-paquete", "paquete", 7000)],
      paqueteDeCliente: [
        { id: "pc-1", businessId: NEGOCIO, customerId: "c-maria", serviceId: "s-corte", serviceName: "Corte", sesiones: 6, priceCents: centavos(42000), valorPorSesionCents: centavos(7000), lineaDeVentaId: "l-venta", vendidoAt: new Date("2026-10-06T13:30:00.000Z") },
      ],
      usoDePaquete: [{ id: "u-1", businessId: NEGOCIO, paqueteId: "pc-1", lineaId: "l-sesion" }],
    }
  }

  it("el desglose por servicio no mezcla la venta ni las sesiones con los Cortes normales", async () => {
    base.reiniciar(conPaquete())
    const { data } = await pedir(sesiones.dueña)
    const porServicio = data.resumen.porServicio as { nombre: string; cantidad: number; monto: number }[]
    const fila = (nombre: string) => porServicio.find((servicio) => servicio.nombre === nombre)
    expect(fila("Paquete de 6 sesiones: Corte")).toMatchObject({ cantidad: 1, monto: 42000 })
    expect(fila("Corte (con paquete)")).toMatchObject({ cantidad: 1, monto: 0 })
    // El Corte normal sigue siendo el de antes: ni los 42.000 de la venta ni la sesión se le suman.
    const sinPaquete = await pedir(sesiones.dueña)
    base.reiniciar(escenario())
    const antes = (await pedir(sesiones.dueña)).data.resumen.porServicio as { nombre: string; cantidad: number; monto: number }[]
    expect(fila("Corte")).toEqual(antes.find((servicio) => servicio.nombre === "Corte"))
    expect(sinPaquete.status).toBe(200)
  })

  it("el historial muestra la sesión en $0 con '(con paquete)', igual que el resumen", async () => {
    base.reiniciar(conPaquete())
    const { data } = await pedir(sesiones.dueña)
    const fila = (data.filas as { id: string; lineas: { servicio: string; precio: number }[] }[]).find((atencion) => atencion.id === "v-paquete")
    expect(fila?.lineas).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ servicio: "Corte (con paquete)", precio: 0 }),
        expect.objectContaining({ servicio: "Paquete de 6 sesiones: Corte", precio: 42000 }),
      ])
    )
  })
})
