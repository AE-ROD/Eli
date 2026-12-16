import { Esqueleto } from "@/components/comunes/esqueleto"
import { LogoEli } from "@/components/comunes/logo-eli"
import { Tarjeta } from "@/components/comunes/tarjeta"

/**
 * Cualquier pantalla de acceso mientras llega (elegir negocio, completar el
 * perfil, la verificación): el marco de `MarcoDeAcceso` (crema, logo arriba) y
 * la tarjeta con antetítulo, título, bajada, dos campos y el botón. Misma
 * medida del marco, para que al llegar la pantalla no salte.
 */
export default function CargandoElAcceso() {
  return (
    <div aria-busy="true" className="flex min-h-dvh flex-col bg-crema text-navy">
      <p role="status" className="sr-only">
        Cargando…
      </p>
      <header aria-hidden="true" className="contenedor flex h-[68px] shrink-0 items-center pl-4 pr-2 md:h-20 md:px-10">
        <span className="inline-flex min-h-11 min-w-11 items-center justify-center px-1.5">
          <LogoEli tamaño="md" />
        </span>
      </header>
      <main aria-hidden="true" className="flex flex-1 flex-col items-center px-2 pb-12 pt-1 md:px-6 md:pb-20 md:pt-6 lg:pt-10">
        <Tarjeta className="w-full max-w-[480px]">
          <div className="px-6 pb-8 pt-9 sm:px-10 sm:pb-10 sm:pt-11">
            <Esqueleto className="h-3 w-24" />
            <Esqueleto className="mt-4 h-9 w-3/4" />
            <span className="mt-4 flex flex-col gap-2.5">
              <Esqueleto className="h-3.5" />
              <Esqueleto className="h-3.5 w-2/3" />
            </span>
            <div className="mt-8 flex flex-col gap-5">
              {["w-24", "w-36"].map((ancho) => (
                <span key={ancho} className="flex flex-col gap-2.5">
                  <Esqueleto className={`h-3.5 ${ancho}`} />
                  <Esqueleto className="h-12 rounded-campo" />
                </span>
              ))}
              <Esqueleto className="h-14 rounded-boton-lg" />
            </div>
          </div>
        </Tarjeta>
      </main>
    </div>
  )
}
