import { createApp } from "./app.js";
import { DATA_DIR } from "./data.js";
import { compileValidators, ROUTES } from "./bb/specs.js";

const port = Number(process.env.PORT ??  4110);
await compileValidators(); // request validation from the JV OpenAPI specs
createApp().listen(port, () => {
  console.log(`Ordering API on http://localhost:${port}  (docs: /docs, data: ${DATA_DIR}, api key: ${process.env.API_KEY ? "required" : "off"})`);
  console.log(`BB CLJ simulator: ${ROUTES.length} spec operations at Apigee paths (index: GET /bb-clj, callback: ${process.env.CALLBACK_URL ?? "none"})`);
});
