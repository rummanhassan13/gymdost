import postgres from "postgres";

let s: ReturnType<typeof postgres> | undefined;
/** Like sql() in client.ts, with the app's own search path, so triggers on members run as they do in the app. */
export const sql = () => (s ??= postgres(process.env.DATABASE_URL!, { max: 2, onnotice: () => {}, idle_timeout: 5, connection: { search_path: "gymdost, pg_temp" } }));
