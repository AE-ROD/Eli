"use client"

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react"
import { Search, User, UserPlus } from "lucide-react"
import { Boton } from "@/components/comunes/boton"
import { CampoFormulario } from "@/components/comunes/campo-formulario"
import { useRubroDelPanel } from "@/components/panel/contexto-rubro"
import { MarcoDeModal } from "@/components/panel/marco-de-modal"
import { CAMPO, CAMPO_CON_ERROR, ERROR_DE_CAMPO, ETIQUETA } from "@/components/panel/estilos"
import { avisoDeLargo, lineasDesdeFilas, type FilaDeServicio } from "@/lib/acciones-del-tablero"
import type { Resultado } from "@/lib/peticiones"
import type { OpcionesDeEspera } from "@/lib/sala-de-espera"
import { esRubroDental } from "@/lib/rubros"
import { cn } from "@/lib/utils"
import { vocabularioDe } from "@/lib/vocabulario"
import {
  buscarClientes,
  leerOpcionesDeEspera,
  type Catalogo,
  type ClienteEncontrado,
  type DatosSinReserva,
} from "../_datos"
import { frasesDelTablero } from "../_frases"
import { Aviso } from "@/components/panel/aviso"
import { BotonesDelPie } from "./botones-del-pie"
import { EditorDeServicios, filaVacia } from "./editor-de-servicios"
import { ESPERA_AL_MAS_RAPIDO, SelectorDeEspera } from "./selector-de-espera"

/** Lo que acepta el servidor para un cliente nuevo. */
const LARGO_MINIMO_DEL_NOMBRE = 2
const LARGO_MAXIMO_DEL_NOMBRE = 100
const LARGO_MAXIMO_DEL_TELEFONO = 30
const LARGO_MAXIMO_DE_LAS_NOTAS = 1000

/** Con menos letras la búsqueda trae medio negocio. */
const LETRAS_PARA_BUSCAR = 2

type ModoCliente = "existente" | "nuevo"

/**
 * El radio no se ve, así que el anillo del foco lo dibuja la opción entera
 * cuando el radio de adentro lo tiene: el de `anillo-foco`, con las mismas
 * variables (contorno de 2 px separado 2 px y el halo del módulo).
 */
const ANILLO_DE_LA_OPCION =
  "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-(--anillo) has-focus-visible:shadow-[0_0_0_6px_var(--halo)]"

/**
 * El foco de una fila de la lista de clientes, hacia adentro: la lista se
 * desplaza y recorta lo que se sale de ella. El contorno queda dentro de la
 * fila y el halo es su fondo.
 */
const ANILLO_HACIA_ADENTRO =
  "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--anillo) focus-visible:bg-(--halo)"

interface PropsDeModalAnotarSinReserva {
  catalogo: Catalogo
  eligeProfesional: boolean
  /** El profesional anota a su nombre: sin al menos un servicio, la atención no sería de nadie. */
  servicioObligatorio: boolean
  puedeConfigurarServicios: boolean
  /** Sala de espera: ofrece "¿Con quién espera?" (dueña y encargado, fuera de una clínica dental). */
  conEspera?: boolean
  /** Por qué no se pudo anotar, si falló. */
  aviso: string
  guardando: boolean
  onAnotar: (datos: DatosSinReserva) => void
  onCerrar: () => void
}

/**
 * Anotar a alguien que llegó sin reserva: un cliente que ya existe (con el
 * mismo buscador de la cita nueva de la agenda) o uno nuevo, y los servicios
 * si ya se saben. Entra al tablero en espera.
 */
