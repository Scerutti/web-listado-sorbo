/**
 * Motor del asistente de productos. Funciona 100 % en el navegador y SIN IA:
 * busca en la guía (`data/guia-productos.json`) y arma la respuesta con
 * plantillas fijas, así que nunca dice nada que no esté escrito en la guía.
 *
 * Flujo de `answerQuestion`:
 *   1. Normaliza la pregunta (minúsculas, sin acentos ni signos).
 *   2. Detecta la intención por palabras clave ("sirve" -> usos, "prepara" ->
 *      preparación, ...).
 *   3. Busca los productos nombrados, tolerando errores de tipeo.
 *   4. Si no nombra ninguno, busca por tema ("algo para dormir") en etiquetas,
 *      usos y descripción.
 *   5. Si tampoco encuentra nada, lo dice y sugiere preguntas.
 */

/** Una entrada de la guía. Solo `nombre` y `descripcion` son obligatorios. */
export interface GuideEntry {
  nombre: string
  /** Otros nombres con los que se puede preguntar por el producto. */
  alias?: string[]
  descripcion: string
  /** Lo que más se destaca del producto. */
  fuerte?: string
  /** Para qué sirve. */
  usos?: string[]
  /** Cómo se prepara. */
  preparacion?: string[]
  /** Otros usos fuera de la infusión. */
  otrosUsos?: string[]
  /** Temas para búsquedas generales ("digestivo", "relajante"). */
  etiquetas?: string[]
}

export type Intent =
  | "general"
  | "descripcion"
  | "usos"
  | "preparacion"
  | "fuerte"
  | "otrosUsos"

export interface ReplyList {
  title?: string
  items: string[]
}

export interface ReplyBlock {
  heading?: string
  paragraphs: string[]
  lists: ReplyList[]
  /** Entrada de la guía de la que sale el bloque (para ofrecer "Agregar"). */
  entry?: GuideEntry
}

export interface AssistantReply {
  blocks: ReplyBlock[]
  /** Preguntas sugeridas que la UI muestra como botones. */
  suggestions: string[]
}

/** Cuántos productos como máximo devuelve una búsqueda por tema. */
const MAX_TOPIC_RESULTS = 5
/** Cuántos productos nombrados se detallan como máximo en una respuesta. */
const MAX_NAMED_RESULTS = 3

// Palabras que no aportan para identificar un producto ni un tema. Incluye las
// que se usan para detectar la intención ("sirve", "prepara"), porque esas ya
// se procesaron aparte y en la búsqueda por tema solo meterían ruido.
const STOPWORDS = new Set(
  `a al algo alguna alguno algun ante bueno buena buenos buenas como con cual
  cuales cuanto de del el en entre es esta este esto hay la las le lo los mas me
  mi mucho muy no o para pero por porque puede puedo que quiero se si sin sirve
  sirven sirva sobre su sus te tenes tiene tienen tu un una uno unos unas usa
  usan usar uso usos y ya yo prepara preparar preparo preparan preparacion
  preparo toma tomar tomo recomendas recomienda recomendame producto productos
  blend blends hierba hierbas planta plantas info informacion dame decime
  contame sabes saber otro otros otra otras fuerte destaca diferencia necesito
  busco tenga ayuda ayudar`
    .split(/\s+/)
    .filter(Boolean),
)

/** Minúsculas, sin acentos, sin signos y con espacios simples. */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9ñ\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function tokenize(text: string): string[] {
  const normalized = normalize(text)
  return normalized ? normalized.split(" ") : []
}

/**
 * Nombre base de un producto del catálogo, sin el peso: "Ortiga 40g" y
 * "Ortiga 20 gr" quedan los dos como "ortiga". Sirve para vincular una entrada
 * de la guía con las presentaciones del catálogo.
 */
