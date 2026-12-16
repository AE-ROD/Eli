import { FRASES_DE_CARGA } from "./_frases-de-carga"
import { CuerpoDelInicioCargando, PantallaCargando } from "./_componentes/esqueleto-de-pantalla"

/**
 * Lo que se ve al cambiar de pantalla del panel mientras llega la siguiente:
 * la barra lateral ya está (la monta el layout) y en su lugar un esqueleto con
 * la forma del inicio (las cifras del día y debajo dos tarjetas), que es
 * también un buen aproximado de cualquier pantalla que no tenga un
 * `loading.tsx` propio. El clic responde en el acto y nada salta cuando llega.
 *
 * Las pantallas con forma distinta (agenda, tablero, clientes, caja…) tienen su
 * propio `loading.tsx` en su carpeta, armado con las mismas piezas de
 * `_componentes/esqueleto-de-pantalla.tsx`. Los bloques son decorativos; lo
 * que el lector de pantalla oye es el texto de `role="status"`, y `aria-busy`
 * marca la zona como en carga. Con "reducir movimiento" el brillo queda quieto.
 */
export default function CargandoElPanel() {
  return (
    <PantallaCargando etiqueta={FRASES_DE_CARGA.panel} cuerpo="px-4 pt-3 pb-10 sm:px-6 escritorio:pt-6">
      <CuerpoDelInicioCargando />
    </PantallaCargando>
  )
}
