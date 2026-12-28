/** Where someone goes once signed in. `next` comes from the address, so only screens of this app count: a link can't send anyone to another site. */
export function afterSignIn(next: string | null | undefined, admin: boolean) {
  const known = next && /^\/(app|admin)(\/[\w/-]*)?$/.test(next) && (admin || !next.startsWith("/admin")) ? next : null;
  return known ?? (admin ? "/admin" : "/app");
}
