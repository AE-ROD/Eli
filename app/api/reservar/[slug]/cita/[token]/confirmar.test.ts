import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import type { NextRequest } from "next/server"
import { crearBaseFalsa } from "@/pruebas/base-falsa"
import { NEGOCIO, OTRO_NEGOCIO, atencion, datosBase } from "@/pruebas/datos"
import { generarToken } from "@/lib/tokens"
import { cuerpoDePrueba } from "@/pruebas/pedidos"
import { avisarQueNoPuedeIr, confirmarHoraDeLaCita } from "@/lib/gestion-de-cita"

/**
 * "Confirmar mi hora": la clienta avisa con un toque que va a ir. Mismo patrón
 * que cancelar y reagendar (token manda, slug del negocio, límites), no cambia
 * el estado, es idempotente y se borra al mover o cancelar la cita.
 */

const mockVerificarLimite = vi.fn()

vi.mock("@/lib/rate-limit", () => ({
  obtenerIp: () => "203.0.113.7",
  verificarLimite: (...args: unknown[]) => mockVerificarLimite(...args),
}))

const correos = vi.hoisted(() => ({ cambio: vi.fn(async (..._args: unknown[]) => null) }))

vi.mock("@/lib/email", () => ({
  enviarConfirmacionCliente: vi.fn(async () => null),
  enviarAvisoProfesional: vi.fn(async () => null),
  enviarAvisoDeCambioDelCliente: correos.cambio,
}))

const base = crearBaseFalsa()

vi.mock("@/lib/prisma", () => ({ prisma: base.prisma }))

/** El lunes 7 de enero de 2030; Santiago en enero está en UTC-3. */
const FECHA = "2030-01-07"
const aLas = (hora: string, fecha = FECHA) => new Date(`${fecha}T${hora}:00.000-03:00`)

const { token: TOKEN, tokenHash: HASH } = generarToken()

type Registro = Record<string, unknown>

function escenario({ cita = {}, negocio = {} as Registro } = {}) {
  const datos = datosBase()
  base.reiniciar({
    ...datos,
    business: datos.business.map((b) => (b.id === NEGOCIO ? { ...b, ...negocio } : b)),
    service: datos.service.map((s) => (s.id === "s-corte" ? { ...s, duration: 60 } : s)),
    workSchedule: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
      id: `h-${dayOfWeek}`,
      businessId: NEGOCIO,
      memberId: null,
      dayOfWeek,
      startTime: "09:00",
      endTime: "12:00",
    })),
    appointment: [
      {
        id: "c-lucia",
        businessId: NEGOCIO,
        serviceId: "s-corte",
        title: "Corte",
        memberId: "m-carla",
        customerId: "c-maria",
        source: "reserva-publica",
        status: "pendiente",
        startTime: aLas("10:00"),
        endTime: aLas("11:00"),
        manageTokenHash: HASH,
        ...cita,
      },
    ],
  })
}

const params = (token = TOKEN, slug = "salon-uno") => ({ params: Promise.resolve({ slug, token }) })
const pedido = (url = "http://localhost/x", cuerpo?: unknown) =>
  ({ url, headers: new Headers(), body: cuerpoDePrueba(cuerpo) }) as unknown as NextRequest

async function confirmar(token = TOKEN, slug = "salon-uno") {
  const { POST } = await import("./confirmar/route")
  const respuesta = await POST(pedido(), params(token, slug))
  return { status: respuesta.status, cuerpo: await respuesta.json() }
}

async function ver(token = TOKEN, slug = "salon-uno") {
  const { GET } = await import("./route")
  const respuesta = await GET(pedido(), params(token, slug))
  return { status: respuesta.status, cuerpo: await respuesta.json() }
}

async function cancelar() {
  const { POST } = await import("./cancelar/route")
  return (await POST(pedido(), params())).status
}

async function reagendar(fecha: string, hora: string) {
  const { POST } = await import("./reagendar/route")
  const respuesta = await POST(pedido("http://localhost/x", { fecha, hora }), params())
  return { status: respuesta.status, cuerpo: await respuesta.json() }
}

const laCita = () => base.buscar("appointment", { id: "c-lucia" })[0]
const relojEn = (instante: string) => vi.setSystemTime(new Date(instante))

