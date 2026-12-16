import { describe, it, expect } from "vitest"
import { impedimentoParaWhatsapp } from "./whatsapp-elegibilidad"

const AHORA = new Date("2026-10-06T13:00:00.000Z")
const ANTES = new Date("2026-10-01T00:00:00.000Z")
const DESPUES = new Date("2026-11-01T00:00:00.000Z")

const negocio = (extra: Record<string, unknown> = {}) => ({
  pruebaTerminaEl: DESPUES,
  user: { emailVerificadoEn: ANTES },
  suscripcion: null,
  ...extra,
})

describe("¿puede el negocio mandar WhatsApp pagado por Eli?", () => {
  it("dueña verificada y dentro de la prueba: sí", () => {
    expect(impedimentoParaWhatsapp(negocio(), AHORA)).toBeNull()
  })

  it("dueña sin el correo confirmado: no, aunque tenga acceso", () => {
    expect(impedimentoParaWhatsapp(negocio({ user: { emailVerificadoEn: null } }), AHORA)).toBe("correo-sin-verificar")
    expect(impedimentoParaWhatsapp(negocio({ user: null }), AHORA)).toBe("correo-sin-verificar")
    expect(impedimentoParaWhatsapp(negocio({ user: { emailVerificadoEn: new Date("nada") } }), AHORA)).toBe("correo-sin-verificar")
  })

  it("sin negocio: no (falla cerrado)", () => {
    expect(impedimentoParaWhatsapp(null, AHORA)).toBe("correo-sin-verificar")
    expect(impedimentoParaWhatsapp(undefined, AHORA)).toBe("correo-sin-verificar")
  })

  it("prueba vencida (o que vence justo ahora) y sin suscripción: no", () => {
    expect(impedimentoParaWhatsapp(negocio({ pruebaTerminaEl: ANTES }), AHORA)).toBe("sin-acceso")
    expect(impedimentoParaWhatsapp(negocio({ pruebaTerminaEl: AHORA }), AHORA)).toBe("sin-acceso")
    expect(impedimentoParaWhatsapp(negocio({ pruebaTerminaEl: null }), AHORA)).toBe("sin-acceso")
  })

  it("prueba vencida con suscripción activa y pagada hasta después de ahora: sí", () => {
    expect(impedimentoParaWhatsapp(negocio({ pruebaTerminaEl: ANTES, suscripcion: { estado: "activa", periodoHasta: DESPUES } }), AHORA)).toBeNull()
  })

  it.each([
    ["activa vencida", { estado: "activa", periodoHasta: ANTES }],
    ["activa que vence justo ahora", { estado: "activa", periodoHasta: AHORA }],
    ["activa sin período", { estado: "activa", periodoHasta: null }],
    ["pago fallido", { estado: "pago-fallido", periodoHasta: DESPUES }],
    ["cancelada", { estado: "cancelada", periodoHasta: DESPUES }],
    ["con un estado desconocido", { estado: "ACTIVA", periodoHasta: DESPUES }],
  ])("prueba vencida y suscripción %s: no", (_caso, suscripcion) => {
    expect(impedimentoParaWhatsapp(negocio({ pruebaTerminaEl: ANTES, suscripcion }), AHORA)).toBe("sin-acceso")
  })
})
