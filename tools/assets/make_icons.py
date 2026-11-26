"""
Gera os ícones, favicons e logos do Ânima Vault a partir dos SVGs do DS e dos tokens sincronizados.

Os nomes e tamanhos de arquivo são os MESMOS do upstream: os arquivos são substituídos no lugar, sem
mudar código (estratégia [ASSET] do docs/mapa-de-marca.md).

Desenho:
  ícone normal     quadrado arredondado na primária da marca + símbolo Ânima em brand-black
                   (o par do IconTile variant="primary" do DS; visível em barras claras e escuras)
  inativo/saiu     mesmo quadrado em muted-foreground
  com badge        ícone normal + círculo brand-black com o número em Inter Bold (paths)
  logos            lockup "Ânima Vault" (TEMPORÁRIO, ver make_lockup.py)

Uso (dentro do container tools/assets):
  python3 make_icons.py <tokens.css> <inter.woff2> <brand-dir> <styleguide-dir> <server-overlay-dir>
"""
import io
import os
import re
import subprocess
import sys
import tempfile

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from PIL import Image

HEADER = "<!-- GERADO por anima-vault/tools/assets/make_icons.py. Não edite: rode scripts/build-assets.sh. -->\n"


# ---------------------------------------------------------------- tokens e fontes
def read_tokens(path):
    """Valores finais dos tokens no tema escuro (o .dark já promovido a :root pelo sync, vence por ordem)."""
    css = re.sub(r"/\*.*?\*/", "", open(path, encoding="utf-8").read(), flags=re.S)
    tokens = {}
    for block in re.findall(r":root\s*\{(.*?)\}", css, flags=re.S):
        for name, value in re.findall(r"--([a-z0-9-]+)\s*:\s*([^;]+);", block):
            tokens[name] = value.strip()

    def resolve(v, depth=0):
        m = re.fullmatch(r"var\(--([a-z0-9-]+)\)", v)
        return resolve(tokens[m.group(1)], depth + 1) if m and depth < 10 else v

    colors = {k: resolve(v) for k, v in tokens.items()}
    for k in ("brand-primary", "brand-black", "brand-white", "muted-foreground"):
        if not re.fullmatch(r"#[0-9a-fA-F]{6}", colors.get(k, "")):
            sys.exit(f"✘ token --{k} não é um hexadecimal resolvível: {colors.get(k)}")
    return colors


def digits_font(woff2):
    f = instancer.instantiateVariableFont(TTFont(woff2), {"wght": 700, "opsz": 32})
    return f


def text_path(font, text, cap_height, cx, baseline, max_width):
    """Texto centralizado em cx, sem kerning (dígitos são tabulares), como path SVG."""
    gs = font.getGlyphSet()
    cmap = font.getBestCmap()
    names = [cmap[ord(c)] for c in text]
    scale = cap_height / font["OS/2"].sCapHeight
    advance = sum(gs[n].width for n in names)
    # Largura real (do primeiro ao último contorno) para encaixar no círculo.
    b0, b1 = BoundsPen(gs), BoundsPen(gs)
    gs[names[0]].draw(b0)
    gs[names[-1]].draw(b1)
    ink = advance - b0.bounds[0] - (gs[names[-1]].width - b1.bounds[2])
    if ink * scale > max_width:
        scale = max_width / ink
    pen = SVGPathPen(gs, ntos=lambda v: f"{v:.2f}".rstrip("0").rstrip("."))
    x = cx / scale - (b0.bounds[0] + ink / 2)
    for n in names:
        gs[n].draw(TransformPen(pen, (scale, 0, 0, -scale, x * scale, baseline)))
        x += gs[n].width
    return pen.getCommands()


# ---------------------------------------------------------------- SVG
def symbol(brand_dir):
    svg = open(f"{brand_dir}/anima/simbolo-preto.svg", encoding="utf-8").read()
    vb = [float(v) for v in re.search(r'viewBox="([^"]+)"', svg).group(1).split()]
    paths = re.findall(r'<path\b[^>]*\bd="([^"]+)"', svg)
    return vb, paths


