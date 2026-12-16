import { randomInt } from "node:crypto"
import type { Prisma } from "@prisma/client"

/**
 * Los códigos promocionales que genera el administrador de la plataforma
 * (`/plataforma/codigos`): cómo se arma uno, en qué estado está y los textos
 * para mandárselo a quien lo recibe. Lo que hace un código al canjearse (dar
 * los meses del plan Equipo) vive en `lib/codigos-promocionales.ts`; acá sólo
 * se crean, se listan y se dan de baja.
 */

import { ESTADOS_DE_CODIGO, MESES_DE_UN_CODIGO, type EstadoDeCodigo, type MesesDeUnCodigo } from "@/lib/plataforma-textos"
import { fechaYMinutosEn, rangoDelDiaEn, sumarDias } from "@/lib/zona-horaria"

export { MESES_DE_UN_CODIGO, type MesesDeUnCodigo }

export const LARGO_MINIMO_DE_ETIQUETA = 2
export const LARGO_MAXIMO_DE_ETIQUETA = 60
/** Cuántos caracteres de la etiqueta entran en el código. */
export const LARGO_DE_ETIQUETA_EN_EL_CODIGO = 24
/** Cuántas veces se intenta con otro azar si el código nuevo choca con uno que ya existe. */
export const INTENTOS_DE_CODIGO = 5

/** Sin 0/O ni 1/I/L: se dicta o se copia a mano sin confundir letras con números. */
export const ALFABETO_DEL_AZAR = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
/**
 * 8 caracteres de 31: unos 40 bits. Con 4 (unos 20 bits, un millón de
 * combinaciones) y la etiqueta y los meses adivinables, el tope de canjes por
 * IP no alcanzaba contra quien prueba desde muchas. Con el más largo de la
 * etiqueta el código sigue cabiendo en los 60 que exige la base.
 */
export const LARGO_DEL_AZAR = 8

/** La zona en que se lee "vale hasta el 23" (la del administrador y la del mensaje). */
const ZONA_DE_LOS_CODIGOS = "America/Santiago"

/**
 * Hasta cuándo se puede canjear un código creado `ahora`: hasta el FINAL del
 * día (hora de Chile) que cae `dias` días después. El mensaje dice "Vale hasta
 * el 23 de diciembre": tiene que valer todo el 23, no sólo hasta la hora en
 * que se creó. Es el último milisegundo del día, para que la fecha que se
 * muestra siga siendo el 23.
 */
export function venceElCanje(ahora: Date, dias: number): Date {
  const dia = sumarDias(fechaYMinutosEn(ahora, ZONA_DE_LOS_CODIGOS).fecha, dias)
  return new Date(rangoDelDiaEn(dia, ZONA_DE_LOS_CODIGOS).hasta.getTime() - 1)
}

/** Lo que va en el código si la etiqueta no deja ninguna letra ni número (`"¡¡¡"`). */
const ETIQUETA_DE_RESPALDO = "CLIENTE"

/**
 * La etiqueta tal como va en el código: mayúsculas, sin tildes, sólo letras y
 * números (espacios y símbolos fuera), hasta `LARGO_DE_ETIQUETA_EN_EL_CODIGO`.
 */
export function etiquetaParaElCodigo(etiqueta: string): string {
  const limpia = etiqueta
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, LARGO_DE_ETIQUETA_EN_EL_CODIGO)
  return limpia === "" ? ETIQUETA_DE_RESPALDO : limpia
}

/** `ELI-<ETIQUETA>-<N>M-<8 al azar>`. El azar sale de `crypto.randomInt`, nunca de `Math.random`. */
export function generarCodigo(etiqueta: string, meses: MesesDeUnCodigo): string {
  let azar = ""
  for (let i = 0; i < LARGO_DEL_AZAR; i++) azar += ALFABETO_DEL_AZAR[randomInt(0, ALFABETO_DEL_AZAR.length)]
  return `ELI-${etiquetaParaElCodigo(etiqueta)}-${meses}M-${azar}`
}

export function esDuracionValida(meses: unknown): meses is MesesDeUnCodigo {
  return typeof meses === "number" && (MESES_DE_UN_CODIGO as readonly number[]).includes(meses)
}

// ─── Estado ─────────────────────────────────────────────────────────────────

export { ESTADOS_DE_CODIGO, type EstadoDeCodigo }

export function esEstadoDeCodigo(valor: unknown): valor is EstadoDeCodigo {
  return typeof valor === "string" && (ESTADOS_DE_CODIGO as readonly string[]).includes(valor)
}

export interface DatosParaElEstadoDelCodigo {
  venceCanjeEn: Date
  canjeadoEn: Date | null
  anuladoEn: Date | null
}

/** El estado de un código. La base garantiza que canjeado y anulado no van juntos; si llegaran, manda canjeado. */
export function estadoDeCodigo(codigo: DatosParaElEstadoDelCodigo, ahora: Date): EstadoDeCodigo {
  if (codigo.canjeadoEn) return "canjeado"
  if (codigo.anuladoEn) return "anulado"
  return codigo.venceCanjeEn > ahora ? "disponible" : "vencido"
}

/** El mismo estado, como `where` de Prisma: para filtrar en la base. */
export function dondeDeEstadoDeCodigo(estado: EstadoDeCodigo, ahora: Date): Prisma.CodigoPromocionalWhereInput {
  switch (estado) {
    case "disponible":
      return { canjeadoEn: null, anuladoEn: null, venceCanjeEn: { gt: ahora } }
    case "vencido":
      return { canjeadoEn: null, anuladoEn: null, venceCanjeEn: { lte: ahora } }
    case "canjeado":
      return { canjeadoEn: { not: null } }
    case "anulado":
      return { canjeadoEn: null, anuladoEn: { not: null } }
  }
}

// ─── Lo que se devuelve ─────────────────────────────────────────────────────

/**
 * Lo que se devuelve de un código: lo que la pantalla muestra, campo por campo.
 * El código completo sí va: es del administrador, que lo creó y lo manda.
 */
export const CAMPOS_DEL_CODIGO = {
  id: true,
  codigo: true,
  etiqueta: true,
  meses: true,
  venceCanjeEn: true,
  createdAt: true,
  canjeadoEn: true,
  anuladoEn: true,
  anuladoPorEmail: true,
  canjeadoPor: { select: { name: true } },
} satisfies Prisma.CodigoPromocionalSelect

export type CodigoLeido = Prisma.CodigoPromocionalGetPayload<{ select: typeof CAMPOS_DEL_CODIGO }>

export function codigoParaLaPantalla(codigo: CodigoLeido, ahora: Date) {
  return {
    id: codigo.id,
    codigo: codigo.codigo,
    etiqueta: codigo.etiqueta,
    meses: codigo.meses,
    venceCanjeEn: codigo.venceCanjeEn,
    creadoEl: codigo.createdAt,
    estado: estadoDeCodigo(codigo, ahora),
    // Canjeado: por qué negocio y cuándo (el negocio puede haberse borrado después: queda sin nombre).
    canjeadoEn: codigo.canjeadoEn,
    canjeadoPor: codigo.canjeadoPor?.name ?? null,
    // Anulado: por quién y cuándo.
    anuladoEn: codigo.anuladoEn,
    anuladoPor: codigo.anuladoPorEmail,
  }
}
