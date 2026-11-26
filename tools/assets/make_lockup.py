"""
Lockup TEMPORÁRIO "Ânima Vault" (até o DS publicar o logo oficial da solução).

Parte do logo de uma solução existente do DS (padrão: símbolo + "Ânima" + nome da solução), remove os
paths do nome ("Hub") e desenha "Vault" em Inter (fonte do DS) convertido em paths, com:
  - a mesma altura de maiúscula e linha de base do nome original;
  - o peso da Inter escolhido para que a haste vertical tenha a mesma espessura da haste do "H";
  - kerning real da Inter (hb-shape / HarfBuzz).

Uso (dentro do container tools/assets):
  python3 make_lockup.py <solucao-branco.svg> <solucao-preto.svg> <inter.woff2> <saida-dir>
"""
import json
import re
import subprocess
import sys
import tempfile

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

from svgbbox import path_bounds

TEXT = "Vault"
NAME_START_X = 2400  # paths cujo x mínimo passa daqui formam o nome da solução (depois de "Ânima")


def name_paths(svg):
    """Paths <path ... d="..."/> do nome da solução (à direita de "Ânima")."""
    out = []
    for m in re.finditer(r'<path\b[^>]*\bd="([^"]+)"[^>]*/>', svg):
        x0, y0, x1, y1 = path_bounds(m.group(1))
        if x0 > NAME_START_X:
            out.append((m, (x0, y0, x1, y1)))
    if not out:
        sys.exit("✘ não achei os paths do nome da solução")
    return out


def stem_width(svg_d):
    """Espessura da 1ª haste vertical: primeiro 'h' depois do M inicial (ex.: M2445.51,201.73h32.7…)."""
    m = re.match(r"M[-\d.]+,[-\d.]+h([\d.]+)", svg_d)
    return float(m.group(1)) if m else None


def instance(font_path, wght):
    f = TTFont(font_path)
    return instancer.instantiateVariableFont(f, {"wght": wght, "opsz": 32})


def glyph_stem(font, scale):
    """Haste vertical da Inter: largura do glifo 'l' (uma haste só), já na escala do logo."""
    gs = font.getGlyphSet()
    b = BoundsPen(gs)
    gs[font.getBestCmap()[ord("l")]].draw(b)
    return (b.bounds[2] - b.bounds[0]) * scale


def shape(ttf_path):
    out = subprocess.check_output(["hb-shape", "--output-format=json", ttf_path, TEXT], text=True)
    return json.loads(out)


def build(src_white, src_black, woff2, outdir):
    white = open(src_white, encoding="utf-8").read()
    black = open(src_black, encoding="utf-8").read()
    paths = name_paths(white)
    cap_top = min(b[1] for _, b in paths if True)
    # Linha de base: a base do "Â" de Ânima (y máximo dos glifos com fundo reto). Mais robusto: o y que
    # mais se repete como base no logo, 535.4 nos logos de solução do DS.
    baseline = float(re.search(r"M[\d.]+,([\d.]+)h", white).group(1))
    x_start = min(b[0] for _, b in paths)
    target_cap = baseline - cap_top
    target_stem = stem_width(paths[0][0].group(1))

    base = TTFont(woff2)
    scale = target_cap / base["OS/2"].sCapHeight
    # Escolhe o peso cuja haste mais se aproxima da haste original.
    best = min(range(100, 901, 10), key=lambda w: abs(glyph_stem(instance(woff2, w), scale) - target_stem))
    font = instance(woff2, best)

    font.flavor = None  # salva como TTF de verdade (o HarfBuzz não lê WOFF2)
    with tempfile.NamedTemporaryFile(suffix=".ttf") as tmp:
        font.save(tmp.name)
        glyphs = shape(tmp.name)
    gs = font.getGlyphSet()
    order = font.getGlyphOrder()

    # Alinha a borda esquerda do "V" com a borda esquerda do nome original.
    first = gs[order[glyphs[0]["g"]] if isinstance(glyphs[0]["g"], int) else glyphs[0]["g"]]
    b = BoundsPen(gs)
    first.draw(b)
    pen_x = x_start / scale - b.bounds[0]

    svg_pen = SVGPathPen(gs, ntos=lambda v: f"{v:.2f}".rstrip("0").rstrip("."))
    right = 0.0
    for g in glyphs:
        name = order[g["g"]] if isinstance(g["g"], int) else g["g"]
        # fonte → SVG: escala, inverte o eixo y e desloca para a linha de base do logo
        t = TransformPen(svg_pen, (scale, 0, 0, -scale, (pen_x + g.get("dx", 0)) * scale, baseline))
        gs[name].draw(t)
        gb = BoundsPen(gs)
        gs[name].draw(gb)
        if gb.bounds:
            right = max(right, (pen_x + g.get("dx", 0) + gb.bounds[2]) * scale)
        pen_x += g["ax"]
    vault_d = svg_pen.getCommands()

    for variant, svg in (("branco", white), ("preto", black)):
        cls = re.search(r'<path\b[^>]*class="([^"]+)"', svg)
        attr = f' class="{cls.group(1)}"' if cls else ""
        for m, _ in name_paths(svg):
            svg = svg.replace(m.group(0), "")
        new_path = f'<path{attr} d="{vault_d}"/>'
        svg = re.sub(r"(</g>\s*</svg>)", new_path + r"\n  \1", svg, count=1)
        vb = re.search(r'viewBox="0 0 ([\d.]+) ([\d.]+)"', svg)
        width = max(float(vb.group(1)) - (float(vb.group(1)) - right) + 0.5, right + 0.5)
        svg = svg.replace(vb.group(0), f'viewBox="0 0 {width:.2f} {vb.group(2)}"')
        svg = re.sub(r'<svg id="[^"]*"', '<svg id="Anima-Vault"', svg, count=1)
        svg = svg.replace(
            "<svg ",
            "<!-- TEMPORÁRIO: lockup 'Ânima Vault' gerado por anima-vault/tools/assets/make_lockup.py "
            f"(Inter wght {best}, opsz 32). Substituir pelo logo oficial da solução quando o DS publicar. -->\n<svg ",
            1,
        )
        path = f"{outdir}/anima-vault-{variant}.svg"
        open(path, "w", encoding="utf-8").write(svg)
        print(f"✔ {path} (Inter wght {best}, escala {scale:.4f}, largura {width:.1f})")


if __name__ == "__main__":
    build(*sys.argv[1:5])