const CUANDO = new Date("2030-01-02T12:00:00.000Z")

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ["Date"] })
  // Cinco días antes de la cita.
  relojEn(CUANDO.toISOString())
  mockVerificarLimite.mockResolvedValue({ permitido: true, restantes: 9 })
})

afterEach(() => {
  vi.useRealTimers()
})

describe("confirmar mi hora", () => {
  it("guarda cuándo confirmó (la hora de la base) y NO cambia el estado de la cita", async () => {
    escenario()
    const { status, cuerpo } = await confirmar()
    expect(status).toBe(200)
    expect(cuerpo.confirmadaEn).toBe(CUANDO.toISOString())
    expect(laCita()).toMatchObject({ status: "pendiente", confirmadaPorClienteEn: CUANDO })
    // Ni avisos ni correos: es la clienta diciendo que va.
    expect(correos.cambio).not.toHaveBeenCalled()
  })

  it("también una cita confirmada por el local, que sigue confirmada", async () => {
    escenario({ cita: { status: "confirmada" } })
    expect((await confirmar()).status).toBe(200)
    expect(laCita()).toMatchObject({ status: "confirmada", confirmadaPorClienteEn: CUANDO })
  })

  it("es idempotente: confirmar otra vez ni da error ni cambia la fecha de la primera vez", async () => {
    escenario()
    const primera = await confirmar()
    relojEn("2030-01-03T09:30:00.000Z")
    const segunda = await confirmar()
    expect(segunda.status).toBe(200)
    expect(segunda.cuerpo.confirmadaEn).toBe(primera.cuerpo.confirmadaEn)
    expect(laCita().confirmadaPorClienteEn).toEqual(CUANDO)
  })

  it("no depende del plazo para cancelar o cambiar: dentro de él también se confirma", async () => {
    escenario({ negocio: { cancelacionHorasAntes: 48 } })
    relojEn("2030-01-05T14:00:00.000Z") // faltan 21 horas: ya no se puede cambiar
    expect((await ver()).cuerpo.sePuedeCambiar).toBe(false)
    expect((await confirmar()).status).toBe(200)
    expect(laCita().confirmadaPorClienteEn).toEqual(new Date("2030-01-05T14:00:00.000Z"))
  })

  it("la cita del enlace dice si ya confirmó (confirmadaEn) y sin ids ni datos de más", async () => {
    escenario()
    expect((await ver()).cuerpo.confirmadaEn).toBeNull()
    await confirmar()
    const { cuerpo } = await ver()
    expect(cuerpo.confirmadaEn).toBe(CUANDO.toISOString())
    expect(JSON.stringify(cuerpo)).not.toContain("c-lucia")
  })
})

describe("confirmar mi hora: pertenencia (el token manda, el slug es del negocio de la cita)", () => {
  it("un token que no existe o sin forma de token: el 404 de siempre, sin escribir", async () => {
    escenario()
    expect((await confirmar(generarToken().token)).status).toBe(404)
    expect((await confirmar("corto")).status).toBe(404)
    expect(laCita().confirmadaPorClienteEn).toBeNull()
  })

  it("un slug que no corresponde (otro negocio, o uno que no existe) con un token válido: 404, sin escribir", async () => {
    escenario()
    expect((await confirmar(TOKEN, "salon-dos")).status).toBe(404)
    expect((await confirmar(TOKEN, "no-existe")).status).toBe(404)
    expect(laCita().confirmadaPorClienteEn).toBeNull()
  })

  it("una cita de otro negocio con ese hash: no se confirma por el slug de este", async () => {
    escenario({ cita: { businessId: OTRO_NEGOCIO, serviceId: "s-ajeno", memberId: "m-ajeno", customerId: "c-ajeno" } })
    expect((await confirmar()).status).toBe(404)
    expect(laCita().confirmadaPorClienteEn).toBeNull()
    // Y con el slug de SU negocio, sí es suya.
    expect((await confirmar(TOKEN, "salon-dos")).status).toBe(200)
  })
})

