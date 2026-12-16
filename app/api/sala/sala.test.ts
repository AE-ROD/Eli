import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { crearBaseFalsa } from "@/pruebas/base-falsa"
import { NEGOCIO, OTRO_NEGOCIO, datosBase, linea, pedido, sesiones, conId } from "@/pruebas/datos"
import { sesionesDentales } from "@/pruebas/clinica-con-sillones"
import { hashDeToken } from "@/lib/tokens"
import { TOPE_DE_ATENCIONES_EN_SALA } from "@/lib/sala-de-espera"

/**
 * La sala de espera por profesional: la pantalla con sesión, las opciones del
 * selector, "Cambiar de profesional" y la pantalla pública por enlace. Cubre
 * permisos, aislamiento entre negocios, que no viaja ningún dato personal, la
 * clínica dental y los topes.
 */

const mockGetServerSession = vi.fn()
vi.mock("next-auth", () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}))
vi.mock("@/lib/auth", () => ({ authOptions: {} }))

const limite = vi.hoisted(() => ({ verificar: vi.fn(async (..._args: unknown[]) => ({ permitido: true, restantes: 29 })) }))
vi.mock("@/lib/rate-limit", () => ({
  obtenerIp: () => "203.0.113.9",
  verificarLimite: (...args: unknown[]) => limite.verificar(...args),
}))

const base = crearBaseFalsa()
vi.mock("@/lib/prisma", () => ({ prisma: base.prisma }))

/** Martes 20 de octubre de 2026, 11:42 en Santiago (UTC-3). */
const AHORA = new Date("2026-10-20T14:42:00.000Z")
const hoy = (hora: string) => new Date(`2026-10-20T${hora}:00.000Z`)

const TOKEN = "A".repeat(43)
const TOKEN_AJENO = "B".repeat(43)

type Registro = Record<string, unknown>

function escenario(): Record<string, Registro[]> {
  const datos = datosBase()
  return {
    ...datos,
    business: datos.business.map((negocio) =>
      negocio.id === NEGOCIO
        ? { ...negocio, filaVirtualActiva: true, salaTokenHash: hashDeToken(TOKEN) }
        : { ...negocio, salaTokenHash: hashDeToken(TOKEN_AJENO) }
    ),
    customer: [
      ...datos.customer,
      { id: "c-fran", businessId: NEGOCIO, name: "Francisca", lastName: "Torres", email: "fran@secreto.test", phone: "+56911112222" },
    ],
    appointment: [
      { id: "cita-diego", businessId: NEGOCIO, customerId: "c-beto", memberId: "m-carla", title: "Corte clásico", price: 9990, status: "confirmada", startTime: hoy("14:45"), endTime: hoy("15:05") },
      { id: "cita-atrasada", businessId: NEGOCIO, customerId: "c-fran", memberId: "m-pedro", title: "Peinado de evento", price: 30000, status: "pendiente", startTime: hoy("14:20"), endTime: hoy("15:00") },
      { id: "cita-futura", businessId: NEGOCIO, customerId: "c-maria", memberId: "m-carla", title: "Manicure", status: "confirmada", startTime: hoy("15:02"), endTime: hoy("15:32") },
      { id: "cita-sin-prof", businessId: NEGOCIO, customerId: "c-maria", title: "Color", status: "pendiente", startTime: hoy("15:10"), endTime: hoy("16:10") },
      { id: "cita-ajena", businessId: OTRO_NEGOCIO, customerId: "c-ajeno", memberId: "m-ajeno", title: "Corte", status: "confirmada", startTime: hoy("15:00"), endTime: hoy("15:30") },
    ],
    visit: [
      {
        id: "v-ana", businessId: NEGOCIO, customerId: "c-maria", customerName: "Ana Pérez Soto", status: "en-atencion",
        arrivedAt: hoy("14:25"), startedAt: hoy("14:32"), esperaConId: "m-carla", notes: "nota privada de Ana", filaEmail: "ana@secreto.test",
      },
      { id: "v-diego", businessId: NEGOCIO, customerId: "c-beto", customerName: "Diego Ríos Mena", status: "en-espera", arrivedAt: hoy("14:38"), appointmentId: "cita-diego", esperaConId: "m-carla" },
      {
        id: "v-rosa", businessId: NEGOCIO, customerId: null, customerName: "Rosa Mena Lillo", status: "en-espera", arrivedAt: hoy("14:39"),
        origen: "fila", filaFecha: "2026-10-20", filaNumero: 14, filaTokenHash: "hash-rosa", filaEmail: "rosa@secreto.test",
      },
      { id: "v-por-cobrar", businessId: NEGOCIO, customerName: "Ya Terminó", status: "por-cobrar", arrivedAt: hoy("13:00"), esperaConId: "m-carla" },
      { id: "v-de-ayer", businessId: NEGOCIO, customerName: "De Ayer", status: "en-espera", arrivedAt: new Date("2026-10-19T20:00:00.000Z") },
      { id: "v-ajena", businessId: OTRO_NEGOCIO, customerName: "Ajena Dos Tres", status: "en-espera", arrivedAt: hoy("14:30"), esperaConId: "m-ajeno" },
    ],
    visitService: [
      linea("l-ana", "v-ana", { serviceName: "Corte y peinado", priceCents: 1_500_000 }),
      linea("l-diego", "v-diego", { serviceName: "Corte clásico", memberId: "m-carla" }),
    ],
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(AHORA)
  base.reiniciar(escenario())
})

