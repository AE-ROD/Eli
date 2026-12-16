import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"
import { Prisma } from "@prisma/client"

const mockEnviarCorreoDePrueba = vi.fn()

vi.mock("@/lib/email", () => ({
  enviarCorreoDePrueba: (...args: unknown[]) => mockEnviarCorreoDePrueba(...args),
}))

const prismaMock = {
  correoDeCuenta: { create: vi.fn(), deleteMany: vi.fn() },
  business: { findUnique: vi.fn() },
}

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }))

const negocio = {
  id: "negocio-1",
  name: "Peluquería Sol",
  slug: "peluqueria-sol",
  timezone: "America/Santiago",
  type: "salon",
  createdAt: new Date("2026-10-20T15:00:00Z"),
  pruebaTerminaEl: new Date("2026-10-27T15:00:00Z"),
  recibeCorreosDePrueba: true,
  user: {
    id: "usuario-1",
    name: "Ana",
    email: "ana.privada@ejemplo.com",
    correosDesactivados: false,
    emailVerificadoEn: new Date("2026-10-20T15:05:00Z") as Date | null,
  },
  correosDeCuenta: [] as Array<{ tipo: string; enviadoAt: Date }>,
  codigosCanjeados: [] as Array<{ id: string }>,
  suscripcion: null as { estado: string; periodoHasta: Date | null } | null,
}

const consejo = { tipo: "consejo" as const, ultimoDia: "2026-10-27", diasRestantes: 4 }

function choqueDeUnico() {
  return new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
    code: "P2002",
    clientVersion: "test",
    meta: { target: ["businessId", "tipo"] },
  })
}

