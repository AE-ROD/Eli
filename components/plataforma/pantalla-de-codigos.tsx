"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Ticket } from "lucide-react"
import { Boton } from "@/components/comunes/boton"
import { Esqueleto } from "@/components/comunes/esqueleto"
import { Insignia } from "@/components/comunes/insignia"
import { Aviso } from "@/components/panel/aviso"
import { EstadoVacio } from "@/components/panel/estado-vacio"
import { ModalConfirmar } from "@/components/panel/modal-confirmar"
import { TARJETA_DEL_PANEL } from "@/components/panel/estilos"
import { ESTADOS_DE_CODIGO, NOMBRE_DEL_ESTADO_DE_CODIGO, diaLargoConAnio, diaLargo, textoDeMeses } from "@/lib/plataforma-textos"
import { cn } from "@/lib/utils"
import { BarraDeFiltros } from "./barra-de-filtros"
import { CodigoCreado } from "./codigo-creado"
import { anularCodigo, leerCodigos, type Codigo, type Pagina } from "./datos"
import { FormularioDeCodigo } from "./formulario-de-codigo"
import { Paginacion } from "./pie-de-lista"

const TONO_DEL_ESTADO = { disponible: "lima", vencido: "gris", canjeado: "azul", anulado: "naranja" } as const

const OPCIONES_DE_ESTADO = ESTADOS_DE_CODIGO.map((valor) => ({ valor, texto: NOMBRE_DEL_ESTADO_DE_CODIGO[valor] }))

/** Lo que cuenta cada estado, en una línea. */
function detalleDelCodigo(codigo: Codigo): string {
  switch (codigo.estado) {
    case "disponible":
      return `Se puede canjear hasta el ${diaLargo(codigo.venceCanjeEn)}`
    case "vencido":
      return `Venció el ${diaLargoConAnio(codigo.venceCanjeEn)} sin canjearse`
    case "canjeado":
      return `Canjeado por ${codigo.canjeadoPor ?? "un negocio que ya no existe"}${
        codigo.canjeadoEn ? ` el ${diaLargoConAnio(codigo.canjeadoEn)}` : ""
      }`
    case "anulado":
      return `Dado de baja${codigo.anuladoPor ? ` por ${codigo.anuladoPor}` : ""}${
        codigo.anuladoEn ? ` el ${diaLargoConAnio(codigo.anuladoEn)}` : ""
      }`
  }
}

function FilaDeCodigo({ codigo, alDarDeBaja }: { codigo: Codigo; alDarDeBaja: (codigo: Codigo) => void }) {
  return (
    <li className="flex flex-col gap-2 px-4 py-3.5 escritorio:flex-row escritorio:items-center escritorio:justify-between escritorio:gap-6 escritorio:px-5">
      <div className="min-w-0 space-y-1">
        <p className="font-mono text-[15px] font-semibold break-all text-navy">{codigo.codigo}</p>
        <p className="text-sm break-words text-texto-2">
          {codigo.etiqueta} · {textoDeMeses(codigo.meses)} · Creado el {diaLargoConAnio(codigo.creadoEl)}
        </p>
        <p className="text-sm break-words text-texto-2">{detalleDelCodigo(codigo)}</p>
      </div>
      <div className="flex items-center justify-between gap-3 escritorio:justify-end">
        <Insignia tono={TONO_DEL_ESTADO[codigo.estado]}>{NOMBRE_DEL_ESTADO_DE_CODIGO[codigo.estado]}</Insignia>
        {codigo.estado === "disponible" && (
          <Boton variante="secundario" tamano="sm" className="min-h-11" onClick={() => alDarDeBaja(codigo)}>
            Dar de baja
          </Boton>
        )}
      </div>
    </li>
  )
}

function ListaCargando() {
  return (
    <div aria-hidden="true" className={cn(TARJETA_DEL_PANEL, "divide-y divide-borde")}>
      {[0, 1, 2, 3].map((fila) => (
        <div key={fila} className="space-y-2 px-4 py-4 escritorio:px-5">
          <Esqueleto className="h-4 w-56 max-w-full" />
          <Esqueleto className="h-3 w-2/3" />
          <Esqueleto className="h-3 w-1/2" />
        </div>
      ))}
    </div>
  )
}

