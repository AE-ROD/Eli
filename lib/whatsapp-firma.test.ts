import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { firmaDeMeta, firmaDeMetaValida, leerPayloadDeBoton, payloadDeBoton, respuestaDelApreton } from "./whatsapp-firma"

const SECRETO = "app-secret-de-prueba"

beforeEach(() => {
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "1098")
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "token")
  vi.stubEnv("WHATSAPP_APP_SECRET", SECRETO)
  vi.stubEnv("WHATSAPP_VERIFY_TOKEN", "verify")
})
afterEach(() => vi.unstubAllEnvs())

describe("firma del webhook", () => {
  const cuerpo = JSON.stringify({ entry: [] })

  it("la firma del cuerpo crudo con el app secret es válida", () => {
    expect(firmaDeMetaValida(cuerpo, firmaDeMeta(cuerpo, SECRETO), SECRETO)).toBe(true)
    expect(firmaDeMetaValida(new TextEncoder().encode(cuerpo), firmaDeMeta(cuerpo, SECRETO), SECRETO)).toBe(true)
  })

  it.each([
    ["ausente", null],
    ["vacía", ""],
    ["sin el prefijo", "abc"],
    ["de otro largo", "sha256=abcd"],
    ["con otro secreto", firmaDeMeta(JSON.stringify({ entry: [] }), "otro-secreto")],
  ])("%s: inválida", (_caso, cabecera) => {
    expect(firmaDeMetaValida(cuerpo, cabecera, SECRETO)).toBe(false)
  })

  it("un cuerpo alterado, aunque sea un espacio, invalida la firma", () => {
    const firma = firmaDeMeta(cuerpo, SECRETO)
    expect(firmaDeMetaValida(`${cuerpo} `, firma, SECRETO)).toBe(false)
  })

  it("sin app secret nunca valida", () => {
    expect(firmaDeMetaValida(cuerpo, firmaDeMeta(cuerpo, ""), "")).toBe(false)
  })
})

describe("apretón de manos", () => {
  const params = (datos: Record<string, string>) => new URLSearchParams(datos)

  it("subscribe con el token correcto devuelve el challenge", () => {
    expect(respuestaDelApreton(params({ "hub.mode": "subscribe", "hub.verify_token": "verify", "hub.challenge": "1158201444" }), "verify")).toBe("1158201444")
  })

  it.each([
    ["token equivocado", { "hub.mode": "subscribe", "hub.verify_token": "otro", "hub.challenge": "1" }],
    ["sin token", { "hub.mode": "subscribe", "hub.challenge": "1" }],
    ["otro modo", { "hub.mode": "unsubscribe", "hub.verify_token": "verify", "hub.challenge": "1" }],
    ["sin challenge", { "hub.mode": "subscribe", "hub.verify_token": "verify" }],
  ])("%s: nada", (_caso, datos) => {
    expect(respuestaDelApreton(params(datos), "verify")).toBeNull()
  })

  it("con un verify token vacío configurado, nunca", () => {
    expect(respuestaDelApreton(params({ "hub.mode": "subscribe", "hub.verify_token": "", "hub.challenge": "1" }), "")).toBeNull()
  })
})

describe("payload de los botones", () => {
  /** La hora de inicio de la cita cuando se manda el mensaje. */
  const INICIO = new Date("2026-10-07T13:00:00.000Z")
  const MS = INICIO.getTime()

  it("va y vuelve: la acción, el id de la cita y su hora de inicio", () => {
    const confirmo = payloadDeBoton("confirmo", "cita-123", INICIO)!
    const noVoy = payloadDeBoton("no-voy", "cita-123", INICIO)!
    expect(confirmo.length).toBeLessThanOrEqual(128)
    expect(confirmo).toMatch(new RegExp(`^eli:c:cita-123:${MS}:[A-Za-z0-9_-]{22}$`))
    expect(leerPayloadDeBoton(confirmo)).toEqual({ accion: "confirmo", citaId: "cita-123", inicioMs: MS })
    expect(leerPayloadDeBoton(noVoy)).toEqual({ accion: "no-voy", citaId: "cita-123", inicioMs: MS })
  })

  it("con el id más largo que se firma (64) sigue cabiendo en los 128 de Meta", () => {
    const largo = payloadDeBoton("confirmo", "x".repeat(64), new Date("2286-01-01T00:00:00.000Z"))!
    expect(largo.length).toBeLessThanOrEqual(128)
    expect(leerPayloadDeBoton(largo)).toMatchObject({ citaId: "x".repeat(64) })
  })

  it("el id solo, sin la hora, o con otra firma, no vale", () => {
    expect(leerPayloadDeBoton("cita-123")).toBeNull()
    expect(leerPayloadDeBoton(`eli:c:cita-123:${MS}:`)).toBeNull()
    expect(leerPayloadDeBoton(`eli:c:cita-123:${MS}:aaaaaaaaaaaaaaaaaaaaaa`)).toBeNull()
    // El formato de antes (sin la hora) ya no se acepta.
    const viejo = payloadDeBoton("confirmo", "cita-123", INICIO)!.replace(`:${MS}:`, ":")
    expect(leerPayloadDeBoton(viejo)).toBeNull()
  })

  it("cambiar el id, la acción o la hora de un payload firmado lo invalida", () => {
    const confirmo = payloadDeBoton("confirmo", "cita-123", INICIO)!
    expect(leerPayloadDeBoton(confirmo.replace("cita-123", "cita-124"))).toBeNull()
    expect(leerPayloadDeBoton(confirmo.replace(":c:", ":n:"))).toBeNull()
    expect(leerPayloadDeBoton(confirmo.replace(`:${MS}:`, `:${MS + 3_600_000}:`))).toBeNull()
    expect(leerPayloadDeBoton(confirmo.replace(`:${MS}:`, ":-1:"))).toBeNull()
  })

  it("la misma cita en otra hora lleva otra firma", () => {
    const antes = payloadDeBoton("confirmo", "cita-123", INICIO)!
    const despues = payloadDeBoton("confirmo", "cita-123", new Date(MS + 3_600_000))!
    expect(antes.split(":")[4]).not.toBe(despues.split(":")[4])
  })

  it("firmado con otro secreto no vale", () => {
    const confirmo = payloadDeBoton("confirmo", "cita-123", INICIO)!
    vi.stubEnv("WHATSAPP_APP_SECRET", "otro")
    expect(leerPayloadDeBoton(confirmo)).toBeNull()
  })

  it.each([null, undefined, 5, {}, "", "eli:c:a:b:c", "eli:c:a:1:b:c", "eli:c:a:1e3:bbbbbbbbbbbbbbbbbbbbbb", "x".repeat(300)])("basura (%s): null", (basura) => {
    expect(leerPayloadDeBoton(basura)).toBeNull()
  })

  it("con WhatsApp apagado, ni se firma ni se lee", () => {
    const confirmo = payloadDeBoton("confirmo", "cita-123", INICIO)!
    vi.stubEnv("WHATSAPP_VERIFY_TOKEN", "")
    expect(payloadDeBoton("confirmo", "cita-123", INICIO)).toBeNull()
    expect(leerPayloadDeBoton(confirmo)).toBeNull()
  })

  it("un id con caracteres raros, o una hora inválida, no se firma", () => {
    expect(payloadDeBoton("confirmo", "a:b", INICIO)).toBeNull()
    expect(payloadDeBoton("confirmo", "", INICIO)).toBeNull()
    expect(payloadDeBoton("confirmo", "cita-123", new Date("no es fecha"))).toBeNull()
    expect(payloadDeBoton("confirmo", "cita-123", new Date(-1))).toBeNull()
  })
})
