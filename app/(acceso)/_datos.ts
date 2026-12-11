/**
 * Lo que las páginas de acceso le piden al servidor: crear la cuenta, completar
 * el perfil del negocio, recuperar y restablecer la contraseña, y ver y aceptar
 * una invitación al equipo. Un solo archivo para todo el grupo: son pantallas
 * chicas, de una o dos llamadas cada una. Iniciar sesión no pasa por acá: eso
 * lo hace `signIn` de next-auth.
 *
 * Cada función devuelve un `Resultado` (`lib/peticiones.ts`) en vez de lanzar:
 * la pantalla está obligada a decidir qué mostrar cuando algo falla.
 */

import { pedir, pedirConCodigo, pedirConCuerpo, conJson, type Resultado, type ResultadoConCodigo } from "@/lib/peticiones"
import type { PlanId } from "@/lib/planes"
import type { RubroId } from "@/lib/rubros"

export interface DatosDeRegistro {
  nombre: string
  email: string
  contrasena: string
  nombreNegocio: string
  tipoNegocio: RubroId
  /** El plan elegido (`lib/planes.ts`). El servidor lo valida: sólo acepta uno de los dos. */
  plan: PlanId
  /**
   * El código del enlace de invitación (`?invita=`), tal como vino. El
   * servidor lo valida y, si no corresponde a un negocio, lo ignora.
   */
  invita?: string
}

/**
 * Como un `Resultado`, pero el error dice además de qué campo es, si el
 * servidor lo sabe (`campo`): la pantalla vuelve al paso donde está ese campo.
 */
export type ResultadoDeCrearCuenta =
  | { ok: true; datos: void }
  | { ok: false; error: string; campo: keyof DatosDeRegistro | null }

const CAMPOS_DEL_REGISTRO: readonly string[] = ["nombre", "email", "contrasena", "nombreNegocio", "tipoNegocio", "plan"]

/** Crea la cuenta y su negocio. No inicia sesión: eso lo hace la pantalla después. */
export async function crearCuenta(datos: DatosDeRegistro): Promise<ResultadoDeCrearCuenta> {
  const resultado = await pedirConCuerpo("/api/auth/registro", "Error al crear la cuenta", conJson("POST", datos))
  if (resultado.ok) return { ok: true, datos: undefined }
  const campo = (resultado.cuerpo as { campo?: unknown } | null)?.campo
  return {
    ok: false,
    error: resultado.error,
    campo: typeof campo === "string" && CAMPOS_DEL_REGISTRO.includes(campo) ? (campo as keyof DatosDeRegistro) : null,
  }
}

export interface DatosDelNegocio {
  nombreNegocio: string
  tipoNegocio: RubroId
  /** El plan elegido (`lib/planes.ts`). El servidor lo valida: sólo acepta uno de los dos. */
  plan: PlanId
  /**
   * Cuántas personas trabajan en el negocio, contando a quien se registra. Sólo
   * en el plan Equipo: en Independiente no se manda (es una, y el servidor
   * decide con `personasAlCrearElNegocio`).
   */
  teamSize?: number
}

/**
 * Guarda el código de invitación en una cookie del servidor antes de ir a
 * Google, para que completar-perfil lo encuentre a la vuelta. Responde igual
 * exista o no el código; si falla, se sigue a Google sin él.
 */
export async function recordarInvitacion(codigo: string): Promise<Resultado> {
  return pedir("/api/referidos/invitacion", "No se pudo guardar la invitación", conJson("POST", { codigo }))
}

/**
 * Crea el negocio propio: el último paso de quien entró con Google, o el de
 * quien ya trabaja en otros negocios y quiere el suyo. Devuelve su id, para
 * entrar a él como dueña.
 */
export async function completarPerfil(datos: DatosDelNegocio): Promise<Resultado<{ id: string }>> {
  return pedir<{ id: string }>("/api/auth/completar-perfil", "Error al guardar el negocio", conJson("POST", datos))
}

/**
 * Responde lo mismo exista o no una cuenta con ese correo: así no se puede
 * usar para averiguar quién está registrado.
 */
export async function pedirEnlaceDeRecuperacion(email: string): Promise<Resultado> {
  return pedir(
    "/api/auth/recuperar-contrasena",
    "No se pudo procesar la solicitud",
    conJson("POST", { email })
  )
}

