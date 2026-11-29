"use client"

import Image from "next/image"
import { ShoppingCart } from "lucide-react"
import { useCart } from "@/components/cart-provider"

export function SiteHeader({ onOpenCart }: { onOpenCart: () => void }) {
  const { totalItems } = useCart()

  return (
    <header className="sticky top-0 z-40 h-(--header-h) border-b border-border bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-3 px-4">
        <div className="flex items-center gap-2.5">
          <Image
            src="/logo.jpg"
            alt="Sorbo Sabores"
            width={36}
            height={36}
            priority
            className="size-9 rounded-lg object-cover"
          />
          <div className="leading-tight">
            <p className="font-bold tracking-tight">Sorbo Sabores</p>
            <p className="text-xs text-muted-foreground">Catálogo de blends</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenCart}
          className="relative flex h-11 min-w-11 items-center justify-center gap-2 rounded-lg border border-border bg-card px-3 text-sm font-medium transition-colors hover:bg-muted sm:h-10"
          aria-label={`Abrir mi lista, ${totalItems} unidades`}
        >
          <ShoppingCart className="size-4" aria-hidden="true" />
          <span className="hidden sm:inline">Mi lista</span>
          {totalItems > 0 && (
            <span
              key={totalItems}
              className="absolute -right-1.5 -top-1.5 flex min-w-5 items-center justify-center rounded-full bg-primary px-1 text-xs font-bold text-primary-foreground tabular-nums motion-safe:animate-bump"
            >
              {totalItems}
            </span>
          )}
        </button>
      </div>
    </header>
  )
}
