import { redirect } from "next/navigation"
import { ArrowLeft, Download } from "lucide-react"
import { BarraSuperior } from "@/components/panel/barra-superior"
import { Aviso } from "@/components/panel/aviso"
import { Selector } from "@/components/comunes/selector"
import { clasesDeBoton } from "@/components/comunes/boton"
import { RELLENO_DE_TARJETA, TARJETA_DEL_PANEL } from "@/components/panel/estilos"
import { prisma } from "@/lib/prisma"
import { sesionDelServidor } from "@/lib/sesion-del-servidor"
import { ATENCIONES_MAXIMAS_POR_EXPORTACION } from "@/lib/exportar"
import {
  actorDeSesion,
  esClinicaDental,
  puedeVerPagosAlEquipoParaElContador,
  puedeVerResumenParaElContador,
} from "@/lib/permisos"
import { leerMesPedido, mesAnterior, mesEnCurso, mesesParaElegir, nombreDelMes } from "@/lib/reporte-del-contador"
import { leerResumenDelMes } from "@/lib/reporte-del-contador-servidor"
import { vocabularioDe } from "@/lib/vocabulario"
import { zonaDelNegocio } from "@/lib/zona-horaria"
import { cn } from "@/lib/utils"
import { BotonDeImprimir } from "./_componentes/boton-de-imprimir"
import { HojaDelContador } from "./_componentes/hoja-del-contador"

/**
 * Al imprimir (o guardar como PDF desde el diálogo del navegador) la hoja es
 * sólo el resumen: sin la barra lateral, sin la barra superior, sin el
 * selector ni los botones. Va en la página y no en `globals.css`: sólo vale
 * mientras se ve esta pantalla.
 */
const IMPRESION = `
@media print {
  @page { size: A4; margin: 12mm; }
  div:has(> aside[aria-label="Barra lateral"]), [data-no-imprimir] { display: none !important; }
  main { margin-left: 0 !important; padding: 0 !important; }
  body { background: #fff !important; }
  [data-hoja] { box-shadow: none !important; padding: 0 !important; border-radius: 0 !important; }
}
`

/**
 * "Para el contador": el resumen del mes para quien lleva la contabilidad, y
 * las planillas para descargar. Eli no emite boletas ni facturas; deja la
 * información ordenada. Dueña y encargado (`puedeVerResumenParaElContador`);
 * el profesional vuelve al inicio. El permiso se mira en el servidor.
 *
 * El mes es el del negocio, en su zona horaria. Sin `?mes=`, el último mes
 * cerrado; también se puede ver el mes en curso.
 */
export default async function PaginaParaElContador({ searchParams }: { searchParams: Promise<{ mes?: string | string[] }> }) {
  const actor = actorDeSesion(await sesionDelServidor())
  if (!actor) redirect("/iniciar-sesion")
  if (!puedeVerResumenParaElContador(actor)) redirect("/dashboard")

  const negocio = await prisma.business.findUnique({ where: { id: actor.businessId }, select: { name: true, timezone: true } })
  const zona = zonaDelNegocio(negocio?.timezone)
  const ahora = new Date()
  const actual = mesEnCurso(ahora, zona)

  const { mes: pedido } = await searchParams
  const leido = leerMesPedido(Array.isArray(pedido) ? pedido[0] : pedido, ahora, zona)
  // Un mes que no sirve (a mano, en la barra de direcciones) cae en el último mes cerrado.
  const mes = leido.ok ? leido.mes : mesAnterior(actual)
  const enCurso = mes === actual

  const datos = await leerResumenDelMes(actor, mes, zona)
  if (!datos) redirect("/dashboard")
  const { resumen, truncado } = datos

  const palabras = vocabularioDe(actor.rubro).palabras
  const clinica = esClinicaDental(actor)
  const verPagos = puedeVerPagosAlEquipoParaElContador(actor)
  const opciones = mesesParaElegir(ahora, zona).map(({ valor, texto }) => ({ valor, texto }))
  // Un mes viejo que no está entre los 13 que se ofrecen (se pidió a mano) se agrega para que el selector diga cuál se ve.
  if (!opciones.some((opcion) => opcion.valor === mes)) opciones.push({ valor: mes, texto: nombreDelMes(mes) })

  const descarga = (ruta: string) => `/api/contador/${ruta}?mes=${encodeURIComponent(mes)}`
  const enlace = clasesDeBoton({ variante: "secundario", tamano: "sm" })

  return (
    <div className="min-h-dvh print:min-h-0">
      <style>{IMPRESION}</style>
      <div data-no-imprimir>
        <BarraSuperior titulo="Para el contador" subtitulo={nombreDelMes(mes)} mostrarBusqueda={false} />
      </div>

      <div className="max-w-3xl space-y-4 px-4 pt-4 pb-12 sm:px-6 escritorio:pt-8 print:max-w-none print:space-y-0 print:p-0">
        <div data-no-imprimir className="space-y-4">
          <a href="/dashboard/reportes" className={clasesDeBoton({ variante: "fantasma", tamano: "sm" })}>
            <ArrowLeft aria-hidden="true" className="size-4" />
            Volver a Reportes
          </a>

          <form method="get" className={cn(TARJETA_DEL_PANEL, RELLENO_DE_TARJETA, "flex flex-wrap items-end gap-3")}>
            <div className="min-w-56 flex-1">
              <Selector
                etiqueta="Mes"
                name="mes"
                defaultValue={mes}
                opciones={opciones.map(({ valor, texto }) => ({ valor, texto }))}
              />
            </div>
            <button type="submit" className={clasesDeBoton({ tamano: "md" })}>
              Ver mes
            </button>
          </form>

          {enCurso && (
            <Aviso tono="info" rol="status">
              Estás viendo el mes en curso: todavía no termina y las cifras cambian con cada cobro. Para tu contador, elige un mes ya cerrado.
            </Aviso>
          )}
          {truncado && (
            <Aviso tono="atencion" rol="status">
              Este mes tiene más de {ATENCIONES_MAXIMAS_POR_EXPORTACION.toLocaleString("es-CL")} atenciones: las cifras y la planilla de cobros están incompletas.
            </Aviso>
          )}
        </div>

        <HojaDelContador resumen={resumen} negocio={negocio?.name ?? ""} zona={zona} palabras={palabras} clinica={clinica} enCurso={enCurso} />

        <div data-no-imprimir className={cn(TARJETA_DEL_PANEL, RELLENO_DE_TARJETA, "space-y-3")}>
          <h2 className="font-serif text-lg text-navy">Descargas para tu contador</h2>
          <p className="text-sm text-texto-2">
            Planillas en CSV, que se abren en Excel. El nombre y la primera fila dicen qué es cada una.
          </p>
          <div className="flex flex-wrap gap-2">
            <BotonDeImprimir />
            <a href={descarga("cobros")} download className={enlace}>
              <Download aria-hidden="true" className="size-4" />
              Cobros del mes
            </a>
            {verPagos && (
              <a href={descarga("pagos-a-profesionales")} download className={enlace}>
                <Download aria-hidden="true" className="size-4" />
                Pagos a {palabras.profesional.plural}
              </a>
            )}
            {resumen.paquetes.devoluciones > 0 && (
              <a href={descarga("devoluciones")} download className={enlace}>
                <Download aria-hidden="true" className="size-4" />
                Devoluciones
              </a>
            )}
          </div>
          {!verPagos && (
            <p className="text-xs text-texto-2">Los pagos a {palabras.profesional.plural} los ve sólo la dueña.</p>
          )}
        </div>
      </div>
    </div>
  )
}