export async function restablecerContrasena(token: string, contrasena: string): Promise<Resultado> {
  return pedir(
    "/api/auth/restablecer-contrasena",
    "No se pudo restablecer la contraseña",
    conJson("POST", { token, contrasena })
  )
}

/** Lo que se muestra de una invitación antes de aceptarla. */
export interface Invitacion {
  /** El correo invitado ya tiene cuenta en Eli: se entra con ella en vez de crear una contraseña. */
  cuentaExistente?: boolean
  nombre: string
  email: string
  rol: string
  negocio: string
  /** El rubro del negocio que invita, para nombrar el rol ("Odontólogo" en una clínica dental). */
  rubro?: string | null
}

/**
 * Falla si la invitación no existe, ya se aceptó o venció (404 o 410), y
 * también si no hubo respuesta (`codigo: null`) o el servidor falló (5xx) o
 * pidió esperar (429): con el código, la pantalla distingue "este enlace no
 * sirve" de "no se pudo cargar, reintenta".
 */
export async function leerInvitacion(token: string): Promise<ResultadoConCodigo<Invitacion>> {
  return pedirConCodigo<Invitacion>(`/api/equipo/invitacion/${encodeURIComponent(token)}`, "Invitación no válida")
}

/** Si el fallo al leer una invitación dice que el enlace no sirve (y no que algo falló en el camino). */
export function invitacionNoValida(codigo: number | null): boolean {
  return codigo === 404 || codigo === 410
}

/**
 * Como un `Resultado`, pero el error dice además si hace falta iniciar sesión:
 * pasa cuando el correo invitado ya tiene cuenta y quien acepta no entró con
 * ella. La pantalla usa ese dato para ofrecer ir a iniciar sesión.
 */
export type ResultadoDeAceptar =
  | { ok: true; datos: { cuentaNueva: boolean; contexto: string | null } }
  | { ok: false; error: string; requiereSesion: boolean }

/** Lo que puede traer el cuerpo de la respuesta, ok o no: sin validar, se lee con cuidado. */
interface RespuestaDeAceptar {
  requiereSesion?: unknown
  cuentaNueva?: unknown
  contexto?: unknown
}

/**
 * Crea la cuenta con la contraseña elegida y la suma al negocio. Si el correo
 * ya tenía cuenta, sólo suma la membresía (`cuentaNueva: false`).
 *
 * Usa `pedirConCuerpo` y no `pedir` porque necesita `requiereSesion`, que
 * viene en el cuerpo del error. Las reglas son las de todos los pedidos: un
 * 200 con una página HTML (un portal cautivo, un proxy) es un fallo, no una
 * cuenta creada que no existe.
 */
export async function aceptarInvitacion(token: string, contrasena?: string): Promise<ResultadoDeAceptar> {
  const resultado = await pedirConCuerpo<RespuestaDeAceptar | undefined>(
    `/api/equipo/invitacion/${encodeURIComponent(token)}/aceptar`,
    "No se pudo aceptar la invitación",
    // Con una cuenta que ya existe no se manda contraseña: sólo se suma el negocio.
    conJson("POST", contrasena === undefined ? {} : { contrasena })
  )

  if (!resultado.ok) {
    const cuerpo = resultado.cuerpo as RespuestaDeAceptar | null
    return { ok: false, error: resultado.error, requiereSesion: cuerpo?.requiereSesion === true }
  }

  // Un 204 no trae cuerpo: sin decir lo contrario, la cuenta es nueva.
  const contexto = resultado.datos?.contexto
  return {
    ok: true,
    datos: { cuentaNueva: resultado.datos?.cuentaNueva !== false, contexto: typeof contexto === "string" ? contexto : null },
  }
}

/**
 * Apaga los correos del ciclo de prueba del dueño del token. El servidor
 * responde lo mismo sea cual sea el token: un ok no confirma que existía.
 */
export async function darDeBajaLosCorreos(token: string): Promise<Resultado> {
  return pedir("/api/correos/baja", "No se pudo completar, intenta de nuevo", conJson("POST", { token }))
}

/**
 * Da de baja a un cliente de los correos promocionales de su negocio ("te
 * toca" y pedir reseña). El servidor responde lo mismo sea cual sea el token.
 */
export async function darDeBajaAlCliente(token: string): Promise<Resultado> {
  return pedir("/api/correos/baja-de-cliente", "No se pudo completar, intenta de nuevo", conJson("POST", { token }))
}