describe("mandarCorreoDePrueba: el candado de CorreoDeCuenta", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv("NEXTAUTH_SECRET", "secreto-de-prueba")
    vi.stubEnv("NEXTAUTH_URL", "https://eli.app")
    prismaMock.correoDeCuenta.create.mockResolvedValue({ id: "fila-1" })
    prismaMock.correoDeCuenta.deleteMany.mockResolvedValue({ count: 1 })
    mockEnviarCorreoDePrueba.mockResolvedValue({ data: { id: "correo-1" }, error: null, headers: null })
  })

  it("inserta la fila antes de enviar y la deja si el envío sale bien", async () => {
    const { mandarCorreoDePrueba } = await import("./enviar-correo-de-prueba")

    const resultado = await mandarCorreoDePrueba(negocio, consejo)

    expect(resultado).toBe("enviado")
    expect(prismaMock.correoDeCuenta.create).toHaveBeenCalledWith({
      data: { businessId: "negocio-1", tipo: "consejo" },
      select: { id: true },
    })
    expect(prismaMock.correoDeCuenta.create.mock.invocationCallOrder[0]).toBeLessThan(
      mockEnviarCorreoDePrueba.mock.invocationCallOrder[0],
    )
    expect(prismaMock.correoDeCuenta.deleteMany).not.toHaveBeenCalled()
  })

  it("arma los enlaces del panel, de reservas y de baja con NEXTAUTH_URL", async () => {
    const { mandarCorreoDePrueba } = await import("./enviar-correo-de-prueba")
    const { usuarioDelTokenDeBaja } = await import("./baja-de-correos")

    await mandarCorreoDePrueba(negocio, consejo)

    const [tipo, datos] = mockEnviarCorreoDePrueba.mock.calls[0]
    expect(tipo).toBe("consejo")
    expect(datos).toMatchObject({
      emailDueno: "ana.privada@ejemplo.com",
      enlacePanel: "https://eli.app/dashboard",
      enlaceReservas: "https://eli.app/reservar/peluqueria-sol",
      ultimoDia: "2026-10-27",
      diasRestantes: 4,
    })
    const token = (datos.enlaceDeBaja as string).replace("https://eli.app/baja-de-correos/", "")
    expect(usuarioDelTokenDeBaja(token)).toBe("usuario-1")
  })

  it("el correo lleva el rubro del negocio, para que hable con sus palabras", async () => {
    const { mandarCorreoDePrueba, SELECCION_PARA_CORREO } = await import("./enviar-correo-de-prueba")

    await mandarCorreoDePrueba(negocio, consejo)
    await mandarCorreoDePrueba({ ...negocio, id: "negocio-2", type: "odontologia" }, consejo)

    expect(mockEnviarCorreoDePrueba.mock.calls[0][1]).toMatchObject({ rubro: "salon" })
    expect(mockEnviarCorreoDePrueba.mock.calls[1][1]).toMatchObject({ rubro: "odontologia" })
    // La consulta de verdad tiene que traerlo: el negocio de este test se arma a mano.
    expect(SELECCION_PARA_CORREO).toMatchObject({ type: true })
  })

  it("con la fila ya existente (P2002) no envía: 'ya-enviado'", async () => {
    const { mandarCorreoDePrueba } = await import("./enviar-correo-de-prueba")
    prismaMock.correoDeCuenta.create.mockRejectedValueOnce(choqueDeUnico())

    expect(await mandarCorreoDePrueba(negocio, consejo)).toBe("ya-enviado")
    expect(mockEnviarCorreoDePrueba).not.toHaveBeenCalled()
    expect(prismaMock.correoDeCuenta.deleteMany).not.toHaveBeenCalled()
  })

  it("si la base falla al insertar, no envía y cuenta un fallo", async () => {
    const { mandarCorreoDePrueba } = await import("./enviar-correo-de-prueba")
    vi.spyOn(console, "error").mockImplementation(() => {})
    prismaMock.correoDeCuenta.create.mockRejectedValueOnce(new Error("conexión caída"))

    expect(await mandarCorreoDePrueba(negocio, consejo)).toBe("fallido")
    expect(mockEnviarCorreoDePrueba).not.toHaveBeenCalled()
  })

  it.each([
    ["Resend responde { error }", () => mockEnviarCorreoDePrueba.mockResolvedValueOnce({ data: null, error: { name: "rate_limit_exceeded", message: "ana.privada@ejemplo.com", statusCode: 429 }, headers: null })],
    ["no hay RESEND_API_KEY (null)", () => mockEnviarCorreoDePrueba.mockResolvedValueOnce(null)],
    ["el envío lanza", () => mockEnviarCorreoDePrueba.mockRejectedValueOnce(new Error("red"))],
  ])("si %s, borra la fila para reintentar y cuenta un fallo, sin datos personales en el log", async (_caso, preparar) => {
    const { mandarCorreoDePrueba } = await import("./enviar-correo-de-prueba")
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    preparar()

    expect(await mandarCorreoDePrueba(negocio, consejo)).toBe("fallido")
    expect(prismaMock.correoDeCuenta.deleteMany).toHaveBeenCalledWith({ where: { businessId: "negocio-1", tipo: "consejo" } })
    const escrito = JSON.stringify(log.mock.calls)
    expect(escrito).not.toContain("ana.privada")
    expect(escrito).not.toContain("Peluquería")
  })

  it("sin NEXTAUTH_SECRET no hay enlace de baja: no envía y libera la fila", async () => {
    const { mandarCorreoDePrueba } = await import("./enviar-correo-de-prueba")
    vi.spyOn(console, "error").mockImplementation(() => {})
    vi.stubEnv("NEXTAUTH_SECRET", "")

    expect(await mandarCorreoDePrueba(negocio, consejo)).toBe("fallido")
    expect(mockEnviarCorreoDePrueba).not.toHaveBeenCalled()
    expect(prismaMock.correoDeCuenta.deleteMany).toHaveBeenCalled()
  })

  it("en producción sin NEXTAUTH_URL no manda enlaces a localhost: no envía y libera la fila (el cron reintenta)", async () => {
    const { mandarCorreoDePrueba } = await import("./enviar-correo-de-prueba")
    vi.spyOn(console, "error").mockImplementation(() => {})
    vi.stubEnv("NEXTAUTH_URL", "")
    vi.stubEnv("NODE_ENV", "production")

    expect(await mandarCorreoDePrueba(negocio, consejo)).toBe("fallido")
    expect(mockEnviarCorreoDePrueba).not.toHaveBeenCalled()
    expect(prismaMock.correoDeCuenta.deleteMany).toHaveBeenCalled()
    vi.unstubAllEnvs()
  })
})

