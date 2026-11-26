# Logo "Ânima Vault" (TEMPORÁRIO)

`anima-vault-branco.svg` e `anima-vault-preto.svg` são um lockup **provisório**, gerado por
`tools/assets/make_lockup.py` (chamado por `scripts/build-assets.sh`):

- parte do logo da solução "Hub" do Design System (símbolo + "Ânima" + nome);
- troca "Hub" por "Vault" em Inter (fonte do DS), convertido em paths, com kerning da própria Inter;
- usa a mesma altura de maiúscula e a mesma linha de base do nome original;
- usa o peso calculado para que a haste do "V" tenha a espessura da haste do "H" (Inter wght 340).

**Quando o DS publicar o logo oficial** (`brand/solucoes/vault-*.svg`):
1. Troque a chamada de `make_lockup.py` em `scripts/build-assets.sh` por uma cópia do SVG oficial.
2. Apague `tools/assets/make_lockup.py` e este README.
3. Rode `scripts/build-assets.sh` de novo.
