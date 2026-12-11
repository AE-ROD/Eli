import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { crearBaseFalsa } from "@/pruebas/base-falsa"
import { NEGOCIO, OTRO_NEGOCIO, atencion, datosBase, linea, pedido, sesiones } from "@/pruebas/datos"
import { sesionesDentales } from "@/pruebas/clinica-con-sillones"

/**
 * Sala de espera: con quién queda esperando quien llega (`esperaConId`). El
 * servidor decide y valida siempre: lo que mande el navegador es sólo una
 * petición, que se comprueba contra el negocio de la sesión.
 */

const mockGetServerSession = vi.fn()
vi.mock("next-auth", () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}))
vi.mock("@/lib/auth", () => ({ authOptions: {} }))

const base = crearBaseFalsa()
vi.mock("@/lib/prisma", () => ({ prisma: base.prisma }))

/** Martes 6 de octubre de 2026, 12:00 en Santiago (UTC-3). */
const hoyA = (hora: string) => new Date(`2026-10-06T${hora}:00.000Z`)
const URL = "http://localhost/api/atenciones"

function escenario() {
  const datos = datosBase()
  return {
    ...datos,
    appointment: [
      { id: "cita-carla", businessId: NEGOCIO, customerId: "c-maria", memberId: "m-carla", serviceId: "s-corte", title: "Corte", price: 8000, status: "confirmada", startTime: hoyA("17:00"), endTime: hoyA("17:30") },
      // Sin profesional: la reserva pública sin elegir.
      { id: "cita-sin-prof", businessId: NEGOCIO, customerId: "c-beto", serviceId: "s-color", title: "Color", price: 25000, status: "pendiente", startTime: hoyA("17:00"), endTime: hoyA("18:00") },
      // De un profesional que ya no está en el equipo.
      { id: "cita-de-archivada", businessId: NEGOCIO, customerId: "c-beto", memberId: "m-archivada", serviceId: "s-corte", title: "Corte", price: 8000, status: "pendiente", startTime: hoyA("17:00"), endTime: hoyA("17:30") },
    ],
    user: [...datos.user, { id: "u-archivada", name: "Ex Profesional", email: "ex@uno.test" }],
    businessMember: [
      ...datos.businessMember,
      { id: "m-archivada", businessId: NEGOCIO, userId: "u-archivada", role: "worker", createdAt: new Date("2026-01-04"), archivadoEn: new Date("2026-09-01") },
    ],
    // Carla atiende desde hace 10 minutos (dura 30): queda libre en 20. Pedro está libre.
    visit: [atencion("v-carla", { status: "en-atencion", startedAt: hoyA("14:50"), arrivedAt: hoyA("14:45"), esperaConId: "m-carla" })],
    visitService: [linea("l-carla", "v-carla")],
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(hoyA("15:00"))
  base.reiniciar(escenario())
})

afterEach(() => vi.useRealTimers())

async function llegar(sesion: unknown, cuerpo: unknown) {
  const { POST } = await import("./route")
  mockGetServerSession.mockResolvedValueOnce(sesion)
  const res = await POST(pedido(URL, cuerpo))
  return { status: res.status, cuerpo: await res.json() }
}

const atenciones = () => base.volcado().visit
const espera = (id: string) => atenciones().find((visita) => visita.id === id)?.esperaConId