afterEach(() => vi.useRealTimers())

async function leerPanel(sesion: unknown) {
  const { GET } = await import("./route")
  mockGetServerSession.mockResolvedValueOnce(sesion)
  const res = await GET()
  return { status: res.status, cuerpo: await res.json(), res }
}

async function leerOpciones(sesion: unknown, consulta = "") {
  const { GET } = await import("./opciones/route")
  mockGetServerSession.mockResolvedValueOnce(sesion)
  const res = await GET(pedido(`http://localhost/api/sala/opciones${consulta}`))
  return { status: res.status, cuerpo: await res.json() }
}

async function cambiar(sesion: unknown, id: string, cuerpo: unknown) {
  const { PATCH } = await import("./espera/[id]/route")
  mockGetServerSession.mockResolvedValueOnce(sesion)
  const res = await PATCH(pedido(`http://localhost/api/sala/espera/${id}`, cuerpo), conId(id))
  return { status: res.status, cuerpo: await res.json() }
}

async function leerPublica(slug: string, token: string) {
  const { GET } = await import("./publica/[slug]/[token]/route")
  const res = await GET(pedido(`http://localhost/api/sala/publica/${slug}/${token}`), { params: Promise.resolve({ slug, token }) })
  return { status: res.status, cuerpo: await res.json(), res }
}

const nombresDe = (tarjetas: { nombre: string }[]) => tarjetas.map((t) => t.nombre)

