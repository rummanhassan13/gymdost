# Nafaro door gateway

A small Cloudflare Worker with two jobs:

1. ZKTeco machines call it over plain `http://`. It passes `/iclock/*` and `/d/KEY/iclock/*` to the app over HTTPS, with a secret the app checks and the machine's internet address. Everything else gets "Not found". Fingerprints, faces and photos are dropped here.
2. Every 5 minutes it starts the app's clock (`POST /api/jobs/tick`): reminders, summaries, billing.

It stores nothing. It has never been deployed; the code was tested in Node (`tests/gateway.test.ts`).

## Putting it online

You need a free Cloudflare account. From this folder:

```
# in wrangler.toml, set APP_URL to the app's https address
npx wrangler login
npx wrangler secret put GATEWAY_SECRET     # the same value as the app's GATEWAY_SECRET
npx wrangler deploy
```
Then set `DOOR_URL` in the app to the gateway's address **starting with http://**.

**With your own domain (better: short enough to type on a machine).** The domain must be on Cloudflare. Uncomment `routes` in `wrangler.toml` and deploy again. Then make sure Cloudflare doesn't send `http://` calls on to `https://`:

- SSL/TLS → Edge Certificates → **Always Use HTTPS: off**. This setting is [for the whole domain](https://developers.cloudflare.com/ssl/edge-certificates/additional-options/always-use-https/index.md). If your website is on the same domain, make a Redirect Rule there for the website's names only.
- Check that no Redirect Rule or Page Rule covers the door's name.

**Without a domain.** The `workers.dev` address answers plain `http://` without redirecting, [according to Cloudflare's forum](https://community.cloudflare.com/t/why-does-my-worker-have-no-redirect-from-http-to-https-despite-fetching-and-returning-an-https-website/325018) and [a team that measured it](https://github.com/IanMStevenson/b-oss/issues/595). It has no "Always Use HTTPS" switch.

Cloudflare's Worker pages don't promise plain HTTP in so many words. The [routes page](https://developers.cloudflare.com/workers/configuration/routing/routes/) says that a route without a scheme matches both `http://` and `https://`; for a custom domain we found no such sentence. So check it once after deploying:

```
curl -i "http://door.example.com/iclock/getrequest?SN=TEST1234"
```

Browsers open every `.app` address over https only, so test a door address such as `door.nafaro.app` with `curl`, not in a browser. Door machines aren't browsers and use plain http as before.
You want `403` and `REFUSED`. A `301` means something still redirects.

## Free plan

100,000 calls a day, 10 ms of computing per call, 5 cron triggers per account (this uses one). Waiting for the app doesn't count as computing. That carries about 25 machines at one call per 30 seconds; see `docs/DOOR.md`.
