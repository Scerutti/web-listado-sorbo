# AGENTS.md

Guía para agentes de IA (Claude Code y similares) que trabajan en este repositorio.
Estas instrucciones tienen prioridad sobre el comportamiento por defecto del agente.

## Qué es este proyecto

Catálogo web público de **Sorbo** (blends y sabores de yerba/té). Muestra los
productos disponibles en stock, permite buscarlos, alternar entre precio
**minorista** y **mayorista**, y armar una lista/carrito. Es una app de
**solo lectura** para el cliente final: no hay login, ni panel de administración,
ni escritura hacia el backend.

## Stack

- **Next.js 16** con **App Router** (`app/`), **React 19**, **TypeScript** (`strict`).
- **Tailwind CSS v4** (via `@tailwindcss/postcss`), tokens en `app/globals.css`.
- **shadcn/ui** sobre `@base-ui/react`; iconos de `lucide-react`.
- **SWR** para data fetching en cliente.
- **pnpm** como gestor de paquetes (hay `pnpm-lock.yaml`; **no usar npm/yarn**).
- `@vercel/analytics` (solo en producción).

## Comandos

Estos comandos los ejecuta **el desarrollador**, no el agente (ver
[Política de ejecución de comandos](#política-de-ejecución-de-comandos)).
Correr todo desde la raíz del proyecto.

- `pnpm install` — instalar dependencias.
- `pnpm dev` — servidor de desarrollo (`next dev`, por defecto http://localhost:3000).
- `pnpm build` — build de producción (`next build`). Los errores de tipos rompen el build.
- `pnpm start` — sirve el build de producción.
- `pnpm lint` — ESLint (`eslint .`).

> No hay test runner configurado. La verificación de correctitud es el
> **build/typecheck de TypeScript** (`pnpm build`) y `pnpm lint`, y la corre
> el desarrollador.

## Política de ejecución de comandos

- **El agente / IA NO debe ejecutar comandos de proyecto** (`pnpm install`,
  `pnpm dev`, `pnpm build`, `pnpm start`, `pnpm lint`, tests, etc.). La
  validación con comandos `pnpm` la hace **el desarrollador**.
- Los **únicos** comandos que el agente puede correr son los de control de
  versiones y gestión de PRs:
  - Crear y cambiar de ramas (`git checkout -b`, `git checkout`).
  - Actualizar (`git pull`, `git fetch`).
  - Commit y push (`git add`, `git commit`, `git push`).
  - Crear y revisar Pull Requests (`gh pr create`, `gh pr view`, `gh pr review`, ...).
- El agente implementa el cambio en el código; cuando necesita verificarlo,
  **le pide al desarrollador** que corra el build/lint correspondiente.

## Arquitectura

### Estructura

- `app/` — App Router.
  - `app/layout.tsx` — layout raíz, metadata, fuente `Nunito_Sans`, `lang="es"`.
  - `app/page.tsx` — página única del catálogo (client component).
  - `app/api/products/route.ts` — route handler (proxy al upstream).
  - `app/globals.css` — estilos globales y tokens de Tailwind.
- `components/` — componentes de React.
  - `product-catalog.tsx`, `product-card.tsx`, `cart-provider.tsx`, `cart-panel.tsx`, `site-header.tsx`.
  - `components/ui/` — primitivas shadcn (`button.tsx`, ...).
- `lib/` — lógica de dominio y utilidades.
  - `products.ts` — tipo `Product`, fetch y **redondeo de precios**.
  - `utils.ts` — `cn()` (clsx + tailwind-merge).
  - `assistant.ts` — motor del asistente de productos (sin IA, ver abajo).
- `data/guia-productos.json` — guía de productos que lee el asistente.
- `scripts/txt_to_guia.py` — genera/combina `data/guia-productos.json` desde un
  `.txt` (`# Título`, `----` entre productos; formato en `scripts/guia-ejemplo.txt`).
  Solo biblioteca estándar de Python; lo corre el desarrollador.
- `public/` — assets estáticos (logo, íconos).
- Alias de imports: **`@/*` → raíz del proyecto** (definido en `tsconfig.json`).

### Backend-for-frontend (BFF)

Los route handlers en `app/api/*` actúan como **proxy** hacia la API real y NO
exponen el upstream al navegador:

- Upstream: `https://api-sorbo.onrender.com/api/v1` (`/products`).
- Cachean con `revalidate = 60` (ISR, 60 s).
- Ante fallo del upstream devuelven `502` con un mensaje en español.
- El frontend siempre consume la ruta local `/api/products` (constante
  `PRODUCTS_ENDPOINT`), nunca el upstream directo.

### Datos en el cliente

Patrón por recurso, replicarlo para cualquier feature nueva:

1. `lib/<recurso>.ts` — tipo, constante de endpoint local y función `fetch<Recurso>`.
2. `useSWR(ENDPOINT, fetcher, { revalidateOnFocus: false })` dentro del componente.
3. El componente compone los datos (filtra, ordena, recalcula) con `useMemo`.

### Cálculo de precios (crítico)

`precioVenta` y `precioVentaMayorista` los calcula **el backend** (cruza los
`CostItem` con los `TiposCosto` marcados como `aplicaATodos` y suma los del tipo
propio del producto) y llegan ya listos en la respuesta de `/products`. El
frontend **no recalcula costos**: solo aplica el redondeo de presentación
(`lib/products.ts`):

- `roundToNearestHundred(value)` = `Math.round(value / 100) * 100` (redondeo al
  centenar más cercano: resto `< 50` baja, `>= 50` sube).
- `fetchProducts` normaliza cada producto redondeando `precioVenta` y
  `precioVentaMayorista` al recibirlos.
- El redondeo vive **una sola vez en el origen** (el fetch) y se propaga a card,
  carrito y totales. No redondear de nuevo en los renders.
- `formatPrice(value)` formatea en ARS sin decimales (`Intl.NumberFormat es-AR`).

> No replicar el cálculo de costos en el cliente. Se hizo una vez y quedó
> desincronizado cuando el backend pasó de tipos de costo fijos (`general`,
> `blend`, ...) a `TiposCosto` dinámicos con `tipoId`: el filtro comparaba
> campos inexistentes, `undefined === undefined` daba `true` y sumaba **todos**
> los costos a **todos** los productos. La fuente de verdad de los precios es
> el backend.

El carrito (`cart-provider.tsx`) expone `unitPrice(product)` (elige mayorista o
minorista según el toggle `wholesale`) y `totalPrice` (suma `unitPrice * quantity`).

### Ranking de ventas (fueguito)

`/products/catalogo` trae `rankingVentas` (1 = más vendido, empatados comparten
puesto, `null` sin ventas). `topSellerRank(product)` en `lib/products.ts`
devuelve el puesto si es `<= TOP_SELLERS_LIMIT` (5) y la card muestra
"🔥 #N más pedido". No recalcular el ranking en el cliente: se usa el puesto
del backend tal cual, así los empates no se cortan.

### Asistente de productos

`components/product-assistant.tsx` (FAB abajo a la derecha) responde con
`lib/assistant.ts`, **sin IA**: detecta intención por palabras clave, busca el
producto (tolera errores de tipeo) o el tema, y arma la respuesta con plantillas
a partir de `data/guia-productos.json`. Nunca inventa: si la guía no tiene el
dato, lo dice. Una entrada de la guía se vincula con las presentaciones del
catálogo por nombre sin peso (`baseProductName`: "Melisa 20g" -> "melisa").
Está **comentado en `app/page.tsx`** hasta tener la guía verificada.

## Convenciones

- **Idioma del dominio en español**: `nombre`, `precioCosto`, `porcentajeGanancia`,
  `stock`, `esMayorista`, etc. Mantener nuevos campos en español.
- **Textos de UI en español** (es-AR).
- Money/cantidades: valores no negativos; formatear precios con `formatPrice`.
- Client components marcados con `"use client"` cuando usan estado/hooks.
- Usar el alias `@/...` para imports internos, no rutas relativas largas.
- Estilos con clases Tailwind + helper `cn()`; no CSS inline salvo necesidad.

## Flujo de trabajo para resolver tareas

Seguir estos pasos **en orden** para cualquier cambio no trivial:

### 1. Crear el plan

- Entender el pedido y explorar el código relevante antes de escribir nada.
- Definir el enfoque: qué archivos se tocan, dónde vive el cambio (preferir el
  **origen** sobre parches en cada punto de uso) y cómo se verifica.
- Si hay ambigüedad o decisiones abiertas, consultarlas antes de implementar.

### 2. Implementar el plan

- Aplicar los cambios siguiendo las convenciones de arriba.
- Mantener el cambio acotado al objetivo; no refactorizar de más.
- El agente **no corre** `pnpm build`/`pnpm lint`: al terminar, le indica al
  desarrollador qué comando conviene correr para validar (ver
  [Política de ejecución de comandos](#política-de-ejecución-de-comandos)).

### 3. Rama, commit y push

- Partir siempre de `main` actualizado:
  ```bash
  git checkout main
  git pull origin main
  git checkout -b <tipo>/<descripcion-corta-en-kebab-case>
  ```
  Prefijos de rama: `feat/`, `fix/`, `docs/`, `refactor/`, `chore/`.
- Commit siguiendo **Conventional Commits** con el formato de este repo:
  - `<tipo>: <descripción en inglés, imperativo, minúscula>`
  - **Sin scope** (sin paréntesis: `feat:`, no `feat(precios):`).
  - **Sin body** (solo el título; el detalle va en la descripción del PR).
  - Tipos: `feat`, `fix`, `docs`, `refactor`, `chore`, `test`, `style`.
  - Ejemplo: `feat: round retail and wholesale prices to nearest hundred`.
  ```bash
  git add <archivos>
  git commit -m "feat: short imperative description"
  git push -u origin <rama>
  ```

### 4. Crear el Pull Request

- Crear el PR contra `main` con `gh pr create`.
- El **título** del PR = el mensaje del commit (mismo Conventional Commit).
- La **descripción** (en español) debe incluir:
  - **Qué cambia** y por qué.
  - **Cómo** se implementó (archivos/funciones clave).
  - **Alcance** (qué se ve afectado).
  - **Verificación**: qué debería validar el desarrollador (build/lint), ya
    que el agente no ejecuta esos comandos.
  - Tablas de ejemplos cuando aplique (ej. casos de cálculo).
- Dejar el PR abierto para revisión; no mergear salvo pedido explícito.

### 5. Leer y responder comentarios de revisión

Reemplazar `<n>` por el número de PR y `OWNER/REPO` por el repo
(`Scerutti/web-listado-sorbo`).

**Buscar los comentarios de revisión.** Un comentario inline puede estar en una
revisión ya **enviada** o en una **pendiente** (`PENDING`, sin enviar). Los de
una review pendiente NO aparecen en el listado normal de comentarios: hay que ir
por el ID de la review. Revisar en este orden:

1. Comentarios a nivel PR (issue comments) y estado general:
   ```bash
   gh pr view <n> --comments
   ```
2. Comentarios inline de revisiones **enviadas**:
   ```bash
   gh api repos/OWNER/REPO/pulls/<n>/comments \
     --jq '.[] | {user: .user.login, path, line, body}'
   ```
3. Revisiones y su estado (para detectar las `PENDING`):
   ```bash
   gh api repos/OWNER/REPO/pulls/<n>/reviews \
     --jq '.[] | {id, state, user: .user.login, body}'
   ```
4. Comentarios inline de una review **pendiente** (usar el `id` del paso 3):
   ```bash
   gh api repos/OWNER/REPO/pulls/<n>/reviews/<review_id>/comments \
     --jq '.[] | {path, line, body}'
   ```

> Una review en estado `PENDING` la envía o descarta el desarrollador; el agente
> no debe enviarla por él. El agente sí puede leer sus comentarios y aplicar los
> cambios pedidos.

**Cómo deja comentarios el agente.** El agente puede comentar (comandos `gh`,
permitidos por la política):

- Comentario a nivel PR (el más común, p. ej. para avisar que aplicó un cambio):
  ```bash
  gh pr comment <n> --body "Mensaje del comentario"
  ```
- Comentario inline en una línea de un archivo del diff (vía API), asociado al
  último commit del PR (`commit_id`):
  ```bash
  gh api repos/OWNER/REPO/pulls/<n>/comments -X POST \
    -f body="Comentario sobre esta línea" \
    -f commit_id="<sha>" \
    -f path="ruta/al/archivo" \
    -F line=<número_de_línea> \
    -f side="RIGHT"
  ```

Al resolver un comentario de revisión, dejar un comentario en el PR indicando
qué se cambió (y en qué commit), en lugar de enviar la review del desarrollador.