describe("GET /api/sala", () => {
  it("dueña y encargado ven una columna por profesional, con lo que atienden y quién espera", async () => {
    for (const sesion of [sesiones.dueña, sesiones.encargado]) {
      const { status, cuerpo, res } = await leerPanel(sesion)
      expect(status).toBe(200)
      expect(res.headers.get("Cache-Control")).toBe("no-store")
      expect(Object.keys(cuerpo).sort()).toEqual(["columnas", "filaSlug", "generadaEn", "negocio", "proximoTurno", "resumen", "zona"])
      expect(cuerpo.negocio).toEqual({ nombre: "Salón Uno" })
      expect(cuerpo.zona).toBe("America/Santiago")
      expect(cuerpo.filaSlug).toBe("salon-uno")
      expect(cuerpo.columnas.map((c: { nombre: string }) => c.nombre)).toEqual(["Carla", "Pedro"])

      const [carla, pedro] = cuerpo.columnas
      expect(carla.atendiendo).toEqual({ nombre: "Ana P.", servicio: "Corte y peinado", terminaA: "12:02" })
      // La reserva de las 12:02 que todavía no llegó tiene su hora: pasa primero, y Diego (reserva de las 11:45, ya llegó) después.
      expect(carla.cola.map((t: { nombre: string; tipo: string; hora: string; llego: boolean }) => [t.nombre, t.tipo, t.hora, t.llego])).toEqual([
        ["María G.", "reserva", "12:02", false],
        ["Diego R.", "reserva", "11:45", true],
      ])
      expect(carla.cola[1].quedanMin).toBe(50)
      // Francisca debía llegar a las 11:20: atrasada, con sus minutos de tarde.
      expect(pedro.atendiendo).toBeNull()
      expect(pedro.cola[0]).toMatchObject({ nombre: "Francisca T.", tipo: "atrasada", hora: "11:20", minutosTarde: 22 })
      // Rosa se anotó sola en la fila y nadie la asignó: «Próximo turno», con quién pasaría.
      expect(cuerpo.proximoTurno.tarjetas.map((t: { nombre: string }) => t.nombre)).toEqual(["Rosa M.", "María G."])
      expect(cuerpo.proximoTurno.tarjetas[0]).toMatchObject({ tipo: "sin-reserva", numero: 14, sinElegir: true, conQuien: "Pedro" })
      expect(cuerpo.resumen).toMatchObject({ esperando: 2, enAtencion: 1, atrasadas: 1 })
    }
  })

  it("no viaja ningún dato personal: ni correo, ni teléfono, ni notas, ni precios, ni apellidos completos, ni ids", async () => {
    const { cuerpo } = await leerPanel(sesiones.dueña)
    const texto = JSON.stringify(cuerpo)
    expect(texto).not.toMatch(/secreto|@|\+56|nota privada|Soto|Mena|Lillo|Ríos|Torres|1500000|15000|9990|30000|precio|price|email|phone/i)
    expect(texto).not.toMatch(/m-carla|m-pedro|v-ana|v-diego|cita-|c-fran|"id"/)
  })

  it("no muestra lo que ya terminó, lo de otro día ni lo de otro negocio", async () => {
    const { cuerpo } = await leerPanel(sesiones.dueña)
    const texto = JSON.stringify(cuerpo)
    expect(texto).not.toMatch(/Ya Terminó|Ya T\.|De Ayer|De A\.|Ajena/)
  })

  it("el dueño del otro negocio ve sólo lo suyo", async () => {
    const { cuerpo } = await leerPanel(sesiones.dueñoAjeno)
    expect(cuerpo.negocio).toEqual({ nombre: "Salón Dos" })
    expect(cuerpo.filaSlug).toBeNull()
    expect(cuerpo.columnas.map((c: { nombre: string }) => c.nombre)).toEqual(["Carla"])
    // Una clienta de ese negocio que se llama igual que otra de éste: sólo cuenta la suya.
    expect(nombresDe(cuerpo.columnas[0].cola).sort()).toEqual(["Ajena D.", "María G."])
    expect(JSON.stringify(cuerpo)).not.toMatch(/Ana P|Diego|Rosa|Salón Uno/)
  })

  it("el profesional, uno sin miembro y sin sesión: 401", async () => {
    for (const sesion of [sesiones.carla, sesiones.sinMiembro, null]) {
      expect((await leerPanel(sesion)).status).toBe(401)
    }
  })

  it("en una clínica dental no existe: 404 para todos, aunque haya un enlace de antes", async () => {
    const datos = base.volcado()
    base.reiniciar({ ...datos, business: datos.business.map((b) => (b.id === NEGOCIO ? { ...b, type: "odontologia" } : b)) })
    for (const sesion of [sesionesDentales.dueña, sesionesDentales.encargado, sesionesDentales.carla]) {
      expect((await leerPanel(sesion)).status).toBe(404)
    }
  })

  it("con la fila virtual apagada no ofrece el QR", async () => {
    const datos = base.volcado()
    base.reiniciar({ ...datos, business: datos.business.map((b) => (b.id === NEGOCIO ? { ...b, filaVirtualActiva: false } : b)) })
    expect((await leerPanel(sesiones.dueña)).cuerpo.filaSlug).toBeNull()
  })

  it("lee a lo más un tope de atenciones: un negocio desbordado no revienta la pantalla", async () => {
    const datos = base.volcado()
    const muchas = Array.from({ length: TOPE_DE_ATENCIONES_EN_SALA + 50 }, (_, i) => ({
      id: `v-masiva-${i}`,
      businessId: NEGOCIO,
      customerName: `Persona ${i}`,
      status: "en-espera",
      arrivedAt: hoy("14:00"),
    }))
    base.reiniciar({ ...datos, visit: [...datos.visit, ...muchas] })
    const { status, cuerpo } = await leerPanel(sesiones.dueña)
    expect(status).toBe(200)
    expect(cuerpo.resumen.esperando).toBeLessThanOrEqual(TOPE_DE_ATENCIONES_EN_SALA)
    for (const columna of cuerpo.columnas) expect(columna.cola.length).toBeLessThanOrEqual(8)
    expect(cuerpo.proximoTurno.tarjetas.length).toBeLessThanOrEqual(8)
    expect(cuerpo.proximoTurno.ocultas).toBeGreaterThan(0)
  })

  it("si hoy no trabaja nadie, quien está atendiendo igual se ve en su columna", async () => {
    const datos = base.volcado()
    base.reiniciar({ ...datos, workSchedule: [{ id: "h", businessId: NEGOCIO, memberId: null, dayOfWeek: 3, startTime: "09:00", endTime: "19:00" }] })
    const { cuerpo } = await leerPanel(sesiones.dueña)
    expect(cuerpo.columnas.map((c: { nombre: string }) => c.nombre)).toEqual(["Carla"])
  })
})

