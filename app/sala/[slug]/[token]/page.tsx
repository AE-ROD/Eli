import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { PantallaDeSalaDeEspera } from "@/app/sala/_componentes/pantalla-de-sala"
import { negocioDeLaSala } from "@/lib/sala-de-espera-servidor"

export const metadata: Metadata = {
  title: "Sala de espera",
  // Es una pantalla privada del local: ni buscadores ni el enlace en la cabecera Referer de nada.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
}

/** Siempre al momento: es lo que pasa en el local ahora. */
export const dynamic = "force-dynamic"

/**
 * `/sala/[slug]/[token]`: la sala de espera de sólo lectura para el televisor
 * del local, sin sesión. El token se compara por su hash (`negocioDeLaSala`) y
 * el slug tiene que ser el del negocio de ese token; si algo no coincide (token
 * renovado o apagado, de otro negocio, clínica dental), el mismo 404, que no
 * dice cuál falló. Los datos los trae el navegador de
 * `/api/sala/publica/[slug]/[token]`.
 */
export default async function PaginaPublicaDeLaSala({ params }: { params: Promise<{ slug: string; token: string }> }) {
  const { slug, token } = await params
  if (!(await negocioDeLaSala(slug, token))) notFound()

  return (
    <PantallaDeSalaDeEspera
      fuente={`/api/sala/publica/${encodeURIComponent(slug)}/${encodeURIComponent(token)}`}
      mensajeSiNoSirve="Este enlace ya no sirve. Pídele a quien administra el local que genere uno nuevo en Configuración."
    />
  )
}
