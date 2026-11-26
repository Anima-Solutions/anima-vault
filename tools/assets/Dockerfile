# Ferramentas para GERAR os assets da marca (ícones, favicons, logos). Só roda na máquina de quem
# atualiza a marca ou no CI. Não entra no build da extensão, do styleguide nem da imagem do servidor.
#   rsvg-convert (librsvg)  SVG → PNG
#   icotool (icoutils)      PNGs → favicon.ico
#   Pillow                  PNG → JPG (icon-90.jpg do upstream)
#   fontTools + hb-shape    converter texto em paths com kerning (lockup temporário "Ânima Vault")
FROM debian:bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends librsvg2-bin icoutils libharfbuzz-bin python3 python3-fonttools python3-brotli python3-pil \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /work
