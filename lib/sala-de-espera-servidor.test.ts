import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { crearBaseFalsa } from "@/pruebas/base-falsa"
import { NEGOCIO, OTRO_NEGOCIO, atencion, datosBase } from "@/pruebas/datos"
import { hashDeToken } from "@/lib/tokens"

const base = crearBaseFalsa()
vi.mock("@/lib/prisma", () => ({ prisma: base.prisma }))
vi.mock("@/lib/email", () => ({ enviarAvisoFilaVirtual: vi.fn() }))
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: () => {},
}))

/** Lunes 7 de enero de 2030, 12:00 en Santiago. */
const AHORA = new Date("2030-01-07T15:00:00.000Z")

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(AHORA)
  base.reiniciar(datosBase())
})

afterEach(() => vi.useRealTimers())

describe("los estados de una reserva que todavía puede llegar", () => {
  it("son los mismos que usa la llegada (un test los compara: no se importan para no armar un ciclo)", async () => {
    const { ESTADOS_DE_RESERVA_QUE_LLEGAN } = await import("./sala-de-espera-servidor")
    const { ESTADOS_DE_RESERVA } = await import("./llegadas")
    expect(ESTADOS_DE_RESERVA_QUE_LLEGAN).toEqual(ESTADOS_DE_RESERVA)
  })
})

describe("hashDelTokenDeSala", () => {
  it("sólo busca tokens con la forma de uno (43 caracteres base64url); lo demás es null y nunca lanza", async () => {
    const { hashDelTokenDeSala } = await import("./sala-de-espera-servidor")
    const token = "x".repeat(43)
    expect(hashDelTokenDeSala(token)).toBe(hashDeToken(token))
    for (const malo of ["", "corto", "x".repeat(44), "x".repeat(42) + "=", undefined, null, 5, {}, ["x".repeat(43)]]) {
      expect(hashDelTokenDeSala(malo)).toBeNull()
    }
  })
})

describe("la base: con quién espera una atención (esperaConId)", () => {
  it("el trigger rechaza un profesional de otro negocio, al crear y al actualizar", async () => {
    await expect(base.prisma.visit.create({ data: { ...atencion("v-mal"), esperaConId: "m-ajeno" } })).rejects.toThrow(/otro negocio/)
    await base.prisma.visit.create({ data: { ...atencion("v-bien"), esperaConId: "m-carla" } })
    await expect(base.prisma.visit.update({ where: { id: "v-bien" }, data: { esperaConId: "m-ajeno" } })).rejects.toThrow(/otro negocio/)
    expect(base.volcado().visit.find((v) => v.id === "v-bien")?.esperaConId).toBe("m-carla")
  })

  it("si sacan al profesional del negocio, la atención queda sin asignar (ON DELETE SET NULL) y sigue siendo del negocio", async () => {
    await base.prisma.visit.create({ data: { ...atencion("v-1"), esperaConId: "m-pedro" } })
    await base.prisma.businessMember.delete({ where: { id: "m-pedro" } })
    const fila = base.volcado().visit.find((v) => v.id === "v-1")
    expect(fila?.esperaConId).toBeNull()
    expect(fila?.businessId).toBe(NEGOCIO)
  })

  it("el token del enlace es único entre negocios", async () => {
    const hash = hashDeToken("y".repeat(43))
    await base.prisma.business.update({ where: { id: NEGOCIO }, data: { salaTokenHash: hash } })
    await expect(base.prisma.business.update({ where: { id: OTRO_NEGOCIO }, data: { salaTokenHash: hash } })).rejects.toThrow()
    // Los apagados (null) no chocan entre sí.
    await base.prisma.business.update({ where: { id: NEGOCIO }, data: { salaTokenHash: null } })
    await base.prisma.business.update({ where: { id: OTRO_NEGOCIO }, data: { salaTokenHash: null } })
  })
})

describe("la fila virtual: quien se anota sola nace sin asignar y espera en «Próximo turno»", () => {
  it("anotarse no le pone profesional (y se ve en «Próximo turno» de la sala)", async () => {
    const datos = base.volcado()
    base.reiniciar({
      ...datos,
      business: datos.business.map((b) => (b.id === NEGOCIO ? { ...b, filaVirtualActiva: true, filaVirtualTope: 10 } : b)),
    })
    const { anotarseEnLaFila } = await import("./fila-virtual-servidor")
    const resultado = await anotarseEnLaFila(
      {
        id: NEGOCIO,
        name: "Salón Uno",
        slug: "salon-uno",
        type: "salon",
        timezone: "America/Santiago",
        filaVirtualActiva: true,
        filaVirtualTope: 10,
        workSchedules: [{ memberId: null, dayOfWeek: 1, startTime: "09:00", endTime: "19:00" }],
        bloqueos: [],
      },
      { nombre: "Elena Campos Díaz" },
      AHORA
    )
    expect(resultado.tipo).toBe("anotada")
    expect(base.volcado().visit.find((v) => v.origen === "fila")?.esperaConId ?? null).toBeNull()

    const { leerSala } = await import("./sala-de-espera-servidor")
    const sala = await leerSala(NEGOCIO, AHORA)
    expect(sala?.pantalla.proximoTurno.tarjetas).toHaveLength(1)
    expect(sala?.pantalla.proximoTurno.tarjetas[0]).toMatchObject({ nombre: "Elena C.", numero: 1, sinElegir: true })
    // Hay profesionales libres: con quién pasaría se muestra, pero no se guarda.
    expect(sala?.pantalla.proximoTurno.tarjetas[0].conQuien).toBe("Carla")
  })
})

