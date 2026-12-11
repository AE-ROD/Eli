import { aproximado, type ResumenDeSala, type TarjetaDeSala } from "@/lib/sala-de-espera"

/**
 * Las frases de la pantalla de la sala de espera. Cada color tiene también su
 * texto: la pantalla se lee de lejos y no todos distinguen los colores.
 */

/** La etiqueta de la tarjeta: "Reserva · 11:45", "Sin reserva · N° 12", "Atrasada · 11:20". */
export function etiquetaDeTarjeta(tarjeta: Pick<TarjetaDeSala, "tipo" | "hora" | "numero">): string {
  if (tarjeta.tipo === "atrasada") return tarjeta.hora ? `Atrasada · ${tarjeta.hora}` : "Atrasada"
  if (tarjeta.tipo === "reserva") return tarjeta.hora ? `Reserva · ${tarjeta.hora}` : "Reserva"
  return tarjeta.numero !== null ? `Sin reserva · N° ${tarjeta.numero}` : "Sin reserva"
}

/** "Quedan ~15 min", "Ya le toca", o "22 min tarde" en una reserva atrasada. */
export function fraseDeQuedan(tarjeta: Pick<TarjetaDeSala, "tipo" | "quedanMin" | "minutosTarde">): string {
  if (tarjeta.tipo === "atrasada") return `${tarjeta.minutosTarde ?? 0} min tarde`
  if (tarjeta.quedanMin === null) return ""
  return tarjeta.quedanMin <= 0 ? "Ya le toca" : `Quedan ${aproximado(tarjeta.quedanMin)}`
}

/** "lleva 4 min": hace cuánto llegó. Vacío si todavía no llegó. */
export function fraseDeLleva(tarjeta: Pick<TarjetaDeSala, "llego" | "llevaMin">): string {
  if (!tarjeta.llego || tarjeta.llevaMin === null) return ""
  return tarjeta.llevaMin <= 0 ? "recién llegó" : `lleva ${tarjeta.llevaMin} min`
}

/** "Con Carla · el más rápido": quién tomaría a alguien que nadie eligió. */
export function fraseDeConQuien(conQuien: string | null): string {
  return conQuien ? `Con ${conQuien} · el más rápido` : ""
}

/** Cuántos hay en la cola de una columna: "En cola · 3", o "Sin cola". */
export function tituloDeCola(cantidad: number): string {
  return cantidad === 0 ? "Sin cola" : `En cola · ${cantidad}`
}

/** Las cifras del encabezado, en el orden en que se leen. Las que valen cero (menos "esperando") no se muestran. */
export function chipsDelResumen(resumen: ResumenDeSala): { texto: string; cifra: string; resto: string; alerta: boolean }[] {
  const chips = [
    { cifra: String(resumen.esperando), resto: "esperando", alerta: false },
    { cifra: String(resumen.enAtencion), resto: "en atención", alerta: false },
  ]
  if (resumen.atrasadas > 0) {
    chips.push({ cifra: String(resumen.atrasadas), resto: resumen.atrasadas === 1 ? "atrasada" : "atrasadas", alerta: true })
  }
  if (resumen.esperaMinutos !== null && resumen.esperaMinutos > 0) {
    chips.push({ cifra: aproximado(resumen.esperaMinutos), resto: "espera estimada", alerta: false })
  }
  return chips.map((chip) => ({ ...chip, texto: `${chip.cifra} ${chip.resto}` }))
}

/** La hora de pared en la zona del negocio, "11:42". */
export function horaEnZona(instante: Date, zona: string): string {
  try {
    return new Intl.DateTimeFormat("es-CL", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zona }).format(instante)
  } catch {
    return new Intl.DateTimeFormat("es-CL", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(instante)
  }
}

/** La inicial del nombre de una columna, en mayúscula. */
export function inicialDe(nombre: string): string {
  return (nombre.trim().charAt(0) || "?").toLocaleUpperCase("es-CL")
}
