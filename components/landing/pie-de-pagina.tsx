"use client"

import Link from "next/link"
import { ArrowUpRight, Plus } from "lucide-react"
import { OFICIOS, SECCION_DE_MODULO, SECCION_DE_OFICIOS } from "@/components/landing/menu-desplegable"
import { Revelar } from "@/components/movimiento/revelar"
import { MODULOS } from "@/lib/modulos"

interface Enlace {
  texto: string
  href: string
}

const ENLACES_DE_PRODUCTO: Enlace[] = MODULOS.map((modulo) => ({ texto: modulo.nombre, href: SECCION_DE_MODULO[modulo.id] }))
const ENLACES_DE_OFICIOS: Enlace[] = OFICIOS.map((oficio) => ({ texto: oficio.nombre, href: SECCION_DE_OFICIOS }))
const ENLACES_DE_CUENTA: Enlace[] = [
  { texto: "Iniciar sesión", href: "/iniciar-sesion" },
  { texto: "Crear cuenta", href: "/crear-cuenta" },
  { texto: "Ayuda y soporte", href: "/soporte" },
]

const SISTEMA_ONE = "https://sistemaone.com"

/**
 * El pie de la landing: un bloque burdeos muy oscuro (#2E1212) con los
 * brillos de la paleta, sobre una franja del mismo color un poco más claro
 * (como el cierre de arriba), los mismos destinos que el encabezado, la
 * palabra "Eli" gigante en el degradado de la marca y el bloque de Sistema
 * One, que es quien hace Eli. La línea legal no lleva forma societaria: no
 * está confirmada.
 *
 * `anillo-foco-claro` pasa a blanco el contorno del foco de todo lo de
 * adentro: el anillo oscuro de `anillo-foco` no se vería contra el fondo.
 * Sobre el burdeos, el texto secundario va en blanco al 75% o más (más de
 * 7:1).
 */
export function PieDePagina() {
  const año = new Date().getFullYear()
  return (
    <div className="bg-[linear-gradient(180deg,#451d1d,#3f1a1a)] px-2 py-2 md:px-6 md:py-6 xl:px-18">
      <footer className="fondo-brillos-navy mx-auto overflow-hidden rounded-tarjeta text-white ring-1 ring-white/10 anillo-foco-claro squircle min-[1440px]:max-w-[1296px]">
        <Revelar className="px-6 pb-8 pt-12 md:px-12 md:pb-12 md:pt-[52px] xl:px-14">
          <div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:gap-x-8 lg:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))] lg:gap-x-10">
            <p className="col-span-2 max-w-[300px] text-[19px] font-medium leading-[1.45] tracking-[-0.01em] lg:col-span-1">
              Reservas y gestión para salones de belleza, barberías, salones de uñas y odontología.
            </p>
            <ColumnaDelPie titulo="Producto" enlaces={ENLACES_DE_PRODUCTO} />
            <ColumnaDelPie titulo="Para quién" enlaces={ENLACES_DE_OFICIOS} />
            <ColumnaDelPie titulo="Cuenta" enlaces={ENLACES_DE_CUENTA} />
            {/* En el teléfono, las tres columnas van plegadas, una debajo de otra. */}
            <div className="col-span-2 flex flex-col gap-2 md:hidden">
              <ColumnaPlegada titulo="Producto" enlaces={ENLACES_DE_PRODUCTO} />
              <ColumnaPlegada titulo="Para quién" enlaces={ENLACES_DE_OFICIOS} />
              <ColumnaPlegada titulo="Cuenta" enlaces={ENLACES_DE_CUENTA} />
            </div>
          </div>

          <div className="mt-12 flex flex-col gap-3 border-t border-white/18 pt-5 text-white/80 md:flex-row md:items-center md:justify-between md:gap-6">
            {/*
              El año se calcula en el servidor y otra vez al hidratar: en Nochevieja
              pueden no coincidir (otra zona, o la medianoche entre medio). Es sólo
              el año del pie: se acepta el del servidor sin avisar.
            */}
            <p suppressHydrationWarning className="text-[12.5px] font-medium uppercase tracking-[0.14em]">
              © {año} Eli · Sistema One SpA
            </p>
            <p className="text-[12.5px] font-medium uppercase tracking-[0.14em]">
              Reservas{" "}
              <span className="text-[15px] font-semibold normal-case tracking-normal text-pistacho">
                <span aria-hidden="true">/</span>y gestión
              </span>
            </p>
            <p className="text-sm">Deja de complicarte. Pásate a Eli.</p>
          </div>

          <div className="mt-8 flex flex-col gap-10 lg:mt-6 lg:flex-row lg:items-center lg:gap-14">
            {/* La marca en grande. Decorativa: quién la hace lo dice el bloque de al lado. */}
            <div aria-hidden="true" className="flex shrink-0 select-none flex-col items-center self-center lg:self-auto">
              <span className="degradado-frutos bg-clip-text px-[0.05em] text-[length:clamp(8rem,40vw,21.25rem)] font-bold max-md:text-[5.5rem] leading-none tracking-[-0.03em] text-transparent">
                Eli
              </span>
              <span className="-mt-1.5 text-[15px] uppercase leading-none tracking-[0.2em] text-[#b3a28e] max-md:mt-0 max-md:text-sm md:text-[19px]">
                by <b className="font-bold text-white">Sistema One</b>
              </span>
            </div>

            <div className="lg:max-w-[700px]">
              <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-pistacho">
                <span aria-hidden="true" className="size-2 rounded-full bg-frambuesa" />
                Un producto de
              </p>
              <p className="mt-3.5 text-[40px] font-semibold leading-none tracking-[-0.04em] md:text-[52px]">Sistema One</p>
              <p className="mt-[18px] max-w-[560px] text-base leading-[1.55] text-white/80">
                Eli es el sistema de reservas y gestión que desarrolla y ofrece Sistema One, para que tu negocio se agende,
                se cobre y crezca en un solo lugar.
              </p>
              <a
                href={SISTEMA_ONE}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-[22px] inline-flex min-h-11 items-center gap-2 rounded-full border-[1.5px] border-white/40 px-5 text-sm font-semibold transition-colors duration-150 ease-suave hover:border-white hover:bg-white/8 anillo-foco"
              >
                Conocer Sistema One
                <ArrowUpRight aria-hidden="true" strokeWidth={1.75} className="size-4" />
                <span className="sr-only">(se abre en otra pestaña)</span>
              </a>
            </div>
          </div>
        </Revelar>
      </footer>
    </div>
  )
}

