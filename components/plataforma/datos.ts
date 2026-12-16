import { conJson, pedir, type Resultado } from "@/lib/peticiones"

/**
 * Todo lo que la zona del administrador le pide al servidor. Cada función
 * devuelve un `Resultado` (`lib/peticiones.ts`): la pantalla decide qué
 * mostrar cuando algo falla.
 */

export interface Pagina<T> {
  items: T[]
  pagina: number
  porPagina: number
  total: number
  totalPaginas: number
}

export interface Suscriptor {
  nombre: string
  rubro: string
  plan: string
  altaEl: string
  estado: { tipo: string; hasta: string | null; meses: number | null }
  personas: number
  duena: { nombre: string; correo: string }
}

export interface ResumenDeSuscriptores {
  total: number
  prueba: number
  codigo: number
  pagando: number
  sinAcceso: number
}

export type RespuestaDeSuscriptores = Pagina<Suscriptor> & { resumen: ResumenDeSuscriptores }

export interface Codigo {
  id: string
  codigo: string
  etiqueta: string
  meses: number
  venceCanjeEn: string
  creadoEl: string
  estado: "disponible" | "vencido" | "canjeado" | "anulado"
  canjeadoEn: string | null
  canjeadoPor: string | null
  anuladoEn: string | null
  anuladoPor: string | null
}

export interface Filtros {
  q: string
  estado: string
  pagina: number
}

function consulta({ q, estado, pagina }: Filtros): string {
  const parametros = new URLSearchParams()
  if (q.trim()) parametros.set("q", q.trim())
  if (estado) parametros.set("estado", estado)
  if (pagina > 1) parametros.set("pagina", String(pagina))
  const texto = parametros.toString()
  return texto ? `?${texto}` : ""
}

export function leerSuscriptores(filtros: Filtros): Promise<Resultado<RespuestaDeSuscriptores>> {
  return pedir<RespuestaDeSuscriptores>(
    `/api/plataforma/suscriptores${consulta(filtros)}`,
    "No se pudo cargar la lista de suscriptores"
  )
}

export function leerCodigos(filtros: Filtros): Promise<Resultado<Pagina<Codigo>>> {
  return pedir<Pagina<Codigo>>(`/api/plataforma/codigos${consulta(filtros)}`, "No se pudo cargar la lista de códigos")
}

export async function crearCodigo(datos: { etiqueta: string; meses: number }): Promise<Resultado<Codigo>> {
  const resultado = await pedir<{ codigo: Codigo }>(
    "/api/plataforma/codigos",
    "No se pudo crear el código",
    conJson("POST", datos)
  )
  return resultado.ok ? { ok: true, datos: resultado.datos.codigo } : resultado
}

export function anularCodigo(id: string): Promise<Resultado> {
  return pedir(`/api/plataforma/codigos/${encodeURIComponent(id)}/anular`, "No se pudo dar de baja el código", {
    method: "POST",
  })
}
