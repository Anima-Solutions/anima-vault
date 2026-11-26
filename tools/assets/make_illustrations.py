"""
Ilustrações do Ânima Vault, com os MESMOS nomes do upstream (substituídas no lugar, sem mudar código).

  pin_passbolt.gif       "fixe a extensão" (setup no Chrome). O upstream é uma animação de 89 quadros com a marca
                         Passbolt. Aqui é uma cena ESTÁTICA (decisão registrada): barra do navegador + menu de
                         extensões com o Ânima Vault fixado. Continua .gif porque o nome é referenciado pelo CSS
                         e pelo webpack da extensão.
  passphrase_intro.svg   recolorido com os tokens do DS (só troca de cores; desenho do upstream).
  email.png              envelope (página "e-mail enviado"), redesenhado com Phosphor e as cores da marca.

  wave-pin_my_extension.svg NÃO muda: é uma máscara CSS pintada com a cor do tema, sem marca.

Uso (dentro do container tools/assets):
  python3 make_illustrations.py <tokens.css> <inter.woff2> <brand-dir> <phosphor-assets-dir> <styleguide-dir> <passphrase_intro.svg do upstream>
"""
import re
import sys

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from PIL import Image

from make_icons import HEADER, png, read_tokens, symbol, tile_svg, write

W, H = 964, 640  # 2× o GIF do upstream (482×320): mesma proporção, nítido em telas densas


# ---------------------------------------------------------------- utilidades
class Text:
    """Texto em Inter convertido em path (sem depender de fontes instaladas no sistema)."""

    def __init__(self, woff2, weight):
        self.font = instancer.instantiateVariableFont(TTFont(woff2), {"wght": weight, "opsz": 14})
        self.gs = self.font.getGlyphSet()
        self.cmap = self.font.getBestCmap()
        self.upem = self.font["head"].unitsPerEm

    def width(self, text, size):
        return sum(self.gs[self.cmap[ord(c)]].width for c in text) * size / self.upem

    def path(self, text, x, baseline, size, fill):
        s = size / self.upem
        pen = SVGPathPen(self.gs, ntos=lambda v: f"{v:.2f}".rstrip("0").rstrip("."))
        for c in text:
            name = self.cmap[ord(c)]
            self.gs[name].draw(TransformPen(pen, (s, 0, 0, -s, x, baseline)))
            x += self.gs[name].width * s
        return f'<path fill="{fill}" d="{pen.getCommands()}"/>'


def phosphor(assets, name, weight, x, y, size, fill):
    svg = open(f"{assets}/{weight}/{name}-{weight}.svg", encoding="utf-8").read()
    paths = "".join(f'<path d="{d}"/>' for d in re.findall(r'<path\b[^>]*\bd="([^"]+)"', svg))
    return f'<g transform="translate({x} {y}) scale({size / 256})" fill="{fill}">{paths}</g>'


def embed(svg, x, y, size, native=32):
    body = re.search(r"<svg[^>]*>(.*)</svg>", svg, flags=re.S).group(1)
    return f'<g transform="translate({x} {y}) scale({size / native})">{body}</g>'


# ---------------------------------------------------------------- pin_passbolt.gif
def pin_scene(c, regular, semibold, ph, tile):
    bg, card, popover, muted, accent = c["background"], c["card"], c["popover"], c["muted"], c["accent"]
    fg, mfg, primary = c["foreground"], c["muted-foreground"], c["primary"]
    o = []
    o.append(f'<rect width="{W}" height="{H}" fill="{bg}"/>')
    # Faixa de abas e barra de ferramentas.
    o.append(f'<rect width="{W}" height="56" fill="{card}"/>')
    o.append(f'<path d="M24 56 V26 a12 12 0 0 1 12 -12 H300 a12 12 0 0 1 12 12 V56 Z" fill="{muted}"/>')
    o.append(f'<rect x="44" y="27" width="16" height="16" rx="4" fill="{mfg}" opacity=".5"/>')
    o.append(f'<rect x="72" y="31" width="150" height="8" rx="4" fill="{mfg}" opacity=".5"/>')
    o.append(f'<rect y="56" width="{W}" height="72" fill="{muted}"/>')
    o.append(f'<rect x="24" y="72" width="620" height="40" rx="20" fill="{accent}"/>')
    o.append(phosphor(ph, "magnifying-glass", "bold", 42, 82, 20, mfg))
    o.append(f'<rect x="76" y="88" width="220" height="8" rx="4" fill="{mfg}" opacity=".45"/>')
    o.append(phosphor(ph, "star", "bold", 606, 82, 20, mfg))
    # Ícone fixado na barra (destaque) + quebra-cabeça + menu.
    o.append(f'<rect x="666" y="70" width="44" height="44" rx="12" fill="none" stroke="{primary}" stroke-width="3"/>')
    o.append(embed(tile, 674, 78, 28))
    o.append(f'<rect x="726" y="70" width="44" height="44" rx="12" fill="{accent}"/>')
    o.append(phosphor(ph, "puzzle-piece", "bold", 736, 80, 24, fg))
    o.append(f'<circle cx="806" cy="92" r="16" fill="{accent}"/>')
    o.append(f'<circle cx="806" cy="92" r="11" fill="{mfg}" opacity=".6"/>')
    o.append(phosphor(ph, "dots-three-vertical", "bold", 840, 80, 24, fg))
    # Menu de extensões.
    px, py, pw, ph_ = 470, 140, 460, 300
    o.append(f'<rect x="{px + 4}" y="{py + 10}" width="{pw}" height="{ph_}" rx="20" fill="#000" opacity=".35"/>')
    o.append(f'<rect x="{px}" y="{py}" width="{pw}" height="{ph_}" rx="20" fill="{popover}" stroke="{c["border-solid"]}"/>')
    o.append(semibold.path("Extensões", px + 32, py + 58, 26, fg))
    o.append(phosphor(ph, "x", "bold", px + pw - 52, py + 34, 22, mfg))
    o.append(regular.path("Sem necessidade de acesso", px + 32, py + 104, 18, mfg))
    # Linha do Ânima Vault (realçada) com o alfinete.
    ry = py + 128
    o.append(f'<rect x="{px + 16}" y="{ry}" width="{pw - 32}" height="64" rx="14" fill="{accent}"/>')
    o.append(embed(tile, px + 32, ry + 14, 36))
    o.append(semibold.path("Ânima Vault", px + 84, ry + 40, 21, fg))
    o.append(phosphor(ph, "push-pin", "fill", px + pw - 100, ry + 18, 28, primary))
    o.append(phosphor(ph, "dots-three-vertical", "bold", px + pw - 56, ry + 20, 24, mfg))
    o.append(f'<rect x="{px + 16}" y="{py + 214}" width="{pw - 32}" height="2" fill="{c["border-solid"]}"/>')
    o.append(phosphor(ph, "gear-six", "bold", px + 32, py + 236, 24, mfg))
    o.append(regular.path("Gerenciar extensões", px + 72, py + 255, 18, fg))
    # Cursor sobre o alfinete.
    o.append(phosphor(ph, "navigation-arrow", "fill", px + pw - 72, ry + 40, 36, fg).replace(
        "<g ", '<g style="filter:drop-shadow(0 2px 2px rgba(0,0,0,.5))" ', 1))
    # Seta curva do alfinete até o ícone fixado.
    o.append(
        f'<path d="M{px + pw - 120} {ry + 6} C {px + pw - 170} {ry - 50}, 720 160, 690 122" fill="none" '
        f'stroke="{primary}" stroke-width="4" stroke-linecap="round" stroke-dasharray="2 12"/>'
    )
    o.append(f'<path d="M680 132 L690 118 L702 130" fill="none" stroke="{primary}" stroke-width="4" '
             f'stroke-linecap="round" stroke-linejoin="round"/>')
    # Conteúdo da página (esmaecido).
    for i, w in enumerate((300, 380, 240)):
        o.append(f'<rect x="56" y="{200 + i * 36}" width="{w}" height="14" rx="7" fill="{mfg}" opacity=".18"/>')
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">{"".join(o)}</svg>'