describe("GET /api/sala/opciones", () => {
  it("dueña y encargado ven a cada profesional con su cola y a quién se asignaría", async () => {
    for (const sesion of [sesiones.dueña, sesiones.encargado]) {
      const { status, cuerpo } = await leerOpciones(sesion)
      expect(status).toBe(200)
      expect(cuerpo.profesionales.map((p: { nombre: string }) => p.nombre)).toEqual(["Carla", "Pedro"])
      expect(cuerpo.recomendado).toMatchObject({ nombre: "Pedro", frase: expect.stringMatching(/^Se asignará a Pedro, /) })
      expect(cuerpo.profesionales[0].enCola).toBeGreaterThanOrEqual(1)
    }
  })

  it("la duración afina la estimación; una inválida es un 400", async () => {
    expect((await leerOpciones(sesiones.dueña, "?duracion=45")).status).toBe(200)
    for (const duracion of ["0", "abc", "-5", "9999", "1.5", ""]) {
      expect((await leerOpciones(sesiones.dueña, `?duracion=${duracion}`)).status).toBe(400)
    }
  })

  it("el profesional y sin sesión: 401; una clínica dental: 404", async () => {
    for (const sesion of [sesiones.carla, sesiones.sinMiembro, null]) expect((await leerOpciones(sesion)).status).toBe(401)
    expect((await leerOpciones(sesionesDentales.dueña)).status).toBe(404)
  })

  it("no mezcla profesionales de otro negocio", async () => {
    const { cuerpo } = await leerOpciones(sesiones.dueñoAjeno)
    expect(cuerpo.profesionales).toHaveLength(1)
    expect(JSON.stringify(cuerpo)).not.toMatch(/Pedro|Ana/)
  })
})