def tile_svg(sym, bg, fg, badge=None):
    """Ícone 32×32: quadrado arredondado + símbolo centralizado (+ badge opcional)."""
    (vx, vy, vw, vh), paths = sym
    size = 19.0
    s = size / max(vw, vh)
    tx = (32 - vw * s) / 2 - vx * s
    ty = (32 - vh * s) / 2 - vy * s + 0.4  # leve ajuste óptico para baixo (o símbolo pesa embaixo)
    body = "".join(f'<path fill="{fg}" fill-rule="evenodd" d="{d}"/>' for d in paths)
    out = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">'
        f'<rect width="32" height="32" rx="7.5" fill="{bg}"/>'
        f'<g transform="translate({tx:.3f} {ty:.3f}) scale({s:.6f})">{body}</g>'
    )
    if badge:
        circle_fill, text_fill, digits = badge
        out += f'<circle cx="23.5" cy="8.5" r="8.5" fill="{circle_fill}"/>'
        out += f'<path fill="{text_fill}" d="{digits}"/>'
    return HEADER + out + "</svg>\n"


def framed_svg(inner_svg, canvas, tile):
    """Ícone num quadro transparente maior (ex.: 128 dentro de 168)."""
    body = re.search(r"<svg[^>]*>(.*)</svg>", inner_svg, flags=re.S).group(1)
    off, k = (canvas - tile) / 2, tile / 32
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {canvas} {canvas}" width="{canvas}" height="{canvas}">'
        f'<g transform="translate({off} {off}) scale({k})">{body}</g></svg>'
    )


def lockup_for_svgr(lockup_svg):
    """Lockup monocromático para o componente SVGR do cabeçalho: cor via var(--icon-color), como no upstream."""
    vb = re.search(r'viewBox="([^"]+)"', lockup_svg).group(1)
    paths = re.findall(r'<path\b[^>]*\bd="([^"]+)"', lockup_svg)
    evenodd = set(re.findall(r'<path\b[^>]*class="cls-2"[^>]*\bd="([^"]+)"', lockup_svg))
    rule = ' fill-rule="evenodd"'
    body = "\n".join(f'    <path fill="var(--icon-color)"{rule if d in evenodd else ""} d="{d}"/>' for d in paths)
    return (
        HEADER
        + f'<svg xmlns="http://www.w3.org/2000/svg" aria-labelledby="logo-title logo-description" viewBox="{vb}" fill="none">\n'
        + '    <title id="logo-title">Ânima Vault</title>\n'
        + '    <desc id="logo-description">Logo do Ânima Vault.</desc>\n'
        + body
        + "\n</svg>\n"
    )


# ---------------------------------------------------------------- raster
def png(svg_text, out, width=None, height=None, background=None):
    """Rasteriza. Passe só a largura OU só a altura para manter a proporção."""
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with tempfile.NamedTemporaryFile("w", suffix=".svg", delete=False, encoding="utf-8") as f:
        f.write(svg_text)
    cmd = ["rsvg-convert"]
    if width:
        cmd += ["-w", str(width)]
    if height:
        cmd += ["-h", str(height)]
    if background:
        cmd += ["-b", background]
    subprocess.check_call(cmd + [f.name, "-o", out])
    os.unlink(f.name)


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, "w", encoding="utf-8").write(text)


