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
  it("va y vuelve: la acción y el id de la cita", () => {
    const confirmo = payloadDeBoton("confirmo", "cita-123")!
    const noVoy = payloadDeBoton("no-voy", "cita-123")!
    expect(confirmo.length).toBeLessThanOrEqual(128)
    expect(leerPayloadDeBoton(confirmo)).toEqual({ accion: "confirmo", citaId: "cita-123" })
    expect(leerPayloadDeBoton(noVoy)).toEqual({ accion: "no-voy", citaId: "cita-123" })
  })

  it("el id solo, o con otra firma, no vale", () => {
    expect(leerPayloadDeBoton("cita-123")).toBeNull()
    expect(leerPayloadDeBoton("eli:c:cita-123:")).toBeNull()
    expect(leerPayloadDeBoton("eli:c:cita-123:aaaaaaaaaaaaaaaaaaaaaa")).toBeNull()
  })

  it("cambiar el id, o la acción, de un payload firmado lo invalida", () => {
    const confirmo = payloadDeBoton("confirmo", "cita-123")!
    expect(leerPayloadDeBoton(confirmo.replace("cita-123", "cita-124"))).toBeNull()
    expect(leerPayloadDeBoton(confirmo.replace(":c:", ":n:"))).toBeNull()
  })

  it("firmado con otro secreto no vale", () => {
    const confirmo = payloadDeBoton("confirmo", "cita-123")!
    vi.stubEnv("WHATSAPP_APP_SECRET", "otro")
    expect(leerPayloadDeBoton(confirmo)).toBeNull()
  })

  it.each([null, undefined, 5, {}, "", "eli:c:a:b:c", "x".repeat(300)])("basura (%s): null", (basura) => {
    expect(leerPayloadDeBoton(basura)).toBeNull()
  })

  it("con WhatsApp apagado, ni se firma ni se lee", () => {
    const confirmo = payloadDeBoton("confirmo", "cita-123")!
    vi.stubEnv("WHATSAPP_VERIFY_TOKEN", "")
    expect(payloadDeBoton("confirmo", "cita-123")).toBeNull()
    expect(leerPayloadDeBoton(confirmo)).toBeNull()
  })

  it("un id con caracteres raros no se firma", () => {
    expect(payloadDeBoton("confirmo", "a:b")).toBeNull()
    expect(payloadDeBoton("confirmo", "")).toBeNull()
  })
})
