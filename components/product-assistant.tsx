"use client"

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react"
import useSWR from "swr"
import { Info, Plus, Send, Sparkles, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useCart } from "@/components/cart-provider"
import {
  answerQuestion,
  baseProductName,
  entryKeys,
  exampleQuestions,
  parseGuide,
  type AssistantReply,
  type GuideEntry,
} from "@/lib/assistant"
import {
  fetchProducts,
  PRODUCTS_ENDPOINT,
  type Product,
} from "@/lib/products"

type Message =
  | { id: number; role: "user"; text: string }
  | { id: number; role: "assistant"; reply: AssistantReply }

/**
 * Asistente flotante (FAB en la esquina inferior derecha) que responde
 * preguntas sobre los productos usando solo la guía `data/guia-productos.json`.
 * No usa IA: ver `lib/assistant.ts`.
 *
 * La guía se descarga recién la primera vez que se abre el panel (import
 * dinámico), así no suma peso a la carga inicial del catálogo.
 */
export function ProductAssistant() {
  const [open, setOpen] = useState(false)
  // Con productos en la lista aparece la barra inferior: el FAB sube por encima.
  const { totalItems } = useCart()
  const [guide, setGuide] = useState<GuideEntry[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState("")
  const nextId = useRef(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const endRef = useRef<HTMLDivElement>(null)

  // Misma clave que el catálogo: SWR reutiliza la respuesta, no hay request extra.
  const { data: products } = useSWR<Product[]>(PRODUCTS_ENDPOINT, fetchProducts, {
    revalidateOnFocus: false,
  })

  // Carga perezosa de la guía al abrir por primera vez.
  useEffect(() => {
    if (!open || guide !== null) return
    let cancelled = false
    import("@/data/guia-productos.json")
      .then((mod) => {
        if (!cancelled) setGuide(parseGuide(mod.default))
      })
      .catch(() => {
        if (!cancelled) setLoadError(true)
      })
    return () => {
      cancelled = true
    }
  }, [open, guide])

  // Esc cierra y el foco va al campo de texto al abrir.
  useEffect(() => {
    if (!open) return
    inputRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [open])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" })
  }, [messages, open])

  const ask = (question: string) => {
    const text = question.trim()
    if (!text || !guide) return
    const reply = answerQuestion(text, guide)
    setMessages((prev) => [
      ...prev,
      { id: nextId.current++, role: "user", text },
      { id: nextId.current++, role: "assistant", reply },
    ])
    setInput("")
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    ask(input)
  }

  const welcome: AssistantReply | null = guide
    ? {
        blocks: [
          {
            paragraphs: [
              guide.length > 0
                ? "¡Hola! Preguntame para qué sirve un producto, cómo se prepara o qué te conviene para algo en particular."
                : "Todavía no tengo información cargada sobre los productos. ¡Volvé pronto!",
            ],
            lists: [],
          },
        ],
        suggestions: exampleQuestions(guide),
      }
    : null

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`fixed right-4 z-30 flex ${totalItems > 0 ? "bottom-36" : "bottom-4"} size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50`}
          aria-label="Abrir asistente de productos"
        >
          <Sparkles className="size-6" aria-hidden="true" />
        </button>
      )}

      {open && (
        <section
          role="dialog"
          aria-label="Asistente de productos"
          className="fixed inset-x-0 bottom-0 z-30 flex h-[75dvh] flex-col overflow-hidden rounded-t-2xl border border-border bg-card shadow-2xl sm:inset-x-auto sm:bottom-4 sm:right-4 sm:h-[32rem] sm:w-96 sm:rounded-2xl"
        >
          <header className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-full bg-accent text-accent-foreground">
                <Sparkles className="size-4" aria-hidden="true" />
              </span>
              <div className="leading-tight">
                <p className="text-sm font-semibold">Asistente Sorbo</p>
                <p className="text-xs text-muted-foreground">
                  Respuestas según nuestra guía
                </p>
              </div>
            </div>
            <Button
              size="icon"
              variant="ghost"
              className="size-8"
              onClick={() => setOpen(false)}
              aria-label="Cerrar asistente"
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          </header>

          <div
            className="flex-1 space-y-3 overflow-y-auto px-4 py-3"
            aria-live="polite"
          >
            {loadError && (
              <p className="text-sm text-destructive">
                No pude cargar la información de los productos. Probá de nuevo
                en unos segundos.
              </p>
            )}
            {!guide && !loadError && (
              <p className="text-sm text-muted-foreground">Cargando...</p>
            )}

            {welcome && (
              <AssistantBubble
                reply={welcome}
                products={products}
                onAsk={ask}
              />
            )}

            {messages.map((message) =>
              message.role === "user" ? (
                <div key={message.id} className="flex justify-end">
                  <p className="max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-sm text-primary-foreground">
                    {message.text}
                  </p>
                </div>
              ) : (
                <AssistantBubble
                  key={message.id}
                  reply={message.reply}
                  products={products}
                  onAsk={ask}
                />
              ),
            )}
            <div ref={endRef} />
          </div>

          <footer className="border-t border-border p-3">
            <form onSubmit={onSubmit} className="flex items-center gap-2">
              <input
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="¿Para qué sirve la ortiga?"
                aria-label="Tu pregunta"
                disabled={!guide}
                className="h-10 flex-1 rounded-lg border border-input bg-background px-3 text-sm outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 disabled:opacity-50"
              />
              <Button
                type="submit"
                size="icon"
                className="size-10"
                disabled={!guide || !input.trim()}
                aria-label="Enviar pregunta"
              >
                <Send className="size-4" aria-hidden="true" />
              </Button>
            </form>
            <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-snug text-muted-foreground">
              <Info className="mt-px size-3 shrink-0" aria-hidden="true" />
              Información orientativa, no reemplaza la consulta médica.
            </p>
          </footer>
        </section>
      )}
    </>
  )
}

