const http = require("http");
const fs = require("fs");
const path = require("path");

const host = "127.0.0.1";
const port = Number(process.env.PORT) || 4173;
const root = __dirname;
const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".webp": "image/webp",
};

http
  .createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, `http://${host}`).pathname);
    const requestedPath = path.resolve(root, `.${pathname}`);

    if (!requestedPath.startsWith(root)) {
      response.writeHead(403);
      response.end("Forbidden");
      return;
    }

    fs.stat(requestedPath, (statError, stats) => {
      const filePath = !statError && stats.isDirectory() ? path.join(requestedPath, "index.html") : requestedPath;
      fs.readFile(filePath, (readError, data) => {
        if (readError) {
          response.writeHead(404);
          response.end("Not found");
          return;
        }

        response.writeHead(200, {
          "Cache-Control": "no-store",
          "Content-Type": contentTypes[path.extname(filePath).toLowerCase()] || "application/octet-stream",
        });
        response.end(data);
      });
    });
  })
  .listen(port, host, () => {
    console.log(`SeriesTracker is running at http://${host}:${port}`);
  });
