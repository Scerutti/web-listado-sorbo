"""Convierte un .txt con la guía de productos al JSON que lee el asistente.

Uso:
    python scripts/txt_to_guia.py guia.txt
    python scripts/txt_to_guia.py guia.txt --out data/guia-productos.json

Formato del .txt (ver scripts/guia-ejemplo.txt):

    # Ortiga
    Descripción libre del producto, en una o varias líneas.
    ----
    # Manzanilla
    Descripción...
    ## Usos
    - Digestiva
    - Relajante
    ## Preparación
    - Una cucharada por taza, reposar 5 minutos.
    ----

- `# <texto>` es el título del producto (campo `nombre`).
- `----` (tres guiones o más, solos en la línea) separa un producto de otro.
- Lo que sigue al título es la `descripcion`.
- Opcional: subtítulos `## <campo>` vuelcan su contenido en ese campo
  (ver SECTION_FIELDS). Sin subtítulos, todo va a `descripcion`.

Combinación con el JSON existente (nunca se pisa información):
- Los productos se identifican por nombre normalizado (sin acentos ni
  mayúsculas): "Ortiga" y "ortiga" son el mismo.
- Producto nuevo: se agrega al final.
- Producto existente: el texto nuevo se AGREGA AL FINAL de cada campo; los
  campos que el .txt no trae quedan como estaban.
- Re-ejecutar con el mismo .txt no duplica nada: si el texto o el ítem ya
  está, se saltea.
- Los productos que están en el JSON y no en el .txt se conservan.

Solo usa la biblioteca estándar de Python 3.8+.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import tempfile
import unicodedata
from pathlib import Path
from typing import Dict, List, Optional, Tuple

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT = ROOT / "data" / "guia-productos.json"

TITLE_RE = re.compile(r"^#\s+(.+?)\s*$")
SECTION_RE = re.compile(r"^##\s+(.+?)\s*:?\s*$")
SEPARATOR_RE = re.compile(r"^\s*-{3,}\s*$")
BULLET_RE = re.compile(r"^\s*(?:[-*•]|\d+[.)])\s+")

TEXT_FIELDS = ("descripcion", "fuerte")
LIST_FIELDS = ("alias", "usos", "preparacion", "otrosUsos", "etiquetas")
# Campos de lista que además aceptan valores separados por coma en una línea.
COMMA_FIELDS = ("alias", "etiquetas")
# Orden de los campos en el JSON de salida.
FIELD_ORDER = (
    "nombre",
    "alias",
    "descripcion",
    "fuerte",
    "usos",
    "preparacion",
    "otrosUsos",
    "etiquetas",
)

# Subtítulo `## ...` (normalizado) -> campo del JSON.
SECTION_FIELDS = {
    "descripcion": "descripcion",
    "que es": "descripcion",
    "fuerte": "fuerte",
    "su fuerte": "fuerte",
    "usos": "usos",
    "para que sirve": "usos",
    "preparacion": "preparacion",
    "como se prepara": "preparacion",
    "otros usos": "otrosUsos",
    "para que mas sirve": "otrosUsos",
    "etiquetas": "etiquetas",
    "alias": "alias",
}


def normalize(text: str) -> str:
    """Minúsculas, sin acentos ni signos y con espacios simples."""
    text = unicodedata.normalize("NFD", text.lower())
    text = "".join(c for c in text if unicodedata.category(c) != "Mn")
    text = re.sub(r"[^a-z0-9\s]", " ", text)
    return re.sub(r"\s+", " ", text).strip()


class Block:
    """Un producto leído del .txt, con los campos crudos en el orden leído."""

    def __init__(self, nombre: str, line: int) -> None:
        self.nombre = nombre
        self.line = line
        self.fields: Dict[str, List[str]] = {}

    def add_line(self, field: str, line: str) -> None:
        self.fields.setdefault(field, []).append(line)

    def text(self, field: str) -> Optional[str]:
        """Texto del campo: líneas unidas, sin líneas vacías en los bordes."""
        lines = self.fields.get(field, [])
        text = "\n".join(lines).strip()
        # Más de una línea vacía seguida se reduce a una (separa párrafos).
        text = re.sub(r"\n\s*\n+", "\n\n", text)
        return text or None

    def items(self, field: str) -> List[str]:
        """Ítems del campo de lista: una línea por ítem, sin viñetas."""
        result: List[str] = []
        for raw in self.fields.get(field, []):
            line = BULLET_RE.sub("", raw).strip()
            if not line:
                continue
            parts = line.split(",") if field in COMMA_FIELDS else [line]
            result.extend(p.strip() for p in parts if p.strip())
        return result


def parse_txt(content: str) -> Tuple[List[Block], List[str], List[str]]:
    """Devuelve (bloques, errores, avisos)."""
    blocks: List[Block] = []
    errors: List[str] = []
    warnings: List[str] = []

    current: Optional[Block] = None
    field = "descripcion"
    orphan_line: Optional[int] = None  # texto sin título en el bloque actual

    def close_block() -> None:
        nonlocal current, orphan_line
        if current is not None:
            blocks.append(current)
        elif orphan_line is not None:
            errors.append(
                f"línea {orphan_line}: bloque sin título (falta '# Nombre'), se ignora"
            )
        current = None
        orphan_line = None

    for number, raw in enumerate(content.splitlines(), start=1):
        line = raw.rstrip()

        if SEPARATOR_RE.match(line):
            close_block()
            field = "descripcion"
            continue

        # `##` se evalúa antes que `#` porque el título también empieza con `#`.
        section = SECTION_RE.match(line)
        if section and line.startswith("##"):
            if current is None:
                orphan_line = orphan_line or number
                continue
            name = normalize(section.group(1))
            mapped = SECTION_FIELDS.get(name)
            if mapped is None:
                warnings.append(
                    f"línea {number}: subtítulo desconocido '{section.group(1)}', "
                    "su contenido va a 'descripcion'"
                )
                field = "descripcion"
            else:
                field = mapped
            continue

        title = TITLE_RE.match(line)
        if title:
            if current is not None:
                # Dos títulos sin `----` en el medio: se cierra el anterior igual.
                warnings.append(
                    f"línea {number}: falta '----' antes de '{title.group(1)}', "
                    "se toma como un producto nuevo"
                )
                close_block()
            elif orphan_line is not None:
                close_block()
            current = Block(title.group(1).strip(), number)
            field = "descripcion"
            continue

        if current is None:
            if line.strip():
                orphan_line = orphan_line or number
            continue

        current.add_line(field, line)

    close_block()
    return blocks, errors, warnings


def merge_text(existing: Optional[str], new: Optional[str]) -> Tuple[Optional[str], bool]:
    """Agrega `new` al final de `existing` si no está ya. Devuelve (valor, cambió)."""
    if not new:
        return existing, False
    if not existing:
        return new, True
    if normalize(new) in normalize(existing):
        return existing, False
    return f"{existing}\n\n{new}", True


def merge_list(existing: Optional[List[str]], new: List[str]) -> Tuple[Optional[List[str]], bool]:
    """Agrega al final los ítems de `new` que no estén. Devuelve (valor, cambió)."""
    result = list(existing or [])
    seen = {normalize(item) for item in result}
    changed = False
    for item in new:
        key = normalize(item)
        if key and key not in seen:
            result.append(item)
            seen.add(key)
            changed = True
    return (result or None), changed


def ordered(entry: dict) -> dict:
    """Ordena los campos y descarta los vacíos."""
    out = {k: entry[k] for k in FIELD_ORDER if entry.get(k)}
    # Campos desconocidos cargados a mano en el JSON: se conservan al final.
    out.update({k: v for k, v in entry.items() if k not in out and k not in FIELD_ORDER})
    return out


def load_json(path: Path) -> List[dict]:
    if not path.exists():
        return []
    try:
        data = json.loads(path.read_text(encoding="utf-8-sig") or "[]")
    except json.JSONDecodeError as exc:
        sys.exit(f"ERROR: {path} no es un JSON válido ({exc}). No se modificó nada.")
    if not isinstance(data, list):
        sys.exit(f"ERROR: {path} debe contener una lista. No se modificó nada.")
    return data


def write_json_atomic(path: Path, data: List[dict]) -> None:
    """Escribe a un temporal y lo renombra: un corte no deja el JSON a medias."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".guia-", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as handle:
            json.dump(data, handle, ensure_ascii=False, indent=2)
            handle.write("\n")
        os.replace(tmp, path)
    except BaseException:
        if os.path.exists(tmp):
            os.remove(tmp)
        raise


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Convierte la guía de productos de .txt a JSON (combinando con el existente)."
    )
    parser.add_argument("txt", type=Path, help="archivo .txt de entrada")
    parser.add_argument(
        "--out",
        type=Path,
        default=DEFAULT_OUT,
        help=f"JSON de salida (por defecto: {DEFAULT_OUT.relative_to(ROOT)})",
    )
    args = parser.parse_args()

    if not args.txt.exists():
        sys.exit(f"ERROR: no existe {args.txt}")

    # utf-8-sig: tolera el BOM que agrega el Bloc de notas de Windows.
    content = args.txt.read_text(encoding="utf-8-sig")
    blocks, errors, warnings = parse_txt(content)

    entries = load_json(args.out)
    index = {
        normalize(e.get("nombre", "")): i
        for i, e in enumerate(entries)
        if isinstance(e, dict) and e.get("nombre")
    }

    added = updated = unchanged = 0
    touched = set()

    for block in blocks:
        key = normalize(block.nombre)
        if not key:
            errors.append(f"línea {block.line}: título vacío, se ignora")
            continue

        if key in index:
            entry = dict(entries[index[key]])
            is_new = False
        else:
            entry = {"nombre": block.nombre}
            is_new = True

        changed = False
        for field in TEXT_FIELDS:
            entry[field], did = merge_text(entry.get(field), block.text(field))
            changed = changed or did
        for field in LIST_FIELDS:
            new_items = block.items(field)
            if field == "alias":
                new_items = [key] + new_items
            entry[field], did = merge_list(entry.get(field), new_items)
            changed = changed or did

        if not entry.get("descripcion"):
            errors.append(f"línea {block.line}: '{block.nombre}' no tiene descripción, se ignora")
            continue

        entry = ordered(entry)
        if is_new:
            entries.append(entry)
            index[key] = len(entries) - 1
            added += 1
        elif changed:
            entries[index[key]] = entry
            if key not in touched:
                updated += 1
        elif key not in touched:
            unchanged += 1
        touched.add(key)

    write_json_atomic(args.out, entries)

    for warning in warnings:
        print(f"AVISO: {warning}")
    for error in errors:
        print(f"ERROR: {error}", file=sys.stderr)
    print(
        f"{added} nuevos, {updated} actualizados, {unchanged} sin cambios, "
        f"{len(errors)} errores -> {args.out}"
    )
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
