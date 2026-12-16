import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { NavegacionDePlataforma } from "@/components/plataforma/navegacion-de-plataforma"
import { esAdminDePlataforma } from "@/lib/plataforma"
import { sesionDelServidor } from "@/lib/sesion-del-servidor"

/**
 * El título sólo para el administrador. A cualquier otro se le responde el 404
 * de siempre, y un título propio ("Administración de Eli") delataría que la
 * zona existe: sin metadatos propios, su 404 es igual al de una ruta
 * cualquiera (Next ya le pone `noindex` a todo 404).
 */
export async function generateMetadata(): Promise<Metadata> {
  if (!(await esAdminDePlataforma(await sesionDelServidor()))) return {}
  return {
    title: "Administración de Eli",
    robots: { index: false, follow: false },
  }
}

/**
 * La zona privada del dueño de la plataforma. Quien no es el administrador
 * (sin sesión, un negocio cualquiera, un profesional, el administrador con el
 * correo sin verificar o sin que haya administrador configurado) ve exactamente
 * lo mismo que ante una ruta que no existe: un 404, nunca un 401 ni un 403.
 * `/api/plataforma` hace la misma pregunta en cada ruta.
 */
export default async function LayoutDePlataforma({ children }: { children: React.ReactNode }) {
  if (!(await esAdminDePlataforma(await sesionDelServidor()))) notFound()

  return (
    <div className="min-h-dvh bg-crema">
      <NavegacionDePlataforma />
      <main className="mx-auto max-w-6xl px-4 pt-5 pb-12 sm:px-6 escritorio:pt-8">{children}</main>
    </div>
  )
}
