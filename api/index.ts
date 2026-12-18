import { createApiApp } from "../src/server/app.ts";

const app = createApiApp({ enableSsrHtml: true });

export default app;
