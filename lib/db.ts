
import sql, { type ConnectionPool } from "mssql";

declare global {
  // eslint-disable-next-line no-var
  var _mssqlPool: Promise<ConnectionPool> | undefined;
}

export async function getPool(): Promise<ConnectionPool> {
  if (globalThis._mssqlPool) return globalThis._mssqlPool;

  const env = process.env;
  if (!env.DB_PASSWORD) throw new Error("Set DB_PASSWORD in .env.local");

  const pool = new sql.ConnectionPool({
    server: env.DB_SERVER || "SERVER-PC",
    port: Number(env.DB_PORT) || 1433,
    database: env.DB_NAME || "DB_HMS_OF_DST",
    user: env.DB_USER || "Sa",
    password: env.DB_PASSWORD,
    pool: { max: 10, min: 0, idleTimeoutMillis: 30000 },
    options: { encrypt: false, trustServerCertificate: true },
    connectionTimeout: 15000,
    requestTimeout: 60000,
  });

  const reset = (err: unknown) => {
    globalThis._mssqlPool = undefined;
    console.error("[MSSQL]", err);
  };

  pool.on("error", reset);

  globalThis._mssqlPool = pool.connect().catch((err) => {
    reset(err);
    throw err;
  });

  return globalThis._mssqlPool;
}

export async function closePool(): Promise<void> {
  const cached = globalThis._mssqlPool;
  globalThis._mssqlPool = undefined;
  await (await cached)?.close();
}