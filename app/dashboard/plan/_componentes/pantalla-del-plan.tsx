"use client"

import { useId, useState } from "react"
import { useRouter } from "next/navigation"
import { useSession } from "next-auth/react"
import { AnimatePresence, useReducedMotion } from "framer-motion"
import { CalendarClock, Gift } from "lucide-react"
import { Boton } from "@/components/comunes/boton"
import { CuadroDeIcono } from "@/components/comunes/icono-de-modulo"
import { Aviso } from "@/components/panel/aviso"
import { TARJETA_DEL_PANEL, RELLENO_DE_TARJETA } from "@/components/panel/estilos"
import { ModalConfirmar } from "@/components/panel/modal-confirmar"
import { canjearCodigo, darDeBaja, ESPERA_MINIMA_DEL_CANJE_MS, esperarAlMenos, type CanjeHecho } from "../_cliente"
import { FRASES, fechaLarga, montoMensual, vistaDelPlan, type DatosDelPlan } from "../_vista"
import { CalculadoraDePlan } from "./calculadora-de-plan"
import { CanjeDeCodigo } from "./canje-de-codigo"
import { PantallaDeBienvenida, PantallaDeCargaDelCanje } from "./pantallas-del-canje"

/**
 * «Activar mi plan», sólo para la dueña (`page.tsx`). Según el estado del
 * negocio (`vistaDelPlan`) cuenta dónde está y qué puede hacer:
 *
 * - en prueba o sin acceso: calcula el plan, paga con tarjeta y, abajo,
 *   «¿Tienes algún código?»;
 * - con un código: «Tu plan Equipo gratis hasta…», sin baja, y activar el de pago;
 * - pagando: cuándo se renueva y «Dar de baja» (con confirmación);
 * - con el pago fallido: cuántos días quedan para actualizar la tarjeta.
 *
 * Al canjear un código se ve una pantalla de carga completa (al menos 1,2 s,
 * salvo con «reducir movimiento»), después la bienvenida. La sesión se renueva
 * con `update()` para que el panel vea el plan nuevo y se quite el modo sólo lectura.
 */