def main(tokens_css, woff2, brand_dir, styleguide, server):
    c = read_tokens(tokens_css)
    primary, black, white, muted = c["brand-primary"], c["brand-black"], c["brand-white"], c["muted-foreground"]
    sym = symbol(brand_dir)
    font = digits_font(woff2)

    normal = tile_svg(sym, primary, black)
    inactive = tile_svg(sym, muted, black)
    badges = {
        n: tile_svg(sym, primary, black, (black, white, text_path(font, n, 7.4, 23.5, 12.2, 11.5)))
        for n in ("1", "2", "3", "4", "5", "5+")
    }

    # --- Extensão (styleguide/src/img/logo): copiados pelo webpack da extensão.
    logo_dir = f"{styleguide}/src/img/logo"
    write(f"{logo_dir}/icon-without-badge.svg", normal)
    write(f"{logo_dir}/icon-inactive.svg", inactive)
    for n, svg in badges.items():
        write(f"{logo_dir}/icon-badge-{n}.svg", svg)
        png(svg, f"{logo_dir}/icon-32-badge-{n}.png", 32)
    for s in (16, 19, 32, 48, 64, 128):
        png(normal, f"{logo_dir}/icon-{s}.png", s)
    png(inactive, f"{logo_dir}/icon-32-signout.png", 32)
    png(framed_svg(normal, 168, 128), f"{logo_dir}/icon-168_framed.png", 168)
    buf = f"{logo_dir}/.icon-90.png"
    png(normal, buf, 90, background="#ffffff")
    Image.open(buf).convert("RGB").save(f"{logo_dir}/icon-90.jpg", quality=92)
    os.unlink(buf)

    lockup_white = open(f"{brand_dir}/../vault/anima-vault-branco.svg", encoding="utf-8").read()
    lockup_black = open(f"{brand_dir}/../vault/anima-vault-preto.svg", encoding="utf-8").read()
    for name, svg in (("logo.svg", lockup_black), ("logo_legacy.svg", lockup_black),
                      ("logo_white.svg", lockup_white), ("logo_white_legacy.svg", lockup_white)):
        write(f"{logo_dir}/{name}", svg)
    png(lockup_black, f"{logo_dir}/logo.png", height=36)
    png(lockup_white, f"{logo_dir}/logo_white@2x.png", height=72)

    # Componente SVGR do cabeçalho (15 componentes importam este arquivo).
    write(f"{styleguide}/src/img/svg/logo.svg", lockup_for_svgr(lockup_white))
    write(f"{styleguide}/src/img/svg/passbolt.svg", lockup_for_svgr(lockup_white))

    # --- Servidor (overlay copiado sobre /usr/share/php/passbolt/webroot na imagem derivada).
    web = f"{server}/webroot"
    write(f"{web}/favicon.svg", normal)
    png(normal, f"{web}/favicon.png", 16)
    for s in (32, 57, 76, 96, 128, 192, 228):
        png(normal, f"{web}/favicon_{s}.png", s)
    for name, s in (("apple-touch-icon.png", 57), ("apple-touch-icon-precomposed.png", 57),
                    ("apple-touch-icon-57x57-precomposed.png", 57), ("apple-touch-icon-72x72-precomposed.png", 72),
                    ("apple-touch-icon-114x114-precomposed.png", 114)):
        png(normal, f"{web}/{name}", s)
    ico_parts = []
    for s in (16, 32, 48):
        p = f"{web}/.favicon-{s}.png"
        png(normal, p, s)
        ico_parts.append(p)
    subprocess.check_call(["icotool", "-c", "-o", f"{web}/favicon.ico", *ico_parts])
    for p in ico_parts:
        os.unlink(p)

    img = f"{web}/img/logo"
    write(f"{img}/logo.svg", lockup_black)
    write(f"{img}/logo_white.svg", lockup_white)
    png(lockup_black, f"{img}/logo.png", width=320)  # topo dos E-MAILS (fundo claro), exibido com 160px: 2× para telas densas
    png(lockup_black, f"{img}/logo@2x.png", height=72)
    png(lockup_white, f"{img}/logo_white.png", height=36)
    png(normal, f"{img}/icon-48.png", 48)
    png(normal, f"{img}/icon-20.png", 20)
    png(inactive, f"{img}/icon-20_grey.png", 20)
    png(tile_svg(sym, white, black), f"{img}/icon-20_white.png", 20)
    print("✔ ícones, favicons e logos gerados")


if __name__ == "__main__":
    main(*sys.argv[1:6])