# ---------------------------------------------------------------- passphrase_intro.svg
def recolor_passphrase(svg, c):
    swaps = {
        'fill="black"': f'fill="{c["brand-black"]}"',
        'fill="white"': f'fill="{c["foreground"]}"',
        'stroke="white"': f'stroke="{c["muted-foreground"]}"',
        'stroke="#DD6A00"': f'stroke="{c["warning"]}"',
        'stroke="#009900"': f'stroke="{c["success"]}"',
    }
    for a, b in swaps.items():
        svg = svg.replace(a, b)
    leftover = set(re.findall(r'(?:fill|stroke)="(#[0-9A-Fa-f]{3,6}|black|white)"', svg)) - {
        c["brand-black"], c["foreground"], c["muted-foreground"], c["warning"], c["success"]}
    if leftover:
        sys.exit(f"✘ passphrase_intro.svg: cores do upstream não mapeadas: {leftover}")
    return svg


# ---------------------------------------------------------------- email.png
def email_svg(c, ph):
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 268 256" width="268" height="256">'
        + phosphor(ph, "envelope-simple-open", "fill", 14, 8, 240, c["accent"])
        + phosphor(ph, "envelope-simple-open", "bold", 14, 8, 240, c["muted-foreground"])
        + f'<circle cx="196" cy="70" r="42" fill="{c["primary"]}" stroke="{c["background"]}" stroke-width="8"/>'
        + phosphor(ph, "check", "bold", 170, 44, 52, c["primary-foreground"])
        + "</svg>"
    )


def main(tokens_css, woff2, brand_dir, ph, styleguide, passphrase_upstream):
    c = read_tokens(tokens_css)
    for k in ("background", "card", "popover", "muted", "accent", "foreground", "primary", "primary-foreground",
              "warning", "success"):
        if not re.fullmatch(r"#[0-9a-fA-F]{6}", c.get(k, "")):
            sys.exit(f"✘ token --{k} não é um hexadecimal resolvível: {c.get(k)}")
    # --border é translúcido (rgb/alpha); numa imagem opaca usamos o equivalente sólido sobre o popover.
    c["border-solid"] = c["accent"]
    ill = f"{styleguide}/src/img/illustrations"
    tile = tile_svg(symbol(brand_dir), c["brand-primary"], c["brand-black"])

    scene = pin_scene(c, Text(woff2, 400), Text(woff2, 600), ph, tile)
    write("/tmp/pin.svg", scene)
    png(scene, "/tmp/pin.png", W)
    Image.open("/tmp/pin.png").convert("RGB").quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE) \
        .save(f"{ill}/pin_passbolt.gif", optimize=True)

    # Sempre parte do ORIGINAL do upstream (extraído da tag por build-assets.sh): recolorir é idempotente.
    src = open(passphrase_upstream, encoding="utf-8").read()
    write(f"{ill}/passphrase_intro.svg", HEADER.replace("make_icons.py", "make_illustrations.py") + recolor_passphrase(src, c))

    png(email_svg(c, ph), f"{ill}/email.png", 268)
    print("✔ ilustrações geradas (pin estático, passphrase recolorida, e-mail)")


if __name__ == "__main__":
    main(*sys.argv[1:7])
