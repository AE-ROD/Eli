import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { NextRequest } from "next/server"
import { crearBaseFalsa } from "@/pruebas/base-falsa"

/**
 * Los casos de uso de la zona del administrador de la plataforma
 * (`/plataforma`), de punta a punta sobre la base falsa: la puerta (quién es
 * administrador y qué recibe todo el que no lo es), la lista de suscriptores
 * (sólo los campos permitidos), los códigos promocionales (crear, listar, dar
 * de baja) y los límites. Qué caso cubre qué test, para el dueño, está en
 * `docs/casos-de-uso-cobro.md`, sección "Panel de la plataforma".
 */

const mockGetServerSession = vi.fn()
vi.mock("next-auth", () => ({ getServerSession: (...args: unknown[]) => mockGetServerSession(...args) }))
vi.mock("@/lib/auth", () => ({ authOptions: {} }))

const base = crearBaseFalsa()
vi.mock("@/lib/prisma", () => ({ prisma: base.prisma }))

/** El límite de crear códigos, contado de verdad (30 por clave), para probar el 429. */
const usos = vi.hoisted(() => new Map<string, number>())
vi.mock("@/lib/rate-limit", () => ({
  verificarLimite: async (tipo: string, clave: string) => {
    const llave = `${tipo}:${clave}`
    const n = (usos.get(llave) ?? 0) + 1
    usos.set(llave, n)
    return { permitido: tipo === "plataformaCrearCodigo" ? n <= 30 : true, restantes: 0 }
  },
}))

/** Para forzar choques del azar: con `forzado`, `randomInt` devuelve lo que diga. */
const azar = vi.hoisted(() => ({ forzado: null as null | (() => number) }))
vi.mock("node:crypto", async (original) => {
  const real = await original<typeof import("node:crypto")>()
  return {
    ...real,
    randomInt: (...args: unknown[]) => (azar.forzado ? azar.forzado() : (real.randomInt as (...a: unknown[]) => number)(...args)),
  }
})

const CORREO_ADMIN = "arodriguez@sistemaone.com"
const AHORA = new Date("2026-12-16T15:00:00.000Z")
const DIA = 24 * 60 * 60 * 1000

const sesionDe = (id: string, email: string, extra: Record<string, unknown> = {}) => ({
  user: { id, email, name: "Persona", ...extra },
})
const sesionAdmin = sesionDe("u-admin", CORREO_ADMIN, { role: "owner", businessId: "n-admin", businessName: "Negocio de prueba" })

function usuario(id: string, email: string, verificado = true, extra: Record<string, unknown> = {}) {
  return { id, name: `Dueña ${id}`, email, password: "hash-secreto", emailVerificadoEn: verificado ? new Date("2026-12-01T00:00:00Z") : null, ...extra }
}

function negocio(id: string, userId: string, nombre: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    name: nombre,
    slug: `slug-${id}`,
    userId,
    plan: "equipo",
    type: "barberia",
    createdAt: new Date("2026-12-10T12:00:00Z"),
    pruebaTerminaEl: new Date(AHORA.getTime() + 3 * DIA),
    codigoInvitacion: `cod-${id}`,
    ...extra,
  }
}

function codigo(id: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    codigo: `ELI-CODIGO${id.toUpperCase().replace(/[^A-Z0-9]/g, "")}-3M-ABCD`,
    etiqueta: `Para ${id}`,
    plan: "equipo",
    meses: 3,
    venceCanjeEn: new Date(AHORA.getTime() + 2 * DIA),
    creadoPorEmail: CORREO_ADMIN,
    createdAt: new Date("2026-12-15T12:00:00Z"),
    ...extra,
  }
}

function pedido(url: string, metodo = "GET", cuerpo?: unknown) {
  return new NextRequest(`http://localhost${url}`, {
    method: metodo,
    ...(cuerpo !== undefined ? { body: JSON.stringify(cuerpo), headers: { "content-type": "application/json" } } : {}),
  })
}

async function rutas() {
  return {
    suscriptores: await import("./suscriptores/route"),
    codigos: await import("./codigos/route"),
    anular: await import("./codigos/[id]/anular/route"),
  }
}

