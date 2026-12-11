"use client"

import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { Esqueleto } from "@/components/comunes/esqueleto"
import { CONSULTA_DE_ESCRITORIO, useEsEscritorio } from "@/components/panel/ancho-de-escritorio"
import { useRubroDelPanel } from "@/components/panel/contexto-rubro"
import type { EstadoActivo } from "@/lib/atenciones"
import {
  COLUMNAS_DEL_TABLERO,
  accionAlSoltar,
  atencionesDeColumna,
  destinosDeArrastre,
  estaAtrasada,
  nombreConHora,
  nombresSinRepetir,
  type ColumnaId,
  type TarjetaDelTablero,
} from "@/lib/acciones-del-tablero"
import type { Actor } from "@/lib/permisos"
import { cn } from "@/lib/utils"
import { vocabularioDe } from "@/lib/vocabulario"
import type { Atencion, LineaDeServicio, Reserva, Tablero } from "../_datos"
import { frasesDelTablero } from "../_frases"
import { TarjetaDeAtencion } from "./tarjeta-de-atencion"
import { TarjetaDeReserva, type PropsDeArrastre } from "./tarjeta-de-reserva"

/** Lo que dice cada columna cuando no tiene nada. */
const VACIO: Record<ColumnaId, string> = {
  reservas: "No quedan reservas por llegar hoy.",
  "en-espera": "Nadie esperando.",
  "en-atencion": "Nadie en atención.",
  "por-cobrar": "Nada por cobrar.",
  finalizada: "Todavía no se cobró nada hoy.",
}

/**
 * Cómo se llama cada columna en su pestaña del celular: corto, para que entren
 * varias a la vista con su número ("Por llegar 3 · En espera 1").
 */
const NOMBRE_CORTO: Record<ColumnaId, string> = {
  reservas: "Por llegar",
  "en-espera": "En espera",
  "en-atencion": "Atendiendo",
  "por-cobrar": "Por cobrar",
  finalizada: "Finalizado",
}

/**
 * La pestaña con que abre el tablero en el celular: la primera etapa que tiene
 * a alguien, sin contar lo ya cobrado; si no hay nadie, "Por llegar".
 */
function pestanaInicial(tablero: Tablero): ColumnaId {
  const conAlguien = COLUMNAS_DEL_TABLERO.find(({ id }) =>
    id === "reservas" ? tablero.reservas.length > 0 : id !== "finalizada" && atencionesDeColumna(tablero.atenciones, id).length > 0
  )
  return conAlguien?.id ?? "reservas"
}

/**
 * Las columnas. En el celular (por debajo de `escritorio`, 768 px) se ve una sola, a todo el
 * ancho, y se cambia con las pestañas de arriba; las demás quedan ocultas.
 * Desde `escritorio` se reparten el ancho con un mínimo de 196 px. Si las cinco no
 * entran (una pantalla mediana con la barra lateral), el tablero se desplaza
 * de costado dentro de su caja y la página no.
 *
 * La caja llega hasta el borde del contenido (el margen negativo deshace el
 * relleno de la página y su propio relleno lo devuelve): al desplazarse, las
 * columnas se pierden en ese borde en vez de cortarse 16 o 24 px antes.
 *
 * `relative` no es decorativo: los textos `sr-only` de adentro (el contador
 * de cada columna, el "Cargando…") son `position: absolute`. Sin un ancestro
 * posicionado dentro del scroll se ubicaban respecto de la página, fuera del
 * contenedor que recorta, y la estiraban: la página entera se desplazaba de
 * costado en el teléfono.
 */
const CONTENEDOR = "relative escritorio:flex escritorio:gap-3 escritorio:overflow-x-auto escritorio:pb-3 escritorio:-mx-6 escritorio:px-6 escritorio:scroll-px-6"
const ANCHO_DE_COLUMNA = "escritorio:min-w-[196px] escritorio:flex-1"

