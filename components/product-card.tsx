"use client"

import { Flame, Leaf, Minus, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useCart } from "@/components/cart-provider"
import { cn } from "@/lib/utils"
import {
  formatPrice,
  topSellerRank,
  WHOLESALE_MIN_UNITS,
  type Product,
} from "@/lib/products"

/** `id` del elemento de la card, para poder scrollear hasta ella. */
export function productCardId(id: string): string {
  return `producto-${id}`
}

export function ProductCard({
  product,
  highlighted = false,
}: {
  product: Product
  /** Resalta la card un momento (al llegar desde "Lo más pedido"). */
  highlighted?: boolean
}) {
  const { add, increment, decrement, quantityOf, wholesale } = useCart()
  const quantity = quantityOf(product.id)
  const lowStock = product.stock <= 5
  const maxed = quantity >= product.stock
  const rank = topSellerRank(product)

  // Precio activo grande; el otro, chico como referencia.
  const activePrice = wholesale
    ? product.precioVentaMayorista
    : product.precioVenta
  const otherPriceLabel = wholesale
    ? `Minorista ${formatPrice(product.precioVenta)}`
    : `Mayorista ${formatPrice(product.precioVentaMayorista)} · desde ${WHOLESALE_MIN_UNITS} u.`

  return (
    <article
      id={productCardId(product.id)}
      className={cn(
        "flex scroll-mt-40 flex-col gap-2 rounded-xl border border-border bg-card p-3 shadow-sm transition-shadow hover:shadow-md sm:gap-3 sm:p-4",
        highlighted &&
          "ring-2 ring-orange-500 ring-offset-2 ring-offset-background",
      )}
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 hidden size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground sm:flex">
          <Leaf className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-pretty font-semibold leading-tight text-card-foreground">
            {product.nombre}
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            {product.tipoNombre && (
              <span className="capitalize text-muted-foreground">
                {product.tipoNombre}
              </span>
            )}
            <span
              className={cn(
                "rounded-full px-2 py-0.5 font-medium",
                lowStock
                  ? "bg-destructive/10 text-destructive"
                  : "bg-secondary text-secondary-foreground",
              )}
            >
              {lowStock ? `¡${product.stock} u.!` : `${product.stock} u.`}
            </span>
            {rank !== null && (
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold",
                  rank === 1
                    ? "bg-orange-500 text-white"
                    : "bg-orange-500/10 text-orange-700 dark:text-orange-300",
                )}
              >
                <Flame className="size-3.5" aria-hidden="true" />#{rank} más
                pedido
              </span>
            )}
          </div>
        </div>
      </div>

      {product.descripcion && (
        <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">
          {product.descripcion}
        </p>
      )}

      <div className="mt-auto flex items-end justify-between gap-3 pt-1">
        <div className="min-w-0">
          <p className="text-lg font-bold leading-tight text-primary tabular-nums">
            {formatPrice(activePrice)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {otherPriceLabel}
          </p>
        </div>

        {quantity === 0 ? (
          <Button
            className="h-11 shrink-0 px-4 sm:h-10"
            onClick={() => add(product)}
            aria-label={`Agregar ${product.nombre} a la lista`}
          >
            <Plus className="size-4" aria-hidden="true" />
            Agregar
          </Button>
        ) : (
          <div className="flex shrink-0 items-center rounded-lg border border-border bg-background">
            <Button
              size="icon"
              variant="ghost"
              className="size-11 sm:size-10"
              onClick={() => decrement(product.id)}
              aria-label={`Quitar una unidad de ${product.nombre}`}
            >
              <Minus className="size-4" aria-hidden="true" />
            </Button>
            <span
              className="min-w-7 text-center font-semibold tabular-nums"
              aria-live="polite"
            >
              {quantity}
            </span>
            <Button
              size="icon"
              variant="ghost"
              className="size-11 disabled:opacity-40 sm:size-10"
              onClick={() => increment(product.id)}
              disabled={maxed}
              aria-label={`Agregar una unidad de ${product.nombre}`}
            >
              <Plus className="size-4" aria-hidden="true" />
            </Button>
          </div>
        )}
      </div>
    </article>
  )
}

export function ProductCardSkeleton() {
  return (
    <div
      className="flex animate-pulse flex-col gap-3 rounded-xl border border-border bg-card p-3 sm:p-4"
      aria-hidden="true"
    >
      <div className="space-y-2">
        <div className="h-4 w-2/3 rounded bg-muted" />
        <div className="h-3 w-1/3 rounded bg-muted" />
      </div>
      <div className="h-3 w-full rounded bg-muted" />
      <div className="flex items-end justify-between gap-3">
        <div className="space-y-1.5">
          <div className="h-5 w-24 rounded bg-muted" />
          <div className="h-3 w-36 rounded bg-muted" />
        </div>
        <div className="h-11 w-28 rounded-lg bg-muted sm:h-10" />
      </div>
    </div>
  )
}
