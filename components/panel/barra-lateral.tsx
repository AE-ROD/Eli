"use client"

import { useEffect, useRef } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { signOut, useSession } from "next-auth/react"
import { motion, AnimatePresence } from "framer-motion"
import { ArrowLeftRight, ArrowRight, LogOut, PanelLeftClose, PanelLeftOpen, Sparkles, UserRound, X } from "lucide-react"
import { FONDO_SUAVE, HALO_DE_MODULO } from "@/components/comunes/colores-de-modulo"
import { LogoEli } from "@/components/comunes/logo-eli"
import { CURVA, DURACION } from "@/components/movimiento/tiempos"
import { BotonDeMiFoto } from "@/components/panel/boton-de-mi-foto"
import { ID_DEL_CAJON, useBarraLateral } from "@/components/panel/contexto-barra-lateral"
import { useCuentaDelPanel } from "@/components/panel/contexto-de-la-cuenta"
import { usePrecios } from "@/components/panel/contexto-precios"
import { CuadroDeSeccion } from "@/components/panel/icono-de-seccion"
import {
  SECCIONES_SECUNDARIAS,
  seccionMarcadaEnLaBarra,
  seccionesPrincipales,
  type AccesoALaPlata,
  type SeccionDelPanel,
} from "@/components/panel/secciones-del-panel"
import { CLAVE_DEL_CONTEXTO_DEL_PANEL, cambioElContextoDelPanel } from "@/lib/contextos"
import { moduloPorId } from "@/lib/modulos"
import { DIA_DEL_AVISO_DE_PRUEBA, DIAS_DE_PRUEBA } from "@/lib/precios"
import { cn } from "@/lib/utils"

/** Lo que se puede enfocar con Tab dentro del cajón. */
const ENFOCABLES =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Los botones de sólo ícono de la barra: 44 × 44, lo mínimo para un dedo. */
const BOTON_DE_ICONO =
  "grid size-11 shrink-0 place-items-center rounded-boton text-navy squircle anillo-foco transition-colors duration-150 ease-suave hover:bg-superficie"

/**
 * El ancho de la isla: 240 px, o 76 colapsada (sólo los íconos). El cajón del
 * teléfono es un poco más ancho. `ContenidoDelPanel` corre el contenido lo
 * mismo, más el margen de 24 px de la isla.
 */
const ANCHO_EXPANDIDA = "w-64 escritorio:w-60"
const ANCHO_COLAPSADA = "w-[76px]"

interface PropsDeBarraLateral {
  usuario?: {
    nombre: string
    email: string
    /** La foto de la CUENTA de quien está en sesión (no la del integrante), ya comprobada en el servidor. Sin ella, las iniciales. */
    imagenUrl?: string
    negocio: string
  }
  /** Sólo el dueño ve el aviso de prueba y los planes. Resuelto en el servidor. */
  puedeGestionarSuscripcion?: boolean
  diasTrialRestantes?: number
  /** El cobro está encendido (`COBRO_ACTIVO_DESDE`): el aviso lleva a "Activar mi plan" en vez de al modal de planes. */
  cobroActivo?: boolean
  /** Dueño y encargado gestionan el equipo; el profesional no ve el enlace. Resuelto en el servidor. */
  puedeVerEquipo?: boolean
  /**
   * Qué secciones de la plata del equipo ve (Mi plata, Caja, Liquidaciones,
   * Comisiones). Resuelto en el servidor con `lib/permisos.ts`; sin dato, ninguna.
   */
  accesoALaPlata?: AccesoALaPlata
  /**
   * El rubro del negocio, del actor en el servidor: elige el nombre de cada
   * sección (`seccionesConNombreDelRubro`). En una clínica dental, "Pacientes"
   * y "Sala de espera"; en otro rubro o sin dato, los de siempre.
   */
  rubro?: string | null
  /**
   * Si la cuenta tiene más de un negocio o rol (PRODUCTO.md, sección 5): junto
   * a cerrar sesión aparece "Cambiar de negocio". Resuelto en el servidor.
   */
  puedeCambiarDeNegocio?: boolean
  /**
   * El contexto (negocio y rol) con que el servidor dibujó el panel. Si la
   * sesión pasa a otro (se cambió en otra pestaña, o la revalidación la dejó
   * sin negocio), la pestaña se recarga (`useRecargarSiCambiaElContexto`).
   */
  contexto?: string | null
}

