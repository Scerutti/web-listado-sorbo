"use client"

import { useEffect, useMemo, useState } from "react"
import useSWR from "swr"
import { Package, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useCart } from "@/components/cart-provider"
import {
  ProductCard,
  ProductCardSkeleton,
  productCardId,
} from "@/components/product-card"
import {
  TopSellers,
  TopSellersSkeleton,
  type TopSeller,
} from "@/components/top-sellers"
import { cn } from "@/lib/utils"
import {
  fetchProducts,
  PRODUCTS_ENDPOINT,
  topSellerRank,
  type Product,
} from "@/lib/products"

/** Tiempo que queda resaltada una card al llegar desde "Lo más pedido". */
const HIGHLIGHT_MS = 1600

export function ProductCatalog() {
  const { wholesale, setWholesale } = useCart()
  const [query, setQuery] = useState("")
  const [category, setCategory] = useState<string | null>(null)
  const [highlightId, setHighlightId] = useState<string | null>(null)

  const { data, error, isLoading } = useSWR<Product[]>(
    PRODUCTS_ENDPOINT,
    fetchProducts,
    { revalidateOnFocus: false },
  )

  // Los precios llegan ya calculados por el backend (suma de costos aplicables
  // incluida) y redondeados al centenar en `fetchProducts`.
  const products = useMemo(() => data ?? [], [data])

  const inStock = useMemo(
    () => products.filter((p) => p.stock > 0),
    [products],
  )

  const categories = useMemo(() => {
    const names = new Set(
      inStock.map((p) => p.tipoNombre).filter((t): t is string => !!t),
    )
    return [...names].sort((a, b) => a.localeCompare(b, "es"))
  }, [inStock])

  // Puesto tal cual lo manda el backend; los empates se muestran todos.
  const topSellers = useMemo<TopSeller[]>(
    () =>
      inStock
        .map((product) => ({ product, rank: topSellerRank(product) }))
        .filter((s): s is TopSeller => s.rank !== null)
        .sort(
          (a, b) =>
            a.rank - b.rank ||
            a.product.nombre.localeCompare(b.product.nombre, "es"),
        ),
    [inStock],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = inStock.filter(
      (p) =>
        (category === null || p.tipoNombre === category) &&
        (!q ||
          p.nombre.toLowerCase().includes(q) ||
          (p.tipoNombre ?? "").toLowerCase().includes(q)),
    )
    return [...list].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
  }, [inStock, query, category])

  const filtering = query.trim() !== "" || category !== null

  useEffect(() => {
    if (highlightId === null) return
    const timer = window.setTimeout(() => setHighlightId(null), HIGHLIGHT_MS)
    return () => window.clearTimeout(timer)
  }, [highlightId])

  const goToProduct = (id: string) => {
    const el = document.getElementById(productCardId(id))
    if (!el) return
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches
    el.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "center",
    })
    setHighlightId(id)
  }

  return (
    <section aria-label="Catálogo de productos" className="space-y-4">
      {/* Más pedidos: solo informativo, se oculta al buscar o filtrar. */}
      {isLoading ? (
        <TopSellersSkeleton />
      ) : (
        !error &&
        !filtering && (
          <TopSellers sellers={topSellers} onSelect={goToProduct} />
        )
      )}

      {/* Controles: quedan fijos debajo del header al scrollear. */}
      <div className="sticky top-(--header-h) z-30 -mx-4 flex items-center gap-2 bg-background/90 px-4 py-2 backdrop-blur supports-[backdrop-filter]:bg-background/75 sm:justify-between sm:gap-3">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          {/* text-base en mobile: con menos de 16px iOS hace zoom al enfocar. */}
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar blend..."
            aria-label="Buscar productos"
            className="h-11 w-full rounded-lg border border-input bg-card pl-9 pr-3 text-base outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 sm:h-10 sm:text-sm"
          />
        </div>

        <div
          className="flex shrink-0 items-center gap-0.5 rounded-lg border border-border bg-card p-0.5"
          role="group"
          aria-label="Tipo de precio"
        >
          <Button
            size="sm"
            variant={wholesale ? "ghost" : "default"}
            className="h-10 px-3 text-sm sm:h-8"
            onClick={() => setWholesale(false)}
            aria-pressed={!wholesale}
          >
            Minorista
          </Button>
          <Button
            size="sm"
            variant={wholesale ? "default" : "ghost"}
            className="h-10 px-3 text-sm sm:h-8"
            onClick={() => setWholesale(true)}
            aria-pressed={wholesale}
          >
            Mayorista
          </Button>
        </div>
      </div>

      {/* Categorías */}
      {!isLoading && !error && categories.length > 1 && (
        <div
          className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          role="group"
          aria-label="Filtrar por categoría"
        >
          {[null, ...categories].map((name) => {
            const active = category === name
            return (
              <button
                key={name ?? "todos"}
                type="button"
                onClick={() => setCategory(name)}
                aria-pressed={active}
                className={cn(
                  "h-9 shrink-0 rounded-full border px-4 text-sm font-medium capitalize transition-colors",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card hover:bg-muted",
                )}
              >
                {name ?? "Todos"}
              </button>
            )
          })}
        </div>
      )}

      {/* States */}
      {isLoading && (
        <div
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4"
          role="status"
          aria-label="Cargando catálogo"
        >
          {Array.from({ length: 6 }, (_, i) => (
            <ProductCardSkeleton key={i} />
          ))}
        </div>
      )}

      {error && !isLoading && (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-border bg-card py-16 text-center">
          <p className="font-medium">No pudimos cargar los productos</p>
          <p className="max-w-xs text-sm text-muted-foreground">
            Revisá tu conexión e intentá nuevamente en unos segundos.
          </p>
        </div>
      )}

      {!isLoading && !error && (
        <>
          <p className="text-sm text-muted-foreground">
            {filtered.length}{" "}
            {filtered.length === 1
              ? "producto disponible"
              : "productos disponibles"}
          </p>

          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border py-16 text-center text-muted-foreground">
              <Package className="size-6" aria-hidden="true" />
              <p className="text-sm">No encontramos productos con esa búsqueda.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
              {filtered.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  highlighted={product.id === highlightId}
                />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}
