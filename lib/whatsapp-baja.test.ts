import { describe, it, expect } from "vitest"
import { esPedidoDeBaja, normalizarPedido, TEXTO_DE_LA_BAJA } from "./whatsapp-baja"

/** Qué texto escrito cuenta como pedido de baja. El flujo completo (firma, base, respuesta) está en el test del webhook. */
describe("pedido de baja por WhatsApp", () => {
  it("normaliza: mayúsculas, sin tildes, sin espacios de más ni puntuación en los bordes", () => {
    expect(normalizarPedido("  no   más ")).toBe("NO MAS")
    expect(normalizarPedido("Cancelar suscripción")).toBe("CANCELAR SUSCRIPCION")
    expect(normalizarPedido("¡Baja!")).toBe("BAJA")
    expect(normalizarPedido("baja.")).toBe("BAJA")
  })

  it.each(["BAJA", "baja", "Baja", " baja ", "Baja.", "STOP", "stop", "Stop!", "NO MAS", "NO MÁS", "No más", "no mas", "CANCELAR SUSCRIPCION", "Cancelar suscripción", "SALIR", "salir", "¡Salir!"])(
    "«%s» es un pedido de baja",
    (texto) => {
      expect(esPedidoDeBaja(texto)).toBe(true)
    }
  )

  it.each(["", "Hola", "baja el precio", "quiero darme de baja", "BAJA BAJA", "BAJAR", "no", "más", "Confirmo", "No puedo ir", "cancelar", "suscripción", "S T O P"])(
    "«%s» no lo es",
    (texto) => {
      expect(esPedidoDeBaja(texto)).toBe(false)
    }
  )

  it("lo que no es texto, o un texto enorme, no lo es", () => {
    for (const raro of [null, undefined, 5, {}, ["BAJA"]]) expect(esPedidoDeBaja(raro)).toBe(false)
    expect(esPedidoDeBaja(`BAJA${" ".repeat(200)}`)).toBe(false)
  })

  it("la respuesta acordada", () => {
    expect(TEXTO_DE_LA_BAJA).toBe("Listo, no te enviaremos más mensajes por WhatsApp desde Eli.")
  })
})
