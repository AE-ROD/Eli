"use client"

import { Esqueleto } from "@/components/comunes/esqueleto"
import { useRubroDelPanel } from "@/components/panel/contexto-rubro"
import { formatearMonto } from "@/lib/dinero"
import { cn } from "@/lib/utils"
import { vocabularioDe } from "@/lib/vocabulario"
import { puedeVerIngresos, type EstadisticasDelPanel } from "../_datos"

/**
 * Las tres cifras del inicio en el celular, chicas y en fila, arriba de todo:
 * las horas de hoy, lo cobrado este mes (o, para quien no ve la facturación,
 * los clientes nuevos del mes) y el total de clientes. Son las mismas cifras de
 * las tarjetas grandes del computador (`EstadisticasDelNegocio`), que en el
 * celular no se dibujan. Mientras cargan, la cifra va en gris: nunca un cero
 * que no es cierto.
 */
export function NumerosDelDia({ estadisticas, className }: { estadisticas: EstadisticasDelPanel | null; className?: string }) {
  const { cita, cliente } = vocabularioDe(useRubroDelPanel()).palabras
  const conIngresos = puedeVerIngresos(estadisticas)

  // Mientras llegan, un bloque gris con la altura de la cifra (text-lg, leading-tight).
  const cargando = (
    <>
      <span className="sr-only">Cargando</span>
      <Esqueleto className="h-[22px] w-12 rounded-campo" />
    </>
  )

  const numeros = [
    { valor: estadisticas ? estadisticas.citasHoy : cargando, texto: `${cita.plural} hoy` },
    conIngresos
      ? { valor: estadisticas ? formatearMonto(estadisticas.ingresosMes ?? 0) : cargando, texto: "cobrado este mes" }
      : { valor: estadisticas ? estadisticas.clientesNuevosMes : cargando, texto: "nuevos este mes" },
    { valor: estadisticas ? estadisticas.totalClientes : cargando, texto: `${cliente.plural} en total` },
  ]

  return (
    <dl aria-busy={!estadisticas || undefined} className={cn("grid grid-cols-3 gap-2", className)}>
      {numeros.map((numero) => (
        <div key={numero.texto} className="flex min-w-0 flex-col rounded-[16px] bg-tarjeta px-2.5 py-2.5 shadow-sm squircle">
          <dt className="text-xs leading-snug text-texto-2">{numero.texto}</dt>
          {/* Un monto largo ("$1.250.000"), un punto más chico para que entre en una línea. */}
          <dd
            className={cn(
              "-order-1 text-lg leading-tight font-semibold wrap-anywhere tabular-nums",
              typeof numero.valor !== "object" && String(numero.valor).length > 8 && "text-base"
            )}
          >
            {numero.valor}
          </dd>
        </div>
      ))}
    </dl>
  )
}
