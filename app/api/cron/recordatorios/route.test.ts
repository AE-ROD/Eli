import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import type { NextRequest } from "next/server"

const mockEnviarRecordatorio = vi.fn()

vi.mock("@/lib/email", () => ({
  enviarRecordatorio: (...args: unknown[]) => mockEnviarRecordatorio(...args),
}))

const prismaMock = {
  appointment: { findMany: vi.fn(), updateMany: vi.fn() },
}

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }))

const SECRETO = "secreto-del-cron-de-prueba"

/** "Ahora" de los tests: martes 6 de octubre de 2026, 10:00 en Santiago (UTC-3). */
const AHORA = new Date("2026-10-06T13:00:00.000Z")

/** Miércoles 7 a las 10:00 en Santiago: mañana para el negocio. */
const citaDeMañana = {
  id: "cita-1",
  businessId: "negocio-1",
  startTime: new Date("2026-10-07T13:00:00.000Z"),
  title: "Corte",
  customer: { name: "María", lastName: "González", email: "maria@example.com", businessId: "negocio-1" },
  business: { name: "Salón Uno", timezone: "America/Santiago", type: "salon" },
}

const ENVIADO = { data: { id: "correo-1" }, error: null }

const llamada = (headers: Record<string, string> = {}): NextRequest =>
  ({ headers: new Headers(headers) }) as unknown as NextRequest

/** Un 401 no lee citas ni manda correos. */
function expectSinEfectos() {
  expect(prismaMock.appointment.findMany).not.toHaveBeenCalled()
  expect(mockEnviarRecordatorio).not.toHaveBeenCalled()
}