export function baseProductName(nombre: string): string {
  return normalize(nombre)
    .replace(/\b\d+\s*(g|gr|grs|gramos)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

/** Claves normalizadas con las que se reconoce una entrada (nombre + alias). */
export function entryKeys(entry: GuideEntry): string[] {
  const keys = [entry.nombre, ...(entry.alias ?? [])]
    .map(baseProductName)
    .filter(Boolean)
  return Array.from(new Set(keys))
}

/**
 * Valida el JSON de la guía en tiempo de ejecución. Descarta las entradas sin
 * `nombre` o `descripcion` y los campos con un tipo inesperado, para que un
 * error de carga en el JSON no rompa el asistente entero.
 */
export function parseGuide(data: unknown): GuideEntry[] {
  if (!Array.isArray(data)) return []

  const text = (value: unknown) =>
    typeof value === "string" && value.trim() ? value.trim() : undefined
  const list = (value: unknown) => {
    if (!Array.isArray(value)) return undefined
    const items = value.map(text).filter((v): v is string => Boolean(v))
    return items.length ? items : undefined
  }

  return data.flatMap((raw): GuideEntry[] => {
    if (!raw || typeof raw !== "object") return []
    const item = raw as Record<string, unknown>
    const nombre = text(item.nombre)
    const descripcion = text(item.descripcion)
    if (!nombre || !descripcion) return []
    return [
      {
        nombre,
        descripcion,
        alias: list(item.alias),
        fuerte: text(item.fuerte),
        usos: list(item.usos),
        preparacion: list(item.preparacion),
        otrosUsos: list(item.otrosUsos),
        etiquetas: list(item.etiquetas),
      },
    ]
  })
}

/* ------------------------------------------------------------------------- */
/* Intención                                                                  */
/* ------------------------------------------------------------------------- */

// El orden importa: "para que mas sirve" contiene "para que", así que los
// otros usos se evalúan antes que los usos.
const INTENT_PATTERNS: Array<[Intent, RegExp]> = [
  ["otrosUsos", /\b(otros? usos?|para que mas|que mas|en que mas|otra cosa)\b/],
  [
    "preparacion",
    /\b(prepar\w*|como se toma|como (la|lo) tomo|como tomar\w*|receta|infusion|como se hace|cuanto tiempo)\b/,
  ],
  ["fuerte", /\b(fuerte|destaca\w*|lo mejor|principal)\b/],
  ["usos", /\b(sirve\w*|para que|beneficio\w*|propiedad\w*|ayuda\w*|usos?)\b/],
  ["descripcion", /\b(que es|quien es|contame|describ\w*|como es)\b/],
]

export function detectIntent(normalizedQuestion: string): Intent {
  for (const [intent, pattern] of INTENT_PATTERNS) {
    if (pattern.test(normalizedQuestion)) return intent
  }
  return "general"
}

/* ------------------------------------------------------------------------- */
/* Búsqueda de productos nombrados                                            */
/* ------------------------------------------------------------------------- */

/** Distancia de edición (Levenshtein) entre dos palabras. */
function editDistance(a: string, b: string): number {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const curr = [i]
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
    }
    prev = curr
  }
  return prev[b.length]
}

/**
 * Errores de tipeo tolerados según el largo de la palabra. Las palabras de
 * hasta 4 letras tienen que coincidir exacto: si no, "como" encontraría "coco".
 */
function typoTolerance(word: string): number {
  if (word.length <= 4) return 0
  if (word.length <= 6) return 1
  return 2
}

/**
 * Indica si la pregunta nombra la clave: cada palabra significativa de la clave
 * ("cola de caballo" -> "cola", "caballo") tiene que aparecer en la pregunta,
 * exacta o con un error de tipeo ("hortiga" -> "ortiga"). Las palabras vacías
 * de la pregunta ("para", "como") solo valen si coinciden exacto.
 */
function questionMentionsKey(tokens: string[], key: string): boolean {
  const words = key.split(" ").filter((w) => !STOPWORDS.has(w))
  if (!words.length) return false
  return words.every((word) =>
    tokens.some((token) =>
      STOPWORDS.has(token)
        ? token === word
        : editDistance(token, word) <= typoTolerance(word),
    ),
  )
}

/**
 * Entradas nombradas en la pregunta. Cuando una clave contiene a otra (por
 * ejemplo "te verde" y "te"), gana la más específica: la de más palabras.
 */
