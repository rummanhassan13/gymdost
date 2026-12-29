/**
 * "npm run build". Hostinger picks this script by itself, but there the site also needs its database set up, the folder that
 * runs without packages, and the check for blanks. So on Hostinger it does all of "build:hostinger". Anywhere else it is "next build".
 */
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

/** Hostinger builds in /home/u123456789/domains/nafaro.app/hbuilds/source. */
export const onHostinger = (dir) => /^\/home\/u\d+\/domains\/|\/hbuilds\//.test(`${dir}/`);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const [cmd, rest] = onHostinger(process.cwd()) ? ["npm", ["run", "build:hostinger"]] : ["npx", ["next", "build", ...args]];
  process.exit(spawnSync(cmd, rest, { stdio: "inherit" }).status ?? 1);
}
