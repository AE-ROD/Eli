import { NextRequest, NextResponse } from "next/server"
import { escribirCsv } from "@/lib/csv"
import { nombreDeArchivo, respuestaCsv } from "@/lib/exportar"
import { puedeVerResumenParaElContador } from "@/lib/permisos"
import { filasDeDevoluciones } from "@/lib/reporte-del-contador"
import { leerDevolucionesDelMes } from "@/lib/reporte-del-contador-servidor"
import { registrarError } from "@/lib/registro-de-errores"
import { vocabularioDe } from "@/lib/vocabulario"
import { prepararDescarga } from "../_comun"

/** `devoluciones-2026-10.csv`: los paquetes de sesiones devueltos en el mes. Dueña y encargado. */
export async function GET(request: NextRequest) {
  const descarga = await prepararDescarga(request, puedeVerResumenParaElContador)
  if (!descarga.ok) return descarga.respuesta
  const { actor, mes, zona } = descarga

  try {
    const devoluciones = await leerDevolucionesDelMes(actor, mes, zona)
    return respuestaCsv(
      escribirCsv(filasDeDevoluciones(devoluciones, zona, vocabularioDe(actor.rubro).palabras)),
      nombreDeArchivo("devoluciones", mes)
    )
  } catch (error) {
    registrarError("descargando las devoluciones del mes para el contador", error)
    return NextResponse.json({ error: "No se pudo descargar la planilla" }, { status: 500 })
  }
}