/** Lee la clave compartida entre pestañas; `undefined` si no hay o no se puede leer (modo privado). */
function contextoAnotado(): string | null | undefined {
  try {
    const valor = window.localStorage.getItem(CLAVE_DEL_CONTEXTO_DEL_PANEL)
    return valor === null ? undefined : valor
  } catch {
    return undefined
  }
}

/**
 * Una pestaña del panel abierta con otro contexto no sigue trabajando: en
 * cuanto sabe que la sesión ya es de otro negocio o rol, se recarga y el
 * servidor la dibuja con el de ahora (o el proxy la manda a elegir). Ver
 * `CLAVE_DEL_CONTEXTO_DEL_PANEL` en `lib/contextos.ts`.
 */
function useRecargarSiCambiaElContexto(cargado: string | null | undefined) {
  const { data: sesion, status } = useSession()

  // Al cargar, anota con qué contexto quedó esta pestaña; las demás lo oyen.
  // Al volver a la pestaña mira lo anotado en el acto, antes de cualquier clic.
  useEffect(() => {
    if (cargado === undefined) return
    try {
      window.localStorage.setItem(CLAVE_DEL_CONTEXTO_DEL_PANEL, cargado ?? "")
    } catch {
      // Sin localStorage queda la revisión de la sesión, de abajo.
    }
    const recargarSiCambio = (actual: string | null | undefined) => {
      if (cambioElContextoDelPanel(cargado, actual)) window.location.reload()
    }
    const alOirOtraPestaña = (evento: StorageEvent) => {
      if (evento.key === CLAVE_DEL_CONTEXTO_DEL_PANEL) recargarSiCambio(evento.newValue ?? undefined)
    }
    const alVolver = () => {
      if (document.visibilityState === "visible") recargarSiCambio(contextoAnotado())
    }
    window.addEventListener("storage", alOirOtraPestaña)
    document.addEventListener("visibilitychange", alVolver)
    window.addEventListener("focus", alVolver)
    return () => {
      window.removeEventListener("storage", alOirOtraPestaña)
      document.removeEventListener("visibilitychange", alVolver)
      window.removeEventListener("focus", alVolver)
    }
  }, [cargado])

  // La sesión que `SessionProvider` vuelve a leer al volver el foco (y cuando
  // otra pestaña la actualiza): si ya trabaja con otro contexto, recarga. Sólo
  // con una sesión leída: un error de red no es "sin contexto".
  const actual = status === "authenticated" ? (sesion?.user?.contexto ?? null) : undefined
  useEffect(() => {
    if (cargado !== undefined && cambioElContextoDelPanel(cargado, actual)) window.location.reload()
  }, [cargado, actual])
}

