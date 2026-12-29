/** Modelos prontos: só preenchem o editor. Todos os blocos podem ser mudados depois. */
const block = (type, label, extra = {}) => ({ type, label, help: "", required: false, ...extra });
const access = (label, help = "", required = false) => block("access", label, { help, required });

export const TEMPLATES = [
  { name: "Em branco", blocks: [] },
  {
    name: "Site e hospedagem",
    blocks: [
      access("Painel do site", "Endereço, usuário e senha da área administrativa, como o /wp-admin.", true),
      access("Hospedagem", "Painel da empresa que hospeda o site."),
      access("Domínio", "Conta onde o domínio foi registrado, como o Registro.br."),
      access("FTP ou SFTP"),
      block("long_text", "Observações", { help: "Algo que precisamos saber antes de entrar?" }),
    ],
  },
  {
    name: "Redes sociais",
    blocks: [
      access("Instagram"),
      access("Facebook"),
      access("LinkedIn"),
      access("TikTok"),
      access("YouTube"),
      block("yes_no", "Alguma conta usa verificação em duas etapas?", { help: "Se sim, combinamos com você o melhor horário para entrar." }),
    ],
  },
  {
    name: "Anúncios e métricas",
    blocks: [
      access("Google Ads"),
      access("Meta Ads (Gerenciador de Negócios)"),
      access("Google Analytics"),
      access("Google Tag Manager"),
      block("short_text", "ID da conta do Google Ads", { help: "Dez números, no topo da tela do Google Ads." }),
    ],
  },
];
