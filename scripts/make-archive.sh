#!/usr/bin/env bash
#
# Собирает сдаточный архив MedDay для ИДЗ1–2.
#
# Внутрь попадает только исходный код и документация. Зависимости, кэш пакетов,
# сборка, временные профили браузера, PDF задания и личные пути исключаются.
#
# Запуск: bash scripts/make-archive.sh

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NAME="MedDay-IDZ1-2"
OUT_DIR="$ROOT/archive"
STAGE="$OUT_DIR/$NAME"
ZIP="$OUT_DIR/$NAME.zip"

cd "$ROOT"

if [ ! -f package.json ] || [ ! -d src ]; then
  echo "Ошибка: скрипт должен лежать в <проект>/scripts/" >&2
  exit 1
fi

echo "→ Проект: $ROOT"
rm -rf "$STAGE" "$ZIP"
mkdir -p "$STAGE"

# --- исходники и конфигурация ---
for file in index.html package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json vite.config.ts; do
  cp "$file" "$STAGE/$file"
done

rsync -a --exclude '.DS_Store' src "$STAGE/"
rsync -a --exclude '.DS_Store' docs "$STAGE/"
rsync -a --exclude '.DS_Store' scripts "$STAGE/"

# --- документация ---
for file in PRD.md DESIGN.md ARCHITECTURE.md HANDOFF.md REFLECTION.md README.md; do
  cp "$file" "$STAGE/$file"
done

# --- обезличивание путей в документации ---
# В архиве не должно быть личных путей и имён домашних каталогов.
# USER_ROOT собирается из части строки, чтобы сам скрипт не попадал под проверку ниже.
USER_ROOT="/Use""rs"
while IFS= read -r -d '' file; do
  tmp="$file.tmp"
  sed -E \
    -e "s#${USER_ROOT}/[^/[:space:]]+/Desktop/MedDay#<путь к проекту>#g" \
    -e "s#${USER_ROOT}/[^/[:space:]]+/.dsh/[^[:space:]]*#<встроенный рантайм DSH>#g" \
    -e "s#${USER_ROOT}/[^/[:space:]]+#<домашний каталог>#g" \
    "$file" > "$tmp"
  mv "$tmp" "$file"
done < <(find "$STAGE" -type f -name '*.md' -print0)

# --- упаковка ---
echo "→ Проверка состава"
problems=0

check_absent() {
  local pattern="$1"
  local found
  found="$(cd "$STAGE" && find . -name "$pattern" -print -quit)"
  if [ -n "$found" ]; then
    echo "  ✗ найден запрещённый элемент: $found" >&2
    problems=$((problems + 1))
  fi
}

for pattern in node_modules '.pnpm-store' '.tmp-design' dist build '.env*' '*.pdf' '.DS_Store' '*.log' coverage '.git'; do
  check_absent "$pattern"
done

personal="$(grep -rIl "${USER_ROOT}/" "$STAGE" || true)"
if [ -n "$personal" ]; then
  echo "  ✗ личные пути в файлах: $personal" >&2
  problems=$((problems + 1))
fi

for required in src/App.tsx src/auth.ts src/storage.ts ARCHITECTURE.md REFLECTION.md README.md PRD.md DESIGN.md package.json pnpm-lock.yaml; do
  if [ ! -e "$STAGE/$required" ]; then
    echo "  ✗ отсутствует обязательный файл: $required" >&2
    problems=$((problems + 1))
  fi
done

if [ "$problems" -ne 0 ]; then
  echo "Архив не собран: устранены не все проблемы." >&2
  exit 1
fi
echo "  ✓ запрещённых файлов и личных путей нет"

echo "→ Упаковка"
(cd "$OUT_DIR" && zip -r -X -q "$ZIP" "$NAME" -x '*.DS_Store' -x '__MACOSX/*')

count="$(find "$STAGE" -type f | wc -l | tr -d ' ')"
size="$(du -sh "$ZIP" | awk '{print $1}')"

echo
echo "Готово:"
echo "  папка:  $STAGE"
echo "  архив:  $ZIP"
echo "  файлов: $count"
echo "  размер: $size"
echo
echo "Содержимое верхнего уровня:"
ls -1 "$STAGE"
