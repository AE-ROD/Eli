import { sesionDelServidor } from "@/lib/sesion-del-servidor"
import { actorDeSesion, veLaListaDeInicio } from "@/lib/permisos"
import { leerListaDeInicioDelNegocio } from "@/lib/lista-de-inicio-servidor"
import { registrarError } from "@/lib/registro-de-errores"
import type { DatosDeListaDeInicio } from "@/lib/lista-de-inicio"
import { InicioDelPanel } from "./_componentes/inicio-del-panel"

/**
 * El Inicio del panel. Lo de la pantalla es de cliente (`InicioDelPanel`); acá
 * el servidor lee "Deja tu negocio listo" para que llegue en el mismo HTML y
 * no aparezca después empujando todo hacia abajo.
 *
 * Sólo para quien la ve (`veLaListaDeInicio`, el dueño) y siempre con el
 * negocio de la sesión. Si la lectura falla, `undefined`: la pantalla la pide
 * al montar, como antes; la lista es un extra y no tumba el Inicio.
 */
export default async function PaginaPanel() {
  const actor = actorDeSesion(await sesionDelServidor())
  let listaDeInicio: DatosDeListaDeInicio | null | undefined = null
  if (actor && veLaListaDeInicio(actor)) {
    try {
      listaDeInicio = await leerListaDeInicioDelNegocio(actor.businessId)
    } catch (fallo) {
      registrarError("leyendo la lista de inicio para el panel", fallo)
      listaDeInicio = undefined
    }
  }
  return <InicioDelPanel listaDeInicio={listaDeInicio} />
}