export function PantallaDeCodigos() {
  const [busqueda, setBusqueda] = useState("")
  const [estado, setEstado] = useState("")
  const [pagina, setPagina] = useState(1)
  const [datos, setDatos] = useState<Pagina<Codigo> | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState("")
  const [recienCreado, setRecienCreado] = useState<Codigo | null>(null)
  const [aDarDeBaja, setADarDeBaja] = useState<Codigo | null>(null)
  const [avisoDeBaja, setAvisoDeBaja] = useState("")
  const [dandoDeBaja, setDandoDeBaja] = useState(false)
  const [avisoListo, setAvisoListo] = useState("")
  const ultimoPedido = useRef(0)

  const cargar = useCallback(async () => {
    const numero = ++ultimoPedido.current
    setCargando(true)
    setError("")
    const resultado = await leerCodigos({ q: busqueda, estado, pagina })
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

  const confirmarBaja = async () => {
    if (!aDarDeBaja || dandoDeBaja) return
    setAvisoDeBaja("")
    setDandoDeBaja(true)
    const resultado = await anularCodigo(aDarDeBaja.id)
    setDandoDeBaja(false)
    if (!resultado.ok) {
      // Si se canjeó justo antes, la lista ya está vieja: se avisa y se vuelve a cargar.
      setAvisoDeBaja(resultado.error)
      if (resultado.error === "Ya se canjeó") void cargar()
      return
    }
    setAvisoListo(`Se dio de baja el código de ${aDarDeBaja.etiqueta}. Ya no se puede canjear.`)
    setADarDeBaja(null)
    void cargar()
  }

  const hayFiltro = busqueda.trim() !== "" || estado !== ""

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-serif text-2xl text-navy escritorio:text-3xl">Códigos promocionales</h1>
        <p className="text-sm text-texto-2">Crea un código, mándaselo a quien quieras regalarle meses de Eli y mira si lo canjeó.</p>
      </div>

      {recienCreado && <CodigoCreado codigo={recienCreado} alCerrar={() => setRecienCreado(null)} />}

      <FormularioDeCodigo
        alCrear={(codigo) => {
          setRecienCreado(codigo)
          setAvisoListo("")
          // La lista vuelve a la primera página y sin filtros: el nuevo es el primero.
          setBusqueda("")
          setEstado("")
          if (pagina === 1 && busqueda === "" && estado === "") void cargar()
          else setPagina(1)
        }}
      />

      {avisoListo && (
        <Aviso tono="listo" rol="status">
          {avisoListo}
        </Aviso>
      )}

      <section aria-labelledby="titulo-lista-codigos" className="space-y-4">
        <h2 id="titulo-lista-codigos" className="font-serif text-xl text-navy">
          Todos los códigos
        </h2>
        <div className={cn(TARJETA_DEL_PANEL, "p-4 escritorio:p-6")}>
          <BarraDeFiltros
            etiquetaDeBusqueda="Nombre o código"
            busqueda={busqueda}
            alBuscar={alBuscar}
            estado={estado}
            alElegirEstado={(valor) => {
              setEstado(valor)
              setPagina(1)
            }}
            estados={OPCIONES_DE_ESTADO}
          />
        </div>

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
              icono={<Ticket aria-hidden="true" className="size-6 text-texto-2" />}
              titulo={hayFiltro ? "No hay códigos con ese filtro" : "Todavía no creaste ningún código"}
            >
              {hayFiltro
                ? "Prueba con otra búsqueda o quita el filtro de estado."
                : "Crea el primero arriba: elige para quién es y por cuántos meses."}
            </EstadoVacio>
          ) : datos ? (
            <>
              <ul className={cn(TARJETA_DEL_PANEL, "divide-y divide-borde transition-opacity", cargando && "opacity-60")}>
                {datos.items.map((codigo) => (
                  <FilaDeCodigo
                    key={codigo.id}
                    codigo={codigo}
                    alDarDeBaja={(elegido) => {
                      setAvisoDeBaja("")
                      setADarDeBaja(elegido)
                    }}
                  />
                ))}
              </ul>
              <Paginacion
                pagina={datos.pagina}
                totalPaginas={datos.totalPaginas}
                total={datos.total}
                cosas={datos.total === 1 ? "código" : "códigos"}
                ocupado={cargando}
                alCambiar={setPagina}
              />
            </>
          ) : null}
        </div>
      </section>

      {aDarDeBaja && (
        <ModalConfirmar
          titulo="¿Dar de baja este código?"
          descripcion={`El código de ${aDarDeBaja.etiqueta} dejará de servir y nadie podrá canjearlo. No se puede deshacer.`}
          textoConfirmar="Dar de baja"
          textoCancelar="No, dejarlo"
          peligro
          trabajando={dandoDeBaja}
          aviso={avisoDeBaja}
          onConfirmar={() => void confirmarBaja()}
          onCerrar={() => setADarDeBaja(null)}
        >
          <p className="font-mono text-sm break-all text-navy">{aDarDeBaja.codigo}</p>
        </ModalConfirmar>
      )}
    </div>
  )
}
