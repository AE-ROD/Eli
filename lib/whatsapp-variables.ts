/**
 * Las variables `{{n}}` de una plantilla de WhatsApp que escribe alguien de
 * afuera: el nombre de quien reserva, el del negocio y el del servicio (que en
 * una cita del panel puede ser texto libre). Van dentro de un mensaje que sale
 * desde el número de Eli, así que antes de mandarlas a Meta se recortan y se
 * les quita lo que serviría para engañar a quien lo recibe: saltos de línea,
 * caracteres de control o invisibles y enlaces.
 *
 * Puro, sin servidor: lo usa `lib/whatsapp-envios.ts` y lo prueba su test.
 */

/** Largos máximos (en caracteres) de cada variable que viene de afuera. */
export const LARGO_DEL_NOMBRE = 40
export const LARGO_DEL_NEGOCIO = 60
export const LARGO_DEL_SERVICIO = 60

/**
 * Lo que se quita por ser un enlace:
 * - `http://...` y `https://...` (y cualquier `algo://...`);
 * - `www.algo...`;
 * - un dominio con punto seguido de `/` (`malo.cl/pagar`, `bit.ly/x`).
 * Cada uno, hasta el próximo espacio.
 */
const ENLACES = [
  /[a-z][a-z0-9+.-]*:\/\/\S*/giu,
  /\bwww\.\S*/giu,
  /[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+\/\S*/giu,
]

/**
 * Caracteres de control (saltos de línea, tabulaciones, NUL...) y de formato
 * invisibles (los que dan vuelta el texto, los de ancho cero): pasan a un
 * espacio, para que no se peguen dos palabras.
 */
const CONTROL_O_INVISIBLE = /[\p{Cc}\p{Cf}\u2028\u2029]/gu

/**
 * El texto listo para ir como variable: sin enlaces, sin saltos de línea ni
 * caracteres de control o invisibles, con un solo espacio entre palabras y de
 * a lo más `largo` caracteres (contados como caracteres, no como unidades de
 * UTF-16: un emoji no queda partido). Puede quedar vacío; `lib/whatsapp.ts`
 * pone un guion en una variable vacía, que Meta no acepta.
 */
export function variableSegura(texto: unknown, largo: number): string {
  let limpio = typeof texto === "string" ? texto : ""
  limpio = limpio.replace(CONTROL_O_INVISIBLE, " ")
  for (const enlace of ENLACES) limpio = limpio.replace(enlace, " ")
  limpio = limpio.replace(/\s+/gu, " ").trim()
  const caracteres = Array.from(limpio)
  if (caracteres.length > largo) limpio = caracteres.slice(0, Math.max(0, largo)).join("").trimEnd()
  return limpio
}

/** El primer nombre de quien reserva, limpio y recortado: "Lucía" de "Lucía Pérez". */
export function primerNombreSeguro(nombre: unknown): string {
  const primero = variableSegura(nombre, 500).split(" ")[0] ?? ""
  return variableSegura(primero, LARGO_DEL_NOMBRE)
}
