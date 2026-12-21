#!/usr/bin/env bash
# GTU Pitch revizyonu — proje kök dizininde çalıştır.
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(pwd)"

[ -f "$ROOT/package.json" ] || { echo "✗ package.json yok. Proje kök dizininde çalıştır."; exit 1; }

# Kaydedilmemiş değişiklik varsa uyar (geri dönebilmen için)
if command -v git >/dev/null && git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  EXCL=":(exclude).gtu-revizyon"
  if [ -n "$(git status --porcelain -- . "$EXCL")" ]; then
    echo "• Kaydedilmemiş değişiklikler var, önce yedek commit atıyorum."
    git add -A -- . "$EXCL" && git commit -qm "revizyon öncesi yedek" \
      || echo "  (commit atılamadı, devam ediyorum)"
  fi
  echo "• Geri almak istersen: git checkout -- . && git clean -fd"
fi

# app ve components klasörünü bul
APP=""; for d in app src/app; do [ -d "$ROOT/$d" ] && APP="$d" && break; done
[ -n "$APP" ] || { echo "✗ app/ klasörü bulunamadı (pages router?). Dosyalar $HERE içinde, Claude Code'a elle yaptır."; exit 1; }
COMP="components"; [ -d "$ROOT/src" ] && [ ! -d "$ROOT/components" ] && COMP="src/components"
mkdir -p "$ROOT/$COMP/gtu-pitch"

cp "$HERE/theme.css" "$ROOT/$APP/theme.css"
cp "$HERE/SoccerBall.tsx" "$HERE/JerseyDayChip.tsx" "$HERE/FoosballLineup.tsx" "$HERE/foosball.css" "$ROOT/$COMP/gtu-pitch/"
echo "✓ theme.css → $APP/  |  bileşenler → $COMP/gtu-pitch/"

# layout'a theme.css importu
LAYOUT=""; for f in layout.tsx layout.jsx layout.js; do [ -f "$ROOT/$APP/$f" ] && LAYOUT="$ROOT/$APP/$f" && break; done
if [ -n "$LAYOUT" ] && ! grep -q 'theme.css' "$LAYOUT"; then
  if grep -q 'globals.css' "$LAYOUT"; then
    perl -0pi -e 's/(import\s+["\x27][^"\x27]*globals\.css["\x27];?\n)/$1import ".\/theme.css";\n/' "$LAYOUT"
  else
    perl -0pi -e 's/^/import ".\/theme.css";\n/' "$LAYOUT"
  fi
  echo "✓ $(basename "$LAYOUT") içine theme.css importu eklendi"
fi

cp "$HERE/REVIZYON.md" "$ROOT/REVIZYON.md"

PROMPT="REVIZYON.md dosyasını oku ve uygula. Dosyalar zaten yerleştirildi: $APP/theme.css (layout'a import edildi) ve $COMP/gtu-pitch/ altındaki bileşenler. Senin işin bunları mevcut koda bağlamak: header, sidebar, takvim gün seçici, rezervasyon kartları, profil ve yönetim formları, diziliş ekranı. theme.css'teki --font-display ve --font-body değişkenlerini projedeki fontlara bağla. Bitince npm run build ile kontrol et ve hataları düzelt."

if command -v claude >/dev/null; then
  echo "✓ Claude Code başlatılıyor…"
  exec claude "$PROMPT"
else
  echo ""
  echo "Claude Code kurulu değil. Kurmak için: npm install -g @anthropic-ai/claude-code"
  echo "Sonra proje klasöründe 'claude' yazıp şunu yapıştır:"
  echo ""
  echo "$PROMPT"
fi