describe("mandarCorreoDePrueba: sólo a dueñas con el correo confirmado", () => {
  beforeEach(() => vi.clearAllMocks())

  it("sin confirmar no manda ni registra nada: el correo queda pendiente para cuando confirme", async () => {
    const { mandarCorreoDePrueba, recibeCorreos, SELECCION_PARA_CORREO } = await import("./enviar-correo-de-prueba")
    const sinConfirmar = { ...negocio, user: { ...negocio.user, emailVerificadoEn: null } }

    expect(await mandarCorreoDePrueba(sinConfirmar, consejo)).toBe("sin-verificar")

    expect(prismaMock.correoDeCuenta.create).not.toHaveBeenCalled()
    expect(mockEnviarCorreoDePrueba).not.toHaveBeenCalled()
    expect(recibeCorreos(sinConfirmar)).toBe(false)
    expect(recibeCorreos(negocio)).toBe(true)
    // El cron y la bienvenida leen el dato con la misma selección.
    expect(SELECCION_PARA_CORREO.user.select).toMatchObject({ emailVerificadoEn: true })
  })
})

describe("enviarBienvenida", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv("NEXTAUTH_SECRET", "secreto-de-prueba")
    prismaMock.correoDeCuenta.create.mockResolvedValue({ id: "fila-1" })
    mockEnviarCorreoDePrueba.mockResolvedValue({ data: { id: "correo-1" }, error: null, headers: null })
  })

  it("manda la bienvenida con el fin de la prueba en la zona del negocio", async () => {
    const { enviarBienvenida } = await import("./enviar-correo-de-prueba")
    prismaMock.business.findUnique.mockResolvedValue(negocio)

    expect(await enviarBienvenida("negocio-1")).toBe("enviado")
    expect(prismaMock.business.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "negocio-1" } }))
    expect(mockEnviarCorreoDePrueba.mock.calls[0][0]).toBe("bienvenida")
    expect(mockEnviarCorreoDePrueba.mock.calls[0][1].ultimoDia).toBe("2026-10-27")
  })

  it.each([
    ["el negocio no existe", null],
    ["el negocio no recibe correos de prueba", { ...negocio, recibeCorreosDePrueba: false }],
    ["el dueño se dio de baja", { ...negocio, user: { ...negocio.user, correosDesactivados: true } }],
    ["el dueño no confirmó su correo", { ...negocio, user: { ...negocio.user, emailVerificadoEn: null } }],
  ])("si %s, no hace nada", async (_caso, encontrado) => {
    const { enviarBienvenida } = await import("./enviar-correo-de-prueba")
    prismaMock.business.findUnique.mockResolvedValue(encontrado)

    expect(await enviarBienvenida("negocio-1")).toBe("no-corresponde")
    expect(prismaMock.correoDeCuenta.create).not.toHaveBeenCalled()
    expect(mockEnviarCorreoDePrueba).not.toHaveBeenCalled()
  })

  it("nunca lanza: si la base falla al leer, devuelve 'fallido'", async () => {
    const { enviarBienvenida } = await import("./enviar-correo-de-prueba")
    vi.spyOn(console, "error").mockImplementation(() => {})
    prismaMock.business.findUnique.mockRejectedValue(new Error("conexión caída"))

    await expect(enviarBienvenida("negocio-1")).resolves.toBe("fallido")
  })
})