/** El aviso de la prueba al pie de la barra: un botón que abre los planes, o un enlace a "Activar mi plan". */
function AvisoDeLaPrueba({
  cobroActivo,
  texto,
  colapsada,
  alAbrirPlanes,
  alIrAlPlan,
}: {
  cobroActivo: boolean
  texto: string
  colapsada: boolean
  alAbrirPlanes: () => void
  alIrAlPlan: () => void
}) {
  const accion = cobroActivo ? "Activar mi plan" : "Ver planes"
  const clases = cn(
    "group flex w-full items-center gap-3 rounded-[20px] p-1.5 text-left text-navy inset-ring-1 inset-ring-borde anillo-foco transition-colors duration-150 ease-suave hover:bg-superficie",
    colapsada ? "justify-center" : "pr-3"
  )
  const contenido = (
    <>
      <span
        aria-hidden="true"
        className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-superficie squircle transition-colors duration-150 ease-suave group-hover:bg-tarjeta"
      >
        <Sparkles className="size-4" strokeWidth={1.75} />
      </span>
      <span className={cn("min-w-0", colapsada && "sr-only")}>
        <span className="block text-sm leading-tight font-medium">{texto}</span>
        <span className="mt-0.5 flex items-center gap-1 text-[13px] leading-tight text-texto-2">
          {accion}
          <ArrowRight className="size-3.5" aria-hidden="true" strokeWidth={1.75} />
        </span>
      </span>
    </>
  )

  if (cobroActivo) {
    return (
      <Link href="/dashboard/plan" onNavigate={alIrAlPlan} title={colapsada ? `${texto}. ${accion}` : undefined} className={clases}>
        {contenido}
      </Link>
    )
  }
  return (
    <button type="button" onClick={alAbrirPlanes} title={colapsada ? `${texto}. ${accion}` : undefined} className={clases}>
      {contenido}
    </button>
  )
}