export function findNamedEntries(
  tokens: string[],
  guide: GuideEntry[],
): GuideEntry[] {
  const matches = guide
    .map((entry) => {
      const matched = entryKeys(entry).filter((key) =>
        questionMentionsKey(tokens, key),
      )
      const specificity = Math.max(0, ...matched.map((k) => k.split(" ").length))
      return { entry, matched, specificity }
    })
    .filter((m) => m.matched.length > 0)

  // Descarta las coincidencias cuya clave está contenida en la de otra
  // coincidencia más específica ("te" dentro de "te verde").
  const result = matches.filter(
    (m) =>
      !matches.some(
        (other) =>
          other !== m &&
          other.specificity > m.specificity &&
          m.matched.every((key) =>
            other.matched.some((otherKey) =>
              ` ${otherKey} `.includes(` ${key} `),
            ),
          ),
      ),
  )

  return result.map((m) => m.entry)
}

/* ------------------------------------------------------------------------- */
/* Búsqueda por tema                                                          */
/* ------------------------------------------------------------------------- */

/**
 * Indica si una palabra del texto coincide con la palabra buscada. Para las
 * palabras largas alcanza con la misma raíz de 5 letras: "digestion" encuentra
 * "digestivo" y "dormir" encuentra "dormi". No resuelve sinónimos.
 */
function wordMatches(textWord: string, queryWord: string): boolean {
  if (queryWord.length < 5) return textWord === queryWord
  return textWord.startsWith(queryWord.slice(0, 5))
}

function countMatches(text: string, queryWords: string[]): number {
  const words = normalize(text).split(" ")
  return queryWords.filter((q) => words.some((w) => wordMatches(w, q))).length
}

/**
 * Productos que tratan el tema de la pregunta. Las etiquetas pesan el triple,
 * los usos el doble y la descripción lo normal.
 */
export function searchByTopic(
  tokens: string[],
  guide: GuideEntry[],
): GuideEntry[] {
  const queryWords = tokens.filter((t) => t.length >= 3 && !STOPWORDS.has(t))
  if (!queryWords.length) return []

  return guide
    .map((entry) => ({
      entry,
      score:
        3 * countMatches((entry.etiquetas ?? []).join(" "), queryWords) +
        2 * countMatches((entry.usos ?? []).join(" "), queryWords) +
        countMatches(`${entry.descripcion} ${entry.fuerte ?? ""}`, queryWords),
    }))
    .filter((r) => r.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score || a.entry.nombre.localeCompare(b.entry.nombre, "es"),
    )
    .slice(0, MAX_TOPIC_RESULTS)
    .map((r) => r.entry)
}

/* ------------------------------------------------------------------------- */
/* Respuestas                                                                 */
/* ------------------------------------------------------------------------- */

const INTENT_FIELD: Record<
  Exclude<Intent, "general" | "descripcion" | "fuerte">,
  { field: "usos" | "preparacion" | "otrosUsos"; title: string; missing: string }
> = {
  usos: {
    field: "usos",
    title: "Para qué sirve",
    missing: "para qué sirve",
  },
  preparacion: {
    field: "preparacion",
    title: "Cómo se prepara",
    missing: "cómo se prepara",
  },
  otrosUsos: {
    field: "otrosUsos",
    title: "Otros usos",
    missing: "otros usos",
  },
}

/** Ficha completa del producto: todo lo que la guía tiene cargado. */
function fullBlock(entry: GuideEntry, lead?: string): ReplyBlock {
  const paragraphs = [lead, entry.descripcion].filter((p): p is string =>
    Boolean(p),
  )
  if (entry.fuerte) paragraphs.push(`Su fuerte: ${entry.fuerte}`)

  const lists: ReplyList[] = []
  if (entry.usos) lists.push({ title: "Para qué sirve", items: entry.usos })
  if (entry.preparacion)
    lists.push({ title: "Cómo se prepara", items: entry.preparacion })
  if (entry.otrosUsos)
    lists.push({ title: "Otros usos", items: entry.otrosUsos })

  return { heading: entry.nombre, paragraphs, lists, entry }
}

/**
 * Bloque de respuesta para un producto según la intención. Si la guía no tiene
 * cargado el dato puntual, lo aclara y devuelve la ficha completa: así nunca
 * contesta con un "no sé" cuando sí hay información del producto.
 */
