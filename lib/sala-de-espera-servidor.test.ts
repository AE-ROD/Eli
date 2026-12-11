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
