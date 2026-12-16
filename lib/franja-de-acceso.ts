import type { AccesoDelNegocio } from "@/lib/acceso"

/**
 * Qué franja se ve arriba del panel según el acceso del negocio. Puro: la
 * arma el layout con `leerAcceso` (sólo con el cobro encendido) y la pinta
 * `components/panel/franja-de-acceso.tsx`.
 *
 * - Pago fallido, dentro de la gracia: "No pudimos cobrar tu tarjeta. Tienes N
 *   días para actualizarla".
 * - Sin acceso (modo sólo lectura): "Tu prueba terminó. Activa tu plan para
 *   seguir agendando; tus datos están a salvo".
 * - Cualquier otro caso (con el cobro apagado, en prueba, con código, pagando):
 *   ninguna.
 */
export type FranjaDeAcceso = { tipo: "pago-fallido"; dias: number } | { tipo: "sin-acceso" } | null

export function franjaDeAcceso(acceso: Pick<AccesoDelNegocio, "tiene" | "motivo" | "diasRestantes"> | null): FranjaDeAcceso {
  if (!acceso) return null
  if (!acceso.tiene) return acceso.motivo === "sin-acceso" ? { tipo: "sin-acceso" } : null
  if (acceso.motivo === "gracia-de-pago") return { tipo: "pago-fallido", dias: acceso.diasRestantes ?? 0 }
  return null
}
