import { createHash, timingSafeEqual } from "node:crypto"
import { NextResponse } from "next/server"
import type { Session } from "next-auth"
import { prisma } from "@/lib/prisma"
import { normalizarEmail } from "@/lib/validaciones"

/**
 * La zona privada del dueño de la plataforma (`/plataforma`, `/api/plataforma`).
 *
 * Quién es administrador lo dice UNA variable de entorno,
 * `ADMIN_PLATAFORMA_EMAIL` (un correo). Vacía o ausente: nadie lo es, y toda la
 * zona responde 404.
 *
 * El correo solo no basta: cualquiera puede registrarse con ese correo antes
 * que el dueño. Por eso además la cuenta tiene que haber DEMOSTRADO que el
 * correo es suyo (`User.emailVerificadoEn`, por el enlace del correo o por
 * Google), y eso se lee de la BASE en cada pedido, nunca del JWT: el token no
 * trae si el correo está verificado y un token viejo no puede conceder nada.
 *
 * Todo lo demás es 404, nunca 401 ni 403: ninguna respuesta confirma que la
 * zona existe. La zona no depende de ningún negocio: la sesión puede estar en
 * cualquier contexto o sin negocio activo.
 */

/** Hasta cuándo se puede canjear un código nuevo: hasta el final del día (hora de Chile) 7 días después de crearlo (`venceElCanje`). */
export const DIAS_PARA_CANJEAR_UN_CODIGO = 7

/** Cuántas filas trae cada página de una lista de la zona. Tope duro: el cliente no lo cambia. */
export const POR_PAGINA = 25

/** La página más lejana que se atiende (25 x 1000 = 25.000 filas): un `skip` sin techo es una consulta cara. */
export const PAGINA_MAXIMA = 1000

/** El largo máximo de lo que se busca. */
export const LARGO_MAXIMO_DE_BUSQUEDA = 80

/** El correo del administrador, normalizado, o `null` si la variable falta o está vacía. */
export function correoDelAdministrador(): string | null {
  const correo = normalizarEmail(process.env.ADMIN_PLATAFORMA_EMAIL ?? "")
  return correo === "" ? null : correo
}

/** Igualdad de textos en tiempo constante: compara los hashes, que siempre miden lo mismo. */
function igualesEnTiempoConstante(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest()
  const hb = createHash("sha256").update(b).digest()
  return timingSafeEqual(ha, hb)
}

export interface AdministradorDePlataforma {
  id: string
  /** El correo normalizado: el que queda como huella de quién creó o anuló un código. */
  email: string
}

/**
 * El administrador de la sesión, o `null` si no lo es. Exige las tres cosas:
 * 1. hay un administrador configurado,
 * 2. el correo de la sesión es el suyo (normalizado, en tiempo constante),
 * 3. la cuenta existe en la base, con ESE mismo correo, y lo tiene verificado.
 * Ante cualquier duda (sesión incompleta, cuenta que no está, error de la
 * base) es `null`: falla cerrado.
 */
export async function administradorDeSesion(sesion: Session | null): Promise<AdministradorDePlataforma | null> {
  const configurado = correoDelAdministrador()
  if (!configurado) return null

  const id = sesion?.user?.id
  const correoDeSesion = sesion?.user?.email
  if (typeof id !== "string" || id === "" || typeof correoDeSesion !== "string") return null
  if (!igualesEnTiempoConstante(normalizarEmail(correoDeSesion), configurado)) return null

  try {
    const cuenta = await prisma.user.findUnique({ where: { id }, select: { email: true, emailVerificadoEn: true } })
    if (!cuenta || cuenta.emailVerificadoEn === null) return null
    // La cuenta de la base también tiene que ser la del administrador: un
    // token que quedó con otro correo no concede nada.
    if (!igualesEnTiempoConstante(normalizarEmail(cuenta.email), configurado)) return null
    return { id, email: configurado }
  } catch {
    return null
  }
}

/** Si la sesión es la del administrador de la plataforma. */
export async function esAdminDePlataforma(sesion: Session | null): Promise<boolean> {
  return (await administradorDeSesion(sesion)) !== null
}

/** La respuesta de toda la zona para quien no es administrador: igual que una ruta que no existe. */
export function respuestaNoEncontrada(): NextResponse {
  return NextResponse.json({ error: "No encontrado" }, { status: 404 })
}

/** El número de página pedido (`?pagina=`): entero entre 1 y `PAGINA_MAXIMA`; cualquier otra cosa es la primera. */
export function paginaPedida(valor: string | null): number {
  const numero = Number(valor)
  if (!Number.isInteger(numero) || numero < 1) return 1
  return Math.min(numero, PAGINA_MAXIMA)
}

/** Lo que se busca (`?q=`), sin espacios sobrantes y con tope; `null` si no hay nada que buscar. */
export function busquedaPedida(valor: string | null): string | null {
  const texto = (valor ?? "").trim().slice(0, LARGO_MAXIMO_DE_BUSQUEDA)
  return texto === "" ? null : texto
}

/** El armado común de una lista paginada. */
export function paginar<T>(items: T[], total: number, pagina: number) {
  return { items, pagina, porPagina: POR_PAGINA, total, totalPaginas: Math.max(1, Math.ceil(total / POR_PAGINA)) }
}
