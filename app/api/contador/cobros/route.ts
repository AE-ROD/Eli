import { NextRequest, NextResponse } from "next/server"
import { escribirCsv } from "@/lib/csv"
import { ATENCIONES_MAXIMAS_POR_EXPORTACION, nombreDeArchivo, respuestaCsv } from "@/lib/exportar"
import { puedeVerResumenParaElContador } from "@/lib/permisos"
import { avisoDeTruncado, filasDeCobros } from "@/lib/reporte-del-contador"
import { leerCobrosDelMes } from "@/lib/reporte-del-contador-servidor"
import { registrarError } from "@/lib/registro-de-errores"
import { vocabularioDe } from "@/lib/vocabulario"
import { prepararDescarga } from "../_comun"

/**
 * `cobros-2026-10.csv`: una fila por pago de lo cobrado en el mes, de la misma
 * fuente que lo cobrado de Reportes. Dueña y encargado. Si el mes se pasa del
 * tope de atenciones, trae las primeras y lo dice en la última fila y en la
 * cabecera `X-Eli-Truncado`: no se corta en silencio.
 */
export async function GET(request: NextRequest) {
  const descarga = await prepararDescarga(request, puedeVerResumenParaElContador)
  if (!descarga.ok) return descarga.respuesta
  const { actor, mes, zona } = descarga

  try {
    const { cobros, truncado } = await leerCobrosDelMes(actor, mes, zona)
    // El rubro sale de la sesión, nunca del navegador: la cabecera dice "Servicios" o "Prestaciones".
    const filas = filasDeCobros(cobros, zona, vocabularioDe(actor.rubro).palabras)
    if (truncado) filas.push([avisoDeTruncado(ATENCIONES_MAXIMAS_POR_EXPORTACION)])
    const respuesta = respuestaCsv(escribirCsv(filas), nombreDeArchivo("cobros", mes))
    if (truncado) respuesta.headers.set("X-Eli-Truncado", "1")
    return respuesta
  } catch (error) {
    registrarError("descargando los cobros del mes para el contador", error)
    return NextResponse.json({ error: "No se pudo descargar la planilla" }, { status: 500 })
  }
}
