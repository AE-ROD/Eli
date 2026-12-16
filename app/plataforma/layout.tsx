import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { NavegacionDePlataforma } from "@/components/plataforma/navegacion-de-plataforma"
import { esAdminDePlataforma } from "@/lib/plataforma"
import { sesionDelServidor } from "@/lib/sesion-del-servidor"

export const metadata: Metadata = {
  title: "Administración de Eli",
  robots: { index: false, follow: false },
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
