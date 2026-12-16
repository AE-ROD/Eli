import { diasHasta, finDeLaSuscripcion, type AccesoDelNegocio, type SuscripcionParaAcceso } from "@/lib/acceso"

/**
 * Qué franja se ve arriba del panel según el acceso del negocio. Puro: la
 * arma el layout con `leerAcceso` (sólo con el cobro encendido) y la pinta
 * `components/panel/franja-de-acceso.tsx`.
 *
 * - Pago fallido, dentro de la gracia: "No pudimos cobrar tu tarjeta. Tienes N
 *   días para resolverlo". Se mira la SUSCRIPCIÓN, no el motivo que dura más:
 *   un negocio antiguo en la gracia inicial con el pago fallido también lo ve.
 * - Sin acceso (modo sólo lectura): qué venció ("Tu prueba terminó", "Tu plan
 *   gratis terminó", "Tu plan terminó" o "No pudimos cobrar tu tarjeta") y
 *   "Activa tu plan para seguir agendando; tus datos están a salvo".
 * - Cualquier otro caso (con el cobro apagado, en prueba, con código, pagando):
 *   ninguna.
 */
export type QueVencio = "prueba" | "codigo" | "plan" | "pago-fallido"

export type FranjaDeAcceso = { tipo: "pago-fallido"; dias: number } | { tipo: "sin-acceso"; vencio: QueVencio } | null

type AccesoParaLaFranja = Pick<AccesoDelNegocio, "tiene" | "motivo" | "diasRestantes" | "vencio"> & {
  suscripcion?: SuscripcionParaAcceso | null
}

/** Lo que venció al último, en el idioma de la pantalla. */
export function queVencio(vencio: AccesoDelNegocio["vencio"]): QueVencio {
  if (vencio === "codigo") return "codigo"
  if (vencio === "suscripcion") return "plan"
  if (vencio === "gracia-de-pago") return "pago-fallido"
  return "prueba"
}

/** La primera frase del modo sólo lectura según qué venció. */
export function tituloSinAcceso(vencio: QueVencio): string {
  switch (vencio) {
    case "codigo":
      return "Tu plan gratis terminó"
    case "plan":
      return "Tu plan terminó"
    case "pago-fallido":
      return "No pudimos cobrar tu tarjeta"
    case "prueba":
      return "Tu prueba terminó"
  }
}

export function franjaDeAcceso(acceso: AccesoParaLaFranja | null, ahora: Date = new Date()): FranjaDeAcceso {
  if (!acceso) return null
  if (!acceso.tiene) return acceso.motivo === "sin-acceso" ? { tipo: "sin-acceso", vencio: queVencio(acceso.vencio) } : null

  const suscripcion = acceso.suscripcion ?? null
  if (suscripcion?.estado === "pago-fallido") {
    const fin = finDeLaSuscripcion(suscripcion)
    if (fin && fin.getTime() > ahora.getTime()) return { tipo: "pago-fallido", dias: diasHasta(fin, ahora) }
    return null
  }
  if (acceso.motivo === "gracia-de-pago") return { tipo: "pago-fallido", dias: acceso.diasRestantes ?? 0 }
  return null
}