export function BarraLateral({
  usuario,
  puedeGestionarSuscripcion,
  diasTrialRestantes,
  cobroActivo = false,
  puedeVerEquipo,
  accesoALaPlata,
  rubro,
  puedeCambiarDeNegocio,
  contexto,
}: PropsDeBarraLateral) {
  useRecargarSiCambiaElContexto(contexto)
  const { abrirPrecios } = usePrecios()
  const { abrirMiFoto } = useCuentaDelPanel()
  const pathname = usePathname()
  const { cajonAbierto, cerrarCajon, cerrarCajonParaIrA, colapsada, alternarColapso, enfocarBotonMenu } =
    useBarraLateral()
  const refCajon = useRef<HTMLDivElement>(null)

  /**
   * El orden es el de la referencia aprobada: el inicio, los módulos en el
   * orden del día de trabajo (`lib/modulos.ts`) y las de la plata que le tocan
   * a cada rol (`seccionesPrincipales`, la misma lista que usa la barra
   * inferior del celular); abajo, aparte, configuración y ayuda. Chats está
   * escondido hasta que exista WhatsApp (`secciones-del-panel.ts`).
   */
  const principales: SeccionDelPanel[] = seccionesPrincipales({ puedeVerEquipo, accesoALaPlata, rubro })
  const secundarias = SECCIONES_SECUNDARIAS
  const seccionActiva = seccionMarcadaEnLaBarra(pathname, [...principales, ...secundarias])

  // Mientras el cajón está abierto el foco vive adentro: entra al abrirse,
  // Tab y Shift+Tab dan la vuelta sin salir y Escape lo cierra. Al cerrarse
  // vuelve al botón de menú; si lo cerró un enlace que lleva a otra página,
  // al botón de menú de la página nueva, cuando llega (`cerrarCajonParaIrA`).
  useEffect(() => {
    const cajon = refCajon.current
    if (!cajonAbierto || !cajon) return
    cajon.focus()

    const alTeclear = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") {
        cerrarCajon()
        return
      }
      if (evento.key !== "Tab") return

      // Sólo lo que se ve: el botón de colapsar está en el cajón, pero oculto.
      const enfocables = Array.from(cajon.querySelectorAll<HTMLElement>(ENFOCABLES)).filter(
        (elemento) => elemento.getClientRects().length > 0
      )
      if (enfocables.length === 0) return
      const primero = enfocables[0]
      const ultimo = enfocables[enfocables.length - 1]
      const actual = document.activeElement

      if (!cajon.contains(actual)) {
        evento.preventDefault()
        ;(evento.shiftKey ? ultimo : primero).focus()
      } else if (evento.shiftKey && (actual === primero || actual === cajon)) {
        evento.preventDefault()
        ultimo.focus()
      } else if (!evento.shiftKey && actual === ultimo) {
        evento.preventDefault()
        primero.focus()
      }
    }

    // En el documento y no en el cajón: si el foco quedara afuera (en <body>,
    // por ejemplo), Escape y Tab se siguen atendiendo y lo traen de vuelta.
    document.addEventListener("keydown", alTeclear)
    return () => {
      document.removeEventListener("keydown", alTeclear)
      enfocarBotonMenu()
    }
  }, [cajonAbierto, cerrarCajon, enfocarBotonMenu])

  // Del quinto día en adelante quedan 3 o menos (los días restantes se redondean hacia arriba).
  const hayPrueba =
    puedeGestionarSuscripcion &&
    diasTrialRestantes !== undefined &&
    diasTrialRestantes <= DIAS_DE_PRUEBA - DIA_DEL_AVISO_DE_PRUEBA + 1
  const textoDeLaPrueba =
    diasTrialRestantes !== undefined && diasTrialRestantes > 0
      ? `${diasTrialRestantes} día${diasTrialRestantes !== 1 ? "s" : ""} de prueba`
      : "Prueba finalizada"

  return (
    <>
      {/* La superposición del cajón, sólo en el teléfono. Tocarla lo cierra. */}
      <AnimatePresence>
        {cajonAbierto && (
          <motion.div
            className="fixed inset-0 z-40 bg-navy/40 escritorio:hidden"
            onClick={cerrarCajon}
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: DURACION.pildora, ease: CURVA.suave }}
          />
        )}
      </AnimatePresence>

      {/*
        Desde `escritorio` (768 px) la barra es una isla blanca fija a la izquierda, separada 24 px
        del borde. Por debajo es un cajón fuera de la pantalla; cerrado es
        `invisible`, que lo saca del orden de Tab y del lector de pantalla sin
        esperar al JS. Al abrir se hace visible en el acto (el foco no puede
        entrar a algo invisible) y al cerrar recién cuando termina de deslizarse.

        Abierto, es un diálogo modal (role="dialog" con aria-modal): el lector
        lo anuncia como "Menú" y no deja salir de él. Detrás, el contenido queda
        `inert` (ContenidoDelPanel) por si el lector ignora aria-modal. En
        escritorio no lleva esos atributos: ahí la barra es parte de la página,
        no algo que se abre encima.
      */}
      <div
        ref={refCajon}
        id={ID_DEL_CAJON}
        role={cajonAbierto ? "dialog" : undefined}
        aria-modal={cajonAbierto ? true : undefined}
        aria-label={cajonAbierto ? "Menú" : undefined}
        tabIndex={cajonAbierto ? -1 : undefined}
        className={cn(
          "fixed inset-y-0 left-0 z-40 p-2 duration-300 ease-in-out focus:outline-none motion-reduce:transition-none escritorio:visible escritorio:translate-x-0 escritorio:py-6 escritorio:pr-0 escritorio:pl-6",
          cajonAbierto
            ? "visible translate-x-0 transition-[translate]"
            : "invisible -translate-x-full transition-[translate,visibility]"
        )}
      >
        <aside
          aria-label="Barra lateral"
          className={cn(
            "flex h-full flex-col gap-5 rounded-panel bg-tarjeta px-3 pt-3 pb-3 text-navy shadow-sm squircle",
            colapsada ? ANCHO_COLAPSADA : ANCHO_EXPANDIDA
          )}
        >
          <div className={cn("flex min-h-11 items-center gap-2", colapsada ? "justify-center" : "justify-between")}>
            {/*
              Este enlace y los de la navegación cierran el cajón en
              `onNavigate`, no en `onClick`: Next lo llama sólo cuando navega
              en esta pestaña. Con Ctrl, Cmd, Shift o Alt el clic lo resuelve
              el navegador (otra pestaña, otra ventana, una descarga), y el
              cajón queda abierto con el foco en el enlace.
            */}
            {!colapsada && (
              <Link
                href="/dashboard"
                onNavigate={() => cerrarCajonParaIrA("/dashboard")}
                aria-label="Eli, ir al inicio"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[12px] px-2.5 anillo-foco"
              >
                <LogoEli tamaño="md" />
              </Link>
            )}
            {/* Colapsar es cosa del escritorio ancho: en el teléfono el cajón se cierra y en la tablet la barra va siempre contraída. */}
            <button
              type="button"
              className={cn(BOTON_DE_ICONO, "hidden lg:grid")}
              onClick={alternarColapso}
              aria-label={colapsada ? "Expandir menú" : "Contraer menú"}
              aria-expanded={!colapsada}
            >
              {colapsada ? (
                <PanelLeftOpen className="size-5" aria-hidden="true" strokeWidth={1.75} />
              ) : (
                <PanelLeftClose className="size-5" aria-hidden="true" strokeWidth={1.75} />
              )}
            </button>
            {/*
              En el teléfono no hay tecla Escape, y con aria-modal el lector de
              pantalla no llega a la superposición: sin este botón, quien lo usa
              sólo saldría del cajón eligiendo una página.
            */}
            <button type="button" className={cn(BOTON_DE_ICONO, "escritorio:hidden")} onClick={cerrarCajon} aria-label="Cerrar menú">
              <X className="size-5" aria-hidden="true" strokeWidth={1.75} />
            </button>
          </div>

          {/*
            Si el alto no alcanza, la lista se desplaza. El margen negativo con
            su relleno deja lugar al anillo del foco, que un contenedor que
            desplaza recortaría en los bordes.
          */}
          <nav aria-label="Secciones del panel" className="-mx-2 -my-1 min-h-0 flex-1 overflow-y-auto px-2 py-1">
            <ul className="flex flex-col gap-1">
              {principales.map((seccion) => (
                <ItemDeLaBarra
                  key={seccion.id}
                  seccion={seccion}
                  activa={seccionActiva?.id === seccion.id}
                  colapsada={colapsada}
                  alNavegar={() => cerrarCajonParaIrA(seccion.ruta)}
                />
              ))}
            </ul>
            <div aria-hidden="true" className="mx-3 my-3 h-px bg-borde" />
            <ul className="flex flex-col gap-1">
              {secundarias.map((seccion) => (
                <ItemDeLaBarra
                  key={seccion.id}
                  seccion={seccion}
                  activa={seccionActiva?.id === seccion.id}
                  colapsada={colapsada}
                  alNavegar={() => cerrarCajonParaIrA(seccion.ruta)}
                />
              ))}
            </ul>
          </nav>

          <div className="flex flex-col gap-2">
            {hayPrueba && (
              // Con el cobro encendido el aviso lleva a "Activar mi plan"; apagado, a los planes de siempre.
              <AvisoDeLaPrueba
                cobroActivo={cobroActivo}
                texto={textoDeLaPrueba}
                colapsada={colapsada}
                alAbrirPlanes={() => {
                  // Los planes se abren con el cajón ya cerrado: abierto, seguiría
                  // reteniendo el foco detrás del modal.
                  cerrarCajon()
                  abrirPrecios()
                }}
                alIrAlPlan={() => cerrarCajonParaIrA("/dashboard/plan")}
              />
            )}

            {/* Quién está en sesión: sin sesión no se inventa nombre ni negocio. */}
            <div
              className={cn("flex items-center rounded-[24px] bg-superficie p-2", colapsada ? "flex-col gap-1.5" : "gap-2")}
            >
              {usuario ? (
                <BotonDeMiFoto
                  nombre={usuario.nombre}
                  imagenUrl={usuario.imagenUrl}
                  alAbrir={
                    abrirMiFoto &&
                    (() => {
                      // Como los planes: el modal se abre con el cajón ya cerrado; abierto, seguiría reteniendo el foco detrás.
                      cerrarCajon()
                      abrirMiFoto()
                    })
                  }
                />
              ) : (
                <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-tarjeta text-texto-2">
                  <UserRound className="size-5" strokeWidth={1.75} />
                </span>
              )}
              {/* Un nombre o un negocio largo se corta con "…": el globo del cursor lo muestra entero. */}
              <div className={cn("min-w-0 flex-1 pl-1", colapsada && "sr-only")}>
                {usuario ? (
                  <>
                    <p title={usuario.nombre} className="truncate text-[15px] leading-tight font-semibold">
                      {usuario.nombre}
                    </p>
                    {usuario.negocio && (
                      <p title={usuario.negocio} className="mt-0.5 truncate text-[13px] leading-tight text-texto-2">
                        {usuario.negocio}
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-[13px] leading-tight text-texto-2">Sesión no disponible</p>
                )}
              </div>
              {/* Va a otra página (elegir con qué negocio trabajar): es un enlace. */}
              {puedeCambiarDeNegocio && (
                <Link
                  href="/elegir-negocio"
                  onNavigate={cerrarCajon}
                  aria-label="Cambiar de negocio"
                  title="Cambiar de negocio"
                  className={cn(BOTON_DE_ICONO, "relative size-10 rounded-[12px] after:absolute after:-inset-0.5 hover:bg-tarjeta")}
                >
                  <ArrowLeftRight className="size-[18px]" aria-hidden="true" strokeWidth={1.75} />
                </Link>
              )}
              <button
                type="button"
                onClick={() => signOut({ callbackUrl: "/iniciar-sesion" })}
                aria-label="Cerrar sesión"
                title="Cerrar sesión"
                // 40 px a la vista para dejarle lugar al nombre; el ::after lleva el área táctil a 44.
                className={cn(BOTON_DE_ICONO, "relative size-10 rounded-[12px] after:absolute after:-inset-0.5 hover:bg-tarjeta")}
              >
                <LogOut className="size-[18px]" aria-hidden="true" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        </aside>
      </div>
    </>
  )
}

