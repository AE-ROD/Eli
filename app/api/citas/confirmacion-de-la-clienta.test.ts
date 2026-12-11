import { describe, it, expect, vi, beforeEach } from "vitest"
import { crearBaseFalsa } from "@/pruebas/base-falsa"
import { NEGOCIO, OTRO_NEGOCIO, conId, datosBase, pedido, sesiones } from "@/pruebas/datos"

/**
 * "Confirmar mi hora" en la API del panel: `confirmadaPorClienteEn` viaja con
 * cada cita a quien ya la ve (el profesional, sólo las suyas) y se borra al
 * mover la cita o cancelarla.
 */

const mockGetServerSession = vi.fn()

vi.mock("next-auth", () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}))

vi.mock("@/lib/auth", () => ({ authOptions: {} }))

const base = crearBaseFalsa()

vi.mock("@/lib/prisma", () => ({ prisma: base.prisma }))

const URL = "http://localhost/api/citas/x"
const santiago = (fecha: string, hora: string) => new Date(`${fecha}T${hora}:00.000-03:00`)
const CONFIRMO = new Date("2026-10-19T21:20:00.000Z")

const cita = (id: string, memberId: string | null, inicio: string, fin: string, datos = {}) => ({
  id,
  businessId: NEGOCIO,
  customerId: "c-maria",
  memberId,
  title: "Corte",
  status: "pendiente",
  startTime: santiago("2026-10-20", inicio),
  endTime: santiago("2026-10-20", fin),
  confirmadaPorClienteEn: CONFIRMO,
  ...datos,
})

function escenario() {
  const datos = datosBase()
  base.reiniciar({
    ...datos,
    appointment: [
      cita("cita-carla", "m-carla", "10:00", "10:30"),
      cita("cita-pedro", "m-pedro", "11:00", "12:00"),
      cita("cita-sin-confirmar", "m-carla", "15:00", "15:30", { confirmadaPorClienteEn: null }),
      {
        ...cita("cita-ajena", "m-ajeno", "10:00", "10:30"),
        businessId: OTRO_NEGOCIO,
        customerId: "c-ajeno",
      },
    ],
    workSchedule: [1, 2, 3, 4, 5].map((dayOfWeek) => ({
      id: `h-general-${dayOfWeek}`,
      businessId: NEGOCIO,
      memberId: null,
      dayOfWeek,
      startTime: "09:00",
      endTime: "19:00",
    })),
  })
}

const guardada = (id: string) => base.buscar("appointment", { id })[0]

async function lista(sesion: unknown) {
  const { GET } = await import("./route")
  mockGetServerSession.mockResolvedValueOnce(sesion)
  const res = await GET(pedido("http://localhost/api/citas?fecha=2026-10-20"))
  return { status: res.status, data: await res.json() }
}

async function detalle(sesion: unknown, id: string) {
  const { GET } = await import("./[id]/route")
  mockGetServerSession.mockResolvedValueOnce(sesion)
  const res = await GET(pedido(URL), conId(id))
  return { status: res.status, data: await res.json() }
}

async function put(sesion: unknown, id: string, cuerpo: unknown) {
  const { PUT } = await import("./[id]/route")
  mockGetServerSession.mockResolvedValueOnce(sesion)
  return PUT(pedido(URL, cuerpo), conId(id))
}

describe("la confirmación de la clienta viaja por la API de citas", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    escenario()
  })

  it("la lista trae cuándo confirmó (o null) y nada de otro negocio", async () => {
    const { data } = await lista(sesiones.dueña)
    const porId = Object.fromEntries(data.map((c: { id: string; confirmadaPorClienteEn: string | null }) => [c.id, c.confirmadaPorClienteEn]))
    expect(porId).toEqual({
      "cita-carla": CONFIRMO.toISOString(),
      "cita-pedro": CONFIRMO.toISOString(),
      "cita-sin-confirmar": null,
    })
  })

  it("el profesional sólo ve las suyas: la confirmación de la cita de un colega no le llega", async () => {
    const { data } = await lista(sesiones.carla)
    expect(data.map((c: { id: string }) => c.id).sort()).toEqual(["cita-carla", "cita-sin-confirmar"])
    expect(JSON.stringify(data)).not.toContain("cita-pedro")
  })

  it("el detalle la trae; la cita de un colega o de otro negocio es un 404", async () => {
    expect((await detalle(sesiones.carla, "cita-carla")).data.confirmadaPorClienteEn).toBe(CONFIRMO.toISOString())
    expect((await detalle(sesiones.carla, "cita-pedro")).status).toBe(404)
    expect((await detalle(sesiones.dueña, "cita-ajena")).status).toBe(404)
  })
})

describe("mover o cancelar la cita borra la confirmación de la clienta", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    escenario()
  })

  it("al cambiarle el día o la hora (la dueña o el profesional): null, y la hora nueva hay que confirmarla de nuevo", async () => {
    const res = await put(sesiones.dueña, "cita-carla", {
      startTime: santiago("2026-10-21", "12:00").toISOString(),
      endTime: santiago("2026-10-21", "12:30").toISOString(),
    })
    expect(res.status).toBe(200)
    expect(guardada("cita-carla")).toMatchObject({ startTime: santiago("2026-10-21", "12:00"), confirmadaPorClienteEn: null })
    expect((await res.json()).confirmadaPorClienteEn).toBeNull()

    const propia = await put(sesiones.pedro, "cita-pedro", {
      startTime: santiago("2026-10-20", "16:00").toISOString(),
      endTime: santiago("2026-10-20", "17:00").toISOString(),
    })
    expect(propia.status).toBe(200)
    expect(guardada("cita-pedro").confirmadaPorClienteEn).toBeNull()
  })

  it("al cancelarla desde el panel", async () => {
    const res = await put(sesiones.dueña, "cita-carla", { status: "cancelada" })
    expect(res.status).toBe(200)
    expect(guardada("cita-carla")).toMatchObject({ status: "cancelada", confirmadaPorClienteEn: null })
  })

  it("lo que no cambia la hora ni cancela la deja: notas, o mandar la misma hora", async () => {
    await put(sesiones.dueña, "cita-carla", { notes: "Trae su foto" })
    expect(guardada("cita-carla").confirmadaPorClienteEn).toEqual(CONFIRMO)

    await put(sesiones.dueña, "cita-carla", {
      startTime: santiago("2026-10-20", "10:00").toISOString(),
      endTime: santiago("2026-10-20", "10:30").toISOString(),
    })
    expect(guardada("cita-carla").confirmadaPorClienteEn).toEqual(CONFIRMO)
  })

  it("el profesional no toca la cita de un colega: 404 y la confirmación sigue", async () => {
    const res = await put(sesiones.carla, "cita-pedro", { status: "cancelada" })
    expect(res.status).toBe(404)
    expect(guardada("cita-pedro").confirmadaPorClienteEn).toEqual(CONFIRMO)
  })
})
