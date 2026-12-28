import { workerSource } from "@/components/phone/worker";

export const dynamic = "force-static";

/** The app's service worker. Never kept by the browser or a server in between, so a new version is noticed the next time the app opens. */
export const GET = () => new Response(workerSource(), { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-cache, no-store, max-age=0, must-revalidate" } });
