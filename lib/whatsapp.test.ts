import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { configuracionDeWhatsapp, enviarPlantilla, enviarTexto, telefonoParaWhatsapp, whatsappActivo, TIEMPO_DE_ESPERA_MS } from "./whatsapp"

const TOKEN = "EAAG-token-secreto-de-prueba"
const TELEFONO = "+56912345678"

function prender(extra: Record<string, string> = {}) {
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "109876543210")
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", TOKEN)
  vi.stubEnv("WHATSAPP_APP_SECRET", "app-secret")
  vi.stubEnv("WHATSAPP_VERIFY_TOKEN", "verify-token")
  for (const [nombre, valor] of Object.entries(extra)) vi.stubEnv(nombre, valor)
}

const VARIABLES = ["María", "Salón Uno", "Corte", "miércoles 7 de octubre", "10:00"]
const BOTONES = [
  { tipo: "respuesta-rapida", indice: 0, payload: "eli:c:cita-1:firma" },
  { tipo: "respuesta-rapida", indice: 1, payload: "eli:n:cita-1:firma" },
] as const
const PEDIDO = { para: TELEFONO, plantilla: "recordatorio_de_hora", variables: VARIABLES, botones: BOTONES } as const

const respuesta = (status: number, cuerpo: unknown = {}) => new Response(JSON.stringify(cuerpo), { status })
const OK = () => respuesta(200, { messages: [{ id: "wamid.ABC" }] })

let mockFetch: ReturnType<typeof vi.fn>
let errores: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  vi.unstubAllEnvs()
  for (const nombre of ["WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_ACCESS_TOKEN", "WHATSAPP_APP_SECRET", "WHATSAPP_VERIFY_TOKEN", "WHATSAPP_GRAPH_VERSION"]) {
    vi.stubEnv(nombre, "")
  }
  mockFetch = vi.fn(async () => OK())
  vi.stubGlobal("fetch", mockFetch)
  errores = vi.spyOn(console, "error").mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  errores.mockRestore()
})

/** Todo lo que se escribió en los logs, como un solo texto. */
const logs = () => JSON.stringify(errores.mock.calls)

describe("whatsappActivo", () => {
  it("sin variables: apagado", () => {
    expect(whatsappActivo()).toBe(false)
    expect(configuracionDeWhatsapp()).toBeNull()
  })

  it.each(["WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_ACCESS_TOKEN", "WHATSAPP_APP_SECRET", "WHATSAPP_VERIFY_TOKEN"])("sin %s: apagado", (faltante) => {
    prender({ [faltante]: "" })
    expect(whatsappActivo()).toBe(false)
  })

  it("con las cuatro: prendido, con la versión por defecto", () => {
    prender()
    expect(whatsappActivo()).toBe(true)
    expect(configuracionDeWhatsapp()?.version).toBe("v21.0")
  })

  it("una versión rara se ignora (va dentro de la URL)", () => {
    prender({ WHATSAPP_GRAPH_VERSION: "v99.0/../x" })
    expect(configuracionDeWhatsapp()?.version).toBe("v21.0")
    prender({ WHATSAPP_GRAPH_VERSION: "v22.0" })
    expect(configuracionDeWhatsapp()?.version).toBe("v22.0")
  })

  it("un id de número que no es de dígitos apaga todo (va dentro de la URL)", () => {
    prender({ WHATSAPP_PHONE_NUMBER_ID: "123/../456" })
    expect(whatsappActivo()).toBe(false)
  })
})

describe("telefonoParaWhatsapp", () => {
  it("un celular chileno, sin el +", () => {
    expect(telefonoParaWhatsapp("+56912345678")).toBe("56912345678")
    expect(telefonoParaWhatsapp("9 1234 5678")).toBe("56912345678")
  })

  it.each([null, undefined, "", "hola", "+14155550100", "+56223456789", "+56 32 123 4567"])("%s: no se manda (extranjero, fijo o ilegible)", (telefono) => {
    expect(telefonoParaWhatsapp(telefono)).toBeNull()
  })
})

