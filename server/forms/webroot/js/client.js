import { request } from "./api.js";
import { clientPage } from "./client-page.js";

clientPage(document.getElementById("client"), { token: location.hash.slice(1), api: request });

// Só o fragmento muda quando outro link é colado na mesma aba, e o navegador não recarrega sozinho.
addEventListener("hashchange", () => location.reload());
