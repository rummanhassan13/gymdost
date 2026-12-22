# The door: ZKTeco machines, the gateway and check-ins

> **Nothing here has been tried on a real machine.** Everything was tested against a stand-in we wrote ourselves (`scripts/fake-device.ts`), so the tests prove that both of our halves agree, not that a machine does. Before the first gym relies on it, do the [real-machine test](#testing-one-real-machine). The most important open question is whether pausing by group really keeps the door shut.

## How it works

1. A ZKTeco machine with a **Cloud Server (ADMS)** setting calls our server over plain HTTP. The machine always calls; we never can. It asks "anything for me?" every 30 seconds and sends each scan as it happens.
2. The call goes to the Cloudflare gateway (`gateway/`), which passes it to the app over HTTPS with a shared secret.
3. At each call the app compares what `member_state` says right now with what it believes is on the machine (`device_members`) and answers with at most 20 members' changes. Nothing is planned ahead, so an ending grace period, freeze or 24-hour pass is simply noticed at the next call.
4. The machine reports each result. Only then do we believe it. No answer in 2 minutes: the change is worked out again. A refusal: tried again at once twice, then after 2, 4, 8 … minutes, at most every 6 hours, and shown on the page. A payment never waits for such a delay.
5. If the internet drops, the machine keeps its list and the door keeps working. Scans arrive later with their own time and are judged for that moment.

Fingerprints and faces stay on the machine. We ask it not to send them, the gateway drops them if it does, and the app never stores them.

## What is documented, inferred and unproven

**We could not read ZKTeco's own protocol manuals.** The copies on [pdfcoffee](https://pdfcoffee.com/securitypushcommunicationprotocol-pdf-free.html), [Scribd](https://www.scribd.com/document/695654987/PushSDK-Development-Guide-V1-0) and [studylib](https://studylib.net/doc/27718586/ilide.info-attendance-push-communication-protocol-2020032...) wouldn't open, and the [General Introduction PDF](https://cdn.tvc.mx/media/92189/General-Introduction-of-PUSH-SDK-Protocol.pdf) gave us a feature overview, no formats. So "documented" below means: written down by people who read the manual or watched real machines. Get the two manuals ("Attendance PUSH Communication Protocol" and "Security PUSH Communication Protocol") from a ZKTeco dealer and check this table.

| Part | What we do | How sure |
| --- | --- | --- |
| `GET /iclock/getrequest` answered with `C:<id>:<command>` lines or `OK` | the same | Seen on a real SpeedFace-V5L ([s0x90](https://github.com/s0x90/zkteco-adms)) |
| `POST /iclock/devicecmd` with `ID=1&Return=0&CMD=DATA`, several per body | the same; 0 is success | Seen on that machine. Codes seen: -1 not supported or no data, -1002 bad syntax, -1004 no such feature |
| `DATA UPDATE USERINFO PIN=…⇥Name=…` and `DATA DELETE USERINFO PIN=…` | the same | Seen on that machine. It wrote `Privilege=`; we write `Pri=`, as in [this summary](https://www.standtech.tech/zkbiotime-push-sdk) and in what machines send themselves. **Which one sets it is unproven** |
| `GET /iclock/cdata?options=all` answered with `GET OPTION FROM: …` and settings | the same, with old and new names for the stamps | Second-hand summary and several open servers |
| `TimeZone=5` sets the machine's clock; `330` for +5:30 | the same | Seen on a real SilkBio-101TC, only at a fresh start ([skylinebiz](https://github.com/skylinebiz/adms/blob/main/docs/REFERENCE.md)) |
| `table=ATTLOG`: number, time, status, way of checking, separated by tabs | the same | Seen on real machines |
| Something after the server name in the address (`/d/KEY`) | our per-machine key | Seen on a real SilkBio-101TC (same source). **Unproven on other models**, so it can be turned off |
| `.aspx` at the end of the names | accepted | Seen on the same machine |
| `TransFlag=110010100000`: scans, operations and user records only | the same | Positions from the summary above |
| `INFO=` on a call: firmware, users, fingerprints, scans, address, …, faces | read, to notice a reset | From memory of the manual. If wrong, resets are noticed only from the operation log |
| Operation log numbers: 9 user deleted, 13 data cleared, 22 factory settings | everyone is sent again | From memory of a list common in open servers. **Unproven** |
| `GET /iclock/ping` | `OK` | Second-hand summary |
| Access machines: `registry` → `RegistryCode=…`, then `push`, then `registry=ok …` | the same | Seen on a real U1000 Pro ([0xa9u](https://github.com/0xa9u/zkteco-security-push-adms-python)) |
| Access machines: `table=rtlog` with `time= pin= cardno= event= verifytype=` | the same | Fields seen there. What the event numbers mean (0–19 opened, 20–99 refused, 100+ no person) is from memory. **Unproven** |
| Access machines: `DATA UPDATE user`, `DATA UPDATE/DELETE userauthorize` | tabs between fields | Written so in one [open package](https://github.com/dewanlab/laravel-zkteco-adms-core), which uses spaces between the fields of `userauthorize`. **Unproven which works** |

### Stopping a member without losing their fingerprint

| Way | What happens | Basis |
| --- | --- | --- |
| **Group** (fingerprint and face machines, the default) | `Grp=2` instead of `Grp=1`. The person and the finger stay | ZKTeco's [F18 manual](https://new-website-file.s3.ap-southeast-1.amazonaws.com/files/20230215/ZK_F18%20UM_EN%20v1.1_20230207_210X297mm%2013%20FEB%202023.pdf): a person gets in only during their time period **and** if their group is in an unlock combination; at first only group 1 is. So any other group should open nothing. **Inferred:** that `Grp=` sent this way takes effect at once, and that it works on models other than F18 |
| **Door permission** (access-control machines) | the `userauthorize` line is deleted, and written again after payment | How ZKTeco's access software grants doors. **Unproven here** |
| **Delete** | the person is removed | Seen to work. **The fingerprint is gone; they must enrol again after paying.** Last choice |

If group doesn't work, two things are worth trying on the real machine: the personal time period (`TZ=0001000200000000`, with period 2 set to a closed one), and `Enable=0`, which [another project](https://github.com/barikblog/estatemate-minmoe/blob/main/docs/device-profiles/ZKTECO-PUSH.md) quotes from the manual but never tried.

Attendance-only models (no lock relay) open no door at all. They can only record.

**"Turned away" may stay empty.** Some firmware doesn't report a scan it refused. Then a stopped member simply isn't in the list. When a scan does arrive for somebody who should be stopped while the machine had no pause yet, the page says that the door may have opened.

## Setting up a gym

1. Each member's number in GymDost must be **the same as their user ID on the machine**. Check a few before connecting: we write our names over the names with those numbers.
2. Nobody who runs the machine as administrator should use a member's number: we send every member as an ordinary user, which would take their admin rights away. Tell the gym to keep a separate number for that.
3. In GymDost: **Door & check-ins → Add**, type the serial number (sticker, or Menu → System info).
4. On the machine: **Menu → COMM. → Cloud Server Setting**. Enable Domain Name **on**; server address as shown, for example `http://door.example.com/d/1234567890`; port 80; HTTPS and proxy off. If it refuses `http://`, leave that out.
5. Restart the machine. The page should say **Online** within a minute. Check the machine's clock.
6. If it never connects: some firmware can't take anything after the name. Turn off "Ask for the key in the address", type the short address, and press "Yes, that's our machine" while on the gym's Wi-Fi.
7. New members: add them in GymDost first. A minute later their number is on the machine; enrol the finger under that number.
8. Selling or moving a machine: remove it in GymDost **and** clear the machine itself. Removing doesn't delete people from it.

## Testing one real machine

Write down model, firmware and result. Do the first four before any gym relies on this.

- [ ] It connects with the key in the address. If not, without.
- [ ] A test member with a finger enrolled gets in. Make them overdue (due date past the grace period). Within a minute: **does the door stay shut?**
- [ ] Record a payment. Does the door open again **without enrolling**?
- [ ] On the machine's user screen: did the group change, and did card, password and finger survive our update? (We don't send `Card` or `Passwd`; a machine might clear them.)
- [ ] Does a refused scan show under "Not let in"?
- [ ] Pull the network cable, scan, plug it in: does the scan arrive once, with the right time?
- [ ] Archive a member: are they gone from the machine?
- [ ] Clear the machine's data: is everyone sent again, and does the page say so?
- [ ] Set the clock wrong and restart: does it come right?
- [ ] An Urdu name and a very long name: are they readable? (We send UTF-8, at most 24 bytes.)
- [ ] How often does it really call? Some call every 3–8 seconds whatever we ask, which matters for the quotas below.
- [ ] Leave it for two days. Still online?

## What somebody pretending to be a machine could do

Machines have no password: they only say their serial number, over plain HTTP. What we do about it:

- The app takes door calls only with the gateway's secret. The gateway never passes on a caller's own headers.
- **Each machine has a 10-digit key in its address, required unless turned off.** With it, knowing the serial number isn't enough. A wrong key and an unknown serial number get the same answer.
- Typing in somebody else's serial number gives nothing: a machine is only connected through its key, or when somebody on the same internet connection confirms it. An unconfirmed entry is replaced when the real owner adds the machine.
- A machine can only read and answer its own gym's commands, and its scans are only matched with its own gym's members.
- A changed internet address is noted. Two addresses taking turns raise a warning. With a fixed internet address, the machine can be locked to it.
- Nothing a machine sends can change a fee, a date or anybody's access. Card numbers and admin rights it reports are never sent back to it, so a fake can't plant a card.

**What remains.** Plain HTTP can be read by anyone on the way: the gym's own Wi-Fi, its internet provider. They see names, member numbers, scan times and the key. With the key, or with the key turned off and the serial number known, somebody could read members' names and numbers, send false check-ins, and collect a pause and report it as done so that the real machine never gets it. The last one is the serious one: after any warning, make a new key and press "Sync everything again". If a machine offers HTTPS, use `https://` with port 443: the gateway answers both.

## The QR code at the entrance

`/c/<gym>?k=<code>` checks a member in from their own phone: phone and member number once, then a signed cookie for 180 days. The screen shows a running clock and a moving band, and turns grey after 3 minutes. It doesn't open a door. A visit within 10 minutes counts once.

What it can't stop: somebody who photographs the printed code can check in from home. Staff see that as a check-in with nobody there. A new code (owner only) ends the old one.

## Limits of the free plans

| | Per machine, every 30 s | Free limit | Machines |
| --- | --- | --- | --- |
| Cloudflare Worker | 2,880 calls + about 400 for scans and results = about 3,300 a day | [100,000 a day](https://developers.cloudflare.com/workers/platform/limits/index.md), all accounts' Workers together | about 30; plan for 25 |
| Vercel Hobby | about 100,000 a month | [1,000,000 function calls a month](https://vercel.com/docs/plans/hobby.md) for the whole app | about 10 if nothing else used it; realistically 4 to 6 |

- An open Door page asks every 8 seconds (devices every 30). Open 12 hours a day that is about 200,000 calls a month, twice what a machine uses.
- A machine that calls every 5 seconds whatever we say uses 17,000 calls a day: 5 of those fill the Worker's free plan.
- When the Worker's day is used up, Cloudflare answers with an error until midnight UTC (5 AM in Pakistan). Doors keep working with the list they have. Anybody can cause this by calling the address a lot; a free rate-limiting rule on the domain helps.
- `DOOR_POLL_SECONDS` changes the 30. Longer means a payment takes longer to reach the door.
- On an ordinary Node server with `DOOR_DIRECT=1` neither limit applies. But Next.js sends answers in chunks without a length, and we don't know that every machine understands that. The gateway sends the length, so prefer it.

Settings: `DOOR_URL`, `DOOR_POLL_SECONDS`, `DOOR_DIRECT`, `GATEWAY_SECRET` (see `.env.example`). When a gym's GymDost plan ends, its door and QR code keep working; staff just can't change anything.

## Trying it without a machine

```
npx tsx scripts/fake-device.ts --url http://localhost:3000/d/KEY --serial SERIAL --secret YOUR_GATEWAY_SECRET --poll 5
```
Then type `enrol 1001`, `scan 1001`, `users`, `offline`, `online`, `reset` or `quit`. Tests: `tests/door*.test.ts`, `tests/gateway.test.ts`, `tests/checkins.test.ts`, `tests/attendance.test.tsx`.