describe("PATCH /api/sala/espera/[id]: cambiar de profesional", () => {
  const esperaDe = (id: string) => base.volcado().visit.find((v) => v.id === id)?.esperaConId

  it("mueve a quien espera a otro profesional, y null la deja sin asignar", async () => {
    expect(await cambiar(sesiones.encargado, "v-diego", { esperaConId: "m-pedro" })).toEqual({ status: 200, cuerpo: { esperaConId: "m-pedro" } })
    expect(esperaDe("v-diego")).toBe("m-pedro")
    expect(await cambiar(sesiones.dueña, "v-diego", { esperaConId: null })).toEqual({ status: 200, cuerpo: { esperaConId: null } })
    expect(esperaDe("v-diego")).toBeNull()
  })

  it("un profesional de otro negocio (o inventado, o que ya no está): 404 y no cambia nada", async () => {
    for (const esperaConId of ["m-ajeno", "no-existe"]) {
      expect((await cambiar(sesiones.dueña, "v-diego", { esperaConId })).status).toBe(404)
    }
    expect(esperaDe("v-diego")).toBe("m-carla")
  })

  it("alguien que no atiende (el encargado): 400", async () => {
    expect((await cambiar(sesiones.dueña, "v-diego", { esperaConId: "m-encargado" })).status).toBe(400)
    expect(esperaDe("v-diego")).toBe("m-carla")
  })

  it("una atención de otro negocio es un 404 y no se toca, y el dueño ajeno no mueve las de éste", async () => {
    expect((await cambiar(sesiones.dueña, "v-ajena", { esperaConId: "m-pedro" })).status).toBe(404)
    expect(esperaDe("v-ajena")).toBe("m-ajeno")
    expect((await cambiar(sesiones.dueñoAjeno, "v-diego", { esperaConId: "m-ajeno" })).status).toBe(404)
    expect(esperaDe("v-diego")).toBe("m-carla")
  })

  it("sólo mientras sigue en espera: una en atención o por cobrar es un 409", async () => {
    expect((await cambiar(sesiones.dueña, "v-ana", { esperaConId: "m-pedro" })).status).toBe(409)
    expect((await cambiar(sesiones.dueña, "v-por-cobrar", { esperaConId: "m-pedro" })).status).toBe(409)
    expect(esperaDe("v-ana")).toBe("m-carla")
  })

  it("una atención que no existe: 404", async () => {
    expect((await cambiar(sesiones.dueña, "v-fantasma", { esperaConId: "m-pedro" })).status).toBe(404)
  })

  it("el profesional y sin sesión: 401; una clínica dental: 404", async () => {
    for (const sesion of [sesiones.carla, sesiones.sinMiembro, null]) {
      expect((await cambiar(sesion, "v-diego", { esperaConId: "m-pedro" })).status).toBe(401)
    }
    expect((await cambiar(sesionesDentales.dueña, "v-diego", { esperaConId: "m-pedro" })).status).toBe(404)
    expect(esperaDe("v-diego")).toBe("m-carla")
  })

  it("un cuerpo inválido es un 400", async () => {
    for (const cuerpo of [{}, { esperaConId: 5 }, { esperaConId: "" }, { otro: "m-pedro" }, "m-pedro"]) {
      expect((await cambiar(sesiones.dueña, "v-diego", cuerpo)).status).toBe(400)
    }
  })
})