describe("confirmar mi hora: lo que ya no se puede confirmar", () => {
  it("cancelada: 409 con un mensaje claro, sin escribir", async () => {
    escenario({ cita: { status: "cancelada" } })
    const { status, cuerpo } = await confirmar()
    expect(status).toBe(409)
    expect(cuerpo.error).toBe("La hora ya pasó o se canceló, así que no hay nada que confirmar. Contacta al salón.")
    expect(laCita().confirmadaPorClienteEn).toBeNull()
  })

  it("que ya pasó: 409, y con las palabras del rubro y el WhatsApp del negocio", async () => {
    escenario({ negocio: { type: "odontologia", whatsapp: "+56912345678" } })
    relojEn("2030-01-07T14:00:00.000Z") // 11:00 en Santiago: la cita de las 10:00 ya empezó
    const { status, cuerpo } = await confirmar()
    expect(status).toBe(409)
    expect(cuerpo.error).toMatch(/ya pasó o se canceló.*Contacta a la clínica por WhatsApp al \+56 9 1234 5678\.$/)
    expect(laCita().confirmadaPorClienteEn).toBeNull()
  })

  it("completada: 409", async () => {
    escenario({ cita: { status: "completada" } })
    expect((await confirmar()).status).toBe(409)
  })

  it("con la clienta ya en el Tablero (atención viva): el 404 del enlace, sin escribir", async () => {
    escenario()
    base.reiniciar({ ...base.volcado(), visit: [atencion("v-lucia", { appointmentId: "c-lucia", status: "en-espera" })] })
    expect((await confirmar()).status).toBe(404)
    expect(laCita().confirmadaPorClienteEn).toBeNull()
  })
})

describe("confirmar mi hora: límites", () => {
  it("usa el límite de la reserva por IP y el de gestión por token (por su hash)", async () => {
    escenario()
    await confirmar()
    expect(mockVerificarLimite.mock.calls.map((llamada) => llamada[0]).sort()).toEqual(["gestionDeCita", "reserva"])
    const claves = mockVerificarLimite.mock.calls.map((llamada) => String(llamada[1]))
    expect(claves).toContain(`token:${HASH}`)
    expect(claves.join()).not.toContain(TOKEN)
  })

  it("pasado cualquiera de los dos: 429 sin leer ni escribir la cita", async () => {
    escenario()
    mockVerificarLimite.mockImplementation(async (tipo: string) => ({ permitido: tipo !== "gestionDeCita", restantes: 0 }))
    expect((await confirmar()).status).toBe(429)
    mockVerificarLimite.mockImplementation(async (tipo: string) => ({ permitido: tipo !== "reserva", restantes: 0 }))
    expect((await confirmar()).status).toBe(429)
    expect(base.prisma.appointment.findFirst).not.toHaveBeenCalled()
    expect(laCita().confirmadaPorClienteEn).toBeNull()
  })
})

describe("la confirmación es de ESA hora: mover o cancelar la borra", () => {
  it("al reagendar con el enlace queda en null: la hora nueva hay que confirmarla de nuevo", async () => {
    escenario()
    await confirmar()
    expect(laCita().confirmadaPorClienteEn).toEqual(CUANDO)
    expect((await reagendar("2030-01-08", "11:00")).status).toBe(200)
    expect(laCita()).toMatchObject({ startTime: aLas("11:00", "2030-01-08"), confirmadaPorClienteEn: null })
    expect((await ver()).cuerpo.confirmadaEn).toBeNull()
    // Y se vuelve a poder confirmar.
    expect((await confirmar()).status).toBe(200)
    expect(laCita().confirmadaPorClienteEn).toEqual(CUANDO)
  })

  it("al cancelar con el enlace también", async () => {
    escenario()
    await confirmar()
    expect(await cancelar()).toBe(200)
    expect(laCita()).toMatchObject({ status: "cancelada", confirmadaPorClienteEn: null })
  })
})

describe('el aviso "No puedo ir" es de ESA hora: reagendar o cancelar con el enlace lo borra', () => {
  const AVISO = new Date("2030-01-02T11:00:00.000Z")

  it("al reagendar", async () => {
    escenario({ cita: { avisoNoPuedeIrEn: AVISO } })
    expect((await reagendar("2030-01-08", "11:00")).status).toBe(200)
    expect(laCita()).toMatchObject({ startTime: aLas("11:00", "2030-01-08"), avisoNoPuedeIrEn: null })
  })

  it("al cancelar", async () => {
    escenario({ cita: { avisoNoPuedeIrEn: AVISO } })
    expect(await cancelar()).toBe(200)
    expect(laCita()).toMatchObject({ status: "cancelada", avisoNoPuedeIrEn: null })
  })

  it("confirmar con el enlace después de haber dicho que no puede: la confirmación gana y borra el aviso", async () => {
    escenario({ cita: { avisoNoPuedeIrEn: AVISO } })
    expect((await confirmar()).status).toBe(200)
    expect(laCita()).toMatchObject({ confirmadaPorClienteEn: CUANDO, avisoNoPuedeIrEn: null })
  })
})