const contextoDeAnular = (id: string) => ({ params: Promise.resolve({ id }) })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(AHORA)
  vi.stubEnv("ADMIN_PLATAFORMA_EMAIL", CORREO_ADMIN)
  mockGetServerSession.mockReset()
  usos.clear()
  azar.forzado = null
  base.reiniciar({
    user: [usuario("u-admin", CORREO_ADMIN), usuario("u-duena", "duena@salon.cl"), usuario("u-worker", "worker@salon.cl")],
    business: [negocio("n-admin", "u-admin", "Negocio de prueba"), negocio("n-1", "u-duena", "Salón Uno")],
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

/** Las cuatro rutas, con un pedido válido cada una: lo que toda persona que no es administradora debe ver como 404. */
async function llamarATodas() {
  const r = await rutas()
  return {
    "GET suscriptores": await r.suscriptores.GET(pedido("/api/plataforma/suscriptores")),
    "GET códigos": await r.codigos.GET(pedido("/api/plataforma/codigos")),
    "POST códigos": await r.codigos.POST(pedido("/api/plataforma/codigos", "POST", { etiqueta: "Alguien", meses: 12 })),
    "POST anular": await r.anular.POST(pedido("/api/plataforma/codigos/c-1/anular", "POST"), contextoDeAnular("c-1")),
  }
}

async function esperar404(respuestas: Record<string, Response>) {
  for (const [nombre, respuesta] of Object.entries(respuestas)) {
    expect(respuesta.status, nombre).toBe(404)
    expect(await respuesta.json(), nombre).toEqual({ error: "No encontrado" })
  }
}

describe("la puerta: sólo el administrador verificado entra", () => {
  it("sin sesión: 404 en todas las rutas, no 401", async () => {
    mockGetServerSession.mockResolvedValue(null)
    await esperar404(await llamarATodas())
  })

  it("un negocio normal y un profesional: 404 en todas las rutas, y no se crea nada", async () => {
    for (const sesion of [
      sesionDe("u-duena", "duena@salon.cl", { role: "owner", businessId: "n-1" }),
      sesionDe("u-worker", "worker@salon.cl", { role: "worker", businessId: "n-1" }),
    ]) {
      mockGetServerSession.mockResolvedValue(sesion)
      await esperar404(await llamarATodas())
    }
    expect(await base.prisma.codigoPromocional.count()).toBe(0)
  })

  it.each([
    ["con mayúsculas y un espacio, sin verificar", "ARodriguez@SistemaOne.com ", false],
    ["con otro dominio, verificada", "arodriguez@sistemaone.cl", true],
    ["con el dominio dentro de otro", "arodriguez@sistemaone.com.evil.com", true],
    ["con letras de más, verificada", "xarodriguez@sistemaone.com", true],
    ["con un punto de más, verificada", "a.rodriguez@sistemaone.com", true],
  ])("un correo parecido al del administrador (%s): 404", async (_nombre, correo, verificado) => {
    base.reiniciar({
      user: [usuario("u-parecido", correo, verificado)],
      business: [negocio("n-p", "u-parecido", "Parecido")],
    })
    mockGetServerSession.mockResolvedValue(sesionDe("u-parecido", correo, { role: "owner", businessId: "n-p" }))
    await esperar404(await llamarATodas())
  })

  it("el correo del administrador SIN verificar: 404 (nadie gana el acceso registrándose antes que el dueño)", async () => {
    base.reiniciar({
      user: [usuario("u-admin", CORREO_ADMIN, false)],
      business: [negocio("n-admin", "u-admin", "Negocio de prueba")],
    })
    mockGetServerSession.mockResolvedValue(sesionAdmin)
    await esperar404(await llamarATodas())
    expect(await base.prisma.codigoPromocional.count()).toBe(0)
  })

  it("la verificación se lee de la base en cada pedido: un token con el correo del administrador y una cuenta con otro correo no entra", async () => {
    mockGetServerSession.mockResolvedValue(sesionDe("u-duena", CORREO_ADMIN, { role: "owner", businessId: "n-1" }))
    await esperar404(await llamarATodas())
  })

  it("una cuenta que ya no existe: 404", async () => {
    mockGetServerSession.mockResolvedValue(sesionDe("u-fantasma", CORREO_ADMIN))
    await esperar404(await llamarATodas())
  })

  it("variable ausente o vacía: nadie es administrador, tampoco quien tendría el correo", async () => {
    mockGetServerSession.mockResolvedValue(sesionAdmin)
    for (const valor of [undefined, "", "   "]) {
      if (valor === undefined) vi.stubEnv("ADMIN_PLATAFORMA_EMAIL", "")
      else vi.stubEnv("ADMIN_PLATAFORMA_EMAIL", valor)
      await esperar404(await llamarATodas())
    }
    // Y una sesión sin correo tampoco entra con la variable vacía.
    mockGetServerSession.mockResolvedValue(sesionDe("u-x", ""))
    await esperar404(await llamarATodas())
  })

  it("el administrador verificado entra aunque su sesión no tenga negocio activo y escriba el correo con otras mayúsculas", async () => {
    mockGetServerSession.mockResolvedValue(sesionDe("u-admin", "  ARodriguez@SistemaOne.com "))
    const { suscriptores } = await rutas()
    const respuesta = await suscriptores.GET(pedido("/api/plataforma/suscriptores"))
    expect(respuesta.status).toBe(200)
  })
})

describe("crear un código", () => {
  it("el administrador crea uno de 12 meses: formato, plan Equipo, vale hasta el final del día 7 y queda con su correo", async () => {
    mockGetServerSession.mockResolvedValue(sesionDe("u-admin", "ARodriguez@SistemaOne.com", { role: "owner", businessId: "n-admin" }))
    const { codigos } = await rutas()

    const respuesta = await codigos.POST(pedido("/api/plataforma/codigos", "POST", { etiqueta: "  Barbería López & Cía  ", meses: 12 }))
    const datos = await respuesta.json()

    expect(respuesta.status).toBe(201)
    expect(datos.codigo.codigo).toMatch(/^ELI-BARBERIALOPEZCIA-12M-[A-HJKMNP-Z2-9]{8}$/)
    expect(datos.codigo).toMatchObject({ etiqueta: "Barbería López & Cía", meses: 12, estado: "disponible" })
    // Creado el 16/12 a las 12:00 de Chile: vale todo el 23/12 (hasta las 23:59:59.999 de Chile, UTC-3 en verano).
    const FIN_DEL_23 = new Date("2026-12-24T02:59:59.999Z")
    expect(new Date(datos.codigo.venceCanjeEn).getTime()).toBe(FIN_DEL_23.getTime())

    const guardados = await base.prisma.codigoPromocional.findMany()
    expect(guardados).toHaveLength(1)
    expect(guardados[0]).toMatchObject({
      codigo: datos.codigo.codigo,
      plan: "equipo",
      meses: 12,
      creadoPorEmail: CORREO_ADMIN,
      canjeadoEn: null,
      anuladoEn: null,
    })
    expect(guardados[0].venceCanjeEn).toEqual(FIN_DEL_23)
  })

  it("la respuesta trae sólo lo que la pantalla muestra", async () => {
    mockGetServerSession.mockResolvedValue(sesionAdmin)
    const { codigos } = await rutas()
    const datos = await (await codigos.POST(pedido("/api/plataforma/codigos", "POST", { etiqueta: "Ana", meses: 1 }))).json()
    expect(Object.keys(datos).sort()).toEqual(["codigo"])
    expect(Object.keys(datos.codigo).sort()).toEqual(
      ["anuladoEn", "anuladoPor", "canjeadoEn", "canjeadoPor", "codigo", "creadoEl", "estado", "etiqueta", "id", "meses", "venceCanjeEn"].sort()
    )
  })

  it.each([
    ["una etiqueta de un carácter", { etiqueta: "A", meses: 3 }],
    ["una etiqueta de más de 60", { etiqueta: "x".repeat(61), meses: 3 }],
    ["una duración que no existe", { etiqueta: "Ana", meses: 2 }],
    ["una duración en texto", { etiqueta: "Ana", meses: "12" }],
    ["sin duración", { etiqueta: "Ana" }],
  ])("rechaza %s con 400 y no guarda nada", async (_nombre, cuerpo) => {
    mockGetServerSession.mockResolvedValue(sesionAdmin)
    const { codigos } = await rutas()
    const respuesta = await codigos.POST(pedido("/api/plataforma/codigos", "POST", cuerpo))
    expect(respuesta.status).toBe(400)
    expect(typeof (await respuesta.json()).error).toBe("string")
    expect(await base.prisma.codigoPromocional.count()).toBe(0)
  })

  it("un cuerpo que no es JSON es 400, no 500", async () => {
    mockGetServerSession.mockResolvedValue(sesionAdmin)
    const { codigos } = await rutas()
    const respuesta = await codigos.POST(
      new NextRequest("http://localhost/api/plataforma/codigos", { method: "POST", body: "{roto" })
    )
    expect(respuesta.status).toBe(400)
  })

  it("si el código choca con uno que ya existe, se reintenta con otro azar", async () => {
    mockGetServerSession.mockResolvedValue(sesionAdmin)
    await base.prisma.codigoPromocional.create({ data: codigo("viejo", { codigo: "ELI-PRUEBA-12M-AAAAAAAA" }) })
    // Las primeras 8 tiradas (un código entero) dan 'A' (choca); las siguientes dan 'B'.
    let tiradas = 0
    azar.forzado = () => (tiradas++ < 8 ? 0 : 1)
    const { codigos } = await rutas()

    const respuesta = await codigos.POST(pedido("/api/plataforma/codigos", "POST", { etiqueta: "Prueba", meses: 12 }))
    const datos = await respuesta.json()

    expect(respuesta.status).toBe(201)
    expect(datos.codigo.codigo).toBe("ELI-PRUEBA-12M-BBBBBBBB")
    expect(tiradas).toBe(16)
    expect(await base.prisma.codigoPromocional.count()).toBe(2)
  })

  it("si el azar choca todas las veces, responde 503 sin guardar nada nuevo ni mostrar el código", async () => {
    mockGetServerSession.mockResolvedValue(sesionAdmin)
    await base.prisma.codigoPromocional.create({ data: codigo("viejo", { codigo: "ELI-PRUEBA-12M-AAAAAAAA" }) })
    azar.forzado = () => 0
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    const { codigos } = await rutas()

    const respuesta = await codigos.POST(pedido("/api/plataforma/codigos", "POST", { etiqueta: "Prueba", meses: 12 }))

    expect(respuesta.status).toBe(503)
    expect(await base.prisma.codigoPromocional.count()).toBe(1)
    expect(JSON.stringify(error.mock.calls)).not.toContain("ELI-PRUEBA")
    expect(JSON.stringify(error.mock.calls)).not.toContain(CORREO_ADMIN)
  })

  it("la creación número 31 en una hora responde 429 y no guarda nada", async () => {
    mockGetServerSession.mockResolvedValue(sesionAdmin)
    const { codigos } = await rutas()
    for (let i = 1; i <= 30; i++) {
      const respuesta = await codigos.POST(pedido("/api/plataforma/codigos", "POST", { etiqueta: `Cliente ${i}`, meses: 1 }))
      expect(respuesta.status, `creación ${i}`).toBe(201)
    }
    const respuesta = await codigos.POST(pedido("/api/plataforma/codigos", "POST", { etiqueta: "Una más", meses: 1 }))
    expect(respuesta.status).toBe(429)
    expect(await base.prisma.codigoPromocional.count()).toBe(30)
  })
})

describe("dar de baja un código", () => {
  it("uno disponible se anula, con quién y cuándo", async () => {
    mockGetServerSession.mockResolvedValue(sesionAdmin)
    await base.prisma.codigoPromocional.create({ data: codigo("c-1") })
    const { anular } = await rutas()

    const respuesta = await anular.POST(pedido("/api/plataforma/codigos/c-1/anular", "POST"), contextoDeAnular("c-1"))

    expect(respuesta.status).toBe(200)
    const guardado = await base.prisma.codigoPromocional.findUnique({ where: { id: "c-1" } })
    expect(guardado).toMatchObject({ anuladoEn: AHORA, anuladoPorEmail: CORREO_ADMIN, canjeadoEn: null })
  })

  it("uno canjeado responde 409 'Ya se canjeó' y no se toca", async () => {
    mockGetServerSession.mockResolvedValue(sesionAdmin)
    await base.prisma.codigoPromocional.create({
      data: codigo("c-2", { canjeadoPorId: "n-1", canjeadoEn: new Date("2026-12-16T14:59:00Z") }),
    })
    const { anular } = await rutas()

    const respuesta = await anular.POST(pedido("/api/plataforma/codigos/c-2/anular", "POST"), contextoDeAnular("c-2"))

    expect(respuesta.status).toBe(409)
    expect(await respuesta.json()).toEqual({ error: "Ya se canjeó" })
    expect(await base.prisma.codigoPromocional.findUnique({ where: { id: "c-2" } })).toMatchObject({
      anuladoEn: null,
      anuladoPorEmail: null,
    })
  })

  it("se anula en un solo paso que exige que nadie lo haya canjeado ni anulado (atómico)", async () => {
    mockGetServerSession.mockResolvedValue(sesionAdmin)
    await base.prisma.codigoPromocional.create({ data: codigo("c-1") })
    const espiada = vi.spyOn(base.prisma.codigoPromocional, "updateMany")
    const { anular } = await rutas()

    await anular.POST(pedido("/api/plataforma/codigos/c-1/anular", "POST"), contextoDeAnular("c-1"))

    expect(espiada.mock.calls[0][0]).toMatchObject({ where: { id: "c-1", canjeadoEn: null, anuladoEn: null } })
  })

  it("uno que no existe es 404; uno ya anulado, 409", async () => {
    mockGetServerSession.mockResolvedValue(sesionAdmin)
    await base.prisma.codigoPromocional.create({
      data: codigo("c-3", { anuladoEn: new Date("2026-12-15T10:00:00Z"), anuladoPorEmail: CORREO_ADMIN }),
    })
    const { anular } = await rutas()

    expect((await anular.POST(pedido("/x", "POST"), contextoDeAnular("no-existe"))).status).toBe(404)
    const repetido = await anular.POST(pedido("/x", "POST"), contextoDeAnular("c-3"))
    expect(repetido.status).toBe(409)
    expect(await repetido.json()).toEqual({ error: "Ya estaba dado de baja" })
  })
})

describe("la lista de códigos", () => {
  beforeEach(async () => {
    mockGetServerSession.mockResolvedValue(sesionAdmin)
    for (const fila of [
      codigo("disp", { etiqueta: "Salón Aurora", createdAt: new Date("2026-12-15T10:00:00Z") }),
      codigo("venc", { venceCanjeEn: new Date(AHORA.getTime() - DIA), createdAt: new Date("2026-12-14T10:00:00Z") }),
      codigo("canj", { canjeadoPorId: "n-1", canjeadoEn: new Date("2026-12-15T09:00:00Z"), createdAt: new Date("2026-12-13T10:00:00Z") }),
      codigo("anul", { anuladoEn: new Date("2026-12-15T08:00:00Z"), anuladoPorEmail: CORREO_ADMIN, createdAt: new Date("2026-12-12T10:00:00Z") }),
    ]) {
      await base.prisma.codigoPromocional.create({ data: fila })
    }
  })

  it("cada código con su estado, y el canjeado dice por qué negocio", async () => {
    const { codigos } = await rutas()
    const datos = await (await codigos.GET(pedido("/api/plataforma/codigos"))).json()

    expect(datos.items.map((c: { id: string; estado: string }) => [c.id, c.estado])).toEqual([
      ["disp", "disponible"],
      ["venc", "vencido"],
      ["canj", "canjeado"],
      ["anul", "anulado"],
    ])
    const canjeado = datos.items.find((c: { id: string }) => c.id === "canj")
    expect(canjeado.canjeadoPor).toBe("Salón Uno")
    const anulado = datos.items.find((c: { id: string }) => c.id === "anul")
    expect(anulado.anuladoPor).toBe(CORREO_ADMIN)
    // Nadie ve quién lo creó: no se muestra.
    expect(JSON.stringify(datos)).not.toContain("creadoPorEmail")
  })

  it.each([["disponible", ["disp"]], ["vencido", ["venc"]], ["canjeado", ["canj"]], ["anulado", ["anul"]]])(
    "filtra por estado %s",
    async (estado, ids) => {
      const { codigos } = await rutas()
      const datos = await (await codigos.GET(pedido(`/api/plataforma/codigos?estado=${estado}`))).json()
      expect(datos.items.map((c: { id: string }) => c.id)).toEqual(ids)
      expect(datos.total).toBe(1)
    }
  )

  it("busca por etiqueta (sin importar mayúsculas) y por código", async () => {
    const { codigos } = await rutas()
    const porEtiqueta = await (await codigos.GET(pedido("/api/plataforma/codigos?q=aurora"))).json()
    expect(porEtiqueta.items.map((c: { id: string }) => c.id)).toEqual(["disp"])
    const porCodigo = await (await codigos.GET(pedido("/api/plataforma/codigos?q=eli-codigoanul"))).json()
    expect(porCodigo.items.map((c: { id: string }) => c.id)).toEqual(["anul"])
  })

  it("un estado que no existe es 400", async () => {
    const { codigos } = await rutas()
    expect((await codigos.GET(pedido("/api/plataforma/codigos?estado=roto"))).status).toBe(400)
  })
})

describe("la lista de suscriptores", () => {
  const CAMPOS_DE_UN_SUSCRIPTOR = ["altaEl", "duena", "estado", "nombre", "personas", "plan", "rubro"]

  it("trae sólo los campos permitidos y nada del interior de un negocio", async () => {
    mockGetServerSession.mockResolvedValue(sesionAdmin)
    base.reiniciar({
      user: [usuario("u-admin", CORREO_ADMIN), usuario("u-duena", "duena@salon.cl", true, { fotoUrl: "/fotos/secreta.webp" })],
      business: [
        negocio("n-admin", "u-admin", "Negocio de prueba"),
        negocio("n-1", "u-duena", "Salón Uno", { whatsapp: "+56988887777", address: "Calle Secreta 123", instagram: "salon_uno" }),
      ],
      customer: [{ id: "c-1", businessId: "n-1", name: "Cliente Reservado", phone: "+56911112222", email: "cliente@reservado.cl", notes: "nota clínica reservada" }],
    })
    const buscar = vi.spyOn(base.prisma.business, "findMany")
    const { suscriptores } = await rutas()

    const respuesta = await suscriptores.GET(pedido("/api/plataforma/suscriptores"))
    const datos = await respuesta.json()
    const texto = JSON.stringify(datos)

    expect(respuesta.status).toBe(200)
    expect(Object.keys(datos).sort()).toEqual(["items", "pagina", "porPagina", "resumen", "total", "totalPaginas"])
    expect(Object.keys(datos.resumen).sort()).toEqual(["codigo", "pagando", "prueba", "sinAcceso", "total"])
    expect(datos.items).toHaveLength(2)
    for (const item of datos.items) {
      expect(Object.keys(item).sort()).toEqual(CAMPOS_DE_UN_SUSCRIPTOR)
      expect(Object.keys(item.duena).sort()).toEqual(["correo", "nombre"])
      expect(Object.keys(item.estado).sort()).toEqual(["hasta", "meses", "tipo"])
    }
    const uno = datos.items.find((i: { nombre: string }) => i.nombre === "Salón Uno")
    expect(uno).toMatchObject({ rubro: "Barbería", plan: "equipo", personas: 1, duena: { nombre: "Dueña u-duena", correo: "duena@salon.cl" } })

    // Nada de clientes, teléfonos, notas, direcciones, contraseñas ni ids.
    for (const prohibido of ["Cliente Reservado", "+56911112222", "+56988887777", "nota clínica", "Calle Secreta", "hash-secreto", "fotos/secreta", "salon_uno", "\"n-1\"", "\"id\""]) {
      expect(texto, prohibido).not.toContain(prohibido)
    }

    // La consulta escoge campo por campo: ni `include` ni un `select` en blanco.
    const argumentos = buscar.mock.calls[0][0] as { select?: Record<string, unknown>; include?: unknown }
    expect(argumentos.include).toBeUndefined()
    expect(Object.keys(argumentos.select ?? {}).sort()).toEqual(
      ["_count", "codigosCanjeados", "createdAt", "name", "plan", "pruebaTerminaEl", "suscripcion", "type", "user"].sort()
    )
    expect(argumentos.select?.user).toEqual({ select: { name: true, email: true } })
  })

  it("el estado de acceso de cada negocio y las tarjetas de resumen", async () => {
    mockGetServerSession.mockResolvedValue(sesionAdmin)
    const futuro = new Date(AHORA.getTime() + 20 * DIA)
    const pasado = new Date(AHORA.getTime() - 2 * DIA)
    base.reiniciar({
      user: ["a", "b", "c", "d", "e", "f"].map((l) => usuario(`u-${l}`, `${l}@x.cl`)).concat(usuario("u-admin", CORREO_ADMIN)),
      business: [
        negocio("n-a", "u-a", "En prueba"),
        negocio("n-b", "u-b", "Con código", { pruebaTerminaEl: futuro }),
        negocio("n-c", "u-c", "Pagando", { pruebaTerminaEl: pasado }),
        negocio("n-d", "u-d", "Pago fallido", { pruebaTerminaEl: pasado }),
        negocio("n-e", "u-e", "Cancelada", { pruebaTerminaEl: pasado }),
        negocio("n-f", "u-f", "Sin acceso", { pruebaTerminaEl: pasado }),
      ],
      codigoPromocional: [codigo("k", { meses: 6, canjeadoPorId: "n-b", canjeadoEn: new Date("2026-12-15T09:00:00Z") })],
      suscripcion: [
        { id: "s-c", businessId: "n-c", estado: "activa", proveedor: "mercadopago", plan: "equipo", personas: 3, periodoHasta: futuro },
        { id: "s-d", businessId: "n-d", estado: "pago-fallido", proveedor: "mercadopago", plan: "equipo", personas: 3, periodoHasta: pasado },
        { id: "s-e", businessId: "n-e", estado: "cancelada", proveedor: "mercadopago", plan: "equipo", personas: 3, periodoHasta: futuro },
      ],
    })
    const { suscriptores } = await rutas()

    const datos = await (await suscriptores.GET(pedido("/api/plataforma/suscriptores"))).json()
    const tipos = Object.fromEntries(datos.items.map((i: { nombre: string; estado: { tipo: string } }) => [i.nombre, i.estado.tipo]))

    expect(tipos).toEqual({
      "En prueba": "prueba",
      "Con código": "codigo",
      Pagando: "activa",
      "Pago fallido": "pago-fallido",
      Cancelada: "cancelada",
      "Sin acceso": "sin-acceso",
    })
    const conCodigo = datos.items.find((i: { nombre: string }) => i.nombre === "Con código")
    expect(conCodigo.estado).toEqual({ tipo: "codigo", hasta: futuro.toISOString(), meses: 6 })
    // El administrador no tiene negocio en esta base: 6 negocios, uno por estado.
    expect(datos.resumen).toEqual({ total: 6, prueba: 1, codigo: 1, pagando: 1, sinAcceso: 1 })

    for (const [estado, nombre] of [["prueba", "En prueba"], ["pago-fallido", "Pago fallido"], ["cancelada", "Cancelada"], ["sin-acceso", "Sin acceso"]]) {
      const filtrado = await (await suscriptores.GET(pedido(`/api/plataforma/suscriptores?estado=${estado}`))).json()
      expect(filtrado.items.map((i: { nombre: string }) => i.nombre), estado).toEqual([nombre])
    }
    expect((await suscriptores.GET(pedido("/api/plataforma/suscriptores?estado=inventado"))).status).toBe(400)
  })

  it("con el cobro encendido, un negocio de antes del cobro está en gracia inicial (no 'sin acceso'), como en el panel", async () => {
    mockGetServerSession.mockResolvedValue(sesionAdmin)
    const cobroDesde = new Date(AHORA.getTime() - 5 * DIA)
    vi.stubEnv("COBRO_ACTIVO_DESDE", cobroDesde.toISOString())
    const pasado = new Date(AHORA.getTime() - 2 * DIA)
    base.reiniciar({
      user: ["a", "b"].map((l) => usuario(`u-${l}`, `${l}@x.cl`)).concat(usuario("u-admin", CORREO_ADMIN)),
      business: [
        negocio("n-a", "u-a", "De antes", { pruebaTerminaEl: pasado, createdAt: new Date(AHORA.getTime() - 40 * DIA) }),
        negocio("n-b", "u-b", "De después", { pruebaTerminaEl: pasado, createdAt: new Date(AHORA.getTime() - 3 * DIA) }),
      ],
    })
    const { suscriptores } = await rutas()

    const datos = await (await suscriptores.GET(pedido("/api/plataforma/suscriptores"))).json()
    const estados = Object.fromEntries(datos.items.map((i: { nombre: string; estado: unknown }) => [i.nombre, i.estado]))

    expect(estados["De antes"]).toEqual({ tipo: "gracia-inicial", hasta: new Date(cobroDesde.getTime() + 30 * DIA).toISOString(), meses: null })
    expect(estados["De después"]).toMatchObject({ tipo: "sin-acceso" })
    expect(datos.resumen.sinAcceso).toBe(1)
    const filtrado = await (await suscriptores.GET(pedido("/api/plataforma/suscriptores?estado=gracia-inicial"))).json()
    expect(filtrado.items.map((i: { nombre: string }) => i.nombre)).toEqual(["De antes"])
  })

  it("las personas son la dueña más el equipo que sigue en él (los archivados no cuentan)", async () => {
    mockGetServerSession.mockResolvedValue(sesionAdmin)
    base.reiniciar({
      user: [usuario("u-admin", CORREO_ADMIN), usuario("u-duena", "duena@salon.cl"), usuario("u-w1", "w1@x.cl"), usuario("u-w2", "w2@x.cl")],
      business: [negocio("n-1", "u-duena", "Salón Uno")],
      businessMember: [
        { id: "m-1", businessId: "n-1", userId: "u-w1" },
        { id: "m-2", businessId: "n-1", userId: "u-w2", archivadoEn: new Date("2026-12-01T00:00:00Z") },
      ],
    })
    const { suscriptores } = await rutas()
    const datos = await (await suscriptores.GET(pedido("/api/plataforma/suscriptores"))).json()
    expect(datos.items[0].personas).toBe(2)
  })

  describe("paginación y búsqueda", () => {
    beforeEach(() => {
      mockGetServerSession.mockResolvedValue(sesionAdmin)
      const usuarios = [usuario("u-admin", CORREO_ADMIN)]
      const negocios: Record<string, unknown>[] = []
      for (let i = 1; i <= 60; i++) {
        const n = String(i).padStart(2, "0")
        usuarios.push(usuario(`u-${n}`, `dueña${n}@correo.cl`))
        negocios.push(negocio(`n-${n}`, `u-${n}`, `Negocio ${n}`, { createdAt: new Date(Date.UTC(2026, 10, 1, 0, i)) }))
      }
      base.reiniciar({ user: usuarios, business: negocios })
    })

    it("25 por página, con total y número de páginas; la última trae el resto", async () => {
      const { suscriptores } = await rutas()
      const primera = await (await suscriptores.GET(pedido("/api/plataforma/suscriptores"))).json()
      expect(primera).toMatchObject({ pagina: 1, porPagina: 25, total: 60, totalPaginas: 3 })
      expect(primera.items).toHaveLength(25)
      // Los más nuevos primero.
      expect(primera.items[0].nombre).toBe("Negocio 60")

      const ultima = await (await suscriptores.GET(pedido("/api/plataforma/suscriptores?pagina=3"))).json()
      expect(ultima.items).toHaveLength(10)
      expect(ultima.items[9].nombre).toBe("Negocio 01")
    })

    it("el tamaño de página no lo elige quien pide, y una página absurda se acota", async () => {
      const { suscriptores } = await rutas()
      const grande = await (await suscriptores.GET(pedido("/api/plataforma/suscriptores?porPagina=1000&limite=1000&take=1000"))).json()
      expect(grande.items).toHaveLength(25)
      expect(grande.porPagina).toBe(25)

      const buscar = vi.spyOn(base.prisma.business, "findMany")
      const lejana = await (await suscriptores.GET(pedido("/api/plataforma/suscriptores?pagina=99999999"))).json()
      expect(lejana.items).toEqual([])
      expect(lejana.pagina).toBe(1000)
      expect(buscar.mock.calls[0][0]).toMatchObject({ take: 25, skip: 999 * 25 })

      for (const raro of ["0", "-3", "abc", "1.5", ""]) {
        const datos = await (await suscriptores.GET(pedido(`/api/plataforma/suscriptores?pagina=${raro}`))).json()
        expect(datos.pagina, raro).toBe(1)
      }
    })

    it("busca por el correo de la dueña, sin importar mayúsculas, y por el nombre del negocio", async () => {
      const { suscriptores } = await rutas()
      const porCorreo = await (await suscriptores.GET(pedido("/api/plataforma/suscriptores?q=DUEÑA07@"))).json()
      expect(porCorreo.items.map((i: { nombre: string }) => i.nombre)).toEqual(["Negocio 07"])
      expect(porCorreo.items[0].duena.correo).toBe("dueña07@correo.cl")

      const porNombre = await (await suscriptores.GET(pedido("/api/plataforma/suscriptores?q=negocio%2042"))).json()
      expect(porNombre.items.map((i: { nombre: string }) => i.nombre)).toEqual(["Negocio 42"])
      expect(porNombre.total).toBe(1)

      const nada = await (await suscriptores.GET(pedido("/api/plataforma/suscriptores?q=no-existe"))).json()
      expect(nada).toMatchObject({ items: [], total: 0, totalPaginas: 1 })
    })
  })
})
