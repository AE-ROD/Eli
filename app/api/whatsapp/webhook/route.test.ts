import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import type { NextRequest } from "next/server"
import { crearBaseFalsa } from "@/pruebas/base-falsa"
import { NEGOCIO, OTRO_NEGOCIO, datosBase } from "@/pruebas/datos"
import { cuerpoDePrueba } from "@/pruebas/pedidos"
import { firmaDeMeta, payloadDeBoton } from "@/lib/whatsapp-firma"

/**
 * El webhook de WhatsApp: el apretón de manos, la firma del cuerpo crudo y qué
 * hace cada botón. Meta se simula con `fetch`; no se llama a nadie.
 */

const mockVerificarLimite = vi.fn()
vi.mock("@/lib/rate-limit", () => ({
  obtenerIp: () => "203.0.113.7",
  verificarLimite: (...args: unknown[]) => mockVerificarLimite(...args),
}))

const base = crearBaseFalsa()
vi.mock("@/lib/prisma", () => ({ prisma: base.prisma }))

// El correo al negocio por "No puedo ir": se mira qué se manda, sin llamar a Resend.
const correos = vi.hoisted(() => ({ avisoNoPuedeIr: vi.fn(async (..._args: unknown[]) => null) }))
vi.mock("@/lib/email", async (importarOriginal) => ({
  ...(await importarOriginal<typeof import("@/lib/email")>()),
  enviarAvisoNoPuedeIr: correos.avisoNoPuedeIr,
}))

const SECRETO = "app-secret-de-prueba"
const VERIFY = "verify-token-de-prueba"
const TELEFONO = "+56912345678"
const DE = "56912345678"
const AHORA = new Date("2026-10-06T13:00:00.000Z")
const INICIO = new Date("2026-10-07T13:00:00.000Z")
/** Una hora que empezó antes de AHORA. */
const YA_EMPEZO = new Date("2026-10-06T12:00:00Z")

type Registro = Record<string, unknown>

function escenario(citaExtra: Registro = {}) {
  const datos = datosBase()
  base.reiniciar({
    ...datos,
    business: datos.business.map((b) => (b.id === NEGOCIO ? { ...b, whatsapp: "+56987654321" } : b)),
    customer: [
      { id: "c-lucia", businessId: NEGOCIO, name: "Lucía", phone: TELEFONO, whatsappConsentAt: new Date("2026-09-01") },
      { id: "c-ajena", businessId: OTRO_NEGOCIO, name: "Ajena", phone: "+56911112222", whatsappConsentAt: new Date("2026-09-01") },
    ],
    appointment: [
      { id: "cita-1", businessId: NEGOCIO, customerId: "c-lucia", memberId: "m-carla", title: "Corte", startTime: INICIO, endTime: new Date(INICIO.getTime() + 3_600_000), status: "pendiente", ...citaExtra },
      { id: "cita-ajena", businessId: OTRO_NEGOCIO, customerId: "c-ajena", title: "Corte", startTime: INICIO, endTime: new Date(INICIO.getTime() + 3_600_000), status: "pendiente" },
    ],
  })
}

let mockFetch: ReturnType<typeof vi.fn>
let errores: ReturnType<typeof vi.spyOn>

function prender() {
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "1098")
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "token-secreto-de-prueba")
  vi.stubEnv("WHATSAPP_APP_SECRET", SECRETO)
  vi.stubEnv("WHATSAPP_VERIFY_TOKEN", VERIFY)
  vi.stubEnv("NEXTAUTH_URL", "https://eliagenda.com")
}

/** Un aviso de Meta con un mensaje de botón de plantilla. */
const avisoDeBoton = (payload: string, de = DE) => ({
  object: "whatsapp_business_account",
  entry: [{ id: "1", changes: [{ field: "messages", value: { messages: [{ from: de, id: "wamid.X", type: "button", button: { payload, text: "Confirmo" } }] } }] }],
})

const avisoInteractivo = (id: string, de = DE) => ({
  entry: [{ changes: [{ field: "messages", value: { messages: [{ from: de, id: "wamid.Y", type: "interactive", interactive: { type: "button_reply", button_reply: { id, title: "Confirmo" } } }] } }] }],
})

async function post(aviso: unknown, { firma, cuerpo }: { firma?: string | null; cuerpo?: string } = {}) {
  const { POST } = await import("./route")
  const texto = cuerpo ?? JSON.stringify(aviso)
  const cabeceras = new Headers()
  const f = firma === undefined ? firmaDeMeta(texto, SECRETO) : firma
  if (f !== null) cabeceras.set("x-hub-signature-256", f)
  const respuesta = await POST({ headers: cabeceras, body: cuerpoDePrueba(texto) } as unknown as NextRequest)
  return { status: respuesta.status, cuerpo: await respuesta.json() }
}

async function get(params: Record<string, string>) {
  const { GET } = await import("./route")
  const url = `https://eliagenda.com/api/whatsapp/webhook?${new URLSearchParams(params)}`
  const respuesta = await GET({ url, headers: new Headers() } as unknown as NextRequest)
  return { status: respuesta.status, texto: await respuesta.text() }
}

const cita = (id = "cita-1") => base.buscar("appointment", { id })[0]
const filasDeWhatsapp = () => base.buscar("envioAClientes", { canal: "whatsapp" })

