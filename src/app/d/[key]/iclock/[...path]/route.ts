import { toDevice } from "@/server/services/door-route";

/** Door machines whose address contains their own key: http://door.example/d/1234567890. The machine adds /iclock/… itself. */
export const dynamic = "force-dynamic";
export const GET = toDevice;
export const POST = toDevice;
