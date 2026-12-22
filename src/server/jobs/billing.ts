import "server-only";

/** Filled in by the "billing" part of the build. Must be safe to run twice. */
export async function run(): Promise<Record<string, unknown>> {
  return {};
}
