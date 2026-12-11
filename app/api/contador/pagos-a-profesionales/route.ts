import { NextRequest, NextResponse } from "next/server"
import { escribirCsv } from "@/lib/csv"
import { nombreDeArchivo, respuestaCsv } from "@/lib/exportar"
import { esClinicaDental, puedeVerPagosAlEquipoParaElContador } from "@/lib/permisos"
import { filasDePagos } from "@/lib/reporte-del-contador"
import { leerPagosDelMes } from "@/lib/reporte-del-contador-servidor"
import { registrarError } from "@/lib/registro-de-errores"
import { vocabularioDe } from "@/lib/vocabulario"
import { prepararDescarga } from "../_comun"

/**
 * `pagos-a-profesionales-2026-10.csv`: una fila por liquidación pagada en el
 * mes, con los montos congelados al cerrarla. Sólo la dueña: el encargado
 * recibe 401.
 */
export async function GET(request: NextRequest) {
  const descarga = await prepararDescarga(request, puedeVerPagosAlEquipoParaElContador)
  if (!descarga.ok) return descarga.respuesta
  const { actor, mes, zona } = descarga

  try {
    const pagadas = await leerPagosDelMes(actor, mes, zona)
    const clinica = esClinicaDental(actor)
    return respuestaCsv(
      escribirCsv(
        filasDePagos(pagadas, zona, vocabularioDe(actor.rubro).palabras, {
          conProtesis: clinica,
          // Una clínica dental no trabaja con propinas: la columna sale sólo si alguna liquidación las tiene.
          conPropinas: !clinica || pagadas.some((pago) => pago.propinasCents > 0),
        })
      ),
      nombreDeArchivo("pagos-a-profesionales", mes)
    )
  } catch (error) {
    registrarError("descargando los pagos a profesionales del mes para el contador", error)
    return NextResponse.json({ error: "No se pudo descargar la planilla" }, { status: 500 })
  }
}