describe("GET /api/cron/recordatorios", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv("CRON_SECRET", SECRETO)
    prismaMock.appointment.findMany.mockResolvedValue([citaDeMañana])
    prismaMock.appointment.updateMany.mockResolvedValue({ count: 1 })
    mockEnviarRecordatorio.mockResolvedValue(ENVIADO)
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(AHORA)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.useRealTimers()
  })

  it("con el header que manda Vercel Cron (`Authorization: Bearer <CRON_SECRET>`): 200 y salen los recordatorios", async () => {
    const { GET } = await import("./route")

    const res = await GET(llamada({ authorization: `Bearer ${SECRETO}` }))

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ total: 1 })
    expect(mockEnviarRecordatorio).toHaveBeenCalledTimes(1)
    expect(mockEnviarRecordatorio).toHaveBeenCalledWith(expect.objectContaining({ emailCliente: "maria@example.com" }))
  })

  it("el recordatorio lleva el rubro del negocio de la cita, y la consulta lo trae", async () => {
    prismaMock.appointment.findMany.mockResolvedValue([{ ...citaDeMañana, business: { ...citaDeMañana.business, type: "odontologia" } }])
    const { GET } = await import("./route")

    await GET(llamada({ authorization: `Bearer ${SECRETO}` }))

    expect(mockEnviarRecordatorio).toHaveBeenCalledWith(expect.objectContaining({ rubro: "odontologia" }))
    // El negocio de este test se arma a mano: la consulta de verdad tiene que pedir el rubro.
    const { select } = prismaMock.appointment.findMany.mock.calls[0][0]
    expect(select.business.select).toMatchObject({ type: true })
  })

  it("sin sede, el recordatorio dice la dirección del negocio y lleva su WhatsApp; la consulta pide sólo eso", async () => {
    prismaMock.appointment.findMany.mockResolvedValue([
      { ...citaDeMañana, sede: null, business: { ...citaDeMañana.business, address: "Av. Italia 1500", comuna: "Ñuñoa", whatsapp: "+56912345678" } },
    ])
    const { GET } = await import("./route")

    await GET(llamada({ authorization: `Bearer ${SECRETO}` }))

    expect(mockEnviarRecordatorio).toHaveBeenCalledWith(
      expect.objectContaining({ lugar: { direccion: "Av. Italia 1500", comuna: "Ñuñoa" }, whatsapp: "+56912345678" })
    )
    const { select } = prismaMock.appointment.findMany.mock.calls[0][0]
    expect(select.business.select).toMatchObject({ address: true, comuna: true, whatsapp: true })
  })

  it("con un Bearer incorrecto: 401", async () => {
    const { GET } = await import("./route")

    const res = await GET(llamada({ authorization: "Bearer otro-secreto" }))

    expect(res.status).toBe(401)
    expectSinEfectos()
  })

  it("con el secreto pero sin el esquema `Bearer`: 401", async () => {
    const { GET } = await import("./route")

    const res = await GET(llamada({ authorization: SECRETO }))

    expect(res.status).toBe(401)
    expectSinEfectos()
  })

  it("sin header: 401", async () => {
    const { GET } = await import("./route")

    const res = await GET(llamada())

    expect(res.status).toBe(401)
    expectSinEfectos()
  })

  it("sin CRON_SECRET en el entorno: 401, aunque llegue `Bearer undefined`", async () => {
    vi.stubEnv("CRON_SECRET", undefined)
    const { GET } = await import("./route")

    const res = await GET(llamada({ authorization: "Bearer undefined" }))

    expect(res.status).toBe(401)
    expectSinEfectos()
  })

  it("con CRON_SECRET vacío: 401, aunque los headers lleguen vacíos", async () => {
    vi.stubEnv("CRON_SECRET", "")
    const { GET } = await import("./route")

    const res = await GET(llamada({ authorization: "Bearer ", "x-cron-secret": "" }))

    expect(res.status).toBe(401)
    expectSinEfectos()
  })

  it("`x-cron-secret` se sigue aceptando por compatibilidad, con el mismo secreto", async () => {
    const { GET } = await import("./route")

    const correcto = await GET(llamada({ "x-cron-secret": SECRETO }))
    expect(correcto.status).toBe(200)

    vi.clearAllMocks()
    const incorrecto = await GET(llamada({ "x-cron-secret": "otro-secreto" }))
    expect(incorrecto.status).toBe(401)
    expectSinEfectos()
  })

  describe("qué cita se recuerda y cómo", () => {
    const autorizada = () => llamada({ authorization: `Bearer ${SECRETO}` })

    it("busca sólo citas sin recordatorio, de clientes con email, ni canceladas, ni completadas, ni 'no vino'", async () => {
      const { GET } = await import("./route")

      await GET(autorizada())

      const { where } = prismaMock.appointment.findMany.mock.calls[0][0]
      expect(where.reminderSentAt).toBeNull()
      expect(where.status.notIn).toEqual(expect.arrayContaining(["cancelada", "completada", "no-asistio"]))
      expect(where.customer).toEqual({ email: { not: null } })
      expect(where.startTime.gte).toEqual(AHORA)
    })

    it("la fecha y la hora del correo son las del reloj del negocio, no las del servidor", async () => {
      const { GET } = await import("./route")

      await GET(autorizada())

      expect(mockEnviarRecordatorio).toHaveBeenCalledWith(
        expect.objectContaining({ fecha: "2026-10-07", hora: "10:00", nombreCliente: "María González" })
      )
    })

    it("'mañana' es en la zona del negocio: una cita de pasado mañana en Santiago no sale, aunque en UTC sea mañana", async () => {
      // 22:00 del martes en Santiago = 01:00 UTC del miércoles. La cita del
      // jueves 8 a las 10:00 de Santiago (13:00 UTC) es "mañana" en UTC pero
      // pasado mañana para el negocio; la del miércoles 7 a las 23:30 sí es mañana.
      vi.setSystemTime(new Date("2026-10-07T01:00:00.000Z"))
      const deJueves = { ...citaDeMañana, id: "jueves", startTime: new Date("2026-10-08T13:00:00.000Z") }
      const deMiercolesNoche = { ...citaDeMañana, id: "miercoles", startTime: new Date("2026-10-08T02:30:00.000Z") }
      prismaMock.appointment.findMany.mockResolvedValue([deJueves, deMiercolesNoche])
      const { GET } = await import("./route")

      const res = await GET(autorizada())

      expect(await res.json()).toMatchObject({ total: 1, enviados: 1 })
      expect(mockEnviarRecordatorio).toHaveBeenCalledTimes(1)
      expect(mockEnviarRecordatorio).toHaveBeenCalledWith(expect.objectContaining({ fecha: "2026-10-07", hora: "23:30" }))
    })

    it("cada negocio con su zona: el mismo instante es mañana para uno y hoy para otro", async () => {
      // Ahora: martes 6, 10:00 en Santiago; en Auckland ya es miércoles 7 a las 02:00.
      // La cita del 7 a las 03:30 UTC es el miércoles 00:30 en Santiago (mañana)
      // y el miércoles 16:30 en Auckland (hoy).
      const startTime = new Date("2026-10-07T03:30:00.000Z")
      const enSantiago = { ...citaDeMañana, startTime }
      const enAuckland = { ...citaDeMañana, id: "auckland", startTime, businessId: "negocio-2", customer: { ...citaDeMañana.customer, businessId: "negocio-2" }, business: { name: "Salón Dos", timezone: "Pacific/Auckland" } }
      prismaMock.appointment.findMany.mockResolvedValue([enSantiago, enAuckland])
      const { GET } = await import("./route")

      await GET(autorizada())

      expect(mockEnviarRecordatorio).toHaveBeenCalledTimes(1)
      expect(mockEnviarRecordatorio).toHaveBeenCalledWith(expect.objectContaining({ nombreNegocio: "Salón Uno", hora: "00:30" }))
    })

    it("pide el negocio de la cita y el de su cliente, para compararlos", async () => {
      const { GET } = await import("./route")

      await GET(autorizada())

      const { select } = prismaMock.appointment.findMany.mock.calls[0][0]
      expect(select.businessId).toBe(true)
      expect(select.customer.select.businessId).toBe(true)
    })

    it("si el cliente es de otro negocio que la cita, no envía ni la marca: la cuenta como omitida", async () => {
      const cruzada = { ...citaDeMañana, id: "cruzada", customer: { ...citaDeMañana.customer, businessId: "negocio-ajeno" } }
      prismaMock.appointment.findMany.mockResolvedValue([cruzada, citaDeMañana])
      const espia = vi.spyOn(console, "error").mockImplementation(() => {})
      const { GET } = await import("./route")

      const res = await GET(autorizada())

      expect(await res.json()).toMatchObject({ total: 1, enviados: 1, fallidos: 0, omitidas: 1 })
      expect(mockEnviarRecordatorio).toHaveBeenCalledTimes(1)
      expect(prismaMock.appointment.updateMany).toHaveBeenCalledTimes(1)
      expect(prismaMock.appointment.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "cita-1", reminderSentAt: null, startTime: citaDeMañana.startTime } }))
      // Se registra sólo el id: ni el correo ni el nombre del cliente.
      expect(espia).toHaveBeenCalledWith(expect.stringContaining("omitido"), { citaId: "cruzada" })
      espia.mockRestore()
    })

    it("marca reminderSentAt antes de enviar, y sólo si seguía vacío y con la misma hora", async () => {
      const { GET } = await import("./route")

      await GET(autorizada())

      expect(prismaMock.appointment.updateMany).toHaveBeenCalledTimes(1)
      expect(prismaMock.appointment.updateMany).toHaveBeenCalledWith({
        where: { id: "cita-1", reminderSentAt: null, startTime: citaDeMañana.startTime },
        data: { reminderSentAt: AHORA },
      })
      expect(prismaMock.appointment.updateMany.mock.invocationCallOrder[0]).toBeLessThan(
        mockEnviarRecordatorio.mock.invocationCallOrder[0]
      )
    })

    it("si otro proceso ya la marcó, no la reenvía", async () => {
      prismaMock.appointment.updateMany.mockResolvedValue({ count: 0 })
      const { GET } = await import("./route")

      const res = await GET(autorizada())

      expect(res.status).toBe(200)
      expect(mockEnviarRecordatorio).not.toHaveBeenCalled()
    })

    it("si el envío falla, libera la marca para que se pueda reintentar", async () => {
      mockEnviarRecordatorio.mockResolvedValue({ data: null, error: { name: "rate_limit_exceeded", message: "x" } })
      const { GET } = await import("./route")

      const res = await GET(autorizada())

      expect(await res.json()).toMatchObject({ enviados: 0, fallidos: 1 })
      expect(prismaMock.appointment.updateMany).toHaveBeenLastCalledWith({
        where: { id: "cita-1", reminderSentAt: AHORA },
        data: { reminderSentAt: null },
      })
    })

    it("si el envío lanza, el correo pudo salir: la marca se queda (no se duplica) y sigue con las demás", async () => {
      const otra = { ...citaDeMañana, id: "cita-2" }
      prismaMock.appointment.findMany.mockResolvedValue([citaDeMañana, otra])
      mockEnviarRecordatorio.mockRejectedValueOnce(new Error("caída")).mockResolvedValueOnce(ENVIADO)
      vi.spyOn(console, "error").mockImplementation(() => {})
      const { GET } = await import("./route")

      const res = await GET(autorizada())

      expect(await res.json()).toMatchObject({ total: 2, enviados: 1, fallidos: 1, dudosos: 1 })
      expect(prismaMock.appointment.updateMany).not.toHaveBeenCalledWith(
        expect.objectContaining({ data: { reminderSentAt: null } })
      )
    })

    it("con un error ambiguo de Resend (el correo pudo llegar), la marca tampoco se libera", async () => {
      mockEnviarRecordatorio.mockResolvedValue({ data: null, error: { name: "application_error", message: "x" } })
      vi.spyOn(console, "error").mockImplementation(() => {})
      const { GET } = await import("./route")

      expect(await (await GET(autorizada())).json()).toMatchObject({ enviados: 0, fallidos: 1, dudosos: 1 })
      // Sólo la marca: ninguna escritura la deshace.
      expect(prismaMock.appointment.updateMany).toHaveBeenCalledTimes(1)
    })

    it("sin clave de Resend no se intentó: se libera para reintentar", async () => {
      mockEnviarRecordatorio.mockResolvedValue(null)
      const { GET } = await import("./route")

      expect(await (await GET(autorizada())).json()).toMatchObject({ fallidos: 1, dudosos: 0 })
      expect(prismaMock.appointment.updateMany).toHaveBeenLastCalledWith({
        where: { id: "cita-1", reminderSentAt: AHORA },
        data: { reminderSentAt: null },
      })
    })
  })

  describe("lee por páginas, sin cortar en silencio", () => {
    const autorizada = () => llamada({ authorization: `Bearer ${SECRETO}` })

    const pagina = (desde: number, cuantas: number) =>
      Array.from({ length: cuantas }, (_, i) => ({
        ...citaDeMañana,
        id: `cita-${String(desde + i).padStart(4, "0")}`,
        customer: { ...citaDeMañana.customer, email: null },
      }))

    it("con una página llena pide la siguiente, después de la última leída", async () => {
      prismaMock.appointment.findMany.mockResolvedValueOnce(pagina(0, 500)).mockResolvedValueOnce([citaDeMañana])
      const { GET } = await import("./route")

      const res = await GET(autorizada())

      expect(await res.json()).toMatchObject({ total: 1, enviados: 1, incompleto: false })
      expect(prismaMock.appointment.findMany).toHaveBeenCalledTimes(2)
      const { where } = prismaMock.appointment.findMany.mock.calls[1][0]
      expect(where.AND[1]).toEqual({
        OR: [
          { startTime: { gt: citaDeMañana.startTime } },
          { startTime: citaDeMañana.startTime, id: { gt: "cita-0499" } },
        ],
      })
    })

    it("si llega al tope de páginas, lo dice: incompleto", async () => {
      prismaMock.appointment.findMany.mockResolvedValue(pagina(0, 500))
      const { GET } = await import("./route")

      const res = await GET(autorizada())

      expect(await res.json()).toMatchObject({ incompleto: true })
      expect(prismaMock.appointment.findMany).toHaveBeenCalledTimes(20)
    })
  })

  describe("reservas públicas sin enlace de gestión (#106)", () => {
    const autorizada = () => llamada({ authorization: `Bearer ${SECRETO}` })
    const sinEnlace = {
      ...citaDeMañana,
      status: "pendiente",
      source: "reserva-publica",
      manageTokenHash: null,
      business: { ...citaDeMañana.business, slug: "salon-uno", cancelacionHorasAntes: 24 },
    }
    const llamadasQuePonenToken = () =>
      prismaMock.appointment.updateMany.mock.calls.filter(([args]) => "manageTokenHash" in (args as { data: object }).data && (args as { data: { manageTokenHash: unknown } }).data.manageTokenHash !== null)

    it("genera un token, guarda sólo su hash si seguía vacío y manda el enlace", async () => {
      prismaMock.appointment.findMany.mockResolvedValue([sinEnlace])
      const { GET } = await import("./route")
      const { hashDeToken } = await import("@/lib/tokens")

      await GET(autorizada())

      const [[{ where, data }]] = llamadasQuePonenToken() as [[{ where: object; data: { manageTokenHash: string } }]]
      expect(where).toEqual({ id: "cita-1", businessId: "negocio-1", manageTokenHash: null })
      const datos = mockEnviarRecordatorio.mock.calls[0][0] as { enlaceDeGestion: string; plazoHoras: number }
      const token = datos.enlaceDeGestion.split("/cita/")[1]
      expect(datos.enlaceDeGestion).toContain("/reservar/salon-uno/cita/")
      expect(hashDeToken(token)).toBe(data.manageTokenHash)
      expect(token).not.toBe(data.manageTokenHash)
      expect(datos.plazoHoras).toBe(24)
    })

    it("el enlace sale de urlBase(): NEXTAUTH_URL sin la barra final", async () => {
      vi.stubEnv("NEXTAUTH_URL", "https://eli.test/")
      prismaMock.appointment.findMany.mockResolvedValue([sinEnlace])
      const { GET } = await import("./route")

      await GET(autorizada())

      const datos = mockEnviarRecordatorio.mock.calls[0][0] as { enlaceDeGestion: string }
      expect(datos.enlaceDeGestion).toMatch(/^https:\/\/eli\.test\/reservar\/salon-uno\/cita\//)
    })

    it("en producción sin NEXTAUTH_URL, el recordatorio sale igual, sin enlace y sin crear un token que nadie recibiría", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {})
      vi.stubEnv("NEXTAUTH_URL", "")
      vi.stubEnv("NODE_ENV", "production")
      prismaMock.appointment.findMany.mockResolvedValue([sinEnlace])
      const { GET } = await import("./route")

      const res = await GET(autorizada())

      expect(res.status).toBe(200)
      expect(await res.json()).toMatchObject({ enviados: 1 })
      expect(llamadasQuePonenToken()).toHaveLength(0)
      expect(mockEnviarRecordatorio).toHaveBeenCalledTimes(1)
      expect(mockEnviarRecordatorio.mock.calls[0][0]).not.toHaveProperty("enlaceDeGestion")
    })

    it("con un enlace existente no lo pisa ni manda uno", async () => {
      prismaMock.appointment.findMany.mockResolvedValue([{ ...sinEnlace, manageTokenHash: "hash-existente" }])
      const { GET } = await import("./route")

      await GET(autorizada())

      expect(llamadasQuePonenToken()).toHaveLength(0)
      expect(mockEnviarRecordatorio.mock.calls[0][0]).not.toHaveProperty("enlaceDeGestion")
    })

    it("si otro proceso le puso uno entretanto, sale sin enlace", async () => {
      prismaMock.appointment.findMany.mockResolvedValue([sinEnlace])
      prismaMock.appointment.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 })
      const { GET } = await import("./route")

      await GET(autorizada())

      expect(mockEnviarRecordatorio).toHaveBeenCalledTimes(1)
      expect(mockEnviarRecordatorio.mock.calls[0][0]).not.toHaveProperty("enlaceDeGestion")
    })

    it("las citas del panel no reciben enlace", async () => {
      prismaMock.appointment.findMany.mockResolvedValue([{ ...sinEnlace, source: "panel" }])
      const { GET } = await import("./route")

      await GET(autorizada())

      expect(llamadasQuePonenToken()).toHaveLength(0)
      expect(mockEnviarRecordatorio.mock.calls[0][0]).not.toHaveProperty("enlaceDeGestion")
    })

    it("si el envío falla, borra el hash que puso y la marca en una sola escritura", async () => {
      prismaMock.appointment.findMany.mockResolvedValue([sinEnlace])
      mockEnviarRecordatorio.mockResolvedValue({ data: null, error: { name: "rate_limit_exceeded", message: "x" } })
      const { GET } = await import("./route")

      await GET(autorizada())

      const [[{ data }]] = llamadasQuePonenToken() as [[{ data: { manageTokenHash: string } }]]
      // marcar, poner el token y una única limpieza: no hay una segunda escritura que pueda fallar sola.
      expect(prismaMock.appointment.updateMany).toHaveBeenCalledTimes(3)
      expect(prismaMock.appointment.updateMany).toHaveBeenLastCalledWith({
        where: { id: "cita-1", businessId: "negocio-1", reminderSentAt: AHORA, manageTokenHash: data.manageTokenHash },
        data: { reminderSentAt: null, manageTokenHash: null },
      })
    })

    it("#140: si Resend responde un error ambiguo (el correo pudo llegar), el hash y la marca se quedan", async () => {
      prismaMock.appointment.findMany.mockResolvedValue([sinEnlace])
      mockEnviarRecordatorio.mockResolvedValue({ data: null, error: { name: "application_error", message: "x" } })
      vi.spyOn(console, "error").mockImplementation(() => {})
      const { GET } = await import("./route")

      expect(await (await GET(autorizada())).json()).toMatchObject({ enviados: 0, fallidos: 1, dudosos: 1 })

      expect(llamadasQuePonenToken()).toHaveLength(1)
      // Marcar y poner el token: nada más.
      expect(prismaMock.appointment.updateMany).toHaveBeenCalledTimes(2)
      expect(prismaMock.appointment.updateMany.mock.calls.some(([args]) => (args as { data: object }).data && "manageTokenHash" in (args as { data: object }).data && (args as { data: { manageTokenHash: unknown } }).data.manageTokenHash === null)).toBe(false)
    })

    it("#140: si el envío lanza con el enlace ya puesto, no se borra el hash ni se libera la marca", async () => {
      prismaMock.appointment.findMany.mockResolvedValue([sinEnlace])
      mockEnviarRecordatorio.mockRejectedValue(new Error("se cortó la respuesta"))
      vi.spyOn(console, "error").mockImplementation(() => {})
      const { GET } = await import("./route")

      await GET(autorizada())

      expect(prismaMock.appointment.updateMany).toHaveBeenCalledTimes(2)
    })

    it("si falla antes de intentar el envío (al poner el enlace), seguro no salió: se libera la marca", async () => {
      prismaMock.appointment.findMany.mockResolvedValue([sinEnlace])
      prismaMock.appointment.updateMany.mockResolvedValueOnce({ count: 1 }).mockRejectedValueOnce(new Error("caída"))
      vi.spyOn(console, "error").mockImplementation(() => {})
      const { GET } = await import("./route")

      expect(await (await GET(autorizada())).json()).toMatchObject({ fallidos: 1, dudosos: 0 })
      expect(mockEnviarRecordatorio).not.toHaveBeenCalled()
      expect(prismaMock.appointment.updateMany).toHaveBeenLastCalledWith({
        where: { id: "cita-1", reminderSentAt: AHORA },
        data: { reminderSentAt: null },
      })
    })

    it("#164: dentro del plazo no genera enlace y el correo no ofrece cancelar ni cambiar", async () => {
      // La cita es en 24 horas; con 48 de plazo ya no se puede cambiar.
      prismaMock.appointment.findMany.mockResolvedValue([{ ...sinEnlace, business: { ...sinEnlace.business, cancelacionHorasAntes: 48 } }])
      const { GET } = await import("./route")

      await GET(autorizada())

      expect(llamadasQuePonenToken()).toHaveLength(0)
      const datos = mockEnviarRecordatorio.mock.calls[0][0] as { sePuedeCambiar: boolean }
      expect(datos).not.toHaveProperty("enlaceDeGestion")
      expect(datos.sePuedeCambiar).toBe(false)
    })

    it("#164: fuera del plazo dice que se puede cambiar", async () => {
      prismaMock.appointment.findMany.mockResolvedValue([sinEnlace])
      const { GET } = await import("./route")

      await GET(autorizada())

      expect((mockEnviarRecordatorio.mock.calls[0][0] as { sePuedeCambiar: boolean }).sePuedeCambiar).toBe(true)
    })

    it("si la limpieza falla, no deja un hash suelto: no hay escritura parcial que reintentar", async () => {
      prismaMock.appointment.findMany.mockResolvedValue([sinEnlace])
      mockEnviarRecordatorio.mockResolvedValue({ data: null, error: { name: "rate_limit_exceeded", message: "x" } })
      prismaMock.appointment.updateMany
        .mockResolvedValueOnce({ count: 1 })
        .mockResolvedValueOnce({ count: 1 })
        .mockRejectedValueOnce(new Error("caída"))
      vi.spyOn(console, "error").mockImplementation(() => {})
      const { GET } = await import("./route")

      const res = await GET(autorizada())

      expect(res.status).toBe(200)
      expect(await res.json()).toMatchObject({ enviados: 0, fallidos: 1 })
      expect(prismaMock.appointment.updateMany).toHaveBeenCalledTimes(3)
    })
  })

  describe("dónde queda la hora, si tiene sede (etapa 9)", () => {
    const autorizada = () => llamada({ authorization: `Bearer ${SECRETO}` })
    const providencia = { nombre: "Providencia", direccion: "Av. Providencia 1234", comuna: "Providencia" }
    const negocioConVariasSedes = { ...citaDeMañana.business }

    it("con varias sedes activas y una cita con sede, el recordatorio dice dónde", async () => {
      prismaMock.appointment.findMany.mockResolvedValue([{ ...citaDeMañana, sede: providencia, business: negocioConVariasSedes }])
      const { GET } = await import("./route")

      await GET(autorizada())

      expect(mockEnviarRecordatorio).toHaveBeenCalledWith(expect.objectContaining({ lugar: providencia }))
    })

    it("con una sola sede activa también dice dónde: la hora tiene sede", async () => {
      prismaMock.appointment.findMany.mockResolvedValue([{ ...citaDeMañana, sede: providencia, business: citaDeMañana.business }])
      const { GET } = await import("./route")

      await GET(autorizada())

      expect(mockEnviarRecordatorio).toHaveBeenCalledWith(expect.objectContaining({ lugar: providencia }))
    })

    it("sin sedes (todo negocio de hoy y todo plan Equipo) sale como siempre: sin `lugar`", async () => {
      const { GET } = await import("./route")

      await GET(autorizada())
      prismaMock.appointment.findMany.mockResolvedValue([
        { ...citaDeMañana, sede: null, business: citaDeMañana.business },
      ])
      await GET(autorizada())

      for (const llamadaAlCorreo of mockEnviarRecordatorio.mock.calls) expect(llamadaAlCorreo[0]).not.toHaveProperty("lugar")
    })

    it("una cita sin sede en un negocio con varias (de antes de tenerlas) sale como siempre", async () => {
      prismaMock.appointment.findMany.mockResolvedValue([{ ...citaDeMañana, sede: null, business: negocioConVariasSedes }])
      const { GET } = await import("./route")

      await GET(autorizada())

      expect(mockEnviarRecordatorio.mock.calls[0][0]).not.toHaveProperty("lugar")
    })

    it("la consulta pide de la sede sólo el nombre, la dirección y la comuna, y del negocio nada de sedes", async () => {
      const { GET } = await import("./route")

      await GET(autorizada())

      const { select } = prismaMock.appointment.findMany.mock.calls[0][0]
      expect(select.sede).toEqual({ select: { nombre: true, direccion: true, comuna: true } })
      expect(select.business.select).not.toHaveProperty("sedes")
      expect(select.business.select).not.toHaveProperty("plan")
    })
  })
})
