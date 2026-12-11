import type { ReactNode } from "react"
import { TARJETA_DEL_PANEL } from "@/components/panel/estilos"
import { formatearMonto } from "@/lib/dinero"
import { fechaYHora } from "@/lib/exportar"
import { nombreDeMedio } from "@/lib/medios-de-pago"
import { periodoParaLeer } from "@/lib/periodos-de-liquidacion"
import { nombreDelMes, type MontoPorMedio, type ResumenDelMes } from "@/lib/reporte-del-contador"
import { cn } from "@/lib/utils"
import { conMayuscula, type PalabrasDelRubro } from "@/lib/vocabulario"

/** Un monto guardado en centavos, para leer: `$8.000`, `-$500`. */
const pesos = (centavos: number) => formatearMonto(centavos / 100)

const plural = (cantidad: number, uno: string, varios: string) => `${cantidad} ${cantidad === 1 ? uno : varios}`

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="space-y-2 print:space-y-1 print:break-inside-avoid">
      <h3 className="font-serif text-lg text-navy print:text-base">{titulo}</h3>
      {children}
    </section>
  )
}

function Fila({ texto, monto, fuerte, tenue }: { texto: ReactNode; monto: string; fuerte?: boolean; tenue?: boolean }) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-4 border-b border-borde/60 py-1.5 text-sm print:py-px print:text-[12px]",
        fuerte && "font-medium",
        tenue && "text-texto-2"
      )}
    >
      <dt>{texto}</dt>
      <dd className="shrink-0 tabular-nums">{monto}</dd>
    </div>
  )
}

function PorMedio({ medios }: { medios: readonly MontoPorMedio[] }) {
  if (medios.length === 0) return null
  return (
    <dl>
      {medios.map((medio) => (
        <Fila key={medio.medio} texto={medio.nombre} monto={pesos(medio.cents)} tenue />
      ))}
    </dl>
  )
}

function Nota({ children }: { children: ReactNode }) {
  return <p className="text-xs text-texto-2 print:text-[11px]">{children}</p>
}

interface PropsDeHoja {
  resumen: ResumenDelMes
  negocio: string
  zona: string
  palabras: PalabrasDelRubro
  /** Clínica dental: sin paquetes ni propinas, salvo que el mes tenga plata en ellos. */
  clinica: boolean
  enCurso: boolean
}

/**
 * El resumen del mes para el contador, en una hoja imprimible. Sólo lee lo
 * que ya viene sumado (`resumirMes`): no calcula nada. En una clínica dental
 * las filas de paquetes y propinas no salen si el mes no tuvo nada en ellas.
 */
