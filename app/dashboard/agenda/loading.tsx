import { Esqueleto } from "@/components/comunes/esqueleto"
import { FRASES_DE_CARGA } from "../_frases-de-carga"
import { PantallaCargando } from "../_componentes/esqueleto-de-pantalla"

/**
 * La agenda mientras llega: la tarjeta blanca del calendario con su barra de
 * controles y, en el celular, la tira de siete días y la lista del día; en el
 * computador, la grilla hora por hora. Mismo cuerpo que `agenda/page.tsx`. En
 * el celular los controles van en tres renglones (flechas, el día, las vistas),
 * como en la página: con uno solo, la tira de días bajaba ~90 px al llegar.
 */
export default function CargandoLaAgenda() {
  return (
    <PantallaCargando etiqueta={FRASES_DE_CARGA.agenda} cuerpo="space-y-4 px-4 pt-3 pb-10 sm:space-y-6 sm:px-6 escritorio:pt-6">
      <div className="flex justify-end max-escritorio:hidden">
        <Esqueleto className="h-9 w-36 rounded-boton" />
      </div>

      <section className="min-w-0 rounded-panel bg-tarjeta text-navy shadow-sm squircle">
        {/* Computador: los controles en una fila (flechas y período a la izquierda, vistas a la derecha). */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 max-escritorio:hidden">
          <Esqueleto className="h-6 w-40" />
          <Esqueleto className="h-11 w-40 rounded-boton" />
        </div>

        {/* Celular: flechas y «Hoy» con el menú, el día en grande, las vistas, los siete días y la lista del día. */}
        <div className="escritorio:hidden">
          <div className="space-y-3 p-3">
            <div className="flex items-center justify-between">
              <div className="flex gap-2">
                <Esqueleto className="size-11 rounded-boton" />
                <Esqueleto className="h-11 w-16 rounded-boton" />
                <Esqueleto className="size-11 rounded-boton" />
              </div>
              <Esqueleto className="size-11 rounded-boton" />
            </div>
            <Esqueleto className="h-6 w-56 max-w-full" />
            <Esqueleto className="h-10 w-full" />
          </div>
          <div className="grid grid-cols-7 gap-1 px-2 pb-2">
            {Array.from({ length: 7 }, (_, dia) => (
              <Esqueleto key={dia} className="h-16 w-full rounded-campo" />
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