/**
 * Cuando las columnas no entran (QA#17: un escritorio de 1126 px con la barra
 * lateral dejaba "Finalizado" afuera sin que se notara), un degradado en el
 * borde que tiene más y, con mouse, dos flechas que desplazan una columna. La
 * barra de desplazamiento sola no alcanza: en macOS no se ve hasta que se
 * desplaza. Los degradados van sobre el borde de la caja, que llega hasta el
 * borde del contenido (por eso el mismo margen negativo).
 *
 * Las flechas van en una fila propia sobre el tablero, no encima de las
 * columnas: flotando sobre el borde tapaban el título y el contador de la
 * columna de debajo ("Por cobrar" a 1126 px). La fila existe sólo mientras
 * hay desborde, que no cambia al desplazarse (siempre queda algún lado con
 * columnas afuera), así que el tablero no salta al usarlas.
 */
const DEGRADADO = "pointer-events-none absolute top-0 bottom-3 z-10 w-12 from-crema to-transparent transition-opacity duration-200 ease-suave"
const FLECHA =
  "grid size-9 place-items-center rounded-full bg-tarjeta text-navy shadow-sm squircle transition-opacity duration-200 ease-suave enabled:hover:bg-superficie disabled:opacity-40"

/** Qué lados de la caja tienen columnas fuera de la vista. */
interface Desborde {
  izquierda: boolean
  derecha: boolean
}

/**
 * Sigue el desplazamiento de la caja y su tamaño (y el de lo que tiene
 * adentro) para saber si hay columnas fuera de la vista a cada lado.
 */
function useDesborde(caja: { current: HTMLDivElement | null }): Desborde {
  const [desborde, setDesborde] = useState<Desborde>({ izquierda: false, derecha: false })
  useEffect(() => {
    const nodo = caja.current
    if (!nodo) return
    const medir = () => {
      const izquierda = nodo.scrollLeft > 1
      const derecha = nodo.scrollLeft + nodo.clientWidth < nodo.scrollWidth - 1
      setDesborde((previo) =>
        previo.izquierda === izquierda && previo.derecha === derecha ? previo : { izquierda, derecha }
      )
    }
    const cuadro = requestAnimationFrame(medir)
    nodo.addEventListener("scroll", medir, { passive: true })
    const observador = new ResizeObserver(medir)
    observador.observe(nodo)
    for (const hijo of Array.from(nodo.children)) observador.observe(hijo)
    return () => {
      cancelAnimationFrame(cuadro)
      nodo.removeEventListener("scroll", medir)
      observador.disconnect()
    }
  }, [caja])
  return desborde
}

/**
 * Cada columna es una isla gris de radio 32, con 10 px de relleno: el anillo
 * del foco de lo que tiene adentro (el título, una tarjeta) mide 6 px hacia
 * afuera y entra en ese relleno. Así no lo recorta la caja con scroll, que
 * recorta todo lo que se sale de ella.
 */
const ISLA = "flex flex-col gap-2.5 rounded-panel bg-superficie p-2.5 squircle"

/**
 * Las pestañas del celular: píldoras de 44 px con el nombre corto y el número.
 * Si no entran, la fila se desliza de lado; el relleno de arriba y abajo deja
 * lugar al anillo del foco, que la fila con scroll recortaría.
 */
const PESTANA =
  "relative inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-3.5 text-sm whitespace-nowrap anillo-foco transition-colors duration-150 ease-suave"

/** El título de la columna, con el contador en una píldora blanca. */
const TITULO_DE_COLUMNA =
  "flex items-center justify-between gap-2 rounded-[20px] px-2.5 pb-1 pt-2 text-[15px] font-semibold leading-[1.3] tracking-[-0.2px] text-navy"

/**
 * Arrastrar sólo donde hay mouse: en pantallas táctiles el arrastre nativo no
 * existe en todos lados y pelea con el scroll. Ahí se usan los botones, que
 * son lo principal en cualquier pantalla.
 */
const CONSULTA_PUNTERO_FINO = "(hover: hover) and (pointer: fine)"

function suscribirAlPuntero(avisar: () => void) {
  const consulta = window.matchMedia(CONSULTA_PUNTERO_FINO)
  consulta.addEventListener("change", avisar)
  return () => consulta.removeEventListener("change", avisar)
}

