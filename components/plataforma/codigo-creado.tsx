"use client"

import { Boton } from "@/components/comunes/boton"
import { Aviso } from "@/components/panel/aviso"
import { RELLENO_DE_TARJETA, TARJETA_DEL_PANEL } from "@/components/panel/estilos"
import { diaLargo, mensajeParaEnviarElCodigo, textoDeMeses } from "@/lib/plataforma-textos"
import { cn } from "@/lib/utils"
import { BotonCopiar } from "./copiar-texto"
import type { Codigo } from "./datos"

/**
 * El código recién creado, en grande, con el mensaje listo para mandarlo. Se
 * muestra una vez, al crearlo; después sigue en la lista.
 */
export function CodigoCreado({ codigo, alCerrar }: { codigo: Codigo; alCerrar: () => void }) {
  const mensaje = mensajeParaEnviarElCodigo(codigo.codigo, codigo.meses, codigo.venceCanjeEn)

  return (
    <section
      aria-labelledby="codigo-creado-titulo"
      className={cn(TARJETA_DEL_PANEL, RELLENO_DE_TARJETA, "space-y-4 ring-2 ring-lima")}
    >
      <div>
        <h2 id="codigo-creado-titulo" className="font-serif text-xl text-navy">
          Código creado para {codigo.etiqueta}
        </h2>
        <p className="text-sm text-texto-2">
          {textoDeMeses(codigo.meses)} del plan Equipo. Se puede canjear hasta el {diaLargo(codigo.venceCanjeEn)}, una sola vez.
        </p>
      </div>

      <p
        data-testid="codigo-creado"
        className="rounded-boton bg-superficie px-4 py-4 text-center font-mono text-xl font-semibold tracking-wide break-all text-navy select-all escritorio:text-3xl"
      >
        {codigo.codigo}
      </p>
      <BotonCopiar texto={codigo.codigo} etiqueta="Copiar código" variante="primario" />

      <div className="space-y-2">
        <p className="text-sm font-medium text-navy">Mensaje para mandárselo</p>
        <p className="rounded-boton border border-borde px-4 py-3 text-sm leading-relaxed text-pretty text-navy select-all">{mensaje}</p>
        <BotonCopiar texto={mensaje} etiqueta="Copiar mensaje" />
      </div>

      <Aviso tono="info">Este código también queda en la lista de abajo, por si lo necesitas de nuevo.</Aviso>

      <Boton variante="fantasma" tamano="sm" className="min-h-11" onClick={alCerrar}>
        Cerrar
      </Boton>
    </section>
  )
}