interface PropsDeItemDeLaBarra {
  seccion: SeccionDelPanel
  activa: boolean
  colapsada: boolean
  alNavegar: () => void
}

/**
 * Un enlace de la barra: el ícono de la sección y su nombre. El de la página
 * en la que se está lleva la píldora del pastel suave de su módulo (gris si
 * no es un módulo), el texto más grueso y `aria-current`. Colapsada, el
 * nombre queda para el lector de pantalla y para el globo del cursor.
 */
function ItemDeLaBarra({ seccion, activa, colapsada, alNavegar }: PropsDeItemDeLaBarra) {
  const pildora = seccion.modulo ? FONDO_SUAVE[moduloPorId(seccion.modulo).color] : "bg-superficie"

  return (
    <li>
      <Link
        href={seccion.ruta}
        onNavigate={alNavegar}
        aria-current={activa ? "page" : undefined}
        title={colapsada ? seccion.nombre : undefined}
        className={cn(
          "group flex min-h-11 items-center gap-3 rounded-full p-1.5 text-[15px] leading-tight text-navy anillo-foco transition-colors duration-150 ease-suave",
          // Cada módulo enfoca con su pastel.
          seccion.modulo && HALO_DE_MODULO[seccion.modulo],
          activa ? cn(pildora, "font-semibold") : "font-medium hover:bg-superficie",
          colapsada ? "justify-center" : "pr-4"
        )}
      >
        <CuadroDeSeccion
          seccion={seccion}
          fondoSinModulo={cn("bg-superficie", activa ? "bg-tarjeta" : "group-hover:bg-tarjeta")}
        />
        <span className={cn("min-w-0 truncate", colapsada && "sr-only")}>{seccion.nombre}</span>
      </Link>
    </li>
  )
}
