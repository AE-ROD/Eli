import { Esqueleto } from "@/components/comunes/esqueleto"
import { FRASES_DE_CARGA } from "../_frases-de-carga"
import { PantallaCargando } from "../_componentes/esqueleto-de-pantalla"

/**
 * Clientes mientras llega: la barra de búsqueda y filtros y la lista (filas en
 * el celular, tarjetas en el computador), como `EsqueletoDeClientes`, que toma
 * el relevo cuando la página ya está en pantalla.
 */
export default function CargandoLosClientes() {
  return (
    <PantallaCargando etiqueta={FRASES_DE_CARGA.clientes} cuerpo="space-y-4 px-4 pt-4 pb-10 sm:space-y-6 sm:px-6 escritorio:pt-6">
      <div className="flex flex-wrap gap-3">
        <Esqueleto className="h-9 w-28 rounded-boton" />
        <Esqueleto className="h-9 w-24 rounded-boton" />
      </div>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Esqueleto className="h-11 w-full rounded-campo sm:flex-1" />
        <Esqueleto className="h-11 w-full rounded-campo sm:w-48" />
      </div>
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 max-escritorio:block max-escritorio:divide-y max-escritorio:divide-borde max-escritorio:rounded-[24px] max-escritorio:bg-tarjeta max-escritorio:shadow-sm max-escritorio:squircle">
        {Array.from({ length: 6 }, (_, fila) => (
          <li
            key={fila}
            className="rounded-[24px] bg-tarjeta p-4 shadow-sm squircle max-escritorio:flex max-escritorio:min-h-16 max-escritorio:items-center max-escritorio:rounded-none max-escritorio:bg-transparent max-escritorio:px-3.5 max-escritorio:py-2 max-escritorio:shadow-none"
          >
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <Esqueleto forma="circulo" className="max-escritorio:size-10" />
              <div className="min-w-0 flex-1 space-y-2.5">
                <Esqueleto className="h-3.5 w-2/3" />
                <Esqueleto className="w-1/2" />
              </div>
            </div>
            <Esqueleto className="mt-6 w-4/5 max-escritorio:hidden" />
          </li>
        ))}
      </ul>
    </PantallaCargando>
  )
}
