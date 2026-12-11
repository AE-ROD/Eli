import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { crearBaseFalsa } from "@/pruebas/base-falsa"
import { NEGOCIO, OTRO_NEGOCIO, datosBase, sesiones } from "@/pruebas/datos"

const mockGetServerSession = vi.fn()
vi.mock("next-auth", () => ({ getServerSession: (...args: unknown[]) => mockGetServerSession(...args) }))
vi.mock("@/lib/auth", () => ({ authOptions: {} }))

const base = crearBaseFalsa()
vi.mock("@/lib/prisma", () => ({ prisma: base.prisma }))

const AHORA = new Date("2026-10-15T15:00:00.000Z")

const fila = (id: string, businessId: string, extra: Record<string, unknown> = {}) => ({
  id,
  businessId,
  tipo: "recordatorio",
  canal: "whatsapp",
  categoria: "servicio",
  referencia: id,
  enviadoAt: new Date("2026-10-02T12:00:00Z"),
  ...extra,
})

function prender() {
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "1098")
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "token-secreto")
  vi.stubEnv("WHATSAPP_APP_SECRET", "app-secret")
  vi.stubEnv("WHATSAPP_VERIFY_TOKEN", "verify")
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.unstubAllEnvs()
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(AHORA)
  const datos = datosBase()
  base.reiniciar({
    ...datos,
    business: datos.business.map((b) => (b.id === NEGOCIO ? { ...b, plan: "independiente" } : b)),
    envioAClientes: [
      fila("a", NEGOCIO),
      fila("b", NEGOCIO, { tipo: "confirmacion-de-reserva" }),
      fila("de-correo", NEGOCIO, { canal: "correo" }),
      fila("ajeno", OTRO_NEGOCIO),
    ],
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

async function leer() {
  const { GET } = await import("./route")
  const respuesta = await GET()
  return { status: respuesta.status, cuerpo: await respuesta.json() }
}

describe("GET /api/configuracion/whatsapp", () => {
  it("sin WhatsApp en el servidor: sólo dice que está apagado, sin números", async () => {
    mockGetServerSession.mockResolvedValue(sesiones.dueña)
    expect(await leer()).toEqual({ status: 200, cuerpo: { activo: false } })
  })

  it("con WhatsApp: lo usado este mes contra lo incluido en el plan, sólo de su negocio", async () => {
    prender()
    mockGetServerSession.mockResolvedValue(sesiones.dueña)
    expect(await leer()).toEqual({
      status: 200,
      cuerpo: { activo: true, mes: "2026-10", cuota: { usados: 2, incluidos: 60, quedan: 58, disponible: true } },
    })
  })

  it("la dueña de otro negocio ve lo suyo (plan Equipo, sin envíos propios)", async () => {
    prender()
    mockGetServerSession.mockResolvedValue(sesiones.dueñoAjeno)
    const { cuerpo } = await leer()
    expect(cuerpo.cuota).toEqual({ usados: 1, incluidos: 200, quedan: 199, disponible: true })
  })

  it.each([
    ["el encargado", sesiones.encargado],
    ["una profesional", sesiones.carla],
    ["un profesional sin miembro", sesiones.sinMiembro],
    ["sin sesión", null],
  ])("%s: 401", async (_quien, sesion) => {
    prender()
    mockGetServerSession.mockResolvedValue(sesion)
    expect(await leer()).toEqual({ status: 401, cuerpo: { error: "No autorizado" } })
  })

  it("nunca devuelve variables de entorno ni teléfonos", async () => {
    prender()
    mockGetServerSession.mockResolvedValue(sesiones.dueña)
    const { cuerpo } = await leer()
    expect(JSON.stringify(cuerpo)).not.toMatch(/token|secret|verify|\+56|1098/i)
  })
})
