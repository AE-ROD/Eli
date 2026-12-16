/**
 * Las variables `{{n}}` de una plantilla de WhatsApp que escribe alguien de
 * afuera: el nombre de quien reserva, el del negocio y el del servicio (que en
 * una cita del panel puede ser texto libre). Van dentro de un mensaje que sale
 * desde el número de Eli, así que antes de mandarlas a Meta se recortan y se
 * les quita lo que serviría para engañar a quien lo recibe o llevarla a otro
 * lado: saltos de línea, caracteres de control o invisibles, enlaces (también
 * un dominio suelto, que WhatsApp convierte en enlace), correos y teléfonos.
 *
 * Puro, sin servidor: lo usa `lib/whatsapp-envios.ts` y lo prueba su test.
 */

/** Largos máximos (en caracteres) de cada variable que viene de afuera. */
export const LARGO_DEL_NOMBRE = 40
export const LARGO_DEL_NEGOCIO = 60
export const LARGO_DEL_SERVICIO = 60

/**
 * Lo que va si una variable queda vacía después de limpiarla (Meta rechaza una
 * plantilla con una variable vacía). Leídos en las plantillas: "Hola 👋, te
 * escribimos de tu local para recordarte tu hora de atención...".
 */
export const SI_FALTA_EL_NOMBRE = "👋"
export const SI_FALTA_EL_NEGOCIO = "tu local"
export const SI_FALTA_EL_SERVICIO = "atención"

/**
 * Caracteres de control (saltos de línea, tabulaciones, NUL...) y de formato
 * invisibles (los que dan vuelta el texto, los de ancho cero): pasan a un
 * espacio, para que no se peguen dos palabras.
 */
const CONTROL_O_INVISIBLE = /[\p{Cc}\p{Cf}\u2028\u2029]/gu

/**
 * Marcas que no se ven y que un navegador ignora al leer un dominio
 * ("pagos-eli\u034F.cl" se abre como "pagos-eli.cl"): el grafema que une
 * (U+034F), los selectores de variación (los de los emojis incluidos: "❤️"
 * queda "❤") y los rellenos coreanos que se ven como un espacio. Se borran sin
 * dejar espacio, para que lo que quede a la vista sea lo que se revisa.
 */
const INVISIBLE_SIN_ESPACIO = /[\u034F\u180B-\u180F\uFE00-\uFE0F\u{E0100}-\u{E01EF}\u115F\u1160\u3164\uFFA0]/gu

/**
 * Algo que parece un teléfono: 7 o más dígitos (de cualquier escritura, también
 * los "anchos" como "９"), con `+`, espacios, guiones, puntos o paréntesis entre
 * ellos ("+56 9 1234 5678", "(9) 1234-5678").
 */
const TELEFONO = /[+＋(（]*\p{Nd}(?:[\s().+\-（）＋－]*\p{Nd}){6,}[)）]?/gu

/** Un monto en pesos con puntos de miles justo después de "$" ("$1.200.000"): no es un teléfono. */
const ES_MONTO = /^\d{1,3}(?:\.\d{3})+$/u
const quitarTelefonos = (texto: string): string =>
  texto.replace(TELEFONO, (encontrado: string, desde: number) =>
    texto.slice(Math.max(0, desde - 2), desde).trimEnd().endsWith("$") && ES_MONTO.test(encontrado) ? encontrado : " ",
  )

/**
 * Una palabra (lo que hay entre espacios) que es o lleva un enlace, y se quita
 * entera, con lo que traiga pegado (ruta, `?`, `#`, `:puerto`, un punto final,
 * un guion o un guion bajo):
 * - con esquema: `http://...`, `https://...`, `algo://...`;
 * - `www.algo...`;
 * - un correo: `algo@algo`;
 * - un dominio: etiquetas separadas por puntos cuya última empieza con 2 o más
 *   letras ASCII (`pagos-eli.cl`, `bit.ly/x`, `BANCO.CL`, `malo.cl:8080/x`,
 *   `pagos-eli.cl-`, `malo.xn--p1ai`). Un punto de abreviatura no lo es:
 *   "Dra. Pérez", "M.J.", "2.0", "Co.";
 * - una dirección IP (`45.12.3.9/pago`), que puede tener menos de 7 dígitos.
 */
