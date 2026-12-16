import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { firmaDeMercadoPago, firmaDeMercadoPagoValida, textoDeLaFirma, TOLERANCIA_DEL_TS_MS } from "@/lib/pasarela/firma"
import { contratadoDe, descripcionDelCobro, ivaDe, montoConIva } from "@/lib/pasarela/monto"
import { TIEMPO_DE_ESPERA_MS, cancelarSuscripcion, crearSuscripcion, leerSuscripcion, pasarelaActiva } from "@/lib/pasarela/mercadopago"

describe("monto con IVA", () => {
  it("coincide con los ejemplos del plan de cobro y redondea al peso", () => {
    expect(montoConIva("independiente", 1)).toBe(11888)
    expect(montoConIva("equipo", 5)).toBe(41638)
    expect(montoConIva("equipo", 6)).toBe(47576) // 39.980 + 7.596
    expect(montoConIva("equipo", 7)).toBe(53514)
    expect(ivaDe(9990)).toBe(1898)
  })

  it("la descripción lleva plan y personas, y se lee de vuelta sólo si el monto cuadra", () => {
    expect(descripcionDelCobro("equipo", 5)).toBe("Eli · Plan Equipo (5 personas)")
    expect(descripcionDelCobro("independiente", 1)).toBe("Eli · Plan Independiente (1 persona)")
    expect(contratadoDe("Eli · Plan Equipo (7 personas)", 53514)).toEqual({ plan: "equipo", personas: 7 })
    expect(contratadoDe("Eli · Plan Equipo (7 personas)", 41638)).toBeNull()
    expect(contratadoDe("Eli · Plan Independiente (3 personas)", 11888)).toBeNull()
    expect(contratadoDe("Otra cosa", 11888)).toBeNull()
    expect(contratadoDe(null, null)).toBeNull()
  })
})

describe("firma de Mercado Pago", () => {
  const ahora = 1_800_000_000_000
  const firmar = (ts = String(ahora), id: string | null = "ABC123", req: string | null = "req-1") =>
    `ts=${ts},v1=${firmaDeMercadoPago(id, req, ts, "clave")}`

  it("arma el texto como lo documenta Mercado Pago, con el id en minúsculas y sin las partes que faltan", () => {
    expect(textoDeLaFirma("ABC123", "req-1", "99")).toBe("id:abc123;request-id:req-1;ts:99;")
    expect(textoDeLaFirma(null, "req-1", "99")).toBe("request-id:req-1;ts:99;")
    expect(textoDeLaFirma("x", null, "99")).toBe("id:x;ts:99;")
  })

  it("acepta la firma buena y rechaza lo demás", () => {
    const base = { idDelPedido: "req-1", idDelDato: "ABC123", secreto: "clave", ahora }
    expect(firmaDeMercadoPagoValida({ ...base, cabeceraDeFirma: firmar() })).toBe(true)
    expect(firmaDeMercadoPagoValida({ ...base, cabeceraDeFirma: null })).toBe(false)
    expect(firmaDeMercadoPagoValida({ ...base, cabeceraDeFirma: "basura" })).toBe(false)
    expect(firmaDeMercadoPagoValida({ ...base, cabeceraDeFirma: firmar(), secreto: "otra" })).toBe(false)
    expect(firmaDeMercadoPagoValida({ ...base, cabeceraDeFirma: firmar(), secreto: "" })).toBe(false)
    expect(firmaDeMercadoPagoValida({ ...base, cabeceraDeFirma: firmar(), idDelDato: "otro" })).toBe(false)
    expect(firmaDeMercadoPagoValida({ ...base, cabeceraDeFirma: firmar(), idDelPedido: "req-2" })).toBe(false)
  })

  it("descarta un aviso fuera de la tolerancia del ts, y entiende un ts en segundos", () => {
    const viejo = String(ahora - TOLERANCIA_DEL_TS_MS - 1)
    const base = { idDelPedido: "req-1", idDelDato: "ABC123", secreto: "clave", ahora }
    expect(firmaDeMercadoPagoValida({ ...base, cabeceraDeFirma: firmar(viejo) })).toBe(false)
    const enSegundos = String(Math.floor(ahora / 1000))
    expect(firmaDeMercadoPagoValida({ ...base, cabeceraDeFirma: firmar(enSegundos) })).toBe(true)
  })
})

describe("cliente de Mercado Pago", () => {
  beforeEach(() => {
    vi.stubEnv("MERCADOPAGO_ACCESS_TOKEN", "TEST-secreto")
    vi.stubEnv("MERCADOPAGO_WEBHOOK_SECRET", "clave")
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  const datos = { businessId: "n1", emailDeLaDueña: "d@x.cl", plan: "equipo" as const, personas: 5, montoConIva: 41638 }

  it("sin variables está apagada y no llama a la red", async () => {
    vi.stubEnv("MERCADOPAGO_ACCESS_TOKEN", "")
    const fetchSimulado = vi.fn()
    vi.stubGlobal("fetch", fetchSimulado)
    expect(pasarelaActiva()).toBe(false)
    expect(await crearSuscripcion(datos)).toEqual({ ok: false, motivo: "no-disponible" })
    expect(await leerSuscripcion("pre-1")).toEqual({ ok: false, motivo: "no-disponible" })
    expect(await cancelarSuscripcion("pre-1")).toEqual({ ok: false, motivo: "no-disponible" })
    expect(fetchSimulado).not.toHaveBeenCalled()
  })

  it("se rinde a los 10 segundos sin lanzar, y no deja ni el token ni el correo en el log", async () => {
    vi.useFakeTimers()
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init: RequestInit) => new Promise((_resolver, rechazar) => init.signal?.addEventListener("abort", () => rechazar(new DOMException("abortado", "AbortError"))))),
    )
    const pendiente = crearSuscripcion(datos)
    await vi.advanceTimersByTimeAsync(TIEMPO_DE_ESPERA_MS)
    expect(await pendiente).toEqual({ ok: false, motivo: "error" })
    const registrado = JSON.stringify(error.mock.calls)
    expect(registrado).not.toContain("TEST-secreto")
    expect(registrado).not.toContain("d@x.cl")
    error.mockRestore()
  })

  it("rechaza una URL de pago que no es https y ids con caracteres raros", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ id: "pre-1", init_point: "http://malo.example/pagar" }), { status: 201 })))
    expect(await crearSuscripcion(datos)).toEqual({ ok: false, motivo: "error" })

    const fetchSimulado = vi.fn()
    vi.stubGlobal("fetch", fetchSimulado)
    expect(await leerSuscripcion("../../users/me")).toEqual({ ok: false, motivo: "no-encontrada" })
    expect(fetchSimulado).not.toHaveBeenCalled()
  })

  it("distingue 404 y rechazos del resto de las fallas", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })))
    expect(await leerSuscripcion("pre-1")).toEqual({ ok: false, motivo: "no-encontrada" })
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 400 })))
    expect(await cancelarSuscripcion("pre-1")).toEqual({ ok: false, motivo: "rechazada" })
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })))
    expect(await cancelarSuscripcion("pre-1")).toEqual({ ok: false, motivo: "error" })
  })
})