beforeEach(() => {
  vi.clearAllMocks()
  vi.unstubAllEnvs()
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(AHORA)
  mockVerificarLimite.mockResolvedValue({ permitido: true, restantes: 99 })
  correos.avisoNoPuedeIr.mockResolvedValue(null)
  mockFetch = vi.fn(async () => new Response(JSON.stringify({ messages: [{ id: "wamid.R" }] }), { status: 200 }))
  vi.stubGlobal("fetch", mockFetch)
  errores = vi.spyOn(console, "error").mockImplementation(() => {})
  escenario()
  prender()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  errores.mockRestore()
})

describe("apagado", () => {
  it.each(["WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_ACCESS_TOKEN", "WHATSAPP_APP_SECRET", "WHATSAPP_VERIFY_TOKEN"])("sin %s la ruta no existe (404) y no toca nada", async (faltante) => {
    vi.stubEnv(faltante, "")
    const payload = payloadDeBoton("confirmo", "cita-1", INICIO)
    expect((await get({ "hub.mode": "subscribe", "hub.verify_token": VERIFY, "hub.challenge": "1" })).status).toBe(404)
    expect((await post(avisoDeBoton(payload ?? "x"))).status).toBe(404)
    expect(cita().confirmadaPorClienteEn).toBeNull()
    expect(mockFetch).not.toHaveBeenCalled()
  })
})

describe("GET: apretón de manos", () => {
  it("con el verify token correcto responde el challenge, tal cual", async () => {
    expect(await get({ "hub.mode": "subscribe", "hub.verify_token": VERIFY, "hub.challenge": "1158201444" })).toEqual({ status: 200, texto: "1158201444" })
  })

  it.each([
    ["token equivocado", { "hub.mode": "subscribe", "hub.verify_token": "otro", "hub.challenge": "1" }],
    ["sin token", { "hub.mode": "subscribe", "hub.challenge": "1" }],
    ["otro modo", { "hub.mode": "unsubscribe", "hub.verify_token": VERIFY, "hub.challenge": "1" }],
    ["sin parámetros", {}],
  ])("%s: 403 sin challenge", async (_caso, params) => {
    const { status, texto } = await get(params)
    expect(status).toBe(403)
    expect(texto).not.toContain("1")
  })

  it("pasado el límite por IP: 429", async () => {
    mockVerificarLimite.mockResolvedValue({ permitido: false, restantes: 0 })
    expect((await get({ "hub.mode": "subscribe", "hub.verify_token": VERIFY, "hub.challenge": "1" })).status).toBe(429)
    expect(mockVerificarLimite).toHaveBeenCalledWith("webhookDeWhatsapp", "203.0.113.7")
  })
})

