import { beforeEach, describe, expect, it, vi } from "vitest"
import { crearBaseFalsa } from "@/pruebas/base-falsa"
import { OTRO_NEGOCIO, datosBase, sesiones } from "@/pruebas/datos"

/**
 * El Inicio lee "Deja tu negocio listo" en el servidor y se la pasa a la
 * pantalla, para que llegue con el HTML y no empuje todo al aparecer. Lo que
 * se prueba: sólo para el dueño, sólo con su negocio, y que una falla no
 * tumbe el Inicio (la pantalla la pide sola, `undefined`).
 */

const { mockGetServerSession } = vi.hoisted(() => ({ mockGetServerSession: vi.fn() }))
vi.mock("next-auth", () => ({ getServerSession: (...args: unknown[]) => mockGetServerSession(...args) }))
vi.mock("@/lib/auth", () => ({ authOptions: {} }))
vi.mock("./_componentes/inicio-del-panel", () => ({ InicioDelPanel: () => null }))

const base = crearBaseFalsa()
vi.mock("@/lib/prisma", () => ({ prisma: base.prisma }))

const EN_UN_MES = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)

function escenario() {
  const datos = datosBase()
  return {
    ...datos,
    business: [
      { ...datos.business[0], pruebaTerminaEl: EN_UN_MES },
      // El otro negocio hizo todo: si algo suyo se cuela, un paso del 1 aparece hecho.
      { ...datos.business[1], pruebaTerminaEl: EN_UN_MES, enlaceCompartidoAt: new Date("2026-01-05T12:00:00.000Z") },
    ],
    workSchedule: [
      { id: "h-ajeno", businessId: OTRO_NEGOCIO, memberId: null, dayOfWeek: 1, startTime: "09:00", endTime: "18:00", active: true },
    ],
    appointment: [
      {
        id: "cita-ajena",
        businessId: OTRO_NEGOCIO,
        title: "Corte",
        source: "reserva-publica",
        startTime: new Date("2026-10-06T14:00:00.000Z"),
        endTime: new Date("2026-10-06T14:30:00.000Z"),
      },
    ],
  }
}

async function listaQueRecibe(sesion: unknown) {
  mockGetServerSession.mockResolvedValueOnce(sesion)
  const { default: PaginaPanel } = await import("./page")
  const elemento = await PaginaPanel()
  return (elemento.props as { listaDeInicio: unknown }).listaDeInicio
}

describe("/dashboard: la lista de inicio llega desde el servidor", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    base.reiniciar(escenario())
  })

  it("al dueño le llega la de SU negocio, nada del otro", async () => {
    expect(await listaQueRecibe(sesiones.dueña)).toEqual({
      pasos: { horario: false, servicios: true, enlace: false, primeraReserva: false },
      pruebaTerminada: false,
    })
    expect(await listaQueRecibe(sesiones.dueñoAjeno)).toEqual({
      pasos: { horario: true, servicios: true, enlace: true, primeraReserva: true },
      pruebaTerminada: false,
    })
  })

  it.each([
    ["sin sesión", null],
    ["encargado", sesiones.encargado],
    ["profesional", sesiones.carla],
  ])("%s: null y ni se consulta la base", async (_quien, sesion) => {
    expect(await listaQueRecibe(sesion)).toBeNull()
    expect(base.prisma.business.findUnique).not.toHaveBeenCalled()
  })

  it("si la base falla, undefined: la pantalla la pide sola y el Inicio no se cae", async () => {
    base.prisma.business.findUnique.mockRejectedValueOnce(new Error("base caída"))

    expect(await listaQueRecibe(sesiones.dueña)).toBeUndefined()
  })
})