function usePunteroFino(): boolean {
  return useSyncExternalStore(
    suscribirAlPuntero,
    () => window.matchMedia(CONSULTA_PUNTERO_FINO).matches,
    // En el servidor no hay mouse que mirar: nada se arrastra hasta hidratar.
    () => false
  )
}

type Arrastrada = { tipo: "reserva"; reserva: Reserva } | { tipo: "atencion"; atencion: Atencion }

/**
 * Adonde va el foco después de una acción que saca de la pantalla el botón
 * que se apretó ("Llegó", cobrar, anular, mover), o después de recargar un
 * tablero que había quedado viejo: sin esto caía al <body> y con teclado había
 * que volver a recorrer la página desde arriba.
 */
export interface DestinoDelFoco {
  /** La tarjeta de la atención, si sigue en el tablero (en su columna nueva). */
  atencionId?: string
  /** La tarjeta de la reserva, si sigue en "Reservas de hoy". */
  reservaId?: string
  /** Si no, el título de esta columna: la que la tenía, o adonde volvió. */
  columna: ColumnaId
}

/**
 * Enfoca sin mover el tablero, salvo que se esté usando el teclado: tocar
 * "Llegó" en el teléfono no debe correr la vista a otra columna, pero con
 * teclado el foco tiene que quedar a la vista.
 */
function enfocar(destino: HTMLElement) {
  destino.focus({ preventScroll: true })
  let conTeclado = true
  try {
    conTeclado = destino.matches(":focus-visible")
  } catch {
    // Un navegador sin `:focus-visible`: se muestra siempre.
  }
  if (conTeclado) destino.scrollIntoView({ block: "nearest", inline: "nearest" })
}

const comoTarjeta = (arrastrada: Arrastrada): TarjetaDelTablero =>
  arrastrada.tipo === "reserva" ? { tipo: "reserva" } : { tipo: "atencion", estado: arrastrada.atencion.estado }

interface PropsDeColumna {
  id: ColumnaId
  titulo: string
  /** El id de la sección: su pestaña del celular la nombra en `aria-controls`. */
  idDelPanel: string
  /** En el celular: si es la columna de la pestaña elegida. Las otras no se ven. */
  activa: boolean
  /** En el celular la columna es el panel de su pestaña (`role="tabpanel"`); en el computador, una sección. */
  comoPanel: boolean
  cantidad: number
  vacio: string
  /** Mientras se arrastra una tarjeta: si se puede soltar acá. */
  destinoValido: boolean
  arrastrando: boolean
  encima: boolean
  onDragOver: (evento: DragEvent<HTMLElement>) => void
  onDragLeave: (evento: DragEvent<HTMLElement>) => void
  onDrop: (evento: DragEvent<HTMLElement>) => void
  children: ReactNode
}

function Columna({
  id,
  titulo,
  idDelPanel,
  activa,
  comoPanel,
  cantidad,
  vacio,
  destinoValido,
  arrastrando,
  encima,
  onDragOver,
  onDragLeave,
  onDrop,
  children,
}: PropsDeColumna) {
  const idDelTitulo = useId()

  return (
    <section
      id={idDelPanel}
      role={comoPanel ? "tabpanel" : undefined}
      aria-labelledby={idDelTitulo}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={cn(
        ANCHO_DE_COLUMNA,
        ISLA,
        !activa && "max-escritorio:hidden",
        "transition-colors duration-150 ease-suave",
        // Mientras se arrastra, las columnas que aceptan la tarjeta se marcan con
        // un borde de trazos, y la que está debajo del puntero toma el naranja
        // del tablero.
        arrastrando && destinoValido && "outline-2 outline-dashed outline-texto-2 -outline-offset-2",
        encima && "bg-naranja-suave"
      )}
    >
      {/*
        El título se enfoca desde el código: es adonde va el foco cuando la
        tarjeta ya no está. El anillo entra en el relleno de la isla.
      */}
      {/* En el celular el nombre y el número ya están en la pestaña: el título queda para el lector de pantalla. */}
      <h2 id={idDelTitulo} data-columna={id} tabIndex={-1} className={cn(TITULO_DE_COLUMNA, "anillo-foco max-escritorio:sr-only")}>
        <span className="min-w-0 break-words">{titulo}</span>
        <span className="inline-flex h-6 min-w-7 shrink-0 items-center justify-center rounded-full bg-tarjeta px-2 text-[13px] font-semibold tabular-nums">
          <span className="sr-only">, </span>
          {cantidad}
        </span>
      </h2>
      {cantidad === 0 ? (
        <p className="rounded-[24px] border-2 border-dashed border-borde px-3 py-5 text-center text-[13px] leading-snug text-texto-2">
          {vacio}
        </p>
      ) : (
        children
      )}
    </section>
  )
}

