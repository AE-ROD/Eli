import { afterEach, describe, expect, it, vi } from "vitest"
import { json, simularRespuesta } from "@/pruebas/respuestas"
import {
  canjearCodigo,
  darDeBaja,
  esperarAlMenos,
  esperarLaConfirmacion,
  esUrlDePagoSegura,
  iniciarPago,
  leerEstadoDeLaRespuesta,
  type Resultado,
  type SuscripcionVista,
} from "./_cliente"

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe("canjearCodigo", () => {
  it("manda el código tal cual y devuelve plan, meses y fecha", async () => {
    const fetchFalso = simularRespuesta(json({ plan: "equipo", meses: 12, hasta: "2027-12-16T15:00:00.000Z" }))

    const resultado = await canjearCodigo("eli-x-12m-abcd")

    expect(fetchFalso).toHaveBeenCalledWith("/api/cuenta/codigo", expect.objectContaining({ method: "POST", body: JSON.stringify({ codigo: "eli-x-12m-abcd" }) }))
    expect(resultado).toEqual({ ok: true, datos: { plan: "equipo", meses: 12, hasta: "2027-12-16T15:00:00.000Z" } })
  })

  it("el mensaje del servidor se muestra tal cual", async () => {
    simularRespuesta(json({ error: "Este código no es válido o ya se usó" }, 400))

    expect(await canjearCodigo("x")).toEqual({ ok: false, status: 400, error: "Este código no es válido o ya se usó" })
  })

  it("sin red: un mensaje claro, sin lanzar", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fallo")))

    const resultado = await canjearCodigo("x")

    expect(resultado).toMatchObject({ ok: false, error: expect.stringContaining("conectarnos") })
  })

  it("una respuesta buena pero rara no cuenta como canje", async () => {
    simularRespuesta(json({ plan: "equipo" }))

    expect(await canjearCodigo("x")).toMatchObject({ ok: false })
  })
})

describe("iniciarPago", () => {
  it("devuelve la dirección de pago", async () => {
    const fetchFalso = simularRespuesta(json({ urlDePago: "https://www.mercadopago.cl/pagar/abc" }))

    const resultado = await iniciarPago("equipo", 3)

    expect(fetchFalso).toHaveBeenCalledWith("/api/suscripcion/iniciar", expect.objectContaining({ body: JSON.stringify({ plan: "equipo", personas: 3 }) }))
    expect(resultado).toEqual({ ok: true, datos: { urlDePago: "https://www.mercadopago.cl/pagar/abc" } })
  })

  it("503: el pago todavía no está disponible", async () => {
    simularRespuesta(json({ error: "no configurado" }, 503))

    expect(await iniciarPago("equipo", 3)).toEqual({
      ok: false,
      status: 503,
      error: "El pago todavía no está disponible. Escríbenos y te ayudamos.",
    })
  })

  it.each(["http://pago.test/x", "javascript:alert(1)", "no es una url", 5, undefined])("la dirección %j no se abre", async (urlDePago) => {
    simularRespuesta(json({ urlDePago }))

    expect(await iniciarPago("independiente", 1)).toMatchObject({ ok: false })
    expect(esUrlDePagoSegura(urlDePago)).toBe(false)
  })
})

describe("darDeBaja", () => {
  it("llama a cancelar", async () => {
    const fetchFalso = simularRespuesta(json({ ok: true }))

    expect(await darDeBaja()).toEqual({ ok: true, datos: true })
    expect(fetchFalso).toHaveBeenCalledWith("/api/suscripcion/cancelar", expect.objectContaining({ method: "POST" }))
  })

  it("si falla, dice por qué", async () => {
    simularRespuesta(json({ error: "No hay una suscripción para dar de baja" }, 409))

    expect(await darDeBaja()).toMatchObject({ ok: false, error: "No hay una suscripción para dar de baja" })
  })

  it("503 (sin la pasarela): muestra el mensaje de la baja tal cual, no el de 'el pago no está disponible'", async () => {
    const mensaje = "No pudimos dar de baja tu plan en este momento. Escríbenos desde Ayuda y lo hacemos por ti."
    simularRespuesta(json({ error: mensaje }, 503))

    expect(await darDeBaja()).toEqual({ ok: false, status: 503, error: mensaje })
  })
})

describe("leerEstadoDeLaRespuesta", () => {
  it.each([
    [{ estado: "activa" }, "activa"],
    [{ suscripcion: { estado: "pago-fallido" } }, "pago-fallido"],
    [{ suscripcion: null }, null],
    [null, null],
    [{ estado: 5 }, null],
  ])("%j → %j", (cuerpo, esperado) => {
    expect(leerEstadoDeLaRespuesta(cuerpo).estado).toBe(esperado)
  })
})

describe("esperarLaConfirmacion", () => {
  const ok = (estado: string | null): Resultado<SuscripcionVista> => ({ ok: true, datos: { estado } })

  it("si ya está activa, responde enseguida sin esperar", async () => {
    const dormir = vi.fn()
    const leer = vi.fn().mockResolvedValue(ok("activa"))

    expect(await esperarLaConfirmacion({ leer, dormir })).toEqual({ confirmada: true, estado: "activa" })
    expect(dormir).not.toHaveBeenCalled()
  })

  it("reintenta cada 2 segundos hasta que el webhook la confirma", async () => {
    const dormir = vi.fn().mockResolvedValue(undefined)
    const leer = vi.fn().mockResolvedValueOnce(ok(null)).mockResolvedValueOnce(ok(null)).mockResolvedValueOnce(ok("activa"))

    expect(await esperarLaConfirmacion({ leer, dormir })).toEqual({ confirmada: true, estado: "activa" })
    expect(dormir).toHaveBeenCalledTimes(2)
    expect(dormir).toHaveBeenCalledWith(2000)
  })

  it("a los 20 segundos se rinde: 11 lecturas, 10 esperas de 2 s", async () => {
    const dormir = vi.fn().mockResolvedValue(undefined)
    const leer = vi.fn().mockResolvedValue(ok(null))

    expect(await esperarLaConfirmacion({ leer, dormir })).toEqual({ confirmada: false, estado: null })
    expect(leer).toHaveBeenCalledTimes(11)
    expect(dormir).toHaveBeenCalledTimes(10)
  })

  it("un error de red no corta el reintento", async () => {
    const dormir = vi.fn().mockResolvedValue(undefined)
    const leer = vi.fn().mockResolvedValueOnce({ ok: false, error: "x" }).mockResolvedValueOnce(ok("activa"))

    expect((await esperarLaConfirmacion({ leer, dormir })).confirmada).toBe(true)
  })
})

describe("esperarAlMenos", () => {
  it("aunque el servidor responda antes, espera el mínimo", async () => {
    vi.useFakeTimers()
    let listo = false
    const espera = esperarAlMenos(Promise.resolve("hecho"), 1200).then((valor) => {
      listo = true
      return valor
    })

    await vi.advanceTimersByTimeAsync(1100)
    expect(listo).toBe(false)
    await vi.advanceTimersByTimeAsync(100)
    expect(await espera).toBe("hecho")
  })

  it("si el servidor tarda más, no suma el mínimo encima", async () => {
    vi.useFakeTimers()
    const lenta = new Promise<string>((resolver) => setTimeout(() => resolver("tarde"), 3000))
    const espera = esperarAlMenos(lenta, 1200)

    await vi.advanceTimersByTimeAsync(3000)

    expect(await espera).toBe("tarde")
  })
})
