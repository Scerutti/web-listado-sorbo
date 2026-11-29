"use client"

import { Flame } from "lucide-react"
import { cn } from "@/lib/utils"
import type { Product } from "@/lib/products"

export interface TopSeller {
  product: Product
  rank: number
}

/**
 * Franja informativa con los más pedidos. No agrega a la lista: tocar un
 * producto solo lleva hasta su card. Si hay empates de puesto se muestran
 * todos (el top puede tener más de 5).
 */
export function TopSellers({
  sellers,
  onSelect,
}: {
  sellers: TopSeller[]
  onSelect: (id: string) => void
}) {
  if (sellers.length === 0) return null

  return (
    <section aria-labelledby="top-sellers-title" className="space-y-2">
      <h2
        id="top-sellers-title"
        className="flex items-center gap-1.5 text-sm font-semibold"
      >
        <Flame className="size-4 text-orange-500" aria-hidden="true" />
        Lo más pedido
      </h2>
      <ol className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {sellers.map(({ product, rank }) => (
          <li key={product.id} className="shrink-0 snap-start">
            <button
              type="button"
              onClick={() => onSelect(product.id)}
              className="flex h-11 items-center gap-2 rounded-full border border-border bg-card pl-1.5 pr-4 text-sm font-medium shadow-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              aria-label={`Puesto ${rank} de los más pedidos: ${product.nombre}. Ver producto`}
            >
              <span
                className={cn(
                  "flex size-8 items-center justify-center rounded-full text-xs font-bold tabular-nums",
                  rank === 1
                    ? "bg-orange-500 text-white"
                    : "bg-orange-500/10 text-orange-700 dark:text-orange-300",
                )}
                aria-hidden="true"
              >
                {rank}
              </span>
              <span className="whitespace-nowrap">{product.nombre}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  )
}

export function TopSellersSkeleton() {
  return (
    <div className="space-y-2" aria-hidden="true">
      <div className="h-4 w-28 animate-pulse rounded bg-muted" />
      <div className="-mx-4 flex gap-2 overflow-hidden px-4">
        {["w-28", "w-24", "w-36", "w-26"].map((w) => (
          <div
            key={w}
            className={cn("h-11 shrink-0 animate-pulse rounded-full bg-muted", w)}
          />
        ))}
      </div>
    </div>
  )
}
