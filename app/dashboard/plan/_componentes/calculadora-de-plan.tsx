"use client"

import { useId, useState } from "react"
import { CreditCard, ShieldCheck } from "lucide-react"
import { Boton } from "@/components/comunes/boton"
import { CampoFormulario } from "@/components/comunes/campo-formulario"
import { Aviso } from "@/components/panel/aviso"
import { TARJETA_DEL_PANEL, RELLENO_DE_TARJETA } from "@/components/panel/estilos"
import { descripcionDePlan, nombreDePlan, PLANES, type PlanId } from "@/lib/planes"
import { calcularPrecio, formatearPesos, PERSONAS_INCLUIDAS_EQUIPO, PRECIO_PERSONA_ADICIONAL } from "@/lib/precios"
import { cn } from "@/lib/utils"
import { iniciarPago } from "../_cliente"
import { FRASES } from "../_vista"

interface PropsDeCalculadora {
  planInicial: PlanId
  personasIniciales: number
  /** El texto del botón: «Pagar con tarjeta», o «Pagar con otra tarjeta». */
  textoDelBoton?: string
  /** Una línea junto al botón sobre cuándo se cobra (por ejemplo, que el primer cobro es hoy). */
  aviso?: string
}

const MAXIMO_DE_PERSONAS = 200

/**
 * El plan y las personas que atienden, con el precio de cada mes más IVA
 * (`calcularPrecio`, `lib/precios.ts`), y «Pagar con tarjeta»: pide la dirección
 * de pago a `POST /api/suscripcion/iniciar` y lleva a la persona hasta allá. La
 * tarjeta se escribe en la página de la pasarela, nunca en Eli.
 */
export function CalculadoraDePlan({ planInicial, personasIniciales, textoDelBoton = FRASES.activar.pagar, aviso }: PropsDeCalculadora) {
  const idDeLaLeyenda = useId()
  const [plan, setPlan] = useState<PlanId>(planInicial)
  const [personasTexto, setPersonasTexto] = useState(String(Math.max(1, personasIniciales)))
  const [yendo, setYendo] = useState(false)
  const [error, setError] = useState("")

  const escrito = Number(personasTexto)
  const personasValidas = Number.isInteger(escrito) && escrito >= 1 && escrito <= MAXIMO_DE_PERSONAS
  const personas = plan === "independiente" ? 1 : personasValidas ? escrito : null
  const precio = personas === null ? null : calcularPrecio(personas, plan)

  const pagar = async () => {
    if (yendo || personas === null) return
    setError("")
    setYendo(true)
    const resultado = await iniciarPago(plan, personas)
    if (resultado.ok) {
      // Se queda cargando: la página de la pasarela toma la pantalla.
      window.location.assign(resultado.datos.urlDePago)
      return
    }
    setYendo(false)
    setError(resultado.error)
  }

  return (
    <section aria-labelledby={idDeLaLeyenda} className={cn(TARJETA_DEL_PANEL, RELLENO_DE_TARJETA)}>
      <h2 id={idDeLaLeyenda} className="font-serif text-xl font-medium tracking-[-0.3px]">
        {FRASES.activar.encabezado}
      </h2>

      <fieldset className="mt-4">
        <legend className="text-sm font-medium">{FRASES.activar.plan}</legend>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          {PLANES.map((id) => (
            <label
              key={id}
              className={cn(
                "flex min-h-14 cursor-pointer items-start gap-3 rounded-campo p-3.5 inset-ring-1 squircle transition-colors duration-150 ease-suave has-[:focus-visible]:anillo-foco",
                plan === id ? "bg-superficie inset-ring-navy" : "inset-ring-borde hover:bg-superficie"
              )}
            >
              <input
                type="radio"
                name="plan"
                value={id}
                checked={plan === id}
                onChange={() => setPlan(id)}
                className="mt-1 size-4 accent-navy"
              />
              <span>
                <span className="block font-medium">{nombreDePlan(id)}</span>
                <span className="block text-[13px] text-texto-2">{descripcionDePlan(id)}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {plan === "equipo" && (
        <div className="mt-4 max-w-xs">
          <CampoFormulario
            etiqueta={FRASES.activar.personas}
            type="number"
            inputMode="numeric"
            min={1}
            max={MAXIMO_DE_PERSONAS}
            value={personasTexto}
            onChange={(evento) => setPersonasTexto(evento.target.value)}
            error={personasValidas ? undefined : `Escribe un número entre 1 y ${MAXIMO_DE_PERSONAS}`}
          />
        </div>
      )}
      <p className="mt-2 text-[13px] text-texto-2">{FRASES.activar.ayudaPersonas(plan)}</p>

      <div className="mt-5 rounded-campo bg-superficie p-4 squircle" aria-live="polite">
        <p className="text-[13px] text-texto-2">{FRASES.activar.total}</p>
        {precio ? (
          <>
            <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
              <span className="text-3xl font-medium tabular-nums">{formatearPesos(precio.total)}</span>
              <span className="text-sm text-texto-2">+ IVA</span>
            </p>
            {precio.adicionales > 0 && (
              <p className="mt-1 text-[13px] text-texto-2">
                {formatearPesos(precio.montoBase)} del plan ({PERSONAS_INCLUIDAS_EQUIPO} personas) y {precio.adicionales}{" "}
                {precio.adicionales === 1 ? "persona más" : "personas más"} a {formatearPesos(PRECIO_PERSONA_ADICIONAL)} cada una.
              </p>
            )}
          </>
        ) : (
          <p className="mt-1 text-sm">Revisa cuántas personas atienden.</p>
        )}
        <p className="mt-2 text-[13px] text-texto-2">{FRASES.activar.iva}</p>
      </div>

      {error && (
        <Aviso className="mt-4" rol="alert">
          {error}
        </Aviso>
      )}

      <div className="mt-5 flex flex-col gap-3">
        {aviso && <p className="text-sm font-medium">{aviso}</p>}
        <Boton
          tamano="lg"
          icono={<CreditCard />}
          cargando={yendo}
          aria-disabled={personas === null ? true : undefined}
          onClick={pagar}
          className="w-full sm:w-auto sm:self-start"
        >
          {textoDelBoton}
        </Boton>
        <p className="flex items-start gap-2 text-[13px] text-texto-2">
          <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} />
          {FRASES.activar.tarjetaSegura}
        </p>
      </div>
    </section>
  )
}