describe("enviarPlantilla", () => {
  it("sin las variables de entorno no sale nada y no se llama a fetch", async () => {
    expect(await enviarPlantilla(PEDIDO)).toEqual({ ok: false, error: "apagado", reintentable: false })
    expect(await enviarTexto({ para: TELEFONO, texto: "hola" })).toEqual({ ok: false, error: "apagado", reintentable: false })
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("éxito: POST a la Graph API con Bearer y la plantilla con sus parámetros y botones", async () => {
    prender()
    expect(await enviarPlantilla(PEDIDO)).toEqual({ ok: true, id: "wamid.ABC" })

    expect(mockFetch).toHaveBeenCalledTimes(1)
    const [url, init] = mockFetch.mock.calls[0]
    expect(url).toBe("https://graph.facebook.com/v21.0/109876543210/messages")
    expect(init.method).toBe("POST")
    expect(init.headers.Authorization).toBe(`Bearer ${TOKEN}`)
    expect(init.signal).toBeInstanceOf(AbortSignal)
    expect(JSON.parse(init.body)).toEqual({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: "56912345678",
      type: "template",
      template: {
        name: "recordatorio_de_hora",
        language: { code: "es" },
        components: [
          { type: "body", parameters: VARIABLES.map((text) => ({ type: "text", text })) },
          { type: "button", sub_type: "quick_reply", index: "0", parameters: [{ type: "payload", payload: "eli:c:cita-1:firma" }] },
          { type: "button", sub_type: "quick_reply", index: "1", parameters: [{ type: "payload", payload: "eli:n:cita-1:firma" }] },
        ],
      },
    })
  })

  it("usa la versión configurada", async () => {
    prender({ WHATSAPP_GRAPH_VERSION: "v22.0" })
    await enviarPlantilla(PEDIDO)
    expect(mockFetch.mock.calls[0][0]).toBe("https://graph.facebook.com/v22.0/109876543210/messages")
  })

  it("el botón con enlace manda la parte final como parámetro de texto", async () => {
    prender()
    await enviarPlantilla({
      para: TELEFONO,
      plantilla: "confirmacion_de_reserva",
      variables: VARIABLES,
      botones: [{ tipo: "enlace", indice: 0, sufijo: "reservar/salon-uno/cita/tok" }],
    })
    const { template } = JSON.parse(mockFetch.mock.calls[0][1].body)
    expect(template.components[1]).toEqual({ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: "reservar/salon-uno/cita/tok" }] })
  })

  it("las variables se limpian: sin saltos de línea y nunca vacías", async () => {
    prender()
    await enviarPlantilla({ ...PEDIDO, variables: ["Ma\nría", "Salón\t\tUno", "   ", "a    b", "x"] })
    const { template } = JSON.parse(mockFetch.mock.calls[0][1].body)
    expect(template.components[0].parameters.map((p: { text: string }) => p.text)).toEqual(["Ma ría", "Salón Uno", "-", "a b", "x"])
  })

  it.each([
    ["teléfono fijo", { ...PEDIDO, para: "+56223456789" }, "telefono-invalido"],
    ["teléfono ilegible", { ...PEDIDO, para: "hola" }, "telefono-invalido"],
    ["una variable de menos", { ...PEDIDO, variables: VARIABLES.slice(1) }, "plantilla-invalida"],
    ["un botón que la plantilla no tiene", { ...PEDIDO, botones: [{ tipo: "respuesta-rapida", indice: 5, payload: "x" }] }, "plantilla-invalida"],
    ["un botón de otro tipo", { ...PEDIDO, botones: [{ tipo: "enlace", indice: 0, sufijo: "x" }] }, "plantilla-invalida"],
    ["un payload demasiado largo", { ...PEDIDO, botones: [{ tipo: "respuesta-rapida", indice: 0, payload: "x".repeat(129) }] }, "plantilla-invalida"],
  ])("%s: no se llama a Meta", async (_caso, pedido, error) => {
    prender()
    expect(await enviarPlantilla(pedido as never)).toEqual({ ok: false, error, reintentable: false })
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("4xx: rechazado, no reintentable; y no se loguea el cuerpo de Meta ni el teléfono ni el token", async () => {
    prender()
    mockFetch.mockResolvedValue(respuesta(400, { error: { message: `Número ${TELEFONO} inválido`, code: 131026 } }))
    expect(await enviarPlantilla(PEDIDO)).toEqual({ ok: false, error: "rechazado", reintentable: false })
    expect(logs()).not.toContain("5691234")
    expect(logs()).not.toContain(TOKEN)
    expect(logs()).toContain("400")
  })

  it("429: reintentable", async () => {
    prender()
    mockFetch.mockResolvedValue(respuesta(429))
    expect(await enviarPlantilla(PEDIDO)).toEqual({ ok: false, error: "limite-de-meta", reintentable: true })
  })

  it("5xx: reintentable", async () => {
    prender()
    mockFetch.mockResolvedValue(respuesta(503))
    expect(await enviarPlantilla(PEDIDO)).toEqual({ ok: false, error: "servidor-de-meta", reintentable: true })
  })

  it("un 200 sin id legible no es un éxito, y no se repite a ciegas", async () => {
    prender()
    mockFetch.mockResolvedValue(new Response("no es json", { status: 200 }))
    expect(await enviarPlantilla(PEDIDO)).toEqual({ ok: false, error: "respuesta-ilegible", reintentable: false })
  })

  it("error de red: reintentable, nunca lanza y no filtra datos al log", async () => {
    prender()
    mockFetch.mockRejectedValue(new TypeError(`fetch failed for ${TELEFONO} with ${TOKEN}`))
    expect(await enviarPlantilla(PEDIDO)).toEqual({ ok: false, error: "sin-conexion", reintentable: true })
    expect(logs()).not.toContain("5691234")
    expect(logs()).not.toContain(TOKEN)
  })

  it("tiempo de espera de 10 s: aborta y devuelve reintentable", async () => {
    prender()
    vi.useFakeTimers()
    mockFetch.mockImplementation(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise((_resolver, rechazar) => {
          init.signal.addEventListener("abort", () => rechazar(new DOMException("abortado", "AbortError")))
        })
    )
    const pendiente = enviarPlantilla(PEDIDO)
    await vi.advanceTimersByTimeAsync(TIEMPO_DE_ESPERA_MS)
    expect(await pendiente).toEqual({ ok: false, error: "tiempo-agotado", reintentable: true })
  })
})

describe("enviarTexto", () => {
  it("manda un texto libre de servicio", async () => {
    prender()
    expect(await enviarTexto({ para: TELEFONO, texto: "Entendido" })).toEqual({ ok: true, id: "wamid.ABC" })
    expect(JSON.parse(mockFetch.mock.calls[0][1].body)).toMatchObject({ type: "text", to: "56912345678", text: { body: "Entendido" } })
  })

  it("sin texto o con un teléfono malo, no llama a Meta", async () => {
    prender()
    expect(await enviarTexto({ para: TELEFONO, texto: "   " })).toMatchObject({ ok: false, error: "texto-vacio" })
    expect(await enviarTexto({ para: "123", texto: "hola" })).toMatchObject({ ok: false, error: "telefono-invalido" })
    expect(mockFetch).not.toHaveBeenCalled()
  })
})