interface PropsDeTableroDeColumnas {
  tablero: Tablero
  actor: Actor | null
  /** El mismo instante para todas las tarjetas, en milisegundos. */
  ahora: number
  /** Ids de reservas y atenciones con un pedido en curso. */
  enCurso: ReadonlySet<string>
  /** Adonde llevar el foco en cuanto se dibuje lo que cambió; `null` si no hay que moverlo. */
  foco: DestinoDelFoco | null
  onFocoAplicado: () => void
  onLlego: (reserva: Reserva) => void
  onNoVino: (reserva: Reserva) => void
  onDeshacerLlegada: (atencion: Atencion) => void
  onMover: (atencion: Atencion, hacia: EstadoActivo) => void
  onCobrar: (atencion: Atencion) => void
  onEditar: (atencion: Atencion) => void
  onAnular: (atencion: Atencion) => void
  /** Clínica dental: abonar a una prótesis del paciente, o quitar un abono antes de cobrar. */
  onAbonar: (atencion: Atencion) => void
  onQuitarAbono: (atencion: Atencion, linea: LineaDeServicio) => void
  /**
   * Sala de espera: "Cambiar de profesional" en las tarjetas en espera. Sólo
   * lo pasa la pantalla a dueña y encargado (y no en una clínica dental).
   */
  onCambiarProfesional?: (atencion: Atencion) => void
}

/**
 * Las cinco columnas del tablero con sus tarjetas. Las tarjetas se mueven con
 * sus botones, que funcionan en el teléfono y con teclado; en escritorio
 * también se pueden arrastrar a la columna siguiente o a la anterior. Soltar
 * hace exactamente lo mismo que el botón equivalente.
 */
