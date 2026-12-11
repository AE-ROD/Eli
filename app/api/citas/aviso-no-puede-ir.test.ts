import { describe, it, expect, vi, beforeEach } from "vitest"
import { crearBaseFalsa } from "@/pruebas/base-falsa"
import { NEGOCIO, OTRO_NEGOCIO, conId, datosBase, pedido, sesiones } from "@/pruebas/datos"

/**
 * "No puedo ir" en la API del panel: `avisoNoPuedeIrEn` viaja con cada cita a
 * quien ya la ve (el profesional, sólo las suyas), "Mantener la hora" lo borra
 * (dueña, encargado y el profesional de la cita; la ajena, 404) y mover o
 * cancelar la cita también.
 */

const mockGetServerSession = vi.fn()
vi.mock("next-auth", () => ({ getServerSession: (...args: unknown[]) => mockGetServerSession(...args) }))
vi.mock("@/lib/auth", () => ({ authOptions: {} }))

const base = crearBaseFalsa()
vi.mock("@/lib/prisma", () => ({ prisma: base.prisma }))

const URL = "http://localhost/api/citas/x"
const santiago = (fecha: string, hora: string) => new Date(`${fecha}T${hora}:00.000-03:00`)
const AVISO = new Date("2026-10-19T21:20:00.000Z")

const cita = (id: string, memberId: string | null, inicio: string, fin: string, datos = {}) => ({
  id,
  businessId: NEGOCIO,
  customerId: "c-maria",
  memberId,
  title: "Corte",
  status: "pendiente",
  startTime: santiago("2026-10-20", inicio),
  endTime: santiago("2026-10-20", fin),
  avisoNoPuedeIrEn: AVISO,
  ...datos,
})