describe("POST /api/atenciones: llega una reserva (con quién espera)", () => {
  it("una reserva con profesional espera con él", async () => {
    const { status, cuerpo } = await llegar(sesiones.dueña, { citaId: "cita-carla" })
    expect(status).toBe(201)
    expect(cuerpo.esperaConId).toBe("m-carla")
    expect(espera(cuerpo.id)).toBe("m-carla")
  })

  it("una reserva sin profesional, sin elegir: el servidor asigna al que se libera primero (Pedro, que está libre)", async () => {
    const { status, cuerpo } = await llegar(sesiones.encargado, { citaId: "cita-sin-prof" })
    expect(status).toBe(201)
    expect(cuerpo.esperaConId).toBe("m-pedro")
    expect(espera(cuerpo.id)).toBe("m-pedro")
  })

  it("con un profesional elegido, espera con él aunque no sea el más rápido", async () => {
    const { status, cuerpo } = await llegar(sesiones.dueña, { citaId: "cita-sin-prof", esperaConId: "m-carla" })
    expect(status).toBe(201)
    expect(espera(cuerpo.id)).toBe("m-carla")
  })

  it("un profesional de OTRO negocio: 404 y no queda nada escrito (la reserva sigue sin llegar)", async () => {
    const antes = atenciones().length
    const { status } = await llegar(sesiones.dueña, { citaId: "cita-sin-prof", esperaConId: "m-ajeno" })
    expect(status).toBe(404)
    expect(atenciones()).toHaveLength(antes)
  })

  it("alguien que ya no está en el equipo, o un id inventado: 404", async () => {
    for (const esperaConId of ["m-archivada", "no-existe"]) {
      expect((await llegar(sesiones.dueña, { citaId: "cita-sin-prof", esperaConId })).status).toBe(404)
    }
  })

  it("alguien del negocio que no atiende (el encargado): 400", async () => {
    const { status, cuerpo } = await llegar(sesiones.dueña, { citaId: "cita-sin-prof", esperaConId: "m-encargado" })
    expect(status).toBe(400)
    expect(cuerpo.error).toMatch(/no atiende/i)
  })

  it("un valor que no es un texto: 400", async () => {
    expect((await llegar(sesiones.dueña, { citaId: "cita-sin-prof", esperaConId: 5 })).status).toBe(400)
  })

  it("si el profesional de la reserva ya no está en el equipo, se asigna al más rápido", async () => {
    const { status, cuerpo } = await llegar(sesiones.dueña, { citaId: "cita-de-archivada" })
    expect(status).toBe(201)
    expect(cuerpo.esperaConId).toBe("m-pedro")
  })

  it("el profesional marca la llegada de lo suyo y espera consigo mismo: lo que mande el navegador no lo cambia", async () => {
    const { status, cuerpo } = await llegar(sesiones.carla, { citaId: "cita-carla", esperaConId: "m-pedro" })
    expect(status).toBe(201)
    expect(cuerpo.esperaConId).toBe("m-carla")
  })

  it("si hoy no trabaja nadie (el horario del negocio es de otro día), queda sin asignar: «Próximo turno»", async () => {
    const datos = escenario()
    // Sin la atención de Carla: quien está atendiendo igual tiene su columna aunque hoy no figure con horario.
    base.reiniciar({ ...datos, visit: [], visitService: [], workSchedule: [{ id: "h-1", businessId: NEGOCIO, memberId: null, dayOfWeek: 3, startTime: "09:00", endTime: "19:00" }] })
    const { status, cuerpo } = await llegar(sesiones.dueña, { citaId: "cita-sin-prof" })
    expect(status).toBe(201)
    expect(cuerpo.esperaConId).toBeNull()
  })

  it("en una clínica dental no hay sala de espera: queda sin asignar aunque se pida", async () => {
    const { status, cuerpo } = await llegar(sesionesDentales.dueña, { citaId: "cita-sin-prof", esperaConId: "m-carla" })
    expect(status).toBe(201)
    expect(cuerpo.esperaConId).toBeNull()
  })
})

describe("POST /api/atenciones: llega alguien sin reserva (con quién espera)", () => {
  const nuevo = { clienteNuevo: { nombre: "Persona Nueva" } }

  it("sin elegir, el servidor asigna al más rápido", async () => {
    const { status, cuerpo } = await llegar(sesiones.dueña, nuevo)
    expect(status).toBe(201)
    expect(cuerpo.esperaConId).toBe("m-pedro")
  })

  it("elegido: espera con ese profesional", async () => {
    const { cuerpo } = await llegar(sesiones.encargado, { ...nuevo, esperaConId: "m-carla" })
    expect(cuerpo.esperaConId).toBe("m-carla")
    expect(espera(cuerpo.id)).toBe("m-carla")
  })

  it("de otro negocio: 404, y ni siquiera se crea el cliente nuevo", async () => {
    const clientes = base.volcado().customer.length
    const { status } = await llegar(sesiones.dueña, { ...nuevo, esperaConId: "m-ajeno" })
    expect(status).toBe(404)
    expect(base.volcado().customer).toHaveLength(clientes)
  })

  it("el dueño del otro negocio no puede usar a los profesionales de éste", async () => {
    const { status } = await llegar(sesiones.dueñoAjeno, { ...nuevo, esperaConId: "m-carla" })
    expect(status).toBe(404)
    expect(base.volcado().visit.every((v) => v.businessId !== OTRO_NEGOCIO)).toBe(true)
  })

  it("el profesional anota a su nombre y espera consigo", async () => {
    const { cuerpo } = await llegar(sesiones.pedro, {
      ...nuevo,
      lineas: [{ servicioId: "s-corte", precio: 8000 }],
      esperaConId: "m-carla",
    })
    expect(cuerpo.esperaConId).toBe("m-pedro")
  })
})