describe("POST: la firma es la barrera", () => {
  const aviso = () => avisoDeBoton(payloadDeBoton("confirmo", "cita-1", INICIO)!)

  it("firma válida: 200 y la hora queda confirmada", async () => {
    expect((await post(aviso())).status).toBe(200)
    expect(cita().confirmadaPorClienteEn).toEqual(AHORA)
  })

  it.each([
    ["ausente", null],
    ["inválida", `sha256=${"0".repeat(64)}`],
    ["mal formada", "no-es-una-firma"],
  ])("firma %s: 401 y no se toca nada", async (_caso, firma) => {
    expect((await post(aviso(), { firma })).status).toBe(401)
    expect(cita().confirmadaPorClienteEn).toBeNull()
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("firma de otro cuerpo (cuerpo alterado): 401", async () => {
    const original = JSON.stringify(aviso())
    const firma = firmaDeMeta(original, SECRETO)
    expect((await post(null, { firma, cuerpo: `${original} ` })).status).toBe(401)
    expect(cita().confirmadaPorClienteEn).toBeNull()
  })

  it("firmado con otro secreto: 401", async () => {
    const texto = JSON.stringify(aviso())
    expect((await post(null, { firma: firmaDeMeta(texto, "otro-secreto"), cuerpo: texto })).status).toBe(401)
    expect(cita().confirmadaPorClienteEn).toBeNull()
  })

  it("un cuerpo que declara ser enorme: 413 sin leerlo", async () => {
    const { POST } = await import("./route")
    const respuesta = await POST({ headers: new Headers({ "content-length": String(10 * 1024 * 1024) }), body: cuerpoDePrueba("{}") } as unknown as NextRequest)
    expect(respuesta.status).toBe(413)
  })

  it("firmado pero no es JSON, o con una forma que no se entiende: 200 (Meta no reintenta) y nada pasa", async () => {
    expect((await post(null, { cuerpo: "esto no es json" })).status).toBe(200)
    for (const raro of [[], 5, null, { entry: "x" }, { entry: [{ changes: [{ field: "messages", value: { messages: "x" } }] }] }, { entry: [null, { changes: null }] }]) {
      expect((await post(raro)).status).toBe(200)
    }
    expect(cita().confirmadaPorClienteEn).toBeNull()
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("pasado el límite por IP: 429 antes de mirar nada", async () => {
    mockVerificarLimite.mockResolvedValue({ permitido: false, restantes: 0 })
    expect((await post(aviso())).status).toBe(429)
    expect(cita().confirmadaPorClienteEn).toBeNull()
  })
})

describe('"Confirmo"', () => {
  it("el payload firmado correcto confirma la hora, sin cambiar su estado ni responder nada", async () => {
    await post(avisoDeBoton(payloadDeBoton("confirmo", "cita-1", INICIO)!))
    expect(cita()).toMatchObject({ confirmadaPorClienteEn: AHORA, status: "pendiente" })
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("también llega como respuesta interactiva", async () => {
    await post(avisoInteractivo(payloadDeBoton("confirmo", "cita-1", INICIO)!))
    expect(cita().confirmadaPorClienteEn).toEqual(AHORA)
  })

  it("idempotente: Meta reenvía y la fecha de la primera vez se queda", async () => {
    const aviso = avisoDeBoton(payloadDeBoton("confirmo", "cita-1", INICIO)!)
    await post(aviso)
    vi.setSystemTime(new Date("2026-10-06T14:00:00.000Z"))
    expect((await post(aviso)).status).toBe(200)
    expect(cita().confirmadaPorClienteEn).toEqual(AHORA)
  })

  it.each([
    ["el id solo", () => "cita-1"],
    ["un id con otra firma", () => "eli:c:cita-1:aaaaaaaaaaaaaaaaaaaaaa"],
    ["un payload de otra acción cambiado a mano", () => payloadDeBoton("no-voy", "cita-1", INICIO)!.replace(":n:", ":c:")],
    ["un payload con el id cambiado", () => payloadDeBoton("confirmo", "cita-1", INICIO)!.replace("cita-1", "cita-ajena")],
    ["basura", () => "lo-que-sea"],
  ])("%s: se ignora (200) y no confirma nada, de ningún negocio", async (_caso, payload) => {
    expect((await post(avisoDeBoton(payload()))).status).toBe(200)
    expect(cita().confirmadaPorClienteEn).toBeNull()
    expect(cita("cita-ajena").confirmadaPorClienteEn).toBeNull()
  })

  it("el payload firmado de una cita sólo confirma ESA cita, en SU negocio", async () => {
    await post(avisoDeBoton(payloadDeBoton("confirmo", "cita-ajena", INICIO)!, "56911112222"))
    expect(cita("cita-ajena").confirmadaPorClienteEn).toEqual(AHORA)
    expect(cita("cita-1").confirmadaPorClienteEn).toBeNull()
  })

  it("quien aprieta tiene que ser la clienta de la cita: el mismo botón desde otro número no sirve", async () => {
    await post(avisoDeBoton(payloadDeBoton("confirmo", "cita-1", INICIO)!, "56900000000"))
    expect(cita().confirmadaPorClienteEn).toBeNull()
  })

  it.each(["cancelada", "completada", "no-asistio"])("una cita %s no se confirma", async (status) => {
    escenario({ status })
    await post(avisoDeBoton(payloadDeBoton("confirmo", "cita-1", INICIO)!))
    expect(cita().confirmadaPorClienteEn).toBeNull()
  })

  it("una cita que ya empezó no se confirma", async () => {
    // Firmado con la hora de la cita: es la regla de "ya empezó", no la de la hora que cambió.
    escenario({ startTime: YA_EMPEZO })
    await post(avisoDeBoton(payloadDeBoton("confirmo", "cita-1", YA_EMPEZO)!))
    expect(cita().confirmadaPorClienteEn).toBeNull()
  })
})

describe('"No puedo ir"', () => {
  const aviso = () => avisoDeBoton(payloadDeBoton("no-voy", "cita-1", INICIO)!)

  it("NO cancela: responde con un texto de servicio, con cómo reagendar o cancelar, y queda registrado", async () => {
    expect((await post(aviso())).status).toBe(200)

    expect(cita()).toMatchObject({ status: "pendiente", confirmadaPorClienteEn: null })
    expect(mockFetch).toHaveBeenCalledTimes(1)
    const cuerpo = JSON.parse(mockFetch.mock.calls[0][1].body)
    expect(cuerpo).toMatchObject({ type: "text", to: DE })
    expect(cuerpo.text.body).toContain("Entendido, avisamos al local")
    expect(cuerpo.text.body).toContain("https://eliagenda.com/reservar/salon-uno")
    expect(cuerpo.text.body).toContain("https://wa.me/56987654321")
    // Por cita Y hora (la firmada): si la cita se reagenda, la respuesta a un "No puedo ir" de la hora nueva también sale.
    expect(filasDeWhatsapp()).toEqual([expect.objectContaining({ tipo: "recordatorio", referencia: `cita-1@${INICIO.getTime()}:no-voy`, categoria: "servicio", customerId: "c-lucia" })])
  })

  it("idempotente: si Meta reenvía el aviso, no se responde dos veces", async () => {
    await post(aviso())
    await post(aviso())
    expect(mockFetch).toHaveBeenCalledTimes(1)
    expect(filasDeWhatsapp()).toHaveLength(1)
  })

  it("si responder falla, 200 igual (Meta no reintenta en bucle) y la fila se libera", async () => {
    mockFetch.mockResolvedValue(new Response("{}", { status: 500 }))
    expect((await post(aviso())).status).toBe(200)
    expect(filasDeWhatsapp()).toHaveLength(0)
  })

  it("el payload manipulado, o de otro número, no recibe respuesta", async () => {
    await post(avisoDeBoton(payloadDeBoton("no-voy", "cita-1", INICIO)!.replace("cita-1", "cita-ajena")))
    await post(avisoDeBoton(payloadDeBoton("no-voy", "cita-1", INICIO)!, "56900000000"))
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("de una hora ya cancelada o pasada no se responde", async () => {
    escenario({ status: "cancelada" })
    await post(aviso())
    escenario({ startTime: YA_EMPEZO })
    await post(avisoDeBoton(payloadDeBoton("no-voy", "cita-1", YA_EMPEZO)!))
    expect(mockFetch).not.toHaveBeenCalled()
  })
})

describe('"No puedo ir": el aviso en la cita y el correo al negocio', () => {
  const aviso = () => avisoDeBoton(payloadDeBoton("no-voy", "cita-1", INICIO)!)
  const correosEnviados = () => correos.avisoNoPuedeIr.mock.calls.map(([datos]) => datos as Record<string, unknown>)

  it("marca la cita con la hora del aviso, NO la cancela, y manda un correo al profesional y a la dueña", async () => {
    expect((await post(aviso())).status).toBe(200)

    expect(cita()).toMatchObject({ status: "pendiente", avisoNoPuedeIrEn: AHORA })
    expect(correosEnviados().map((c) => c.emailNegocio).sort()).toEqual(["carla@uno.test", "duena@uno.test"])
    expect(correosEnviados()[0]).toMatchObject({
      nombreCliente: "Lucía",
      servicio: "Corte",
      profesional: "Carla Profesional",
      fecha: "2026-10-07",
      hora: "10:00",
      enlaceDeLaAgenda: "https://eliagenda.com/dashboard/agenda?dia=2026-10-07",
    })
    // La respuesta a la clienta sigue como estaba.
    expect(JSON.parse(mockFetch.mock.calls[0][1].body).text.body).toContain("Entendido, avisamos al local")
  })

  it("una sola vez por cita: si Meta reenvía o toca de nuevo, ni cambia la fecha ni se reenvía el correo", async () => {
    await post(aviso())
    vi.setSystemTime(new Date("2026-10-06T14:00:00.000Z"))
    expect((await post(aviso())).status).toBe(200)
    expect(cita().avisoNoPuedeIrEn).toEqual(AHORA)
    expect(correos.avisoNoPuedeIr).toHaveBeenCalledTimes(2) // los 2 destinatarios de la primera vez, ninguno de la segunda
  })

  it("también llega como respuesta interactiva", async () => {
    await post(avisoInteractivo(payloadDeBoton("no-voy", "cita-1", INICIO)!))
    expect(cita().avisoNoPuedeIrEn).toEqual(AHORA)
  })

  it("una cita confirmada por el local también se marca", async () => {
    escenario({ status: "confirmada" })
    await post(aviso())
    expect(cita()).toMatchObject({ status: "confirmada", avisoNoPuedeIrEn: AHORA })
  })

  it.each(["cancelada", "completada", "no-asistio"])("una cita %s no se marca ni avisa", async (status) => {
    escenario({ status })
    await post(aviso())
    expect(cita().avisoNoPuedeIrEn).toBeNull()
    expect(correos.avisoNoPuedeIr).not.toHaveBeenCalled()
  })

  it("una cita que ya empezó no se marca ni avisa", async () => {
    escenario({ startTime: YA_EMPEZO })
    await post(avisoDeBoton(payloadDeBoton("no-voy", "cita-1", YA_EMPEZO)!))
    expect(cita().avisoNoPuedeIrEn).toBeNull()
    expect(correos.avisoNoPuedeIr).not.toHaveBeenCalled()
  })

  it("el payload firmado de una cita de otro negocio, desde el teléfono de la clienta de ESTE, no marca nada de ninguno", async () => {
    await post(avisoDeBoton(payloadDeBoton("no-voy", "cita-ajena", INICIO)!))
    expect(cita("cita-ajena").avisoNoPuedeIrEn).toBeNull()
    expect(cita().avisoNoPuedeIrEn).toBeNull()
    expect(correos.avisoNoPuedeIr).not.toHaveBeenCalled()
  })

  it("cada cita avisa a SU negocio: la de otro negocio marca la suya y no la de éste", async () => {
    await post(avisoDeBoton(payloadDeBoton("no-voy", "cita-ajena", INICIO)!, "56911112222"))
    expect(cita("cita-ajena").avisoNoPuedeIrEn).toEqual(AHORA)
    expect(cita().avisoNoPuedeIrEn).toBeNull()
    expect(correosEnviados().map((c) => c.emailNegocio)).toEqual(["dueno@dos.test"])
  })

  it.each([
    ["el id solo", () => "cita-1"],
    ["un payload de otra acción cambiado a mano", () => payloadDeBoton("confirmo", "cita-1", INICIO)!.replace(":c:", ":n:")],
    ["un payload con el id cambiado", () => payloadDeBoton("no-voy", "cita-1", INICIO)!.replace("cita-1", "cita-ajena")],
    ["basura", () => "lo-que-sea"],
  ])("%s: se ignora (200), no marca nada y no avisa", async (_caso, payload) => {
    expect((await post(avisoDeBoton(payload()))).status).toBe(200)
    expect(cita().avisoNoPuedeIrEn).toBeNull()
    expect(cita("cita-ajena").avisoNoPuedeIrEn).toBeNull()
    expect(correos.avisoNoPuedeIr).not.toHaveBeenCalled()
  })

  it("desde otro número no marca ni avisa", async () => {
    await post(avisoDeBoton(payloadDeBoton("no-voy", "cita-1", INICIO)!, "56900000000"))
    expect(cita().avisoNoPuedeIrEn).toBeNull()
    expect(correos.avisoNoPuedeIr).not.toHaveBeenCalled()
  })

  it("si el correo falla, 200 igual: queda marcada y la clienta recibe su respuesta", async () => {
    correos.avisoNoPuedeIr.mockRejectedValue(new Error("Resend caído"))
    expect((await post(aviso())).status).toBe(200)
    expect(cita().avisoNoPuedeIrEn).toEqual(AHORA)
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })

  it("la última respuesta gana: confirmar borra el aviso, y avisar de nuevo borra la confirmación y vuelve a avisar", async () => {
    await post(aviso())
    expect(cita().avisoNoPuedeIrEn).toEqual(AHORA)

    vi.setSystemTime(new Date("2026-10-06T14:00:00.000Z"))
    await post(avisoDeBoton(payloadDeBoton("confirmo", "cita-1", INICIO)!))
    expect(cita()).toMatchObject({ confirmadaPorClienteEn: new Date("2026-10-06T14:00:00.000Z"), avisoNoPuedeIrEn: null })

    vi.setSystemTime(new Date("2026-10-06T15:00:00.000Z"))
    await post(aviso())
    expect(cita()).toMatchObject({ confirmadaPorClienteEn: null, avisoNoPuedeIrEn: new Date("2026-10-06T15:00:00.000Z") })
    expect(correos.avisoNoPuedeIr).toHaveBeenCalledTimes(4) // 2 destinatarios, dos avisos distintos
  })
})

describe("privacidad", () => {
  it("ningún teléfono ni token aparece en los logs ni en las respuestas", async () => {
    mockFetch.mockResolvedValue(new Response(JSON.stringify({ error: { message: `fallo con ${TELEFONO}` } }), { status: 400 }))
    const avisos = vi.spyOn(console, "warn").mockImplementation(() => {})
    const { status, cuerpo } = await post(avisoDeBoton(payloadDeBoton("no-voy", "cita-1", INICIO)!))
    const todo = JSON.stringify([errores.mock.calls, avisos.mock.calls, cuerpo])
    expect(status).toBe(200)
    expect(todo).not.toContain("5691234")
    expect(todo).not.toContain("token-secreto-de-prueba")
    expect(todo).not.toContain(SECRETO)
    avisos.mockRestore()
  })
})

describe("la hora firmada en el botón (la cita se reagendó después del mensaje)", () => {
  const OTRA_HORA = new Date(INICIO.getTime() + 2 * 3_600_000)
  // Un solo texto, que no promete un recordatorio (el cron puede no alcanzar la hora nueva).
  const NUEVA = "Tu hora cambió, así que este botón ya no sirve. Si tienes dudas, consulta directamente con el local."
  const DE_ANTES = NUEVA
  const textoRespondido = () => JSON.parse(mockFetch.mock.calls[0][1].body)

  it('"Confirmo" de un mensaje viejo no confirma la hora nueva: responde que la hora cambió, sin prometer un recordatorio', async () => {
    escenario({ startTime: OTRA_HORA, endTime: new Date(OTRA_HORA.getTime() + 3_600_000) })
    expect((await post(avisoDeBoton(payloadDeBoton("confirmo", "cita-1", INICIO)!))).status).toBe(200)
    expect(cita().confirmadaPorClienteEn).toBeNull()
    expect(mockFetch).toHaveBeenCalledTimes(1)
    expect(textoRespondido()).toMatchObject({ type: "text", to: DE, text: { body: NUEVA } })
  })

  it('"No puedo ir" de un mensaje viejo no marca ni avisa nada: responde que la hora cambió, sin prometer un recordatorio', async () => {
    escenario({ startTime: OTRA_HORA, endTime: new Date(OTRA_HORA.getTime() + 3_600_000) })
    await post(avisoDeBoton(payloadDeBoton("no-voy", "cita-1", INICIO)!))
    expect(cita().avisoNoPuedeIrEn).toBeNull()
    expect(correos.avisoNoPuedeIr).not.toHaveBeenCalled()
    expect(filasDeWhatsapp()).toHaveLength(0)
    expect(textoRespondido().text.body).toBe(NUEVA)
  })

  it.each([
    ["cancelada", { status: "cancelada", startTime: OTRA_HORA }],
    ["que ya pasó", { startTime: YA_EMPEZO }],
    ["completada", { status: "completada", startTime: OTRA_HORA }],
  ])("si la cita (que cambió de hora) está %s: la respuesta de siempre, sin prometer un recordatorio", async (_caso, extra) => {
    for (const accion of ["confirmo", "no-voy"] as const) {
      mockFetch.mockClear()
      escenario(extra)
      await post(avisoDeBoton(payloadDeBoton(accion, "cita-1", INICIO)!))
      expect(mockFetch).toHaveBeenCalledTimes(1)
      expect(textoRespondido().text.body).toBe(DE_ANTES)
      expect(cita()).toMatchObject({ confirmadaPorClienteEn: null, avisoNoPuedeIrEn: null })
    }
  })

  /** La cita se lee a la hora firmada y, justo después de leerla (antes de escribir), alguien la reagenda. */
  function reagendarJustoDespuesDeLeer() {
    const original = base.prisma.appointment.findUnique.getMockImplementation()!
    base.prisma.appointment.findUnique.mockImplementationOnce(async (args?: Parameters<typeof original>[0]) => {
      const leida = await original(args!)
      await base.prisma.appointment.update({ where: { id: "cita-1" }, data: { startTime: OTRA_HORA, endTime: new Date(OTRA_HORA.getTime() + 3_600_000) } })
      return leida
    })
  }

  it('carrera: si la cita se reagenda entre la lectura y la escritura, "Confirmo" no confirma la hora nueva', async () => {
    reagendarJustoDespuesDeLeer()
    expect((await post(avisoDeBoton(payloadDeBoton("confirmo", "cita-1", INICIO)!))).status).toBe(200)
    expect(cita()).toMatchObject({ startTime: OTRA_HORA, confirmadaPorClienteEn: null })
  })

  it('carrera: si la cita se reagenda entre la lectura y la escritura, "No puedo ir" no marca, no avisa al local ni le dice que se avisó', async () => {
    reagendarJustoDespuesDeLeer()
    expect((await post(avisoDeBoton(payloadDeBoton("no-voy", "cita-1", INICIO)!))).status).toBe(200)
    expect(cita()).toMatchObject({ startTime: OTRA_HORA, avisoNoPuedeIrEn: null })
    expect(correos.avisoNoPuedeIr).not.toHaveBeenCalled()
    expect(mockFetch).not.toHaveBeenCalled()
    expect(filasDeWhatsapp()).toHaveLength(0)
  })

  it("sin carrera, la misma secuencia sí confirma (la condición es la hora firmada, no otra cosa)", async () => {
    await post(avisoDeBoton(payloadDeBoton("confirmo", "cita-1", INICIO)!))
    expect(cita().confirmadaPorClienteEn).toEqual(AHORA)
  })

  it('tras reagendar, "No puedo ir" del recordatorio de la hora nueva sí recibe su respuesta (aunque ya hubiera respondido por la hora vieja)', async () => {
    await post(avisoDeBoton(payloadDeBoton("no-voy", "cita-1", INICIO)!))
    expect(mockFetch).toHaveBeenCalledTimes(1)
    // Reagendar borra el aviso (lo hace la gestión de la cita); acá se simula.
    await base.prisma.appointment.update({ where: { id: "cita-1" }, data: { startTime: OTRA_HORA, endTime: new Date(OTRA_HORA.getTime() + 3_600_000), avisoNoPuedeIrEn: null } })
    await post(avisoDeBoton(payloadDeBoton("no-voy", "cita-1", OTRA_HORA)!))
    expect(mockFetch).toHaveBeenCalledTimes(2)
    expect(JSON.parse(mockFetch.mock.calls[1][1].body).text.body).toContain("Entendido, avisamos al local")
    expect(filasDeWhatsapp().map((f) => f.referencia).sort()).toEqual([`cita-1@${INICIO.getTime()}:no-voy`, `cita-1@${OTRA_HORA.getTime()}:no-voy`].sort())
  })

  it("el botón del mensaje con la hora nueva sí confirma", async () => {
    escenario({ startTime: OTRA_HORA, endTime: new Date(OTRA_HORA.getTime() + 3_600_000) })
    await post(avisoDeBoton(payloadDeBoton("confirmo", "cita-1", OTRA_HORA)!))
    expect(cita().confirmadaPorClienteEn).toEqual(AHORA)
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("desde otro número, un botón viejo no recibe ni la respuesta", async () => {
    escenario({ startTime: OTRA_HORA, endTime: new Date(OTRA_HORA.getTime() + 3_600_000) })
    await post(avisoDeBoton(payloadDeBoton("confirmo", "cita-1", INICIO)!, "56900000000"))
    expect(mockFetch).not.toHaveBeenCalled()
  })
})

describe('baja por WhatsApp: responder "BAJA"', () => {
  const FECHA_DEL_CONSENTIMIENTO = new Date("2026-09-01")

  /** La misma persona en dos negocios (con su teléfono escrito de dos formas) y en una lista de espera; y otra persona aparte. */
  function escenarioDeBaja() {
    const datos = datosBase()
    base.reiniciar({
      ...datos,
      customer: [
        { id: "c-lucia", businessId: NEGOCIO, name: "Lucía", phone: TELEFONO, whatsappConsentAt: FECHA_DEL_CONSENTIMIENTO, whatsappConsentSource: "reserva-publica" },
        { id: "c-lucia-en-dos", businessId: OTRO_NEGOCIO, name: "Lucía P.", phone: "+56 9 1234 5678", whatsappConsentAt: FECHA_DEL_CONSENTIMIENTO, whatsappConsentSource: "panel" },
        { id: "c-otra", businessId: OTRO_NEGOCIO, name: "Otra", phone: "+56911112222", whatsappConsentAt: FECHA_DEL_CONSENTIMIENTO, whatsappConsentSource: "panel" },
      ],
      inscripcionEnEspera: [
        { id: "e-lucia", businessId: NEGOCIO, serviceId: "s-corte", fecha: "2026-10-08", nombre: "Lucía", apellido: "Pérez", email: "lucia@correo.test", telefono: TELEFONO, whatsappConsentAt: FECHA_DEL_CONSENTIMIENTO, tokenHash: "hash-e-lucia" },
      ],
    })
  }

  const avisoDeTexto = (texto: string, de = DE) => ({
    object: "whatsapp_business_account",
    entry: [{ id: "1", changes: [{ field: "messages", value: { messages: [{ from: de, id: "wamid.T", type: "text", text: { body: texto } }] } }] }],
  })
  const consentimiento = (id: string) => base.buscar("customer", { id })[0].whatsappConsentAt
  const textosEnviados = () => mockFetch.mock.calls.map(([, init]) => JSON.parse(init.body))

  beforeEach(() => escenarioDeBaja())

  it("con firma válida: quita el consentimiento de esa persona en TODOS los negocios y en la lista de espera, y responde una vez", async () => {
    expect((await post(avisoDeTexto("BAJA"))).status).toBe(200)

    expect(consentimiento("c-lucia")).toBeNull()
    expect(consentimiento("c-lucia-en-dos")).toBeNull()
    expect(base.buscar("customer", { id: "c-lucia" })[0].whatsappConsentSource).toBeNull()
    expect(base.buscar("inscripcionEnEspera", { id: "e-lucia" })[0].whatsappConsentAt).toBeNull()
    // Otra persona no se toca.
    expect(consentimiento("c-otra")).toEqual(FECHA_DEL_CONSENTIMIENTO)

    expect(textosEnviados()).toEqual([
      expect.objectContaining({ type: "text", to: DE, text: expect.objectContaining({ body: "Listo, no te enviaremos más mensajes por WhatsApp desde Eli." }) }),
    ])
  })

  it("idempotente: si Meta reenvía el aviso (o la persona repite BAJA), no se responde de nuevo", async () => {
    await post(avisoDeTexto("BAJA"))
    await post(avisoDeTexto("BAJA"))
    await post(avisoDeTexto("stop"))
    expect(mockFetch).toHaveBeenCalledTimes(1)
    expect(consentimiento("c-lucia")).toBeNull()
  })

  it.each([
    "baja", "  Baja  ", "Baja.", "BAJA 🙏", "Baja por favor", "Dar de baja", "quiero darme de baja", "no me den de baja", "baja el precio?", "BAJA BAJA",
    "STOP", "Stop!", "No más", "NO MAS", "no  mas", "DESUSCRIBIRME", "Cancelar suscripción", "CANCELAR SUSCRIPCION", "salir", "¡Salir!",
  ])(
    "«%s» también es un pedido de baja",
    async (texto) => {
      await post(avisoDeTexto(texto))
      expect(consentimiento("c-lucia")).toBeNull()
      expect(mockFetch).toHaveBeenCalledTimes(1)
    }
  )

  it.each(["Hola", "no", "Confirmo", "BAJAR", "", "Hola, ¿mañana baja el precio del corte de pelo?"])("«%s» se ignora: nada cambia y no se responde", async (texto) => {
    expect((await post(avisoDeTexto(texto))).status).toBe(200)
    expect(consentimiento("c-lucia")).toEqual(FECHA_DEL_CONSENTIMIENTO)
    expect(consentimiento("c-lucia-en-dos")).toEqual(FECHA_DEL_CONSENTIMIENTO)
    expect(base.volcado().bajaDeWhatsapp).toHaveLength(0)
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it.each([
    ["ausente", null],
    ["inválida", `sha256=${"0".repeat(64)}`],
    ["de otro secreto", firmaDeMeta(JSON.stringify(avisoDeTexto("BAJA")), "otro-secreto")],
  ])("con firma %s: 401 y no se quita nada", async (_caso, firma) => {
    expect((await post(avisoDeTexto("BAJA"), { firma })).status).toBe(401)
    expect(consentimiento("c-lucia")).toEqual(FECHA_DEL_CONSENTIMIENTO)
    expect(consentimiento("c-lucia-en-dos")).toEqual(FECHA_DEL_CONSENTIMIENTO)
    expect(base.buscar("inscripcionEnEspera", { id: "e-lucia" })[0].whatsappConsentAt).toEqual(FECHA_DEL_CONSENTIMIENTO)
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("sólo el número que escribe: BAJA desde otro número no toca a Lucía", async () => {
    await post(avisoDeTexto("BAJA", "56911112222"))
    expect(consentimiento("c-otra")).toBeNull()
    expect(consentimiento("c-lucia")).toEqual(FECHA_DEL_CONSENTIMIENTO)
    expect(textosEnviados().map((e) => e.to)).toEqual(["56911112222"])
  })

  it("un número que no es un celular chileno no toca nada", async () => {
    for (const de of ["14155550100", "56223456789", "x"]) await post(avisoDeTexto("BAJA", de))
    expect(consentimiento("c-lucia")).toEqual(FECHA_DEL_CONSENTIMIENTO)
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("si responder falla, la baja queda hecha igual (200)", async () => {
    mockFetch.mockResolvedValue(new Response("{}", { status: 500 }))
    expect((await post(avisoDeTexto("BAJA"))).status).toBe(200)
    expect(consentimiento("c-lucia")).toBeNull()
  })

  it("después de la baja, el recordatorio ya no sale a ese número (sin consentimiento)", async () => {
    await post(avisoDeTexto("BAJA"))
    const { recordarPorWhatsapp } = await import("@/lib/whatsapp-envios")
    mockFetch.mockClear()
    const resultado = await recordarPorWhatsapp({
      citaId: "cita-x",
      businessId: NEGOCIO,
      customerId: "c-lucia",
      negocio: { name: "Salón Uno", slug: "salon-uno", timezone: "America/Santiago" },
      servicio: "Corte",
      fecha: "2026-10-07",
      hora: "10:00",
      inicio: INICIO,
      ahora: AHORA,
    })
    expect(resultado).toBe("sin-consentimiento")
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("la baja queda en la lista durable, con el número en E.164, una sola vez", async () => {
    await post(avisoDeTexto("BAJA"))
    await post(avisoDeTexto("STOP"))
    expect(base.volcado().bajaDeWhatsapp).toEqual([expect.objectContaining({ telefono: TELEFONO })])
  })

  it("un número sin ninguna ficha también queda en la lista (y se le confirma una vez)", async () => {
    await post(avisoDeTexto("BAJA", "56955554444"))
    expect(base.volcado().bajaDeWhatsapp).toEqual([expect.objectContaining({ telefono: "+56955554444" })])
    expect(textosEnviados().map((e) => e.to)).toEqual(["56955554444"])
    await post(avisoDeTexto("baja", "56955554444"))
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })

  it("si la base falla al dar de baja: 200 (Meta no reintenta en bucle) y no se le dice que quedó", async () => {
    base.prisma.bajaDeWhatsapp.upsert.mockRejectedValueOnce(new Error("base caída"))
    expect((await post(avisoDeTexto("BAJA"))).status).toBe(200)
    expect(mockFetch).not.toHaveBeenCalled()
  })
})

describe('alta por WhatsApp: responder "ALTA" después de la baja', () => {
  const avisoDeTexto = (texto: string, de = DE) => ({
    object: "whatsapp_business_account",
    entry: [{ id: "1", changes: [{ field: "messages", value: { messages: [{ from: de, id: "wamid.A", type: "text", text: { body: texto } }] } }] }],
  })
  const textosEnviados = () => mockFetch.mock.calls.map(([, init]) => JSON.parse(init.body))
  const enLaLista = () => base.volcado().bajaDeWhatsapp.map((fila) => fila.telefono)

  it("saca el número de la lista y responde una vez; no devuelve el consentimiento (se marca al reservar)", async () => {
    await post(avisoDeTexto("BAJA"))
    expect(enLaLista()).toEqual([TELEFONO])
    mockFetch.mockClear()

    expect((await post(avisoDeTexto("ALTA"))).status).toBe(200)
    expect(enLaLista()).toEqual([])
    expect(textosEnviados()).toEqual([expect.objectContaining({ type: "text", to: DE, text: expect.objectContaining({ body: "Listo, vuelves a recibir los recordatorios por WhatsApp." }) })])
    expect(base.buscar("customer", { id: "c-lucia" })[0].whatsappConsentAt).toBeNull()

    // Repetirlo (o que Meta reenvíe) no responde de nuevo.
    await post(avisoDeTexto("start"))
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })

  it.each(["alta", "ALTA 🙏", "Dar de alta", "quiero darme de alta", "START", "Start!"])("«%s» es un pedido de alta", async (texto) => {
    await post(avisoDeTexto("BAJA"))
    await post(avisoDeTexto(texto))
    expect(enLaLista()).toEqual([])
  })

  it("sin una baja previa no hace nada ni responde", async () => {
    await post(avisoDeTexto("ALTA"))
    expect(enLaLista()).toEqual([])
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("sólo saca el número que escribe", async () => {
    await post(avisoDeTexto("BAJA"))
    await post(avisoDeTexto("BAJA", "56911112222"))
    await post(avisoDeTexto("ALTA", "56911112222"))
    expect(enLaLista()).toEqual([TELEFONO])
  })

  it("con firma inválida: 401 y el número sigue en la lista", async () => {
    await post(avisoDeTexto("BAJA"))
    expect((await post(avisoDeTexto("ALTA"), { firma: `sha256=${"0".repeat(64)}` })).status).toBe(401)
    expect(enLaLista()).toEqual([TELEFONO])
  })

  it("un mensaje que pide las dos cosas es baja (lo seguro)", async () => {
    await post(avisoDeTexto("alta o baja"))
    expect(enLaLista()).toEqual([TELEFONO])
  })

  it("después del alta el número ya no cuenta como dado de baja (el envío completo se prueba en lib/whatsapp-envios.test.ts)", async () => {
    const { numeroDadoDeBaja } = await import("@/lib/whatsapp-baja")
    await post(avisoDeTexto("BAJA"))
    expect(await numeroDadoDeBaja(TELEFONO)).toBe(true)
    await post(avisoDeTexto("ALTA"))
    expect(await numeroDadoDeBaja(TELEFONO)).toBe(false)
  })
})