describe("GET /api/sala/publica/[slug]/[token]: el enlace del televisor", () => {
  it("con el token y el slug correctos: la misma pantalla que ve la dueña, sin sesión", async () => {
    const publica = await leerPublica("salon-uno", TOKEN)
    // No mira la sesión: el enlace es la única llave.
    expect(mockGetServerSession).not.toHaveBeenCalled()
    const panel = await leerPanel(sesiones.dueña)
    expect(publica.status).toBe(200)
    expect(publica.res.headers.get("Cache-Control")).toBe("no-store")
    expect(publica.cuerpo).toEqual(panel.cuerpo)
  })

  it("no viaja ningún dato personal", async () => {
    const { cuerpo } = await leerPublica("salon-uno", TOKEN)
    const texto = JSON.stringify(cuerpo)
    expect(texto).not.toMatch(/secreto|@|\+56|nota privada|Soto|Mena|Lillo|Ríos|Torres|1500000|precio|price|email|phone/i)
    expect(texto).not.toMatch(/m-carla|v-ana|cita-|"id"/)
  })

  it('el título libre de una cita nunca sale por el enlace público: sin servicio del catálogo se lee "Atención"', async () => {
    const TITULO = "Ojo: debe $50.000, llamar al +56 9 1234"
    const datos = escenario()
    base.reiniciar({
      ...datos,
      appointment: [
        ...datos.appointment,
        { id: "cita-con-nota", businessId: NEGOCIO, customerId: "c-maria", memberId: "m-pedro", title: TITULO, status: "pendiente", startTime: hoy("15:20"), endTime: hoy("15:50") },
      ],
    })
    const { status, cuerpo } = await leerPublica("salon-uno", TOKEN)
    expect(status).toBe(200)
    const texto = JSON.stringify(cuerpo)
    for (const parte of [TITULO, "Ojo", "debe", "$50", "50.000", "llamar", "+56", "1234"]) expect(texto).not.toContain(parte)
    const pedro = cuerpo.columnas.find((columna: { nombre: string }) => columna.nombre === "Pedro")
    expect(pedro.cola.map((tarjeta: { servicio: string }) => tarjeta.servicio)).toContain("Atención")
  })

  it("un token inventado, vacío, con forma rara o de otro largo: 404", async () => {
    for (const token of ["C".repeat(43), "corto", "A".repeat(42), "A".repeat(44), "A".repeat(42) + "!", "%00"]) {
      expect((await leerPublica("salon-uno", token)).status).toBe(404)
    }
  })

  it("el token de OTRO negocio con el slug de éste (y al revés): 404", async () => {
    expect((await leerPublica("salon-uno", TOKEN_AJENO)).status).toBe(404)
    expect((await leerPublica("salon-dos", TOKEN)).status).toBe(404)
    expect((await leerPublica("salon-dos", TOKEN_AJENO)).status).toBe(200)
  })

  it("un slug que no existe: 404", async () => {
    expect((await leerPublica("no-existe", TOKEN)).status).toBe(404)
  })

  it("con el enlace apagado, o renovado, el token viejo ya no sirve", async () => {
    const datos = base.volcado()
    base.reiniciar({ ...datos, business: datos.business.map((b) => (b.id === NEGOCIO ? { ...b, salaTokenHash: null } : b)) })
    expect((await leerPublica("salon-uno", TOKEN)).status).toBe(404)
    const renovado = base.volcado()
    base.reiniciar({ ...renovado, business: renovado.business.map((b) => (b.id === NEGOCIO ? { ...b, salaTokenHash: hashDeToken("D".repeat(43)) } : b)) })
    expect((await leerPublica("salon-uno", TOKEN)).status).toBe(404)
    expect((await leerPublica("salon-uno", "D".repeat(43))).status).toBe(200)
  })

  it("en una clínica dental: 404, aunque el token exista", async () => {
    const datos = base.volcado()
    base.reiniciar({ ...datos, business: datos.business.map((b) => (b.id === NEGOCIO ? { ...b, type: "odontologia" } : b)) })
    expect((await leerPublica("salon-uno", TOKEN)).status).toBe(404)
  })

  it("cuenta el límite por IP antes de mirar el token, y pasado el límite responde 429 sin tocar la base", async () => {
    await leerPublica("salon-uno", "C".repeat(43))
    expect(limite.verificar).toHaveBeenCalledWith("salaPublica", "203.0.113.9")

    limite.verificar.mockResolvedValueOnce({ permitido: false, restantes: 0 })
    const antes = vi.spyOn(base.prisma.business, "findUnique")
    const { status } = await leerPublica("salon-uno", TOKEN)
    expect(status).toBe(429)
    expect(antes).not.toHaveBeenCalled()
  })
})