describe("el servicio de una cita en la pantalla: los nombres del catálogo, no el título libre", () => {
  const hoy = (hora: string) => new Date(`2030-01-07T${hora}:00-03:00`)
  const TITULO_LIBRE = "Ojo: debe $50.000, llamar al +56 9 1234 5678 antes de atender"

  function escenarioDeSala({ citas = [], lineas = [], atenciones = [] }: { citas?: Record<string, unknown>[]; lineas?: Record<string, unknown>[]; atenciones?: Record<string, unknown>[] }) {
    const datos = datosBase()
    base.reiniciar({
      ...datos,
      workSchedule: [{ id: "h-carla", businessId: NEGOCIO, memberId: "m-carla", dayOfWeek: 1, startTime: "09:00", endTime: "19:00" }],
      appointment: citas.map((cita) => ({ businessId: NEGOCIO, customerId: "c-maria", memberId: "m-carla", status: "pendiente", startTime: hoy("13:00"), endTime: hoy("13:45"), ...cita })),
      appointmentService: lineas,
      visit: atenciones,
    })
  }

  async function serviciosEnLaCola() {
    const { leerSala } = await import("./sala-de-espera-servidor")
    const sala = await leerSala(NEGOCIO, AHORA)
    const carla = sala?.pantalla.columnas.find((columna) => columna.nombre === "Carla")
    return [...(carla?.atendiendo ? [carla.atendiendo.servicio] : []), ...(carla?.cola.map((tarjeta) => tarjeta.servicio) ?? [])]
  }

  it("una reserva con servicios del catálogo muestra sus nombres, no el título", async () => {
    escenarioDeSala({
      citas: [{ id: "cita-1", title: TITULO_LIBRE }],
      lineas: [
        { id: "l-1", appointmentId: "cita-1", businessId: NEGOCIO, serviceId: "s-corte", serviceName: "Corte", duration: 30, orden: 1 },
        { id: "l-2", appointmentId: "cita-1", businessId: NEGOCIO, serviceId: "s-color", serviceName: "Color", duration: 15, orden: 2 },
      ],
    })
    expect(await serviciosEnLaCola()).toEqual(["Corte y 1 más"])
  })

  it("sin líneas, el servicio del catálogo de la cita (serviceId)", async () => {
    escenarioDeSala({ citas: [{ id: "cita-1", title: TITULO_LIBRE, serviceId: "s-peinado" }] })
    expect(await serviciosEnLaCola()).toEqual(["Peinado"])
  })

  it('sin ningún servicio del catálogo, "Atención": el título libre no se muestra nunca, ni recortado', async () => {
    escenarioDeSala({ citas: [{ id: "cita-1", title: TITULO_LIBRE }] })
    expect(await serviciosEnLaCola()).toEqual(["Atención"])
  })

  it('quien ya llegó con una cita sin servicios del catálogo: también "Atención", nunca el título', async () => {
    escenarioDeSala({
      citas: [{ id: "cita-1", title: TITULO_LIBRE, startTime: hoy("11:45"), endTime: hoy("12:30") }],
      atenciones: [{ id: "v-1", businessId: NEGOCIO, customerId: "c-maria", customerName: "María González", status: "en-espera", arrivedAt: hoy("11:40"), appointmentId: "cita-1", esperaConId: "m-carla" }],
    })
    expect(await serviciosEnLaCola()).toEqual(["Atención"])
  })

  it("el título ni siquiera se lee de la base", async () => {
    escenarioDeSala({ citas: [{ id: "cita-1", title: TITULO_LIBRE }] })
    const { leerSala } = await import("./sala-de-espera-servidor")
    expect(JSON.stringify(await leerSala(NEGOCIO, AHORA))).not.toContain("Ojo")
    const selecciones = JSON.stringify(base.prisma.appointment.findMany.mock.calls) + JSON.stringify(base.prisma.visit.findMany.mock.calls)
    expect(selecciones).not.toContain('"title"')
  })

  it("quien ya llegó sin líneas en su atención: los servicios de su cita, no el título", async () => {
    escenarioDeSala({
      citas: [{ id: "cita-1", title: TITULO_LIBRE, startTime: hoy("11:45"), endTime: hoy("12:30") }],
      lineas: [{ id: "l-1", appointmentId: "cita-1", businessId: NEGOCIO, serviceId: "s-corte", serviceName: "Corte", duration: 45, orden: 1 }],
      atenciones: [{ id: "v-1", businessId: NEGOCIO, customerId: "c-maria", customerName: "María González", status: "en-espera", arrivedAt: hoy("11:40"), appointmentId: "cita-1", esperaConId: "m-carla" }],
    })
    expect(await serviciosEnLaCola()).toEqual(["Corte"])
  })
})
