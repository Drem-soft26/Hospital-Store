
import sql, {
  type ConnectionPool,
  type config as SqlConfig,
} from "mssql";

/* =========================================================
   DEFAULT DATABASE SETTINGS
   ========================================================= */

const DEFAULT_SERVER = "SERVER-PC";
const DEFAULT_PORT = 1433;
const DEFAULT_DATABASE = "DB_HMS_OF_DST";
const DEFAULT_USER = "Sa";

/* =========================================================
   PARSE CONNECTION STRING
   ========================================================= */

function parseConnectionString(
  cs: string,
): Record<string, string> {
  const out: Record<string, string> = {};

  for (const part of cs.split(";")) {
    const eq = part.indexOf("=");

    if (eq === -1) continue;

    const key = part
      .slice(0, eq)
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "");

    const value = part
      .slice(eq + 1)
      .trim();

    if (key) {
      out[key] = value;
    }
  }

  return out;
}

/* =========================================================
   GET PORT
   ========================================================= */

function getPort(
  raw: string | undefined,
): number {
  if (!raw) {
    return DEFAULT_PORT;
  }

  const port = Number(raw);

  if (
    !Number.isInteger(port) ||
    port <= 0 ||
    port > 65535
  ) {
    throw new Error(
      `Invalid DB_PORT: ${raw}`,
    );
  }

  return port;
}

/* =========================================================
   BUILD SQL CONFIG
   ========================================================= */

function buildConfig(): SqlConfig {
  const connectionString =
    process.env.DB_CONNECTION_STRING || "";

  const cs = parseConnectionString(
    connectionString,
  );

  /* ---------------- SERVER ---------------- */

  const server =
    process.env.DB_SERVER ||
    cs.server ||
    cs.datasource ||
    cs.address ||
    DEFAULT_SERVER;

  /* ---------------- USER ---------------- */

  const user =
    process.env.DB_USER ||
    cs.userid ||
    cs.user ||
    cs.uid ||
    DEFAULT_USER;

  /* ---------------- PASSWORD ---------------- */

  const password =
    process.env.DB_PASSWORD ||
    cs.password ||
    cs.pwd;

  /* ---------------- DATABASE ---------------- */

  const database =
    process.env.DB_NAME ||
    cs.database ||
    cs.initialcatalog ||
    DEFAULT_DATABASE;

  /* ---------------- PORT ---------------- */

  const port = getPort(
    process.env.DB_PORT ||
      cs.port ||
      String(DEFAULT_PORT),
  );

  /* =======================================================
     VALIDATION
     ======================================================= */

  if (!server) {
    throw new Error(
      "SQL Server name is missing.",
    );
  }

  if (!user) {
    throw new Error(
      "SQL Server username is missing.",
    );
  }

  if (!password) {
    throw new Error(
      "SQL Server password is missing. Set DB_PASSWORD in .env.local.",
    );
  }

  if (!database) {
    throw new Error(
      "SQL Server database name is missing.",
    );
  }

  /* =======================================================
     RETURN CONFIG
     ======================================================= */

  return {
    server,
    user,
    password,
    database,
    port,

    /* ---------------- CONNECTION POOL ---------------- */

    pool: {
      max: 10,
      min: 0,
      idleTimeoutMillis: 30000,
    },

    /* ---------------- SQL OPTIONS ---------------- */

options: {
  encrypt: false,
  trustServerCertificate: true,
  enableArithAbort: true,
},
    /* ---------------- TIMEOUTS ---------------- */

    connectionTimeout: 15000,

    requestTimeout: 60000,
  };
}

/* =========================================================
   GLOBAL MSSQL POOL
   ========================================================= */

declare global {
  // eslint-disable-next-line no-var
  var _mssqlPool:
    | Promise<ConnectionPool>
    | undefined;
}

/* =========================================================
   GET DATABASE POOL
   ========================================================= */

export async function getPool(): Promise<ConnectionPool> {
  /*
   * Reuse existing connection.
   */
  if (globalThis._mssqlPool) {
    return globalThis._mssqlPool;
  }

  /*
   * Build config.
   */
  const config = buildConfig();

  console.log(
    `[MSSQL] Connecting to ${config.server}:${config.port}/${config.database}`,
  );

  /*
   * Create connection pool.
   */
  const pool = new sql.ConnectionPool(
    config,
  );

  /*
   * Pool error listener.
   */
  pool.on("error", (err) => {
    console.error(
      "[MSSQL] Pool error:",
      err,
    );

    /*
     * Allow next request to reconnect.
     */
    globalThis._mssqlPool = undefined;
  });

  /*
   * Connect.
   */
  globalThis._mssqlPool = pool
    .connect()
    .then((connectedPool) => {
      console.log(
        `[MSSQL] Connected successfully to ${config.server}:${config.port}/${config.database}`,
      );

      return connectedPool;
    })
    .catch((err) => {
      console.error(
        "[MSSQL] Connection failed:",
        err,
      );

      /*
       * Clear failed promise.
       */
      globalThis._mssqlPool = undefined;

      throw err;
    });

  return globalThis._mssqlPool;
}

/* =========================================================
   CLOSE DATABASE POOL
   ========================================================= */

export async function closePool(): Promise<void> {
  if (!globalThis._mssqlPool) {
    return;
  }

  try {
    const pool =
      await globalThis._mssqlPool;

    if (pool.connected) {
      await pool.close();

      console.log(
        "[MSSQL] Connection pool closed.",
      );
    }
  } catch (err) {
    console.error(
      "[MSSQL] Error closing pool:",
      err,
    );
  } finally {
    globalThis._mssqlPool = undefined;
  }
}