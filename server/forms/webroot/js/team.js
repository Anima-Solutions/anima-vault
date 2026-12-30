import { request } from "./api.js";
import { teamPage } from "./team-page.js";

const open = () => teamPage(document.getElementById("team"), { api: request });
addEventListener("hashchange", open);
open();
