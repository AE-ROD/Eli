import { Esqueleto } from "@/components/comunes/esqueleto"
import { Tarjeta } from "@/components/comunes/tarjeta"

/**
 * La página de reservas de un negocio mientras llega (la lee del servidor): el
 * mismo marco crema de `page.tsx`, el encabezado centrado (antetítulo, nombre
 * y bajada) y la tarjeta del primer paso con sus opciones. Quien abre el
 * enlace desde el celular ve la forma de la reserva en vez de una pantalla
 * en blanco. `Esqueleto` ya deja el brillo quieto con "reducir movimiento".
 */
export default function CargandoLaReserva() {
  return (
    <main aria-busy="true" className="min-h-dvh bg-crema halo-agenda">
      <p role="status" className="sr-only">
        Cargando la página de reservas
      </p>
      <div aria-hidden="true" className="mx-auto w-full max-w-[70rem] px-2 pt-10 pb-6 sm:px-4 md:px-6 md:pt-16 md:pb-10">
        <div className="flex flex-col items-center px-3 sm:px-0">
          <Esqueleto className="h-3 w-24" />
          <Esqueleto className="mt-4 h-10 w-3/4 max-w-[28rem]" />
          <Esqueleto className="mt-5 h-4 w-2/3 max-w-[22rem]" />
        </div>
        <Tarjeta className="mx-auto mt-8 flex max-w-3xl flex-col gap-3 p-4 sm:p-6 md:mt-12">
          <Esqueleto className="h-5 w-1/3" />
          {[0, 1, 2, 3].map((opcion) => (
            <Esqueleto key={opcion} className="h-16 w-full rounded-campo" />
          ))}
        </Tarjeta>
      </div>
    </main>
  )
}
