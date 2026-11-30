"""Genera los iconos PNG (web y Android) a partir de un único dibujo SVG.

Uso:  python tools/make-icons.py [carpeta-res-android]
Requiere Playwright para Python (pip install playwright && playwright install chromium).
"""
import os
import sys
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BG, CYAN, AMBER = "#0e141a", "#4fc1d8", "#eda04c"


def svg(scale=1.0, background=True, rounded=False):
    """Dibujo 512x512: ruta con tres paradas y el destino en ámbar. scale encoge el motivo hacia el centro."""
    bg = ""
    if background:
        r = 96 if rounded else 0
        bg = f'<rect width="512" height="512" rx="{r}" fill="{BG}"/>'
    t = f"translate(256 256) scale({scale}) translate(-256 -256)"
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
{bg}
<g transform="{t}">
  <polyline points="128,372 206,196 318,300 382,150" fill="none" stroke="{CYAN}" stroke-width="26"
            stroke-linejoin="round" stroke-linecap="round"/>
  <circle cx="128" cy="372" r="30" fill="{CYAN}"/>
  <circle cx="206" cy="196" r="26" fill="{BG}" stroke="{CYAN}" stroke-width="14"/>
  <circle cx="318" cy="300" r="26" fill="{BG}" stroke="{CYAN}" stroke-width="14"/>
  <rect x="348" y="116" width="68" height="68" rx="10" fill="{AMBER}"/>
</g>
</svg>'''


def main():
    res = sys.argv[1] if len(sys.argv) > 1 else None
    jobs = [  # (ruta, tamaño, svg)
        ("icons/icon-192.png", 192, svg(0.9, rounded=True)),
        ("icons/icon-512.png", 512, svg(0.9, rounded=True)),
        ("icons/icon-maskable-512.png", 512, svg(0.72)),
    ]
    if res:
        dens = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
        for d, f in dens.items():
            jobs.append((f"{res}/mipmap-{d}/ic_launcher.png", int(48 * f), svg(0.9, rounded=True)))
            jobs.append((f"{res}/mipmap-{d}/ic_launcher_round.png", int(48 * f), svg(0.9, rounded=True)))
            # Icono adaptativo: solo el motivo, dentro de la zona segura (66 de 108 dp)
            jobs.append((f"{res}/mipmap-{d}/ic_launcher_foreground.png", int(108 * f), svg(0.6, background=False)))
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page()
        for path, size, s in jobs:
            out = path if os.path.isabs(path) else os.path.join(ROOT, path)
            os.makedirs(os.path.dirname(out), exist_ok=True)
            pg.set_viewport_size({"width": size, "height": size})
            pg.set_content(f'<html><body style="margin:0;background:transparent">'
                           f'{s.replace("width=\"512\" height=\"512\"", f"width=\"{size}\" height=\"{size}\"", 1)}</body></html>')
            pg.screenshot(path=out, omit_background=True, clip={"x": 0, "y": 0, "width": size, "height": size})
        b.close()
    print(f"OK {len(jobs)} iconos")


if __name__ == "__main__":
    main()
