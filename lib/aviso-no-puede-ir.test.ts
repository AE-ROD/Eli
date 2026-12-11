import { describe, it, expect, vi, beforeEach } from "vitest"
import { crearBaseFalsa } from "@/pruebas/base-falsa"
import { NEGOCIO, OTRO_NEGOCIO, datosBase } from "@/pruebas/datos"

/**
 * El correo "No puedo ir": la plantilla (asunto, texto, botón) y a quién le
 * llega (el profesional de la cita y la dueña, sin repetir). Nunca lanza.
 */

const enviarMock = vi.hoisted(() => vi.fn())
vi.mock("resend", () => ({ Resend: vi.fn().mockImplementation(() => ({ emails: { send: enviarMock } })) }))

const base = crearBaseFalsa()
vi.mock("@/lib/prisma", () => ({ prisma: base.prisma }))

const INICIO = new Date("2026-12-11T16:00:00.000Z") // 13:00 en Santiago (UTC-3), un viernes

function escenario({ cita = {}, correoDeCarla = "carla@uno.test" }: { cita?: Record<string, unknown>; correoDeCarla?: string } = {}) {
  const datos = datosBase()
  base.reiniciar({
    ...datos,
    user: datos.user.map((u) => (u.id === "u-carla" ? { ...u, email: correoDeCarla } : u)),
    business: datos.business.map((b) => (b.id === NEGOCIO ? { ...b, type: "salon" } : b)),
    customer: [{ id: "c-carla", businessId: NEGOCIO, name: "Carla", lastName: null }],
    appointment: [
      {
        id: "cita-1",
        businessId: NEGOCIO,
        customerId: "c-carla",
        memberId: "m-carla",
        serviceId: "s-corte",
        title: "Corte",
        status: "pendiente",
        startTime: INICIO,
        endTime: new Date(INICIO.getTime() + 3_600_000),
        ...cita,
      },
    ],
  })
}

const enviados = () => enviarMock.mock.calls.map(([envio]) => envio as { to: string; subject: string; html: string })

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  vi.unstubAllEnvs()
  vi.stubEnv("RESEND_API_KEY", "clave-de-prueba")
  vi.stubEnv("NEXTAUTH_URL", "https://eliagenda.com")
  enviarMock.mockResolvedValue({ data: { id: "correo-1" } })
})

describe("enviarAvisoNoPuedeIr (la plantilla)", () => {
  const datos = {
    rubro: "salon",
    emailNegocio: "carla@uno.test",
    nombreNegocio: "Salón Uno",
    nombreCliente: "Carla",
    servicio: "Corte",
    profesional: "Carla Profesional",
    fecha: "2026-12-11",
    hora: "13:00",
    enlaceDeLaAgenda: "https://eliagenda.com/dashboard/agenda?dia=2026-12-11",
  }

  it('el asunto dice quién, qué día y a qué hora: "Carla avisó que no puede ir a su hora del viernes a las 13:00"', async () => {
    const { enviarAvisoNoPuedeIr } = await import("./email")
    await enviarAvisoNoPuedeIr(datos)
    expect(enviados()[0].subject).toBe("Carla avisó que no puede ir a su hora del viernes a las 13:00")
  })

  it("con las palabras del rubro (una clínica dice cita) y sin saltos de línea en el asunto", async () => {
    const { enviarAvisoNoPuedeIr } = await import("./email")
    await enviarAvisoNoPuedeIr({ ...datos, rubro: "odontologia", nombreCliente: "Ana\r\nBcc: x@y.z" })
    expect(enviados()[0].subject).toBe("AnaBcc: x@y.z avisó que no puede ir a su cita del viernes a las 13:00")
  })

  it("trae día, hora, servicio, profesional, el texto simple y un botón a la agenda de ese día", async () => {
    const { enviarAvisoNoPuedeIr } = await import("./email")
    await enviarAvisoNoPuedeIr(datos)
    const { html, to } = enviados()[0]
    expect(to).toBe("carla@uno.test")
    expect(html).toContain("La hora sigue agendada. Decide si la cancelas o la mantienes.")
    expect(html).toContain("viernes, 11 de diciembre de 2026")
    expect(html).toContain("13:00")
    expect(html).toContain("Corte")
    expect(html).toContain("Carla Profesional")
    expect(html).toContain("Ver la agenda del día")
    expect(html).toContain('href="https://eliagenda.com/dashboard/agenda?dia=2026-12-11"')
  })

  it("escapa el nombre de quien avisó", async () => {
    const { enviarAvisoNoPuedeIr } = await import("./email")
    await enviarAvisoNoPuedeIr({ ...datos, nombreCliente: "<script>alert(1)</script>" })
    expect(enviados()[0].html).not.toContain("<script>alert(1)")
  })
})

