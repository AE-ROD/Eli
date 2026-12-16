# Esqueletos de carga

Decisión del dueño: mientras algo carga, la pantalla muestra un **esqueleto**
(bloques grises con la forma de lo que va a llegar) y no una pantalla en
blanco, un "Cargando…" ni un spinner suelto. Sólo se ve mientras de verdad
carga: no hay tiempo mínimo de visibilidad.

## Cómo se arma

- **`components/comunes/esqueleto.tsx`**: `Esqueleto`, el bloque. Decorativo
  (`aria-hidden`); el brillo queda quieto con "reducir movimiento"
  (`motion-reduce:after:hidden`). No se repite en cada pantalla.
- **`app/dashboard/_componentes/esqueleto-de-pantalla.tsx`**: `PantallaCargando`
  (barra del celular, encabezado y cuerpo con el ancho de la página real,
  `aria-busy` y el texto oculto `role="status"`), `TarjetaCargando`,
  `FilasCargando` y `CuerpoDelInicioCargando`.
- **`app/dashboard/_frases-de-carga.ts`**: lo que oye el lector de pantalla
  ("Cargando la agenda"). Texto neutro: el `loading.tsx` se dibuja antes de
  saber el rubro.
- **Páginas de servidor**: un `loading.tsx` en su carpeta (Next lo muestra al
  navegar, con la barra lateral ya puesta). **Páginas de cliente**: además, un
  estado de carga dentro del componente, con las mismas medidas.
- Tests: `app/dashboard/_frases-de-carga.test.ts` (cada `loading.tsx` tiene
  `aria-busy`, `role="status"` y su frase; las frases empiezan con "Cargando" y
  no se repiten). El repo no tiene pruebas de componentes: se renderiza a HTML
  con `react-dom/server`.

## Antes y ahora

| Pantalla | Qué mostraba | Qué hace ahora |
|---|---|---|
| Panel (cualquier ruta sin `loading.tsx` propio) | Esqueleto genérico de tarjetas | Esqueleto con la forma del inicio (cifras y dos tarjetas) |
| Inicio, mientras se sabe el rol | Caja con "Cargando..." | Esqueleto del cuerpo del inicio |
| Inicio, cifras del día (celular) | Guion "—" y un "$0" que no era cierto | Cifra en gris con la altura de la cifra |
| Inicio, tarjetas de cifras (computador) | Guion "—" | Cifra en gris |
| Inicio, resumen de clientes y resumen del negocio | "Cargando..." y guiones | Líneas grises |
| Inicio, "Citas de hoy" (subtítulo) | "Cargando..." | Línea gris (la lista ya tenía esqueleto) |
| Inicio, "Citas por hora" | "Cargando..." como estado vacío | Tres filas grises |
| Inicio, sala de espera de la clínica (subtítulo) | "Cargando..." | Línea gris |
| Inicio del profesional ("Tu día") | Caja con "Cargando tu día..." | Tarjeta con título, línea de tiempo y citas grises |
| Agenda (ruta) | Esqueleto genérico | `agenda/loading.tsx`: calendario con controles, tira de días y lista (celular) o grilla (computador) |
| Agenda, lista del día en el celular | "Cargando..." como estado vacío, o los huecos "Libre" de un día aún desconocido | Tres filas de 56 px grises |
| Tablero (ruta) | Genérico (el componente ya tenía esqueleto) | `tablero/loading.tsx`: pestañas y columnas |
| Clientes (ruta) | Genérico (el componente ya tenía esqueleto) | `clientes/loading.tsx`: filtros y filas/tarjetas |
| Ficha del cliente (ruta) | Genérico | `clientes/[id]/loading.tsx`: encabezado, pestañas y tarjetas |
| Ficha, alergias | Texto "Revisando alergias..." | Franja gris con la altura del aviso |
| Ficha, "marcar cita" del plan | Texto "Cargando las citas del paciente..." | Tres filas grises |
| Equipo (ruta) | Genérico | `equipo/loading.tsx`: la misma fila de la lista |
| Equipo, modal de servicios del miembro | Spinner | Cuatro filas grises |
| Configuración (ruta) | Genérico | `configuracion/loading.tsx`: los grupos plegados |
| Configuración, horario de otra persona | Spinner en caja vacía | Tarjeta con título y cuatro filas |
| Reportes (ruta) | Genérico (el componente ya tenía esqueleto) | `reportes/loading.tsx`: filtros, cifras y tabla |
| Para el contador | Genérico | `reportes/contador/loading.tsx` |
| Caja (ruta) | Genérico (el componente ya tenía esqueleto) | `caja/loading.tsx` en el ancho de la página |
| Liquidaciones y su detalle | Genérico | `liquidaciones/loading.tsx` y `liquidaciones/[id]/loading.tsx` |
| Comisiones (y sus sub-rutas) | Genérico | `comisiones/loading.tsx` |
| Mi plata | Genérico | `mi-plata/loading.tsx`: período, hoy/semana y listas |
| Ayuda | Genérico | `ayuda/loading.tsx` |
| Sala de espera (televisor, `/dashboard/sala` y `/sala/...`) | Texto "Cargando la sala de espera…" | Tres columnas grises |
| Mi turno en la fila (público) | "Cargando..." en la bajada | Tarjeta gris con el lugar del turno |
| Reservar, página del negocio (público) | Pantalla en blanco | `reservar/[slug]/loading.tsx` (también cubre `cita` y `espera`) |
| Acceso: elegir negocio, completar perfil, verificar correo | Pantalla en blanco | `(acceso)/loading.tsx`: marco crema con tarjeta |
| Chats (escondido: redirige al inicio) | Spinner en los mensajes | Tres burbujas grises |

Ya estaban bien y no se tocaron: lista de clientes, "Se van", pestañas
Prótesis y Evoluciones, caja, comisiones, reportes, tablero, cobro, abono,
cierre de liquidación, horas del día en la reserva, gestión de la cita, unirse,
QR del local y de la fila, lista del equipo, "Sillones ahora".

## Lo que queda con texto o spinner, a propósito

- **Subtítulo "Cargando..." en la barra de arriba** (agenda, tablero, clientes,
  reportes): `BarraSuperior` está fuera de lo que se podía tocar y el subtítulo
  es sólo un `string`. Es una línea chica; el cuerpo de la pantalla sí tiene
  esqueleto.
- **`<option>` "Cargando laboratorios/servicios/citas…"** dentro de un
  `<select>` nativo (ficha del cliente): un select no puede llevar bloques.
- **Spinner de los botones** (`cargando` de `Boton`): es una acción en curso,
  no una carga de pantalla.
- **"Actualizando…" de los filtros de reportes**: ya hay datos a la vista y se
  refrescan; un esqueleto taparía lo que se está leyendo.
- **`/dashboard/plan`, `/dashboard/chats`, `/plataforma`**: del trabajo de cobro
  en curso (plan, plataforma) o escondidas (chats). `plan` usa el genérico.
- **Páginas públicas de la fila (`/fila/...`)**: sin `loading.tsx` propio; la de
  turno ya tiene su esqueleto interno.
