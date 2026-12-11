// tests/free-port.mjs — a port the OS says is free right now (bind :0, read it,
// close). For a child process that must be told its --port up front; a server
// started in-process should just listen(0). Replaces `22000 + Math.random()*1000`,
// which collided with other runs and with the Mac's own bridges.
import { createServer } from "node:net";
export const freePort = () => new Promise((resolve, reject) => {
  const s = createServer();
  s.unref();
  s.on("error", reject);
  s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => resolve(port)); });
});
