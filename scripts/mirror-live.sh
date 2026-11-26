#!/usr/bin/env bash
# Descarga la versión publicada de www.roinver.com en web/ y quita los noindex.
set -euo pipefail
BASE="https://www.roinver.com"
OUT="web"
fetch() { mkdir -p "$(dirname "$2")"; curl -fsSL --retry 3 "$BASE$1" -o "$2"; echo "OK $1"; }

rm -rf "$OUT/api"
curl -fsSL "$BASE/sitemap.xml" -o /tmp/sitemap.xml
PAGES=$(grep -o '<loc>[^<]*' /tmp/sitemap.xml | sed 's#<loc>##; s#https://www.roinver.com##')
PAGES="$PAGES /es/privacidad/ /en/privacy/ /fr/confidentialite/ /de/datenschutz/ /pt/privacidade/"
for p in $(echo $PAGES | tr ' ' '\n' | sort -u); do fetch "$p" "$OUT${p}index.html"; done

for a in /style.css /app.js /sitemap.xml /robots.txt /site.webmanifest /favicon.ico \
  /assets/apple-touch-icon.png /assets/favicon-32.png /assets/favicon.png /assets/roinver-logo.png \
  /assets/madrid.jpg /assets/office.jpg /assets/sans.ttf /assets/sans-bold.ttf \
  /assets/flags/es.svg /assets/flags/us.svg /assets/flags/fr.svg /assets/flags/de.svg /assets/flags/pt.svg \
  /assets/projects/comercial.jpg /assets/projects/historico.jpg /assets/projects/hotel.jpg \
  /assets/projects/oficinas.jpg /assets/projects/residencial.jpg; do fetch "$a" "$OUT$a"; done

# Quitar noindex
grep -rl 'noindex' "$OUT" --include=index.html | while read -r f; do
  sed -i 's#<meta name="robots" content="noindex, follow">#<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">#g' "$f"
  echo "noindex quitado: $f"
done
if grep -rl 'noindex' "$OUT"; then echo "Quedan noindex"; exit 1; fi

# Redirecciones para Cloudflare Pages
printf '/ /es/ 302\n/servicios/* /es/servicios/:splat 301\n/privacidad /es/privacidad/ 301\n/privacidad/ /es/privacidad/ 301\n' > "$OUT/_redirects"
echo "Páginas: $(find "$OUT" -name index.html | wc -l)"