describe("avisarQueNoPuedeIr (lo que usa la respuesta por WhatsApp)", () => {
  const avisar = (businessId = NEGOCIO, ahora = CUANDO) => avisarQueNoPuedeIr(base.prisma as never, { id: "c-lucia", businessId }, ahora)

  it("marca la cita y devuelve true sólo la primera vez (el candado del correo); la fecha de la primera se queda", async () => {
    escenario()
    expect(await avisar()).toBe(true)
    expect(await avisar(NEGOCIO, new Date("2030-01-03T00:00:00.000Z"))).toBe(false)
    expect(laCita()).toMatchObject({ status: "pendiente", avisoNoPuedeIrEn: CUANDO })
  })

  it("borra la confirmación de la clienta (la última respuesta gana)", async () => {
    escenario({ cita: { confirmadaPorClienteEn: new Date("2030-01-01T10:00:00.000Z") } })
    expect(await avisar()).toBe(true)
    expect(laCita()).toMatchObject({ confirmadaPorClienteEn: null, avisoNoPuedeIrEn: CUANDO })
  })

  it("confirmar después borra el aviso", async () => {
    escenario({ cita: { avisoNoPuedeIrEn: new Date("2030-01-01T10:00:00.000Z") } })
    await confirmarHoraDeLaCita(base.prisma as never, { id: "c-lucia", businessId: NEGOCIO }, CUANDO)
    expect(laCita()).toMatchObject({ confirmadaPorClienteEn: CUANDO, avisoNoPuedeIrEn: null })
  })

  it("con el negocio de otro, una cita cancelada, que ya empezó o con atención viva: false y no escribe", async () => {
    escenario()
    expect(await avisar(OTRO_NEGOCIO)).toBe(false)
    expect(await avisar(NEGOCIO, aLas("10:30"))).toBe(false)
    escenario({ cita: { status: "cancelada" } })
    expect(await avisar()).toBe(false)
    escenario()
    base.reiniciar({ ...base.volcado(), visit: [atencion("v-lucia", { appointmentId: "c-lucia", status: "en-espera" })] })
    expect(await avisar()).toBe(false)
    expect(laCita().avisoNoPuedeIrEn).toBeNull()
  })
})

describe("confirmarHoraDeLaCita (lo que usa también la respuesta por WhatsApp)", () => {
  it("confirma por id y negocio, idempotente", async () => {
    escenario()
    const primera = await confirmarHoraDeLaCita(base.prisma as never, { id: "c-lucia", businessId: NEGOCIO }, CUANDO)
    expect(primera).toEqual({ confirmadaEn: CUANDO })
    const segunda = await confirmarHoraDeLaCita(base.prisma as never, { id: "c-lucia", businessId: NEGOCIO }, new Date("2030-01-03T00:00:00.000Z"))
    expect(segunda).toEqual({ confirmadaEn: CUANDO })
  })

  it("con el negocio de otro: null y no escribe", async () => {
    escenario()
    expect(await confirmarHoraDeLaCita(base.prisma as never, { id: "c-lucia", businessId: OTRO_NEGOCIO }, CUANDO)).toBeNull()
    expect(laCita().confirmadaPorClienteEn).toBeNull()
  })

  it("una cita cancelada o que ya empezó: null", async () => {
    escenario({ cita: { status: "cancelada" } })
    expect(await confirmarHoraDeLaCita(base.prisma as never, { id: "c-lucia", businessId: NEGOCIO }, CUANDO)).toBeNull()
    escenario()
    expect(await confirmarHoraDeLaCita(base.prisma as never, { id: "c-lucia", businessId: NEGOCIO }, aLas("10:30"))).toBeNull()
  })
})
