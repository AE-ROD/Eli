"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Building2, Users } from "lucide-react"
import { Esqueleto } from "@/components/comunes/esqueleto"
import { Insignia } from "@/components/comunes/insignia"
import { Aviso } from "@/components/panel/aviso"
import { EstadoVacio } from "@/components/panel/estado-vacio"
import { RELLENO_DE_TARJETA, TARJETA_DEL_PANEL } from "@/components/panel/estilos"
import { ESTADOS_DE_ACCESO } from "@/lib/plataforma-estados"
import { NOMBRE_DEL_ESTADO_DE_ACCESO, diaLargoConAnio, textoDelEstadoDeAcceso } from "@/lib/plataforma-textos"
import { cn } from "@/lib/utils"
import { BarraDeFiltros } from "./barra-de-filtros"
import { leerSuscriptores, type RespuestaDeSuscriptores, type Suscriptor } from "./datos"
import { Paginacion } from "./pie-de-lista"

const TONO_DEL_ESTADO: Record<string, "gris" | "azul" | "lila" | "lima" | "naranja"> = {
  prueba: "azul",
  codigo: "lila",
  "gracia-inicial": "azul",
  activa: "lima",
  "pago-fallido": "naranja",
  cancelada: "gris",
  "sin-acceso": "gris",
}

const NOMBRE_DEL_PLAN: Record<string, string> = { independiente: "Independiente", equipo: "Equipo" }

const OPCIONES_DE_ESTADO = ESTADOS_DE_ACCESO.map((valor) => ({ valor, texto: NOMBRE_DEL_ESTADO_DE_ACCESO[valor] }))

function Resumen({ datos }: { datos: RespuestaDeSuscriptores["resumen"] | null }) {
  const tarjetas = [
    { id: "total", texto: "Negocios", valor: datos?.total },
    { id: "prueba", texto: "En prueba", valor: datos?.prueba },
    { id: "codigo", texto: "Con código", valor: datos?.codigo },
    { id: "pagando", texto: "Pagando", valor: datos?.pagando },
    { id: "sinAcceso", texto: "Sin acceso", valor: datos?.sinAcceso },
  ]
  return (
    <ul aria-label="Resumen" className="grid grid-cols-2 gap-3 escritorio:grid-cols-5">
      {tarjetas.map((tarjeta, indice) => (
        <li
          key={tarjeta.id}
          className={cn(TARJETA_DEL_PANEL, "px-4 py-3", indice === 0 && "col-span-2 escritorio:col-span-1")}
        >
          <p className="text-sm text-texto-2">{tarjeta.texto}</p>
          {tarjeta.valor === undefined ? (
            <Esqueleto className="mt-2 h-7 w-12" />
          ) : (
            <p className="font-serif text-3xl leading-tight text-navy">{tarjeta.valor}</p>
          )}
        </li>
      ))}
    </ul>
  )
}

function FilaDeSuscriptor({ suscriptor }: { suscriptor: Suscriptor }) {
  return (
    <li className="grid gap-x-6 gap-y-2 px-4 py-3.5 escritorio:grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_minmax(0,1.2fr)] escritorio:px-5">
      <div className="min-w-0">
        <p className="text-[15px] font-medium break-words text-navy escritorio:text-base">{suscriptor.nombre}</p>
        <p className="text-sm text-texto-2">
          {suscriptor.rubro} · Plan {NOMBRE_DEL_PLAN[suscriptor.plan] ?? suscriptor.plan}
        </p>
      </div>
      <div className="min-w-0 text-sm">
        <p className="text-texto-2">Dueña</p>
        <p className="break-words text-navy">{suscriptor.duena.nombre}</p>
        <p className="break-all text-texto-2">{suscriptor.duena.correo}</p>
      </div>
      <div className="flex min-w-0 flex-col items-start gap-1.5 text-sm">
        <Insignia tono={TONO_DEL_ESTADO[suscriptor.estado.tipo] ?? "gris"} className="h-auto min-h-6 py-0.5 whitespace-normal">
          {textoDelEstadoDeAcceso(suscriptor.estado)}
        </Insignia>
        <p className="flex items-center gap-1.5 text-texto-2">
          <Users aria-hidden="true" className="size-3.5" />
          {suscriptor.personas === 1 ? "1 persona" : `${suscriptor.personas} personas`} · Alta el{" "}
          {diaLargoConAnio(suscriptor.altaEl)}
        </p>
      </div>
    </li>
  )
}

