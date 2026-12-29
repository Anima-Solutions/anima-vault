import { request } from "./api.js";
import { teamPage } from "./team-page.js";

teamPage(document.getElementById("team"), { api: request });
