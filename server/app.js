const fs = require("fs");
const path = require("path");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");

const authRoutes = require("./routes/authRoutes");
const adminRoutes = require("./routes/adminRoutes");
const requestRoutes = require("./routes/requestRoutes");

const app = express();

// Helmet's defaults, minus upgrade-insecure-requests: it would force asset loads
// to https and break the app when it is run over plain http://localhost (for
// example with docker compose). TLS is terminated by the host in production.
app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: { "upgrade-insecure-requests": null },
    },
  })
);

// Same-origin in production and behind the Vite proxy in development, so CORS is
// only enabled when explicit origins are configured.
if (process.env.CORS_ORIGIN) {
  app.use(cors({ origin: process.env.CORS_ORIGIN.split(",").map((o) => o.trim()) }));
}

app.use(express.json({ limit: "100kb" }));

app.get("/healthz", (req, res) => res.json({ status: "ok" }));

app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/requests", requestRoutes);

app.use("/api", (req, res) => res.status(404).json({ message: "Not found" }));

// In the Docker image the built React app is copied to ./public and served here,
// so the whole product runs as one service behind one URL.
const clientDir = process.env.CLIENT_DIR || path.join(__dirname, "public");
const indexFile = path.join(clientDir, "index.html");

if (fs.existsSync(indexFile)) {
  app.use(express.static(clientDir));
  app.use((req, res, next) => {
    if (req.method !== "GET") return next();
    res.sendFile(indexFile);
  });
} else {
  app.get("/", (req, res) => res.send("OpsFlow API is running"));
}

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ message: "Malformed JSON body" });
  }
  console.error(err);
  res.status(500).json({ message: "Something went wrong" });
});

module.exports = app;