function escenario() {
  const datos = datosBase()
  base.reiniciar({
    ...datos,
    appointment: [
      cita("cita-carla", "m-carla", "10:00", "10:30"),
      cita("cita-pedro", "m-pedro", "11:00", "12:00"),
      cita("cita-sin-aviso", "m-carla", "15:00", "15:30", { avisoNoPuedeIrEn: null }),
      { ...cita("cita-ajena", "m-ajeno", "10:00", "10:30"), businessId: OTRO_NEGOCIO, customerId: "c-ajeno" },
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

async function mantener(sesion: unknown, id: string) {
  const { POST } = await import("./[id]/mantener-la-hora/route")
  mockGetServerSession.mockResolvedValueOnce(sesion)
  const res = await POST(pedido(URL, {}), conId(id))
  return { status: res.status, data: await res.json() }
}

beforeEach(() => {
  vi.clearAllMocks()
  escenario()
})

describe("el aviso de la clienta viaja por la API de citas", () => {
  it("la lista trae cuándo avisó (o null) y nada de otro negocio", async () => {
    const { data } = await lista(sesiones.dueña)
    const porId = Object.fromEntries(data.map((c: { id: string; avisoNoPuedeIrEn: string | null }) => [c.id, c.avisoNoPuedeIrEn]))
    expect(porId).toEqual({ "cita-carla": AVISO.toISOString(), "cita-pedro": AVISO.toISOString(), "cita-sin-aviso": null })
  })

  it("el profesional sólo ve las suyas: el aviso de la cita de un colega no le llega", async () => {
    const { data } = await lista(sesiones.carla)
    expect(data.map((c: { id: string }) => c.id).sort()).toEqual(["cita-carla", "cita-sin-aviso"])
    expect(JSON.stringify(data)).not.toContain("cita-pedro")
  })

  it("el detalle lo trae; la cita de un colega o de otro negocio es un 404", async () => {
    expect((await detalle(sesiones.carla, "cita-carla")).data.avisoNoPuedeIrEn).toBe(AVISO.toISOString())
    expect((await detalle(sesiones.carla, "cita-pedro")).status).toBe(404)
    expect((await detalle(sesiones.dueña, "cita-ajena")).status).toBe(404)
  })
})

describe("POST /api/citas/[id]/mantener-la-hora", () => {
  it.each([
    ["la dueña", sesiones.dueña],
    ["el encargado", sesiones.encargado],
    ["el profesional de la cita", sesiones.carla],
  ])("%s borra el aviso y NO cambia nada más de la cita", async (_quien, sesion) => {
    // `updatedAt` se mueve solo en cualquier escritura: lo demás no cambia.
    const { updatedAt: _antes, ...antes } = guardada("cita-carla")
    const { status, data } = await mantener(sesion, "cita-carla")
    expect(status).toBe(200)
    expect(data).toEqual({ id: "cita-carla", avisoNoPuedeIrEn: null })
    const { updatedAt: _despues, ...despues } = guardada("cita-carla")
    expect(despues).toEqual({ ...antes, avisoNoPuedeIrEn: null })
    // La otra cita con aviso no se toca.
    expect(guardada("cita-pedro").avisoNoPuedeIrEn).toEqual(AVISO)
  })

  it("el profesional no toca la cita de un colega: 404 y el aviso sigue", async () => {
    expect((await mantener(sesiones.carla, "cita-pedro")).status).toBe(404)
    expect(guardada("cita-pedro").avisoNoPuedeIrEn).toEqual(AVISO)
  })

  it("una cita de otro negocio es 404 (nunca 403) y no se toca; tampoco desde el otro negocio por un id de éste", async () => {
    const ajena = await mantener(sesiones.dueña, "cita-ajena")
    expect(ajena.status).toBe(404)
    expect(ajena.data).toEqual({ error: "Cita no encontrada" })
    expect(guardada("cita-ajena").avisoNoPuedeIrEn).toEqual(AVISO)
    expect((await mantener(sesiones.dueñoAjeno, "cita-carla")).status).toBe(404)
    expect(guardada("cita-carla").avisoNoPuedeIrEn).toEqual(AVISO)
  })

  it("un profesional sin miembro falla cerrado (404) y sin sesión es 401", async () => {
    expect((await mantener(sesiones.sinMiembro, "cita-carla")).status).toBe(404)
    expect((await mantener(null, "cita-carla")).status).toBe(401)
    expect(guardada("cita-carla").avisoNoPuedeIrEn).toEqual(AVISO)
  })

  it("una cita que no existe: 404", async () => {
    expect((await mantener(sesiones.dueña, "no-existe")).status).toBe(404)
  })

  it("es idempotente: sin aviso también responde 200 y no escribe", async () => {
    const escribir = vi.spyOn(base.prisma.appointment, "updateMany")
    expect((await mantener(sesiones.dueña, "cita-sin-aviso")).status).toBe(200)
    expect(escribir).not.toHaveBeenCalled()
    expect((await mantener(sesiones.dueña, "cita-carla")).status).toBe(200)
    expect((await mantener(sesiones.dueña, "cita-carla")).status).toBe(200)
    expect(guardada("cita-carla").avisoNoPuedeIrEn).toBeNull()
  })
})

describe("mover o cancelar la cita borra el aviso", () => {
  it("al cambiarle el día o la hora: null (la dueña o el profesional)", async () => {
    const res = await put(sesiones.dueña, "cita-carla", {
      startTime: santiago("2026-10-21", "12:00").toISOString(),
      endTime: santiago("2026-10-21", "12:30").toISOString(),
    })
    expect(res.status).toBe(200)
    expect(guardada("cita-carla").avisoNoPuedeIrEn).toBeNull()
    expect((await res.json()).avisoNoPuedeIrEn).toBeNull()

    const propia = await put(sesiones.pedro, "cita-pedro", {
      startTime: santiago("2026-10-20", "16:00").toISOString(),
      endTime: santiago("2026-10-20", "17:00").toISOString(),
    })
    expect(propia.status).toBe(200)
    expect(guardada("cita-pedro").avisoNoPuedeIrEn).toBeNull()
  })

  it("al cancelarla desde el panel (cancelar es la otra decisión que ofrece el aviso)", async () => {
    expect((await put(sesiones.dueña, "cita-carla", { status: "cancelada" })).status).toBe(200)
    expect(guardada("cita-carla")).toMatchObject({ status: "cancelada", avisoNoPuedeIrEn: null })
  })

  it("lo que no cambia la hora ni cancela lo deja: notas, o mandar la misma hora", async () => {
    await put(sesiones.dueña, "cita-carla", { notes: "Trae su foto" })
    await put(sesiones.dueña, "cita-carla", {
      startTime: santiago("2026-10-20", "10:00").toISOString(),
      endTime: santiago("2026-10-20", "10:30").toISOString(),
    })
    expect(guardada("cita-carla").avisoNoPuedeIrEn).toEqual(AVISO)
  })
})
