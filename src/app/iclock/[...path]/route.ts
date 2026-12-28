import { toDevice } from "@/server/services/door-route";

/** Door machines (ZKTeco push protocol) that can't have a key in their address. See docs/DOOR.md. */
export const dynamic = "force-dynamic";
export const GET = toDevice;
export const POST = toDevice;
