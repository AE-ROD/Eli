import { Esqueleto } from "@/components/comunes/esqueleto"
import { FRASES_DE_CARGA } from "../../_frases-de-carga"
import { PantallaCargando, TarjetaCargando } from "../../_componentes/esqueleto-de-pantalla"

/** "Para el contador" mientras llega: el selector de mes y las tarjetas del informe. */
export default function CargandoElInformeDelContador() {
  return (
    <PantallaCargando etiqueta={FRASES_DE_CARGA.contador} cuerpo="max-w-3xl space-y-4 px-4 pt-4 pb-12 sm:px-6 escritorio:pt-8" sinAccion>
      <Esqueleto className="h-11 w-48 rounded-campo" />
      <TarjetaCargando lineas={3} />
      <TarjetaCargando lineas={5} />
    </PantallaCargando>
  )
}