export function ModalAnotarSinReserva({
  catalogo,
  eligeProfesional,
  servicioObligatorio,
  puedeConfigurarServicios,
  conEspera = false,
  aviso,
  guardando,
  onAnotar,
  onCerrar,
}: PropsDeModalAnotarSinReserva) {
  const idBase = useId()
  const idDelFormulario = `${idBase}-formulario`
  // "Paciente", "Sala de espera" y "prestación" en una clínica dental; la concordancia la arma `frasesDelTablero`.
  const rubro = useRubroDelPanel()
  // Memorizadas: la búsqueda de más abajo depende de ellas y no debe repetirse en cada dibujo.
  const palabras = useMemo(() => vocabularioDe(rubro).palabras, [rubro])
  const frases = useMemo(() => frasesDelTablero(palabras), [palabras])
  const botonCambiar = useRef<HTMLButtonElement>(null)
  const campoNombre = useRef<HTMLInputElement>(null)
  const campoBusqueda = useRef<HTMLInputElement>(null)
  const [modo, setModo] = useState<ModoCliente>("existente")
  const [busqueda, setBusqueda] = useState("")
  const [busquedaHecha, setBusquedaHecha] = useState<{ texto: string; resultado: Resultado<ClienteEncontrado[]> } | null>(null)
  const [elegido, setElegido] = useState<ClienteEncontrado | null>(null)
  const [nombre, setNombre] = useState("")
  const [telefono, setTelefono] = useState("")
  const [filas, setFilas] = useState<FilaDeServicio[]>(() =>
    servicioObligatorio ? [filaVacia(catalogo, "fila-inicial")] : []
  )
  const [notas, setNotas] = useState("")
  const [intentoAnotar, setIntentoAnotar] = useState(false)
  // Sala de espera: con quién espera. Por defecto, el más rápido; el servidor vuelve a decidir al guardar.
  const [opcionesDeEspera, setOpcionesDeEspera] = useState<Resultado<OpcionesDeEspera> | null>(null)
  const [espera, setEspera] = useState(ESPERA_AL_MAS_RAPIDO)

  useEffect(() => {
    if (!conEspera) return
    let vigente = true
    void leerOpcionesDeEspera().then((resultado) => {
      if (vigente) setOpcionesDeEspera(resultado)
    })
    return () => {
      vigente = false
    }
  }, [conEspera])

  const textoBuscado = busqueda.trim()
  const debeBuscar = modo === "existente" && !elegido && textoBuscado.length >= LETRAS_PARA_BUSCAR

  // La búsqueda espera a que se deje de escribir, igual que en la agenda. El
  // resultado se guarda con el texto que lo pidió: si llega tarde, de una
  // búsqueda vieja, no se muestra como si fuera de la actual.
  useEffect(() => {
    if (!debeBuscar) return
    let vigente = true
    const espera = setTimeout(async () => {
      const resultado = await buscarClientes(textoBuscado, palabras)
      if (vigente) setBusquedaHecha({ texto: textoBuscado, resultado })
    }, 300)
    return () => {
      vigente = false
      clearTimeout(espera)
    }
  }, [debeBuscar, textoBuscado, palabras])

  const resultadoActual = debeBuscar && busquedaHecha?.texto === textoBuscado ? busquedaHecha.resultado : null
  const buscando = debeBuscar && resultadoActual === null
  const sugerencias = resultadoActual?.ok ? resultadoActual.datos : []
  const avisoDeBusqueda = resultadoActual && !resultadoActual.ok ? resultadoActual.error : ""
  const sinResultados = resultadoActual?.ok === true && sugerencias.length === 0

  // Validación: se calcula siempre, se muestra después del primer intento.
  const validacionDeServicios = lineasDesdeFilas(filas, eligeProfesional, palabras)
  const errorDeCliente =
    modo === "existente"
      ? elegido
        ? null
        : frases.anotar.eligeDeLaLista
      : nombre.trim().length >= LARGO_MINIMO_DEL_NOMBRE
        ? null
        : frases.anotar.escribeElNombre(LARGO_MINIMO_DEL_NOMBRE)
  const errorDeServicios = servicioObligatorio && filas.length === 0 ? frases.servicios.agregaElQueVasAHacer : null
  const mostrarErrores = intentoAnotar

  // Al abrir, el foco va al buscador: es lo primero que se hace. Con un
  // efecto y no con `autoFocus`, para que volver a "Ya es cliente" con las
  // flechas no le robe el foco al grupo de opciones.
  useEffect(() => {
    campoBusqueda.current?.focus()
  }, [])

  const cambiarModo = (nuevo: ModoCliente) => {
    setModo(nuevo)
    // Si la búsqueda no encontró a nadie, lo escrito es casi seguro el nombre;
    // salvo que se haya buscado por teléfono, que no es un nombre.
    if (nuevo === "nuevo" && !nombre && !elegido && /\p{L}/u.test(textoBuscado)) setNombre(textoBuscado.slice(0, LARGO_MAXIMO_DEL_NOMBRE))
  }

  // Elegir un cliente o pasar a uno nuevo saca de la pantalla el botón que se
  // apretó: el foco se lleva a lo que aparece en su lugar, para que no caiga
  // fuera del diálogo.
  const elegirCliente = (cliente: ClienteEncontrado) => {
    setElegido(cliente)
    requestAnimationFrame(() => botonCambiar.current?.focus())
  }

  const anotarComoNuevo = () => {
    cambiarModo("nuevo")
    requestAnimationFrame(() => campoNombre.current?.focus())
  }

  const anotar = (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault()
    setIntentoAnotar(true)
    if (errorDeCliente || errorDeServicios || !validacionDeServicios.ok) return

    onAnotar({
      cliente: modo === "existente" && elegido ? { id: elegido.id } : { nuevo: { nombre, telefono } },
      lineas: validacionDeServicios.lineas,
      notas,
      ...(conEspera && espera !== ESPERA_AL_MAS_RAPIDO && { esperaConId: espera }),
    })
  }

  return (
    <MarcoDeModal
      antetitulo={frases.titulo}
      titulo="Anotar sin reserva"
      // Una clínica espera en una sala: ahí la frase cambia de forma ("Queda esperando en…"), no sólo de palabra.
      descripcion={esRubroDental(rubro) ? frases.anotar.quedaEsperando : frases.anotar.entraEnEspera}
      ancho="lg"
      bloqueado={guardando}
      alCerrar={onCerrar}
      pie={
        <BotonesDelPie formulario={idDelFormulario} onCancelar={onCerrar} guardando={guardando} mientrasGuarda="Anotando">
          Anotar en espera
        </BotonesDelPie>
      }
    >
      <form id={idDelFormulario} onSubmit={anotar} noValidate className="space-y-6">
        {/* ── Cliente ── */}
        <fieldset className="space-y-3">
          <legend className="mb-3 text-sm font-semibold">{frases.anotar.cliente}</legend>

          {/* Las dos opciones lado a lado, la elegida en navy: el borde gris de los campos dice que son controles. */}
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={frases.anotar.yaEsCliente}>
            {(
              [
                { id: "existente", texto: frases.anotar.opcionYaEs, icono: User },
                { id: "nuevo", texto: frases.anotar.opcionNuevo, icono: UserPlus },
              ] as const
            ).map(({ id, texto, icono: Icono }) => (
              <label
                key={id}
                className={cn(
                  "flex h-12 cursor-pointer items-center justify-center gap-2 rounded-campo border px-3 text-center text-sm font-medium squircle",
                  "transition-[border-color,background-color,color] duration-150 ease-suave",
                  ANILLO_DE_LA_OPCION,
                  modo === id ? "border-navy bg-navy text-white" : "border-texto-2 bg-tarjeta text-navy hover:border-navy"
                )}
              >
                <input
                  type="radio"
                  name={`${idBase}-modo`}
                  value={id}
                  checked={modo === id}
                  disabled={guardando}
                  onChange={() => cambiarModo(id)}
                  className="sr-only"
                />
                <Icono className="size-4 shrink-0" aria-hidden="true" strokeWidth={1.75} />
                {texto}
              </label>
            ))}
          </div>

          {modo === "existente" ? (
            elegido ? (
              <div className="flex items-center justify-between gap-3 rounded-campo bg-superficie py-2 pl-4 pr-2 squircle">
                <div className="min-w-0">
                  <p className="text-sm font-medium break-words">{elegido.nombre}</p>
                  {elegido.detalle && <p className="text-xs break-words text-texto-2">{elegido.detalle}</p>}
                </div>
                <Boton
                  ref={botonCambiar}
                  variante="fantasma"
                  tamano="sm"
                  onClick={() => {
                    setElegido(null)
                    requestAnimationFrame(() => campoBusqueda.current?.focus())
                  }}
                  disabled={guardando}
                >
                  Cambiar
                </Boton>
              </div>
            ) : (
              <div>
                <label htmlFor={`${idBase}-buscar`} className={ETIQUETA}>
                  {frases.anotar.buscar}
                </label>
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-texto-2"
                    aria-hidden="true"
                  />
                  <input
                    ref={campoBusqueda}
                    id={`${idBase}-buscar`}
                    type="search"
                    autoComplete="off"
                    value={busqueda}
                    disabled={guardando}
                    placeholder="Nombre, teléfono o correo"
                    aria-describedby={
                      mostrarErrores && errorDeCliente
                        ? `${idBase}-estado-busqueda ${idBase}-error-cliente`
                        : `${idBase}-estado-busqueda`
                    }
                    aria-invalid={mostrarErrores && errorDeCliente ? true : undefined}
                    onChange={(evento) => setBusqueda(evento.target.value)}
                    className={cn(CAMPO, "pl-10", mostrarErrores && errorDeCliente && CAMPO_CON_ERROR)}
                  />
                </div>

                <div id={`${idBase}-estado-busqueda`} aria-live="polite" className="mt-1.5 text-xs text-texto-2">
                  {textoBuscado.length < LETRAS_PARA_BUSCAR && `Escribe al menos ${LETRAS_PARA_BUSCAR} letras para buscar.`}
                  {buscando && "Buscando…"}
                  {sugerencias.length > 0 && frases.anotar.encontrados(sugerencias.length)}
                  {sinResultados && frases.anotar.sinResultados}
                </div>

                {avisoDeBusqueda && (
                  <Aviso tono="error" rol="alert" className="mt-2">
                    {avisoDeBusqueda}
                  </Aviso>
                )}

                {sugerencias.length > 0 && (
                  <ul className="mt-2 max-h-56 divide-y divide-borde overflow-y-auto rounded-campo bg-tarjeta inset-ring-1 inset-ring-borde squircle">
                    {sugerencias.map((cliente) => (
                      <li key={cliente.id}>
                        <button
                          type="button"
                          onClick={() => elegirCliente(cliente)}
                          disabled={guardando}
                          className={cn(
                            "flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors duration-150 ease-suave hover:bg-superficie",
                            ANILLO_HACIA_ADENTRO
                          )}
                        >
                          <User className="size-4 shrink-0 text-texto-2" aria-hidden="true" strokeWidth={1.75} />
                          <span className="min-w-0">
                            <span className="block text-sm font-medium break-words">{cliente.nombre}</span>
                            {cliente.detalle && (
                              <span className="block text-xs break-words text-texto-2">{cliente.detalle}</span>
                            )}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                {sinResultados && (
                  <Boton variante="enlace" tamano="sm" onClick={anotarComoNuevo} disabled={guardando} className="mt-1">
                    {frases.anotar.anotarComoNuevo}
                  </Boton>
                )}
              </div>
            )
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* El tope se dice al acercarse (QA#16): `maxLength` solo cortaba sin avisar. */}
              <div>
                <CampoFormulario
                  ref={campoNombre}
                  id={`${idBase}-nombre`}
                  etiqueta="Nombre"
                  value={nombre}
                  maxLength={LARGO_MAXIMO_DEL_NOMBRE}
                  autoComplete="off"
                  required
                  disabled={guardando}
                  error={mostrarErrores && errorDeCliente ? errorDeCliente : undefined}
                  aria-describedby={
                    mostrarErrores && errorDeCliente
                      ? `${idBase}-nombre-error ${idBase}-nombre-largo`
                      : `${idBase}-nombre-largo`
                  }
                  onChange={(evento) => setNombre(evento.target.value)}
                  icono={<User className="h-4 w-4" aria-hidden="true" />}
                />
                <p id={`${idBase}-nombre-largo`} className="mt-1.5 text-xs text-texto-2 empty:hidden">
                  {avisoDeLargo(nombre.length, LARGO_MAXIMO_DEL_NOMBRE)}
                </p>
                {/* Se anuncia sólo al llegar al tope: contar letra por letra interrumpiría. */}
                <span aria-live="polite" className="sr-only">
                  {nombre.length >= LARGO_MAXIMO_DEL_NOMBRE ? avisoDeLargo(nombre.length, LARGO_MAXIMO_DEL_NOMBRE) : ""}
                </span>
              </div>
              <CampoFormulario
                etiqueta="Teléfono (opcional)"
                type="tel"
                value={telefono}
                maxLength={LARGO_MAXIMO_DEL_TELEFONO}
                autoComplete="off"
                disabled={guardando}
                onChange={(evento) => setTelefono(evento.target.value)}
              />
            </div>
          )}

          {mostrarErrores && errorDeCliente && modo === "existente" && (
            <p id={`${idBase}-error-cliente`} className={ERROR_DE_CAMPO}>
              {errorDeCliente}
            </p>
          )}
        </fieldset>

        {/* ── Servicios ── */}
        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold">{frases.servicios.titulo}</legend>
          <p className="text-sm text-texto-2">
            {servicioObligatorio
              ? frases.servicios.agregaElQueVasAHacer
              : "Opcional: si todavía no se sabe, se agregan después desde la tarjeta."}
          </p>
          <EditorDeServicios
            filas={filas}
            catalogo={catalogo}
            eligeProfesional={eligeProfesional}
            puedeConfigurarServicios={puedeConfigurarServicios}
            errores={mostrarErrores && !validacionDeServicios.ok ? validacionDeServicios.errores : {}}
            deshabilitado={guardando}
            onCambiar={setFilas}
          />
          {mostrarErrores && errorDeServicios && <p className={ERROR_DE_CAMPO}>{errorDeServicios}</p>}
        </fieldset>

        {/* ── Sala de espera: con quién espera ── */}
        {conEspera && (
          <SelectorDeEspera opciones={opcionesDeEspera} valor={espera} alCambiar={setEspera} deshabilitado={guardando} modo="llegada" />
        )}

        {/* ── Notas ── */}
        <div>
          <label htmlFor={`${idBase}-notas`} className={ETIQUETA}>
            Notas (opcional)
          </label>
          <textarea
            id={`${idBase}-notas`}
            value={notas}
            maxLength={LARGO_MAXIMO_DE_LAS_NOTAS}
            disabled={guardando}
            onChange={(evento) => setNotas(evento.target.value)}
            placeholder="Ej.: prefiere que la atienda Carla"
            className={cn(CAMPO, "resize-none h-20")}
          />
        </div>

        {mostrarErrores && (errorDeCliente || errorDeServicios || !validacionDeServicios.ok) && (
          <Aviso tono="error" rol="alert">
            Revisa lo marcado antes de anotar.
          </Aviso>
        )}
        {aviso && (
          <Aviso tono="error" rol="alert">
            {aviso}
          </Aviso>
        )}
      </form>
    </MarcoDeModal>
  )
}