const ES_ENLACE = [
  /[a-z][a-z0-9+.-]*:\/\//iu,
  /(?:^|[^\p{L}\p{N}])www\./iu,
  /[^\s@]@[^\s@]/u,
  /[\p{L}\p{N}_-]\.(?:[\p{L}\p{N}_-]+\.)*[a-z]{2,}(?![\p{L}\p{N}])/iu,
  /\d{1,3}(?:\.\d{1,3}){3}/u,
]

/**
 * Las marcas de formato de WhatsApp (`_cursiva_`, `*negrita*`, `~tachado~`,
 * `` `monoespaciado` ``): WhatsApp las esconde y deja a la vista lo de adentro
 * ("_bit.ly_" se lee "bit.ly"), así que no cuentan al buscar un enlace.
 */
const MARCAS_DE_FORMATO = /[_*~`]/gu

/** Puntos que no son "." pero que un navegador lee como tal en un dominio ("malo。cl", "malo．cl"). */
const OTROS_PUNTOS = /[\u3002\uFF0E\uFF61]/gu

/**
 * La palabra como la lee quien recibe el mensaje (o un navegador): sin marcas
 * de formato y con las letras, los números y los puntos "anchos" o de otra
 * forma pasados a los de siempre ("ｂｉｔ．ｌｙ" → "bit.ly"). Sólo para decidir
 * si es un enlace.
 */
function comoSeLee(palabra: string): string {
  return palabra.normalize("NFKC").replace(INVISIBLE_SIN_ESPACIO, "").replace(OTROS_PUNTOS, ".").replace(MARCAS_DE_FORMATO, "")
}

const esEnlace = (palabra: string): boolean => {
  const leida = comoSeLee(palabra)
  return ES_ENLACE.some((enlace) => enlace.test(palabra) || enlace.test(leida))
}

/**
 * Lo de afuera sin control, teléfonos ni enlaces, con un solo espacio entre
 * palabras. Las marcas de formato de WhatsApp se quitan primero: un texto que
 * Eli manda no necesita negritas de nadie, y así un teléfono partido con ellas
 * ("+569 *1234* 5678", que WhatsApp mostraría entero) se reconoce y se quita.
 */
function limpiar(texto: string): string {
  const sinMarcas = texto.replace(INVISIBLE_SIN_ESPACIO, "").replace(MARCAS_DE_FORMATO, "")
  const sinTelefonos = quitarTelefonos(sinMarcas.replace(CONTROL_O_INVISIBLE, " "))
  return sinTelefonos
    .split(/\s+/u)
    .filter((palabra) => palabra !== "" && !esEnlace(palabra))
    .join(" ")
}

/**
 * El texto listo para ir como variable: sin enlaces, dominios, correos ni
 * teléfonos, sin saltos de línea ni caracteres de control o invisibles, con
 * un solo espacio entre palabras y de a lo más `largo` caracteres (contados
 * como caracteres, no como unidades de UTF-16: un emoji no queda partido). Si
 * queda vacío devuelve `siQuedaVacia` (por defecto, vacío: `lib/whatsapp.ts`
 * pondría un guion).
 */
export function variableSegura(texto: unknown, largo: number, siQuedaVacia = ""): string {
  let limpio = limpiar(typeof texto === "string" ? texto : "")
  const caracteres = Array.from(limpio)
  // Se limpia de nuevo después de recortar: el corte no puede dejar a la vista un dominio que antes no lo era.
  if (caracteres.length > largo) limpio = limpiar(caracteres.slice(0, Math.max(0, largo)).join(""))
  return limpio || siQuedaVacia
}

/** El nombre del negocio, limpio y recortado; si no queda nada, "tu local". */
export function negocioSeguro(nombre: unknown): string {
  return variableSegura(nombre, LARGO_DEL_NEGOCIO, SI_FALTA_EL_NEGOCIO)
}

/** El servicio (o el título libre de la cita), limpio y recortado; si no queda nada, "atención". */
export function servicioSeguro(servicio: unknown): string {
  return variableSegura(servicio, LARGO_DEL_SERVICIO, SI_FALTA_EL_SERVICIO)
}

/** El primer nombre de quien reserva, limpio y recortado: "Lucía" de "Lucía Pérez"; si no queda nada, "👋". */
export function primerNombreSeguro(nombre: unknown): string {
  const primero = variableSegura(nombre, 500).split(" ")[0] ?? ""
  return variableSegura(primero, LARGO_DEL_NOMBRE, SI_FALTA_EL_NOMBRE)
}
