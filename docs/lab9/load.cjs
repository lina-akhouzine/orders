// Run inside a dedicated pod. Use short-lived HTTP connections for Service balancing.
const http = require("node:http");
const [rate, seconds] = process.argv.slice(2).map(Number);
if (!(rate > 0 && rate <= 3000 && seconds > 0 && seconds <= 600)) throw Error("Invalid load");
const start = Date.now();
let sent = 0, ok = 0, errors = 0, pending = 0, credit = 0;
const print = () => console.log(new Date().toISOString(), {rate, sent, ok, errors, pending});
const report = setInterval(print, 10000);
const loop = setInterval(() => {
  if (Date.now() - start >= seconds * 1000) {
    clearInterval(loop);
    clearInterval(report);
    process.on("beforeExit", () => {
      print();
      if (errors || !ok || pending) process.exitCode = 1;
    });
    return;
  }
  credit = Math.min(50, credit + rate / 100);
  while (credit >= 1 && pending < 64) {
    credit--;
    pending++;
    sent++;
    const req = http.get("http://orders-service:8084/health", {agent:false}, res => {
      let body = "";
      res.on("data", chunk => body += chunk);
      res.on("end", () => {
        if (res.statusCode === 200 && body.includes('"UP"')) ok++;
        else errors++;
        pending--;
      });
      res.on("aborted", () => { pending--; errors++; });
    });
    const deadline = setTimeout(() => req.destroy(Error("timeout")), 3000);
    req.on("close", () => clearTimeout(deadline));
    req.on("error", () => { pending--; errors++; });
  }
}, 10);
