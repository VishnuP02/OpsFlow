require("dotenv").config();

const app = require("./app");
const { migrate } = require("./db/migrate");
const { startGrpcServer } = require("./grpc/metricsServer");

const PORT = process.env.PORT || 5001;

async function main() {
  if (!process.env.JWT_SECRET) {
    console.error("JWT_SECRET must be set. Refusing to start without it.");
    process.exit(1);
  }

  if (process.env.SKIP_MIGRATIONS !== "true") {
    await migrate();
    console.log("Database schema is up to date");
  }

  app.listen(PORT, () => {
    console.log(`OpsFlow server running on port ${PORT}`);
    startGrpcServer();
  });
}

main().catch((error) => {
  console.error("Failed to start OpsFlow:", error);
  process.exit(1);
});