export function TableroDeColumnas({
  tablero,
  actor,
  ahora,
  enCurso,
  foco,
  onFocoAplicado,
  onLlego,
  onNoVino,
  onDeshacerLlegada,
  onMover,
  onCobrar,
  onEditar,
  onAnular,
  onAbonar,
  onQuitarAbono,
  onCambiarProfesional,
}: PropsDeTableroDeColumnas) {
  const punteroFino = usePunteroFino()
  // "Sin paciente" en una clínica dental.
  const sinCliente = frasesDelTablero(vocabularioDe(useRubroDelPanel()).palabras).sinCliente
  const [arrastrada, setArrastrada] = useState<Arrastrada | null>(null)
  const [encima, setEncima] = useState<ColumnaId | null>(null)

  const contenedor = useRef<HTMLDivElement>(null)
  const desborde = useDesborde(contenedor)

  // En el celular, la columna que se ve. Se recuerda mientras la página siga
  // abierta: las recargas del tablero no la cambian.
  const esEscritorio = useEsEscritorio()
  const [activa, setActiva] = useState<ColumnaId>(() => pestanaInicial(tablero))
  const idBase = useId()
  const idDePestana = (columna: ColumnaId) => `${idBase}-pestana-${columna}`
  const idDelPanel = (columna: ColumnaId) => `${idBase}-panel-${columna}`
  const pestanas = useRef<HTMLDivElement>(null)

  const elegir = (columna: ColumnaId) => {
    setActiva(columna)
    pestanas.current?.querySelector<HTMLElement>(`#${CSS.escape(idDePestana(columna))}`)?.focus()
  }

  // El patrón de pestañas de ARIA: las flechas pasan de una a otra, Inicio y Fin a las puntas.
  const alTeclearEnPestanas = (evento: KeyboardEvent<HTMLDivElement>) => {
    const ids = COLUMNAS_DEL_TABLERO.map(({ id }) => id)
    const actual = ids.indexOf(activa)
    const destino =
      evento.key === "ArrowRight"
        ? ids[(actual + 1) % ids.length]
        : evento.key === "ArrowLeft"
          ? ids[(actual - 1 + ids.length) % ids.length]
          : evento.key === "Home"
            ? ids[0]
            : evento.key === "End"
              ? ids[ids.length - 1]
              : null
    if (!destino) return
    evento.preventDefault()
    elegir(destino)
  }

  /** Una columna hacia un lado: lo que mide la primera más el espacio entre columnas. */
  const desplazar = (hacia: 1 | -1) => {
    const nodo = contenedor.current
    const columna = nodo?.firstElementChild
    if (!nodo || !(columna instanceof HTMLElement)) return
    const reducido = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    nodo.scrollBy({ left: hacia * (columna.offsetWidth + 12), behavior: reducido ? "auto" : "smooth" })
  }

  // Después de dibujar lo que cambió: la tarjeta en su lugar nuevo o, si ya
  // no está, el título de la columna. Las tarjetas y los títulos se marcan
  // con `data-atencion`, `data-reserva` y `data-columna`. En el celular, si la
  // tarjeta pasó a otra columna (que no se ve), el foco va a la pestaña que
  // se está mirando: la vista no salta de etapa y el número de la otra
  // pestaña ya dice adónde fue.
  useEffect(() => {
    if (!foco) return
    const raiz = contenedor.current
    const tarjeta = foco.atencionId
      ? raiz?.querySelector<HTMLElement>(`[data-atencion="${CSS.escape(foco.atencionId)}"]`)
      : foco.reservaId
        ? raiz?.querySelector<HTMLElement>(`[data-reserva="${CSS.escape(foco.reservaId)}"]`)
        : null
    const enElCelular = !window.matchMedia(CONSULTA_DE_ESCRITORIO).matches
    const destino = enElCelular
      ? tarjeta && tarjeta.getClientRects().length > 0
        ? tarjeta
        : pestanas.current?.querySelector<HTMLElement>(`[aria-selected="true"]`)
      : (tarjeta ?? raiz?.querySelector<HTMLElement>(`[data-columna="${foco.columna}"]`))
    if (destino) enfocar(destino)
    onFocoAplicado()
  }, [foco, onFocoAplicado])

  const destinos = arrastrada ? destinosDeArrastre(actor, comoTarjeta(arrastrada)) : []

  // Sobre todo el tablero y no por columna: los botones de editar y anular
  // dicen lo mismo en cualquier columna.
  const nombres = nombresSinRepetir(tablero.atenciones)

  // Las reservas, igual: dos de la misma clienta a la misma hora (una para
  // ella y otra para su hija, anotadas a su nombre) daban dos "Llegó: María
  // González, reserva de las 16:00". `nombreConHora` le suma la hora a lo que
  // recibe como nombre, así que queda "María González, reserva de las 16:00",
  // y la segunda, con "(2)".
  const nombresDeReservas = nombresSinRepetir(
    tablero.reservas.map((reserva) => ({
      id: reserva.id,
      estado: "reserva",
      cliente: { nombre: `${reserva.cliente?.nombre ?? sinCliente}, reserva` },
      llegoEn: reserva.inicio,
      cobradaEn: null,
    }))
  )

  const terminarArrastre = () => {
    setArrastrada(null)
    setEncima(null)
  }

  /** Las props que hacen arrastrable a una tarjeta, si tiene adónde ir. */
  const arrastreDe = (tarjeta: Arrastrada, id: string): PropsDeArrastre => ({
    draggable: punteroFino && !enCurso.has(id) && destinosDeArrastre(actor, comoTarjeta(tarjeta)).length > 0,
    onDragStart: (evento) => {
      evento.dataTransfer.effectAllowed = "move"
      // Firefox no empieza el arrastre si no se le da algún dato.
      evento.dataTransfer.setData("text/plain", id)
      setArrastrada(tarjeta)
    },
    onDragEnd: terminarArrastre,
  })

  const soltar = (columna: ColumnaId) => {
    if (!arrastrada) return
    const accion = accionAlSoltar(actor, comoTarjeta(arrastrada), columna)
    terminarArrastre()
    if (!accion) return

    // El mismo manejador que el botón que hace eso mismo.
    if (arrastrada.tipo === "reserva") {
      if (accion.tipo === "llegar") onLlego(arrastrada.reserva)
      return
    }
    if (accion.tipo === "mover") onMover(arrastrada.atencion, accion.hacia)
    else if (accion.tipo === "cobrar") onCobrar(arrastrada.atencion)
  }

  const eventosDeColumna = (columna: ColumnaId) => ({
    onDragOver: (evento: DragEvent<HTMLElement>) => {
      // Sólo una columna válida acepta la tarjeta: sin `preventDefault`, el
      // navegador muestra que ahí no se puede soltar.
      if (!destinos.includes(columna)) return
      evento.preventDefault()
      evento.dataTransfer.dropEffect = "move"
      if (encima !== columna) setEncima(columna)
    },
    onDragLeave: (evento: DragEvent<HTMLElement>) => {
      // Pasar por encima de una tarjeta de la misma columna también dispara
      // `dragleave`: sólo cuenta si el puntero salió de la columna.
      if (evento.currentTarget.contains(evento.relatedTarget as Node | null)) return
      setEncima((actual) => (actual === columna ? null : actual))
    },
    onDrop: (evento: DragEvent<HTMLElement>) => {
      evento.preventDefault()
      soltar(columna)
    },
  })

  const hayDesborde = desborde.izquierda || desborde.derecha

  return (
    <div>
      {/*
        Para el mouse: con teclado el foco ya desplaza la caja hasta la
        tarjeta, y en el teléfono se desliza con el dedo. Por eso fuera del
        orden de Tab y escondidas del lector de pantalla.
      */}
      {/*
        En el celular, una pestaña por etapa con su número; muestra una columna
        a la vez. Desde `escritorio` no está: se ven las cinco columnas.
      */}
      <div
        ref={pestanas}
        role="tablist"
        aria-label="Etapas"
        onKeyDown={alTeclearEnPestanas}
        className="-mx-4 mb-1.5 flex gap-2 overflow-x-auto px-4 py-1.5 sm:-mx-6 sm:px-6 escritorio:hidden"
      >
        {COLUMNAS_DEL_TABLERO.map(({ id: columna }) => {
          const elegida = activa === columna
          const cantidad =
            columna === "reservas" ? tablero.reservas.length : atencionesDeColumna(tablero.atenciones, columna).length
          return (
            <button
              key={columna}
              id={idDePestana(columna)}
              type="button"
              role="tab"
              aria-selected={elegida}
              aria-controls={idDelPanel(columna)}
              tabIndex={elegida ? 0 : -1}
              onClick={() => elegir(columna)}
              className={cn(
                PESTANA,
                elegida ? "bg-navy font-semibold text-white" : "bg-tarjeta font-medium text-navy shadow-sm"
              )}
            >
              {NOMBRE_CORTO[columna]}
              <span
                className={cn(
                  "inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-[13px] font-semibold tabular-nums",
                  elegida ? "bg-white/20 text-white" : "bg-superficie text-navy"
                )}
              >
                <span className="sr-only">, </span>
                {cantidad}
              </span>
            </button>
          )
        })}
      </div>

      {hayDesborde && (
        <div aria-hidden="true" className="mb-2 hidden justify-end gap-2 escritorio:flex">
          <button
            type="button"
            tabIndex={-1}
            title="Ver las columnas de la izquierda"
            disabled={!desborde.izquierda}
            onClick={() => desplazar(-1)}
            className={FLECHA}
          >
            <ChevronLeft className="size-5" strokeWidth={2} />
          </button>
          <button
            type="button"
            tabIndex={-1}
            title="Ver las columnas de la derecha"
            disabled={!desborde.derecha}
            onClick={() => desplazar(1)}
            className={FLECHA}
          >
            <ChevronRight className="size-5" strokeWidth={2} />
          </button>
        </div>
      )}
      <div className="relative">
        <div aria-hidden="true" className={cn(DEGRADADO, "-left-6 bg-linear-to-r max-escritorio:hidden", desborde.izquierda ? "opacity-100" : "opacity-0")} />
        <div aria-hidden="true" className={cn(DEGRADADO, "-right-6 bg-linear-to-l max-escritorio:hidden", desborde.derecha ? "opacity-100" : "opacity-0")} />
        <div ref={contenedor} className={CONTENEDOR}>
          {COLUMNAS_DEL_TABLERO.map(({ id: columna, titulo }) => {
            const propsDeColumna = {
              id: columna,
              titulo,
              idDelPanel: idDelPanel(columna),
              activa: activa === columna,
              comoPanel: !esEscritorio,
              vacio: VACIO[columna],
              destinoValido: destinos.includes(columna),
              arrastrando: arrastrada !== null,
              encima: encima === columna,
              ...eventosDeColumna(columna),
            }

            if (columna === "reservas") {
              return (
                <Columna key={columna} cantidad={tablero.reservas.length} {...propsDeColumna}>
                  {tablero.reservas.map((reserva) => (
                    <TarjetaDeReserva
                      key={reserva.id}
                      reserva={reserva}
                      quien={nombresDeReservas.get(reserva.id) ?? reserva.cliente?.nombre ?? sinCliente}
                      atrasada={estaAtrasada(reserva.inicio, ahora)}
                      enCurso={enCurso.has(reserva.id)}
                      arrastre={arrastreDe({ tipo: "reserva", reserva }, reserva.id)}
                      onLlego={() => onLlego(reserva)}
                      onNoVino={() => onNoVino(reserva)}
                    />
                  ))}
                </Columna>
              )
            }

            const atenciones = atencionesDeColumna(tablero.atenciones, columna)
            return (
              <Columna key={columna} cantidad={atenciones.length} {...propsDeColumna}>
                {atenciones.map((atencion) => (
                  <TarjetaDeAtencion
                    key={atencion.id}
                    atencion={atencion}
                    quien={nombres.get(atencion.id) ?? nombreConHora(atencion)}
                    actor={actor}
                    ahora={ahora}
                    enCurso={enCurso.has(atencion.id)}
                    arrastre={arrastreDe({ tipo: "atencion", atencion }, atencion.id)}
                    onDeshacerLlegada={() => onDeshacerLlegada(atencion)}
                    onMover={(hacia) => onMover(atencion, hacia)}
                    onCobrar={() => onCobrar(atencion)}
                    onEditar={() => onEditar(atencion)}
                    onAnular={() => onAnular(atencion)}
                    onAbonar={() => onAbonar(atencion)}
                    onQuitarAbono={(linea) => onQuitarAbono(atencion, linea)}
                    espera={
                      onCambiarProfesional && atencion.estado === "en-espera"
                        ? {
                            nombre: tablero.catalogo.profesionales.find((profesional) => profesional.id === atencion.esperaConId)?.nombre ?? null,
                            onCambiar: () => onCambiarProfesional(atencion),
                          }
                        : undefined
                    }
                  />
                ))}
              </Columna>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/** Mientras llega el tablero: las cinco columnas con tarjetas en gris, sin cifras inventadas. */
export function TableroCargando() {
  // "Cargando el tablero…" / "Cargando la sala de espera…".
  const { cargando } = frasesDelTablero(vocabularioDe(useRubroDelPanel()).palabras)
  return (
    <div className={CONTENEDOR} role="status">
      <span className="sr-only">{cargando}</span>
      {/* En el celular, sólo la primera: ahí se ve una columna a la vez. */}
      {COLUMNAS_DEL_TABLERO.map(({ id, titulo }, indice) => (
        <div key={id} aria-hidden="true" className={cn(ANCHO_DE_COLUMNA, ISLA, indice > 0 && "max-escritorio:hidden")}>
          <p className={TITULO_DE_COLUMNA}>{titulo}</p>
          {[0, 1].map((fila) => (
            <div key={fila} className="flex flex-col gap-3 rounded-[24px] bg-tarjeta p-3.5 shadow-sm squircle">
              <Esqueleto className="w-1/3" />
              <Esqueleto className="h-3.5 w-2/3" />
              <Esqueleto className="w-1/2" />
              <Esqueleto className="h-9 rounded-boton" />
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