const ENLACE_DEL_PIE =
  "inline-flex min-h-11 items-center rounded-[8px] text-[15px] font-medium text-white/90 underline-offset-[3px] transition-colors duration-150 ease-suave hover:text-white hover:underline anillo-foco"

function ColumnaDelPie({ titulo, enlaces }: { titulo: string; enlaces: Enlace[] }) {
  return (
    <nav aria-label={titulo} className="max-md:hidden">
      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-pistacho">{titulo}</p>
      <ListaDelPie enlaces={enlaces} />
    </nav>
  )
}

/**
 * Una columna del pie en el teléfono: un `<details>` nativo con el título de
 * 48px de alto y los enlaces adentro.
 */
function ColumnaPlegada({ titulo, enlaces }: { titulo: string; enlaces: Enlace[] }) {
  return (
    <details className="group rounded-[18px] bg-white/[.07] ring-1 ring-white/10 squircle">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-[18px] px-4 text-[15px] font-semibold anillo-foco [&::-webkit-details-marker]:hidden">
        {titulo}
        <Plus
          aria-hidden="true"
          strokeWidth={1.75}
          className="size-[18px] shrink-0 text-white/80 transition-transform duration-200 ease-suave group-open:rotate-45"
        />
      </summary>
      <nav aria-label={titulo} className="px-4 pb-2">
        <ListaDelPie enlaces={enlaces} />
      </nav>
    </details>
  )
}

function ListaDelPie({ enlaces }: { enlaces: Enlace[] }) {
  return (
    <ul className="mt-2">
      {enlaces.map((enlace) => (
        <li key={enlace.texto}>
          {/* A una sección de esta página, un `<a>` común: con el `#` ya en
              la dirección, `Link` no hace nada y el navegador sí vuelve a ella. */}
          {enlace.href.startsWith("#") ? (
            <a href={enlace.href} className={ENLACE_DEL_PIE}>
              {enlace.texto}
            </a>
          ) : (
            <Link href={enlace.href} className={ENLACE_DEL_PIE}>
              {enlace.texto}
            </Link>
          )}
        </li>
      ))}
    </ul>
  )
}
