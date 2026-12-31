import pg from "pg";
import { SUPABASE_CA } from "./_supabaseCa.js";

// Called daily by the Vercel schedule in vercel.json. A real query is what stops
// Supabase pausing the free project after a week of inactivity.
export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  let client;
  try {
    client = new pg.Client({
      connectionString: process.env.KEEPALIVE_DATABASE_URL,
      connectionTimeoutMillis: 10_000,
      query_timeout: 10_000,
      ssl: { ca: SUPABASE_CA },
    });
    // Without a listener, a connection dropped mid-query would crash the process.
    client.on("error", () => {});
    await client.connect();
    await client.query("SELECT 1");
    console.log("keepalive ok");
    return Response.json({ ok: true });
  } catch (error) {
    // Never log the whole error: an invalid-URL error carries the connection string.
    console.error("keepalive failed:", error.code ?? error.message);
    return Response.json({ ok: false }, { status: 500 });
  } finally {
    await client?.end().catch(() => {});
  }
}
