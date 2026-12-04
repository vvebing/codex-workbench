import { createWorkbenchServer } from "../../dist/server/http.js";

const server = createWorkbenchServer();
server.listen(Number(process.env.PORT ?? 5181), "127.0.0.1");
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => server.close());
