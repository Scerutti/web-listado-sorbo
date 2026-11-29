"use client"

import { useState } from "react"
import { CartBar } from "@/components/cart-bar"
import { CartProvider } from "@/components/cart-provider"
import { CartPanel } from "@/components/cart-panel"
import { ProductCatalog } from "@/components/product-catalog"
import { SiteHeader } from "@/components/site-header"
// Asistente deshabilitado hasta tener la guía verificada en
// data/guia-productos.json (se genera con scripts/txt_to_guia.py).
// import { ProductAssistant } from "@/components/product-assistant"

export default function Page() {
  const [cartOpen, setCartOpen] = useState(false)

  return (
    <CartProvider>
      <div className="min-h-screen bg-background">
        <SiteHeader onOpenCart={() => setCartOpen(true)} />

        {/* pb-40: deja lugar para la barra inferior de la lista. */}
        <main className="mx-auto max-w-6xl px-4 pt-6 pb-40 sm:pt-8">
          <div className="mb-6">
            <h1 className="text-2xl font-bold tracking-tight text-balance sm:text-3xl">
              Nuestros blends
            </h1>
            <p className="mt-1 text-pretty text-muted-foreground">
              Descubrí los sabores de Sorbo disponibles y armá tu lista.
            </p>
          </div>

          <ProductCatalog />
        </main>

        <CartBar onOpenCart={() => setCartOpen(true)} />

        <CartPanel open={cartOpen} onClose={() => setCartOpen(false)} />

        {/* <ProductAssistant /> */}
      </div>
    </CartProvider>
  )
}
