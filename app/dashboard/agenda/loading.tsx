import { Esqueleto } from "@/components/comunes/esqueleto"
import { FRASES_DE_CARGA } from "../_frases-de-carga"
import { PantallaCargando } from "../_componentes/esqueleto-de-pantalla"

/**
 * La agenda mientras llega: la tarjeta blanca del calendario con su barra de
 * controles y, en el celular, la tira de siete días y la lista del día; en el
 * computador, la grilla hora por hora. Mismo cuerpo que `agenda/page.tsx`.
 */
export default function CargandoLaAgenda() {
  return (
    <PantallaCargando etiqueta={FRASES_DE_CARGA.agenda} cuerpo="space-y-4 px-4 pt-3 pb-10 sm:space-y-6 sm:px-6 escritorio:pt-6">
      <div className="flex justify-end max-escritorio:hidden">
        <Esqueleto className="h-9 w-36 rounded-boton" />
      </div>

      <section className="min-w-0 rounded-panel bg-tarjeta text-navy shadow-sm squircle">
        {/* Los controles: período, flechas y vistas. */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 escritorio:p-4">
          <Esqueleto className="h-6 w-40" />
          <Esqueleto className="h-11 w-40 rounded-boton" />
        </div>

        {/* Celular: los siete días y la lista del día. */}
        <div className="escritorio:hidden">
          <div className="grid grid-cols-7 gap-1 px-3 pb-2">
            {Array.from({ length: 7 }, (_, dia) => (
              <Esqueleto key={dia} className="h-14 w-full rounded-campo" />
            ))}
          </div>
          <div className="space-y-2 px-3 pt-1 pb-4">
            {[0, 1, 2, 3, 4].map((fila) => (
              <Esqueleto key={fila} className="h-14 w-full rounded-[14px]" />
            ))}
          </div>
        </div>

        {/* Computador: las horas a la izquierda y el día. */}
        <div className="space-y-px px-4 pb-4 max-escritorio:hidden">
          {Array.from({ length: 8 }, (_, hora) => (
            <div key={hora} className="flex h-16 items-start gap-4 border-t border-borde pt-2">
              <Esqueleto className="h-3 w-10" />
              {hora % 3 === 1 && <Esqueleto className="h-12 flex-1 rounded-[14px]" />}
            </div>
          ))}
        </div>
      </section>
    </PantallaCargando>
  )
}