function entryBlock(entry: GuideEntry, intent: Intent): ReplyBlock {
  if (intent === "descripcion") {
    return { heading: entry.nombre, paragraphs: [entry.descripcion], lists: [], entry }
  }

  if (intent === "fuerte") {
    return entry.fuerte
      ? { heading: entry.nombre, paragraphs: [entry.fuerte], lists: [], entry }
      : fullBlock(
          entry,
          `No tengo cargado su punto fuerte por separado, pero esto es lo que sé:`,
        )
  }

  if (intent === "general") return fullBlock(entry)

  const { field, title, missing } = INTENT_FIELD[intent]
  const items = entry[field]
  if (items) {
    return {
      heading: entry.nombre,
      paragraphs: [],
      lists: [{ title, items }],
      entry,
    }
  }
  return fullBlock(
    entry,
    `No tengo el detalle de ${missing} por separado, pero esto es lo que sé:`,
  )
}

/** Preguntas de ejemplo armadas con los primeros productos de la guía. */
export function exampleQuestions(guide: GuideEntry[]): string[] {
  const sorted = [...guide].sort((a, b) =>
    a.nombre.localeCompare(b.nombre, "es"),
  )
  const questions: string[] = []
  if (sorted[0]) questions.push(`¿Para qué sirve ${sorted[0].nombre}?`)
  if (sorted[1]) questions.push(`¿Cómo se prepara ${sorted[1].nombre}?`)
  const tag = sorted.find((e) => e.etiquetas?.length)?.etiquetas?.[0]
  if (tag) questions.push(`Algo ${tag.toLowerCase()}`)
  return questions
}

const GREETING = /^(hola|buenas|buen dia|buenos dias|buenas tardes|buenas noches|hey)\b/
const THANKS = /\b(gracias|genial|perfecto|joya|excelente)\b/

export function answerQuestion(
  question: string,
  guide: GuideEntry[],
): AssistantReply {
  const normalized = normalize(question)
  const tokens = tokenize(question)
  const examples = exampleQuestions(guide)

  if (!normalized) {
    return {
      blocks: [{ paragraphs: ["Escribí tu pregunta sobre algún producto."], lists: [] }],
      suggestions: examples,
    }
  }

  const named = findNamedEntries(tokens, guide)

  if (named.length > 0) {
    const intent = detectIntent(normalized)
    const blocks = named
      .slice(0, MAX_NAMED_RESULTS)
      .map((entry) => entryBlock(entry, intent))
    if (named.length > MAX_NAMED_RESULTS) {
      blocks.push({
        paragraphs: [
          `También encontré: ${named
            .slice(MAX_NAMED_RESULTS)
            .map((e) => e.nombre)
            .join(", ")}. Preguntame por cada uno para ver el detalle.`,
        ],
        lists: [],
      })
    }
    return { blocks, suggestions: [] }
  }

  // Saludos y agradecimientos sin producto: respuesta corta y amable.
  if (GREETING.test(normalized) && tokens.length <= 3) {
    return {
      blocks: [
        {
          paragraphs: [
            "¡Hola! Preguntame para qué sirve un producto, cómo se prepara o qué te conviene para algo en particular.",
          ],
          lists: [],
        },
      ],
      suggestions: examples,
    }
  }
  if (THANKS.test(normalized) && tokens.length <= 4) {
    return {
      blocks: [{ paragraphs: ["¡De nada! Si tenés otra duda, preguntame."], lists: [] }],
      suggestions: [],
    }
  }

  const byTopic = searchByTopic(tokens, guide)
  if (byTopic.length > 0) {
    return {
      blocks: [
        {
          paragraphs: ["Según nuestra guía, para eso te pueden servir:"],
          lists: [
            {
              items: byTopic.map((e) =>
                e.fuerte ? `${e.nombre}: ${e.fuerte}` : e.nombre,
              ),
            },
          ],
        },
      ],
      suggestions: byTopic.map((e) => `¿Para qué sirve ${e.nombre}?`),
    }
  }

  return {
    blocks: [
      {
        paragraphs: [
          "No encontré información sobre eso en nuestra guía. Probá preguntando por el nombre de un producto o por lo que buscás (por ejemplo, algo digestivo).",
        ],
        lists: [],
      },
    ],
    suggestions: examples,
  }
}
