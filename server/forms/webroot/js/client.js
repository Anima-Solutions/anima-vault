import { request } from "./api.js";
import { clientPage } from "./client-page.js";

clientPage(document.getElementById("client"), { token: location.hash.slice(1), api: request });
