"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { MarcaDeEli } from "@/components/comunes/marca-de-eli"
import { cn } from "@/lib/utils"

const PESTANAS = [
  { href: "/plataforma", texto: "Suscriptores" },
  { href: "/plataforma/codigos", texto: "Códigos" },
] as const

/**
 * La barra de arriba de `/plataforma`: la marca discreta, el volver al panel y
 * las dos pestañas. En el celular la marca y el botón comparten la primera
 * fila y las pestañas van debajo, a todo el ancho, con 44 px de alto para el
 * dedo.
 */
export function NavegacionDePlataforma() {
  const ruta = usePathname()

  return (
    <header className="border-b border-borde bg-tarjeta pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 pt-3 sm:px-6 escritorio:flex-row escritorio:items-center escritorio:gap-6 escritorio:py-3">
        <div className="flex items-center justify-between gap-3 escritorio:justify-start">
          <p className="flex items-center gap-2 text-sm font-medium text-texto-2">
            <MarcaDeEli />
            Administración de Eli
          </p>
          <Link
            href="/dashboard"
            className="anillo-foco -mr-2 inline-flex min-h-11 items-center gap-1.5 rounded-boton px-2 text-sm font-medium text-navy hover:bg-navy/6 escritorio:order-last escritorio:ml-auto"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Volver al panel
          </Link>
        </div>

        <nav aria-label="Secciones de la administración" className="-mb-px flex gap-1 escritorio:order-none">
          {PESTANAS.map((pestana) => {
            const activa = pestana.href === "/plataforma" ? ruta === pestana.href : ruta.startsWith(pestana.href)
            return (
              <Link
                key={pestana.href}
                href={pestana.href}
                aria-current={activa ? "page" : undefined}
                className={cn(
                  "anillo-foco flex min-h-11 flex-1 items-center justify-center border-b-2 px-4 text-sm transition-colors escritorio:flex-none",
                  activa
                    ? "border-navy font-semibold text-navy"
                    : "border-transparent font-medium text-texto-2 hover:text-navy"
                )}
              >
                {pestana.texto}
              </Link>
            )
          })}
        </nav>
      </div>
    </header>
  )
}