describe("mandarCorreoDePrueba: lo que dice el cobro y el código", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv("NEXTAUTH_SECRET", "secreto-de-prueba")
    vi.stubEnv("NEXTAUTH_URL", "https://eli.app")
    prismaMock.correoDeCuenta.create.mockResolvedValue({ id: "fila-1" })
    mockEnviarCorreoDePrueba.mockResolvedValue({ data: { id: "correo-1" }, error: null, headers: null })
  })

  afterEach(() => vi.unstubAllEnvs())

  const datosEnviados = () => mockEnviarCorreoDePrueba.mock.calls[0][1] as Record<string, unknown>

  it("con COBRO_ACTIVO_DESDE vacía: cobro apagado y sin código", async () => {
    vi.stubEnv("COBRO_ACTIVO_DESDE", "")
    const { mandarCorreoDePrueba } = await import("./enviar-correo-de-prueba")

    await mandarCorreoDePrueba(negocio, consejo)

    expect(datosEnviados()).toMatchObject({ cobroActivo: false, conCodigo: false, enlacePlan: "https://eli.app/dashboard/plan" })
  })

  it("con el cobro encendido y un código canjeado, lo dice", async () => {
    vi.stubEnv("COBRO_ACTIVO_DESDE", "2027-01-10T00:00:00Z")
    const { mandarCorreoDePrueba } = await import("./enviar-correo-de-prueba")

    await mandarCorreoDePrueba({ ...negocio, codigosCanjeados: [{ id: "c1" }] }, consejo)

    expect(datosEnviados()).toMatchObject({ cobroActivo: true, conCodigo: true })
  })

  it("con el cobro encendido pero gracia inicial por delante, pasa hasta cuándo (en la zona del negocio)", async () => {
    // El negocio se creó el 20/10/2026: antes de encender el cobro, así que tiene 30 días desde esa fecha.
    vi.stubEnv("COBRO_ACTIVO_DESDE", "2027-01-10T12:00:00Z")
    const { mandarCorreoDePrueba } = await import("./enviar-correo-de-prueba")

    await mandarCorreoDePrueba(negocio, { tipo: "quedan-3-dias", ultimoDia: "2026-10-27", diasRestantes: 3 })

    expect(datosEnviados()).toMatchObject({ cobroActivo: true, graciaHasta: "2027-02-09" })
  })

  it("con el cobro encendido y sin gracia, no pasa graciaHasta", async () => {
    vi.stubEnv("COBRO_ACTIVO_DESDE", "2026-10-01T00:00:00Z")
    const { mandarCorreoDePrueba } = await import("./enviar-correo-de-prueba")

    await mandarCorreoDePrueba(negocio, { tipo: "quedan-3-dias", ultimoDia: "2026-10-27", diasRestantes: 3 })

    expect(datosEnviados()).toMatchObject({ cobroActivo: true })
    expect(datosEnviados().graciaHasta).toBeUndefined()
  })

  it("el aviso de fin de un código se guarda con su día, y si falla se libera esa misma clave", async () => {
    vi.stubEnv("COBRO_ACTIVO_DESDE", "")
    const { mandarCorreoDePrueba } = await import("./enviar-correo-de-prueba")
    vi.spyOn(console, "error").mockImplementation(() => {})
    mockEnviarCorreoDePrueba.mockResolvedValueOnce(null)
    prismaMock.correoDeCuenta.deleteMany.mockResolvedValue({ count: 1 })

    const resultado = await mandarCorreoDePrueba(
      { ...negocio, codigosCanjeados: [{ id: "c1" }] },
      { tipo: "termina-hoy", ultimoDia: "2027-04-18", diasRestantes: 0 },
    )

    expect(resultado).toBe("fallido")
    expect(prismaMock.correoDeCuenta.create).toHaveBeenCalledWith({
      data: { businessId: "negocio-1", tipo: "termina-hoy:2027-04-18" },
      select: { id: true },
    })
    expect(prismaMock.correoDeCuenta.deleteMany).toHaveBeenCalledWith({ where: { businessId: "negocio-1", tipo: "termina-hoy:2027-04-18" } })
  })

  it("la consulta trae lo que hace falta para saber si ya paga y cuándo salió cada aviso", async () => {
    const { SELECCION_PARA_CORREO } = await import("./enviar-correo-de-prueba")
    expect(SELECCION_PARA_CORREO.suscripcion.select).toMatchObject({ estado: true, periodoHasta: true })
    expect(SELECCION_PARA_CORREO.correosDeCuenta.select).toMatchObject({ tipo: true, enviadoAt: true })
  })
})