describe("avisarAlNegocioQueNoPuedeIr (a quién le llega)", () => {
  it("al profesional de la cita y a la dueña, con la fecha y la hora del reloj del negocio y el botón al día", async () => {
    escenario()
    const { avisarAlNegocioQueNoPuedeIr } = await import("./avisos-al-negocio")
    expect(await avisarAlNegocioQueNoPuedeIr("cita-1", NEGOCIO)).toBe(2)
    expect(enviados().map((e) => e.to).sort()).toEqual(["carla@uno.test", "duena@uno.test"])
    for (const envio of enviados()) {
      expect(envio.subject).toBe("Carla avisó que no puede ir a su hora del viernes a las 13:00")
      expect(envio.html).toContain('href="https://eliagenda.com/dashboard/agenda?dia=2026-12-11"')
    }
  })

  it("si el profesional es la misma persona que la dueña (misma casilla), un solo correo", async () => {
    escenario({ correoDeCarla: " Duena@Uno.test " })
    const { avisarAlNegocioQueNoPuedeIr } = await import("./avisos-al-negocio")
    expect(await avisarAlNegocioQueNoPuedeIr("cita-1", NEGOCIO)).toBe(1)
    expect(enviados()).toHaveLength(1)
  })

  it("una cita sin profesional avisa sólo a la dueña", async () => {
    escenario({ cita: { memberId: null } })
    const { avisarAlNegocioQueNoPuedeIr } = await import("./avisos-al-negocio")
    await avisarAlNegocioQueNoPuedeIr("cita-1", NEGOCIO)
    expect(enviados().map((e) => e.to)).toEqual(["duena@uno.test"])
  })

  it("una cita de otro negocio no existe para este: no se manda nada", async () => {
    escenario()
    const { avisarAlNegocioQueNoPuedeIr } = await import("./avisos-al-negocio")
    expect(await avisarAlNegocioQueNoPuedeIr("cita-1", OTRO_NEGOCIO)).toBe(0)
    expect(await avisarAlNegocioQueNoPuedeIr("no-existe", NEGOCIO)).toBe(0)
    expect(enviarMock).not.toHaveBeenCalled()
  })

  it("NUNCA lanza: si el envío falla (o la base), responde 0 y deja el error en el registro", async () => {
    const errores = vi.spyOn(console, "error").mockImplementation(() => {})
    escenario()
    const { avisarAlNegocioQueNoPuedeIr } = await import("./avisos-al-negocio")

    enviarMock.mockRejectedValue(new Error("Resend caído"))
    await expect(avisarAlNegocioQueNoPuedeIr("cita-1", NEGOCIO)).resolves.toBe(0)

    // Uno falla y el otro sale: el que falla no frena al otro.
    enviarMock.mockReset()
    enviarMock.mockRejectedValueOnce(new Error("uno falla")).mockResolvedValue({ data: { id: "x" } })
    await expect(avisarAlNegocioQueNoPuedeIr("cita-1", NEGOCIO)).resolves.toBe(1)

    vi.spyOn(base.prisma.appointment, "findFirst").mockRejectedValueOnce(new Error("base caída"))
    await expect(avisarAlNegocioQueNoPuedeIr("cita-1", NEGOCIO)).resolves.toBe(0)
    errores.mockRestore()
  })
})