export function PantallaDelPlan({ datos }: { datos: DatosDelPlan }) {
  const idDelCodigo = useId()
  const router = useRouter()
  const { update } = useSession()
  const sinMovimiento = useReducedMotion()

  const [codigoAbierto, setCodigoAbierto] = useState(false)
  const [canjeando, setCanjeando] = useState(false)
  const [errorDelCanje, setErrorDelCanje] = useState("")
  const [bienvenida, setBienvenida] = useState<CanjeHecho | null>(null)

  const [bajaAbierta, setBajaAbierta] = useState(false)
  const [dandoDeBaja, setDandoDeBaja] = useState(false)
  const [errorDeBaja, setErrorDeBaja] = useState("")
  const [bajaDada, setBajaDada] = useState(false)

  const vista = bajaDada ? "baja-dada" : vistaDelPlan(datos)
  const { acceso, suscripcion, zona } = datos
  /** Lo pagado: cuándo se renueva o hasta cuándo sigue tras la baja. */
  const finDelPeriodo = suscripcion?.periodoHasta ?? acceso.hasta
  /** Hasta cuándo dura lo que tiene sin pagar (prueba, gracia inicial o código): el fin real del acceso. */
  const finSinPagar = vista === "con-codigo" ? datos.pruebaTerminaEl : acceso.hasta

  const canjear = async (codigo: string) => {
    setErrorDelCanje("")
    setCanjeando(true)
    // La pantalla de carga se ve al menos 1,2 s aunque el servidor responda antes: se siente el momento.
    // Con «reducir movimiento» no se alarga a propósito.
    const pedido = canjearCodigo(codigo)
    const resultado = await (sinMovimiento ? pedido : esperarAlMenos(pedido, ESPERA_MINIMA_DEL_CANJE_MS))
    if (!resultado.ok) {
      setCanjeando(false)
      setErrorDelCanje(resultado.error)
      return
    }
    // El plan ya quedó guardado: si la sesión no se puede renovar ahora, el panel la toma en su próxima revisión.
    try {
      await update()
    } catch {
      // Sin red a esta altura: nada que deshacer.
    }
    setCanjeando(false)
    setBienvenida(resultado.datos)
  }

  const irAlPanel = () => {
    router.push("/dashboard")
    router.refresh()
  }

  const confirmarBaja = async () => {
    setErrorDeBaja("")
    setDandoDeBaja(true)
    const resultado = await darDeBaja()
    setDandoDeBaja(false)
    if (!resultado.ok) return setErrorDeBaja(resultado.error)
    setBajaAbierta(false)
    setBajaDada(true)
    router.refresh()
  }

  const puedeCanjear = vista === "en-prueba" || vista === "sin-acceso" || vista === "sin-cobro" || vista === "baja-dada"
  const muestraCalculadora = vista !== "pagado"

  return (
    <div className="space-y-5">
      {/* El estado en el que está el negocio. */}
      {vista === "sin-acceso" && (
        <Aviso tono="atencion" titulo={FRASES.sinAcceso.titulo(acceso.vencio)}>
          {FRASES.sinAcceso.detalle}
        </Aviso>
      )}

      {vista === "pago-fallido" && (
        <Aviso tono="atencion" titulo={FRASES.pagoFallido.titulo}>
          {FRASES.pagoFallido.detalle(suscripcion?.diasDeGracia ?? acceso.diasRestantes ?? 0)}
        </Aviso>
      )}

      {vista === "en-prueba" && acceso.hasta && (
        <Aviso tono="info">{FRASES.enPrueba(acceso.diasRestantes ?? 0, fechaLarga(acceso.hasta, zona))}</Aviso>
      )}

      {vista === "sin-cobro" && <Aviso tono="info">{FRASES.sinCobro}</Aviso>}

      {vista === "con-codigo" && (
        <section className={`${TARJETA_DEL_PANEL} ${RELLENO_DE_TARJETA}`} aria-labelledby="titulo-con-codigo">
          <div className="flex items-start gap-3">
            <CuadroDeIcono icono={Gift} color="turquesa" />
            <div className="min-w-0">
              <h2 id="titulo-con-codigo" className="font-serif text-xl font-medium tracking-[-0.3px]">
                {FRASES.conCodigo.titulo}
              </h2>
              <p className="mt-1 font-medium">{FRASES.conCodigo.detalle(fechaLarga(datos.pruebaTerminaEl, zona))}</p>
              <p className="mt-1 text-sm text-texto-2">{FRASES.conCodigo.aviso}</p>
            </div>
          </div>
        </section>
      )}

      {(vista === "pagado" || vista === "baja-dada") && suscripcion && (
        <section className={`${TARJETA_DEL_PANEL} ${RELLENO_DE_TARJETA}`} aria-labelledby="titulo-pagado">
          <div className="flex items-start gap-3">
            <CuadroDeIcono icono={CalendarClock} color="azul" />
            <div className="min-w-0">
              <h2 id="titulo-pagado" className="font-serif text-xl font-medium tracking-[-0.3px]">
                {FRASES.pagado.titulo(suscripcion.plan)}
              </h2>
              {vista === "pagado" ? (
                <>
                  <p className="mt-1 font-medium">{FRASES.pagado.renueva(suscripcion.plan, finDelPeriodo ? fechaLarga(finDelPeriodo, zona) : "")}</p>
                  <p className="mt-1 text-sm text-texto-2">{montoMensual(suscripcion.plan, suscripcion.personas)}</p>
                </>
              ) : (
                <p className="mt-1 font-medium">{FRASES.baja.dadaDeBaja(finDelPeriodo ? fechaLarga(finDelPeriodo, zona) : "")}</p>
              )}
            </div>
          </div>

          {bajaDada && (
            <Aviso tono="listo" rol="status" className="mt-4">
              {FRASES.baja.listo}
            </Aviso>
          )}

          {vista === "pagado" && (
            <div className="mt-5">
              <Boton variante="secundario" onClick={() => setBajaAbierta(true)}>
                {FRASES.pagado.boton}
              </Boton>
            </div>
          )}
        </section>
      )}

      {muestraCalculadora && (
        <CalculadoraDePlan
          // Al volver a activar tras una baja o al cambiar de pantalla se parte de lo que ya tenía.
          key={vista}
          planInicial={suscripcion?.plan ?? datos.planDelNegocio}
          personasIniciales={suscripcion?.personas ?? datos.personasSugeridas}
          textoDelBoton={
            vista === "pago-fallido"
              ? FRASES.pagoFallido.boton
              : vista === "con-codigo"
                ? FRASES.conCodigo.boton
                : vista === "baja-dada"
                  ? FRASES.baja.volver
                  : undefined
          }
          aviso={
            vista === "pago-fallido"
              ? FRASES.pagoFallido.otraTarjeta
              : vista === "baja-dada" && finDelPeriodo
                ? FRASES.activar.seCobraHoy(fechaLarga(finDelPeriodo, zona))
                : (vista === "con-codigo" || vista === "en-prueba") && finSinPagar
                  ? FRASES.activar.seCobraHoy(fechaLarga(finSinPagar, zona))
                  : undefined
          }
        />
      )}

      {puedeCanjear && (
        <div>
          <button
            type="button"
            aria-expanded={codigoAbierto}
            aria-controls={idDelCodigo}
            onClick={() => setCodigoAbierto((abierto) => !abierto)}
            className="inline-flex min-h-11 items-center rounded-md px-1 text-sm font-medium underline decoration-[1.5px] underline-offset-4 anillo-foco"
          >
            {FRASES.activar.tienesCodigo}
          </button>
          {codigoAbierto && (
            <div id={idDelCodigo} className={`mt-3 ${TARJETA_DEL_PANEL} ${RELLENO_DE_TARJETA}`}>
              <CanjeDeCodigo
                trabajando={canjeando}
                error={errorDelCanje}
                alCanjear={canjear}
                alCerrar={() => setCodigoAbierto(false)}
                alEscribir={() => setErrorDelCanje("")}
              />
            </div>
          )}
        </div>
      )}

      <AnimatePresence>
        {bajaAbierta && (
          <ModalConfirmar
            titulo={FRASES.baja.titulo}
            descripcion={FRASES.baja.detalle(finDelPeriodo ? fechaLarga(finDelPeriodo, zona) : "la fecha en que termina tu período")}
            textoConfirmar={FRASES.baja.confirmar}
            textoCancelar={FRASES.baja.cancelar}
            peligro
            trabajando={dandoDeBaja}
            aviso={errorDeBaja}
            onConfirmar={confirmarBaja}
            onCerrar={() => setBajaAbierta(false)}
          />
        )}
      </AnimatePresence>

      {canjeando && <PantallaDeCargaDelCanje />}
      {bienvenida && !canjeando && (
        <PantallaDeBienvenida meses={bienvenida.meses} hasta={bienvenida.hasta} zona={zona} alIrAlPanel={irAlPanel} />
      )}
    </div>
  )
}
