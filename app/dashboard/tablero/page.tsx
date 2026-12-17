import { sesionDelServidor } from "@/lib/sesion-del-servidor"
import { actorDeSesion, puedeVerSalaDeEspera } from "@/lib/permisos"
import { PantallaDelTablero } from "./_componentes/pantalla-del-tablero"

/**
 * El Tablero. La pantalla es de cliente (`PantallaDelTablero`); acá el servidor
 * sólo decide, con la sesión, si va el botón "Sala de espera", para que salga
 * en el mismo HTML y no aparezca (o desaparezca) después empujando las
 * columnas. Es sólo interfaz: la sala sigue revisando el permiso en su página
 * y en su API.
 */
export default async function PaginaTablero() {
  const actor = actorDeSesion(await sesionDelServidor())
  return <PantallaDelTablero salaDeEsperaVisible={puedeVerSalaDeEspera(actor)} />
}
