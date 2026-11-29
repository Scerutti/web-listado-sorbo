"use client"

import { ChevronRight, ShoppingCart } from "lucide-react"
import { useCart } from "@/components/cart-provider"
import { formatPrice, WHOLESALE_MIN_UNITS } from "@/lib/products"

/**
 * Barra fija inferior con el resumen de la lista. Aparece apenas hay algo
 * agregado, queda al alcance del pulgar y muestra cuánto falta para el
 * mínimo mayorista cuando el toggle está en "Mayorista".
 */
export function CartBar({ onOpenCart }: { onOpenCart: () => void }) {
  const { totalItems, totalPrice, unitsMissingForWholesale } = useCart()

  if (totalItems === 0) return null

  const progress = Math.min(totalItems / WHOLESALE_MIN_UNITS, 1)

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
      <div className="mx-auto max-w-6xl space-y-2 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {unitsMissingForWholesale > 0 && (
          <div className="sm:ml-auto sm:max-w-sm">
            <p className="text-xs font-medium">
              Te{" "}
              {unitsMissingForWholesale === 1
                ? "falta 1 unidad"
                : `faltan ${unitsMissingForWholesale} unidades`}{" "}
              para el precio mayorista
            </p>
            <div
              className="mt-1 h-1.5 overflow-hidden rounded-full bg-secondary"
              role="progressbar"
              aria-label="Avance hacia el mínimo mayorista"
              aria-valuemin={0}
              aria-valuemax={WHOLESALE_MIN_UNITS}
              aria-valuenow={totalItems}
            >
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-300"
                style={{ width: `${progress * 100}%` }}
              />
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onOpenCart}
          className="flex h-14 w-full items-center justify-between gap-3 rounded-xl bg-primary px-4 text-primary-foreground shadow-lg transition-transform active:scale-[0.99] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:ml-auto sm:max-w-sm"
        >
          <span className="flex items-center gap-2">
            <ShoppingCart className="size-5" aria-hidden="true" />
            <span className="font-semibold">Ver mi lista</span>
            {/* key: remonta el contador para que "rebote" en cada cambio. */}
            <span
              key={totalItems}
              className="rounded-full bg-primary-foreground/20 px-2 py-0.5 text-xs font-bold tabular-nums motion-safe:animate-bump"
            >
              {totalItems} u.
            </span>
          </span>
          <span className="flex items-center gap-1 text-lg font-bold tabular-nums">
            {formatPrice(totalPrice)}
            <ChevronRight className="size-5" aria-hidden="true" />
          </span>
        </button>
      </div>
    </div>
  )
}
