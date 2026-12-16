import { describe, it, expect } from "vitest"
import { esPedidoDeAlta, esPedidoDeBaja, LARGO_MAXIMO_DEL_PEDIDO, normalizarPedido, TEXTO_DE_LA_BAJA, TEXTO_DEL_ALTA } from "./whatsapp-baja"

/** Qué texto escrito cuenta como pedido de baja o de alta. El flujo completo (firma, base, respuesta) está en el test del webhook. */
describe("pedido de baja por WhatsApp", () => {
  it("normaliza: mayúsculas, sin tildes, sin puntuación, emojis ni símbolos, con un solo espacio", () => {
    expect(normalizarPedido("  no   más ")).toBe("NO MAS")
    expect(normalizarPedido("Cancelar suscripción")).toBe("CANCELAR SUSCRIPCION")
    expect(normalizarPedido("¡Baja!")).toBe("BAJA")
    expect(normalizarPedido("baja.")).toBe("BAJA")
    expect(normalizarPedido("BAJA 🙏")).toBe("BAJA")
    expect(normalizarPedido("👉baja👈")).toBe("BAJA")
    expect(normalizarPedido("Baja, por favor!!! ✋🏽")).toBe("BAJA POR FAVOR")
    expect(normalizarPedido("***STOP***")).toBe("STOP")
  })

  it.each([
    "BAJA", "baja", "Baja", " baja ", "Baja.", "¡Baja!", "BAJA 🙏", "🙏 baja", "Baja por favor", "Dar de baja", "quiero darme de baja",
    "Me quiero dar de baja, gracias", "baja el precio", "BAJA BAJA", "no me den de baja",
    "STOP", "stop", "Stop!", "stop 🛑",
    "NO MAS", "NO MÁS", "No más", "no mas", "No más mensajes", "por favor no más",
    "desuscribir", "DESUSCRIBIRME", "Quiero desuscribirme",
    "CANCELAR SUSCRIPCION", "Cancelar suscripción", "SALIR", "salir", "¡Salir!",
  ])("«%s» es un pedido de baja", (texto) => {
    expect(esPedidoDeBaja(texto)).toBe(true)
  })

  it.each(["", "   ", "🙏", "Hola", "BAJAR", "bajas", "no", "más", "nomas", "Confirmo", "No puedo ir", "cancelar", "suscripción", "S T O P", "STOPPER", "salir mañana", "ALTA"])(
    "«%s» no lo es",
    (texto) => {
      expect(esPedidoDeBaja(texto)).toBe(false)
    }
  )

  it(`sólo mensajes cortos: hasta ${LARGO_MAXIMO_DEL_PEDIDO} caracteres (sin contar los espacios de los bordes)`, () => {
    expect(LARGO_MAXIMO_DEL_PEDIDO).toBe(40)
    const justo = `baja ${"x".repeat(LARGO_MAXIMO_DEL_PEDIDO - 5)}`
    expect(Array.from(justo)).toHaveLength(40)
    expect(esPedidoDeBaja(justo)).toBe(true)
    expect(esPedidoDeBaja(`${justo}x`)).toBe(false)
    expect(esPedidoDeBaja("Hola, ¿mañana baja el precio del corte de pelo?")).toBe(false)
    // Los espacios de los bordes no cuentan; un emoji cuenta como uno.
    expect(esPedidoDeBaja(`   BAJA${" ".repeat(200)}`)).toBe(true)
    expect(esPedidoDeBaja(`baja ${"🙏".repeat(35)}`)).toBe(true)
  })

  it("lo que no es texto, o un texto enorme, no lo es", () => {
    for (const raro of [null, undefined, 5, {}, ["BAJA"]]) expect(esPedidoDeBaja(raro)).toBe(false)
    expect(esPedidoDeBaja(`BAJA${" ".repeat(5000)}`)).toBe(false)
  })

  it("la respuesta acordada", () => {
    expect(TEXTO_DE_LA_BAJA).toBe("Listo, no te enviaremos más mensajes por WhatsApp desde Eli.")
  })
})

describe("pedido de alta por WhatsApp", () => {
  it.each(["ALTA", "alta", "Alta.", "ALTA 🙏", "Dar de alta", "quiero darme de alta", "START", "start", "Start!", "¡Alta por favor!"])("«%s» es un pedido de alta", (texto) => {
    expect(esPedidoDeAlta(texto)).toBe(true)
  })

  it.each(["", "Hola", "ALTAS", "altamente", "Confirmo", "STARTED", "BAJA", "alta o baja", "no más, ALTA no", "x".repeat(41) + " alta"])("«%s» no lo es", (texto) => {
    expect(esPedidoDeAlta(texto)).toBe(false)
  })

  it("si un mensaje pide la baja y el alta a la vez, gana la baja (lo seguro)", () => {
    expect(esPedidoDeBaja("alta o baja")).toBe(true)
    expect(esPedidoDeAlta("alta o baja")).toBe(false)
  })

  it("lo que no es texto no lo es", () => {
    for (const raro of [null, undefined, 5, {}, ["ALTA"]]) expect(esPedidoDeAlta(raro)).toBe(false)
  })

  it("la respuesta acordada", () => {
    expect(TEXTO_DEL_ALTA).toBe("Listo, vuelves a recibir los recordatorios por WhatsApp.")
  })
})
