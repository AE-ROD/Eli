/**
 * Lo que oye el lector de pantalla mientras una pantalla del panel carga: el
 * esqueleto se ve pero no se lee (es decorativo), así que cada `loading.tsx`
 * dice aquí, en una frase, qué está llegando. Texto neutro: el `loading.tsx`
 * se dibuja en el servidor, antes de saber el rubro del negocio.
 */
export const FRASES_DE_CARGA = {
  panel: "Cargando…",
  inicio: "Cargando el inicio",
  agenda: "Cargando la agenda",
  tablero: "Cargando el tablero",
  clientes: "Cargando los clientes",
  ficha: "Cargando la ficha del cliente",
  importar: "Cargando la importación de clientes",
  equipo: "Cargando el equipo",
  configuracion: "Cargando la configuración",
  reportes: "Cargando los reportes",
  contador: "Cargando el informe para el contador",
  caja: "Cargando la caja",
  liquidaciones: "Cargando las liquidaciones",
  liquidacion: "Cargando la liquidación",
  comisiones: "Cargando las comisiones",
  miPlata: "Cargando tu plata",
  ayuda: "Cargando la ayuda",
  sala: "Cargando la sala de espera",
  fila: "Cargando la fila",
} as const

export type ClaveDeCarga = keyof typeof FRASES_DE_CARGA
