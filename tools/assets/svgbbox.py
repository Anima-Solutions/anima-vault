"""Caixa delimitadora aproximada (pontos finais + pontos de controle) de um atributo `d` de path SVG."""
import re

_TOKEN = re.compile(r"[MmLlHhVvCcSsQqTtAaZz]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?")
_ARGS = {"M": 2, "L": 2, "H": 1, "V": 1, "C": 6, "S": 4, "Q": 4, "T": 2, "A": 7, "Z": 0}


def path_bounds(d):
    toks = _TOKEN.findall(d)
    xs, ys = [], []
    x = y = sx = sy = 0.0
    i, cmd = 0, None
    while i < len(toks):
        if toks[i].isalpha():
            cmd = toks[i]
            i += 1
            if cmd in "Zz":
                x, y = sx, sy
                continue
        up = cmd.upper()
        n = _ARGS[up]
        a = [float(t) for t in toks[i:i + n]]
        i += n
        rel = cmd.islower()
        if up == "H":
            x = a[0] + (x if rel else 0)
        elif up == "V":
            y = a[0] + (y if rel else 0)
        elif up == "A":
            x, y = a[5] + (x if rel else 0), a[6] + (y if rel else 0)
        else:
            pts = [(a[k] + (x if rel else 0), a[k + 1] + (y if rel else 0)) for k in range(0, n, 2)]
            for px, py in pts[:-1]:
                xs.append(px)
                ys.append(py)
            x, y = pts[-1]
        xs.append(x)
        ys.append(y)
        if up == "M":
            sx, sy = x, y
            cmd = "l" if rel else "L"  # coordenadas extras após M são lineto
    return min(xs), min(ys), max(xs), max(ys)
