import { Esqueleto } from "@/components/comunes/esqueleto"
import { FRASES_DE_CARGA } from "../_frases-de-carga"
import { BotonDeSalaDeEsperaCargando, PantallaCargando } from "../_componentes/esqueleto-de-pantalla"

/**
 * El tablero mientras llega la página: arriba el botón "Sala de espera" (lo
 * que ven dueña y encargado, que la página muestra en cuanto sabe el rol) y
 * las columnas con tarjetas grises, igual que `TableroCargando` (que toma el
 * relevo cuando la página ya está en pantalla y espera los datos). En el
 * celular, las pestañas y una sola columna.
 */
export default function CargandoElTablero() {
  return (
    <PantallaCargando etiqueta={FRASES_DE_CARGA.tablero} cuerpo="space-y-4 px-4 pb-8 pt-4 sm:px-6 sm:pt-6">
      <div className="flex flex-wrap gap-3">
        <BotonDeSalaDeEsperaCargando />
      </div>
      <div className="flex gap-2 max-escritorio:overflow-hidden escritorio:hidden">
        {[0, 1, 2].map((pestana) => (
          <Esqueleto key={pestana} className="h-11 w-28 shrink-0 rounded-full" />
        ))}
      </div>
      <div className="escritorio:-mx-6 escritorio:flex escritorio:gap-3 escritorio:overflow-hidden escritorio:px-6 escritorio:pb-3">
        {[0, 1, 2, 3, 4].map((columna) => (
          <div
            key={columna}
            className="flex flex-col gap-2.5 rounded-panel bg-superficie p-2.5 squircle escritorio:min-w-[196px] escritorio:flex-1 max-escritorio:[&:not(:first-child)]:hidden"
          >
            <Esqueleto className="mx-2.5 mt-2 mb-1 h-4 w-1/2" />
            {[0, 1].map((fila) => (
              <div key={fila} className="flex flex-col gap-3 rounded-[24px] bg-tarjeta p-3.5 shadow-sm squircle">
                <Esqueleto className="w-1/3" />
                <Esqueleto className="h-3.5 w-2/3" />
                <Esqueleto className="w-1/2" />
                <Esqueleto className="h-9 rounded-boton" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </PantallaCargando>
  )
}