function AssistantBubble({
  reply,
  products,
  onAsk,
}: {
  reply: AssistantReply
  products: Product[] | undefined
  onAsk: (question: string) => void
}) {
  return (
    <div className="max-w-[92%] space-y-3 rounded-2xl rounded-bl-sm bg-secondary/70 px-3 py-2 text-sm text-secondary-foreground">
      {reply.blocks.map((block, i) => (
        <div key={i} className="space-y-1.5">
          {block.heading && <p className="font-semibold">{block.heading}</p>}
          {block.paragraphs.map((p, j) => (
            <p key={j} className="whitespace-pre-line leading-relaxed">
              {p}
            </p>
          ))}
          {block.lists.map((list, j) => (
            <div key={j}>
              {list.title && (
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {list.title}
                </p>
              )}
              <ul className="mt-0.5 list-disc space-y-0.5 pl-5">
                {list.items.map((item, k) => (
                  <li key={k}>{item}</li>
                ))}
              </ul>
            </div>
          ))}
          {block.entry && products && (
            <AddToListButtons entry={block.entry} products={products} />
          )}
        </div>
      ))}

      {reply.suggestions.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {reply.suggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => onAsk(s)}
              className="rounded-full border border-border bg-card px-2.5 py-1 text-xs font-medium transition-colors hover:bg-muted"
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/**
 * Botones para sumar a la lista las presentaciones en stock del producto del
 * que se habla. Una entrada de la guía ("Melisa") puede corresponder a varias
 * presentaciones del catálogo ("Melisa 20g", "Melisa 40g"): se vinculan por
 * nombre base, sin el peso.
 */
function AddToListButtons({
  entry,
  products,
}: {
  entry: GuideEntry
  products: Product[]
}) {
  const { add, quantityOf } = useCart()

  const matches = useMemo(() => {
    const keys = new Set(entryKeys(entry))
    return products
      .filter((p) => p.stock > 0 && keys.has(baseProductName(p.nombre)))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
  }, [entry, products])

  if (matches.length === 0) return null

  return (
    <div className="flex flex-wrap gap-1.5 pt-1">
      {matches.map((product) => {
        const quantity = quantityOf(product.id)
        const maxed = quantity >= product.stock
        return (
          <Button
            key={product.id}
            size="sm"
            variant="outline"
            className="h-8 gap-1 bg-card text-xs"
            onClick={() => add(product)}
            disabled={maxed}
            aria-label={`Agregar ${product.nombre} a la lista`}
          >
            <Plus className="size-3.5" aria-hidden="true" />
            {product.nombre}
            {quantity > 0 && (
              <span className="text-muted-foreground">({quantity})</span>
            )}
          </Button>
        )
      })}
    </div>
  )
}