export function HojaDelContador({ resumen, negocio, zona, palabras, clinica, enCurso }: PropsDeHoja) {
  const { ingresos, ventas, paquetes, propinas, pagosAProfesionales: pagos, cierresDeCaja } = resumen
  const verPaquetes = !clinica || paquetes.vendidos > 0 || paquetes.devoluciones > 0
  const verPropinas = !clinica || propinas.cantidad > 0

  return (
    <article data-hoja className={cn(TARJETA_DEL_PANEL, "space-y-5 p-4 sm:p-8 print:space-y-3 print:p-0 print:shadow-none")}>
      <header className="space-y-1">
        <p className="text-sm text-texto-2 print:text-[12px]">{negocio}</p>
        <h2 className="titulo-3 font-serif text-balance print:text-2xl">Resumen para el contador · {nombreDelMes(resumen.mes)}</h2>
        <p className="text-xs text-texto-2 print:text-[11px]">
          Montos en pesos, tal como se cobraron. Eli no los separa en neto e IVA: cada negocio decide cómo lo trata.
          {enCurso ? " Mes en curso: todavía no termina, así que las cifras pueden cambiar." : ""}
        </p>
      </header>

      {resumen.sinMovimientos && (
        <p className="rounded-boton bg-superficie p-3 text-sm print:bg-transparent print:p-0">
          Este mes no hubo movimientos para informar: todo está en $0.
        </p>
      )}

      <Seccion titulo="Ingresos cobrados">
        <dl>
          <Fila texto="Total cobrado en el mes" monto={pesos(ingresos.totalCents)} fuerte />
          <Fila texto={`${plural(ingresos.atenciones, "atención cobrada", "atenciones cobradas")}`} monto="" tenue />
        </dl>
        <p className="pt-1 text-sm font-medium print:text-[12px]">Cómo se pagó</p>
        <PorMedio medios={ingresos.porMedio} />
        {ingresos.porMedio.length === 0 && <Nota>No hubo cobros este mes.</Nota>}
        <p className="pt-1 text-sm font-medium print:text-[12px]">Qué se vendió</p>
        <dl>
          <Fila texto={conMayuscula(palabras.servicio.plural)} monto={pesos(ventas.serviciosCents)} tenue />
          <Fila texto="Productos" monto={pesos(ventas.productosCents)} tenue />
          {verPaquetes && <Fila texto="Paquetes de sesiones vendidos" monto={pesos(ventas.paquetesCents)} tenue />}
          {ventas.otrosCents !== 0 && <Fila texto="Otros (diferencia sin clasificar)" monto={pesos(ventas.otrosCents)} tenue />}
          {verPaquetes && paquetes.devoluciones > 0 && (
            <Fila texto="Menos: devoluciones de paquetes" monto={pesos(-paquetes.devueltoCents)} tenue />
          )}
        </dl>
        <Nota>
          El total no cuenta las propinas, ni las sesiones que se pagaron con un paquete (ese dinero ya se cobró cuando se vendió el paquete).
        </Nota>
      </Seccion>

      {verPaquetes && (
        <Seccion titulo="Paquetes de sesiones">
          <dl>
            <Fila
              texto={`Vendidos: ${plural(paquetes.vendidos, "paquete", "paquetes")}`}
              monto={pesos(paquetes.vendidosCents)}
            />
            <Fila
              texto={`Devueltos: ${plural(paquetes.devoluciones, "paquete", "paquetes")}`}
              monto={paquetes.devoluciones > 0 ? pesos(-paquetes.devueltoCents) : pesos(0)}
            />
          </dl>
          <PorMedio medios={paquetes.devueltoPorMedio.map((medio) => ({ ...medio, nombre: `Devuelto por ${medio.nombre.toLocaleLowerCase("es")}`, cents: -medio.cents }))} />
          <Nota>
            Las sesiones usadas de paquetes no son ingreso del día: el paquete ya se cobró al venderlo.
          </Nota>
        </Seccion>
      )}

      {verPropinas && (
        <Seccion titulo="Propinas">
          <dl>
            <Fila texto={`Total de propinas (${plural(propinas.cantidad, "propina", "propinas")})`} monto={pesos(propinas.totalCents)} fuerte />
          </dl>
          <PorMedio medios={propinas.porMedio} />
          <Nota>No son ingreso del negocio: van al profesional, por eso están aparte.</Nota>
        </Seccion>
      )}

      {pagos && (
        <Seccion titulo={`Pagado a ${palabras.profesional.plural}`}>
          <dl>
            <Fila
              texto={`Pagado en el mes (${plural(pagos.pagado.cantidad, "liquidación", "liquidaciones")})`}
              monto={pesos(pagos.pagado.totalCents)}
              fuerte
            />
          </dl>
          {pagos.pagado.liquidaciones.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm print:text-[12px]">
                <thead className="text-xs text-texto-2 print:text-[11px]">
                  <tr>
                    <th scope="col" className="py-1 pr-3 font-medium">{conMayuscula(palabras.profesional.singular)}</th>
                    <th scope="col" className="py-1 pr-3 font-medium">Período</th>
                    <th scope="col" className="py-1 pr-3 font-medium">Pagado el</th>
                    <th scope="col" className="py-1 pr-3 font-medium">Medio</th>
                    <th scope="col" className="py-1 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {pagos.pagado.liquidaciones.map((pago) => (
                    <tr key={pago.id} className="border-t border-borde/60 print:break-inside-avoid">
                      <td className="py-1 pr-3">{pago.nombre}</td>
                      <td className="py-1 pr-3">{periodoParaLeer(pago.desde, pago.hasta)}</td>
                      <td className="py-1 pr-3">{fechaYHora(pago.pagadaAt, zona)}</td>
                      <td className="py-1 pr-3">{pago.medioDePago ? nombreDeMedio(pago.medioDePago) : "—"}</td>
                      <td className="py-1 text-right tabular-nums">{pesos(pago.totalCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {pagos.pagado.porProfesional.length > 1 && (
            <>
              <p className="pt-1 text-sm font-medium print:text-[12px]">Total por {palabras.profesional.singular}</p>
              <dl>
                {pagos.pagado.porProfesional.map((persona) => (
                  <Fila key={persona.clave} texto={persona.nombre} monto={pesos(persona.totalCents)} tenue />
                ))}
              </dl>
            </>
          )}
          <dl>
            <Fila
              texto={`Pendiente al terminar el mes (${plural(pagos.pendiente.cantidad, "liquidación cerrada", "liquidaciones cerradas")} sin pagar)`}
              monto={pesos(pagos.pendiente.totalCents)}
              fuerte
            />
            {pagos.pendiente.porProfesional.map((persona) => (
              <Fila key={persona.clave} texto={persona.nombre} monto={pesos(persona.totalCents)} tenue />
            ))}
          </dl>
          <Nota>
            Son montos ya cerrados en Liquidaciones, tal como quedaron. Lo que se generó y todavía no se liquidó no está acá.
          </Nota>
        </Seccion>
      )}

      <Seccion titulo="Cierres de caja">
        <dl>
          <Fila texto={plural(cierresDeCaja.cantidad, "cierre en el mes", "cierres en el mes")} monto="" />
          <Fila
            texto="Diferencia total entre lo contado y lo esperado en efectivo"
            monto={pesos(cierresDeCaja.diferenciaCents)}
            tenue
          />
        </dl>
        <Nota>Negativo: faltó efectivo. Positivo: sobró.</Nota>
      </Seccion>

      <footer className="border-t border-borde pt-3 text-xs text-texto-2 print:text-[11px]">
        Eli registra lo cobrado, no emite boletas ni facturas. Este resumen es para tu contador.
      </footer>
    </article>
  )
}