function ListaCargando() {
  return (
    <div aria-hidden="true" className={cn(TARJETA_DEL_PANEL, "divide-y divide-borde")}>
      {[0, 1, 2, 3, 4].map((fila) => (
        <div key={fila} className="grid gap-3 px-4 py-4 escritorio:grid-cols-3 escritorio:px-5">
          <div className="space-y-2">
            <Esqueleto className="h-4 w-2/3" />
            <Esqueleto className="h-3 w-1/2" />
          </div>
          <div className="space-y-2">
            <Esqueleto className="h-3 w-1/3" />
            <Esqueleto className="h-3 w-2/3" />
          </div>
          <div className="space-y-2">
            <Esqueleto className="h-6 w-40" />
            <Esqueleto className="h-3 w-2/3" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function PantallaDeSuscriptores() {
  const [busqueda, setBusqueda] = useState("")
  const [estado, setEstado] = useState("")
  const [pagina, setPagina] = useState(1)
  const [datos, setDatos] = useState<RespuestaDeSuscriptores | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState("")
  // Sólo vale la respuesta del último pedido: una más lenta de uno anterior no pisa lo nuevo.
  const ultimoPedido = useRef(0)

  const cargar = useCallback(async () => {
    const numero = ++ultimoPedido.current
    setCargando(true)
    setError("")
    const resultado = await leerSuscriptores({ q: busqueda, estado, pagina })
    if (numero !== ultimoPedido.current) return
    if (resultado.ok) setDatos(resultado.datos)
    else setError(resultado.error)
    setCargando(false)
  }, [busqueda, estado, pagina])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- cargar al montar y al cambiar un filtro
    void cargar()
  }, [cargar])

  const alBuscar = useCallback((texto: string) => {
    setBusqueda(texto)
    setPagina(1)
  }, [])

  const hayFiltro = busqueda.trim() !== "" || estado !== ""

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-serif text-2xl text-navy escritorio:text-3xl">Suscriptores</h1>
        <p className="text-sm text-texto-2">Los negocios que usan Eli y en qué punto está cada uno.</p>
      </div>

      <Resumen datos={datos?.resumen ?? null} />

      <section className={cn(TARJETA_DEL_PANEL, RELLENO_DE_TARJETA)}>
        <BarraDeFiltros
          etiquetaDeBusqueda="Negocio o correo de la dueña"
          busqueda={busqueda}
          alBuscar={alBuscar}
          estado={estado}
          alElegirEstado={(valor) => {
            setEstado(valor)
            setPagina(1)
          }}
          estados={OPCIONES_DE_ESTADO}
        />
      </section>

      {error && (
        <Aviso
          accion={
            <button type="button" onClick={() => void cargar()} className="anillo-foco min-h-11 rounded-boton px-2 text-sm font-medium underline">
              Reintentar
            </button>
          }
        >
          {error}
        </Aviso>
      )}

      <div aria-busy={cargando}>
        {cargando && !datos ? (
          <>
            <p role="status" className="sr-only">
              Cargando…
            </p>
            <ListaCargando />
          </>
        ) : datos && datos.items.length === 0 ? (
          <EstadoVacio
            icono={<Building2 aria-hidden="true" className="size-6 text-texto-2" />}
            titulo={hayFiltro ? "No hay negocios con ese filtro" : "Todavía no hay negocios"}
          >
            {hayFiltro
              ? "Prueba con otra búsqueda o quita el filtro de estado."
              : "Cuando alguien cree su cuenta en Eli, aparecerá aquí."}
          </EstadoVacio>
        ) : datos ? (
          <>
            <ul className={cn(TARJETA_DEL_PANEL, "divide-y divide-borde transition-opacity", cargando && "opacity-60")}>
              {datos.items.map((suscriptor, indice) => (
                <FilaDeSuscriptor key={`${datos.pagina}-${indice}`} suscriptor={suscriptor} />
              ))}
            </ul>
            <Paginacion
              pagina={datos.pagina}
              totalPaginas={datos.totalPaginas}
              total={datos.total}
              cosas={datos.total === 1 ? "negocio" : "negocios"}
              ocupado={cargando}
              alCambiar={setPagina}
            />
          </>
        ) : null}
      </div>
    </div>
  )
}
