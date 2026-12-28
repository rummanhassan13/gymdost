import { describe, expect, it } from "vitest";
import { commandWorked, deviceName, memberCommands, parseAccessLog, parseAttlog, parseInfo, parseOperlog, parseResults, timeZoneValue, unpackTime } from "../src/server/services/door-protocol";

const now = new Date("2026-12-22T10:00:00Z"); // 15:00 in Karachi
const att = { kind: "attendance", pauseMethod: "group", pauseGroup: 2 } as const;

describe("text we send to a machine", () => {
  it("can't be broken by a member's name", () => {
    for (const evil of ["Ali\tPri=14", "Ali\nC:9:DATA DELETE USERINFO PIN=1001", "Ali\r\nx", "Ali\u2028x", "Ali\u0085x", "\u0000\u0007Ali", "A=1&Return=0"]) {
      const [c, ...more] = memberCommands(att, { code: 1001, name: evil }, "enabled");
      expect(more).toEqual([]);
      expect(c).not.toMatch(/[\r\n\u2028\u2029\u0085\0]/);
      expect(c.split("\t").map((f) => f.split("=")[0])).toEqual(["DATA UPDATE USERINFO PIN", "Name", "Pri", "Grp"]);
      expect(c).toContain("\tPri=0\t");
    }
    expect(deviceName("\t\n", 1007)).toBe("Member 1007");
    const urdu = deviceName("محمد عبداللہ خان صاحب", 1);
    expect(Buffer.byteLength(urdu)).toBeLessThanOrEqual(24);
    expect(urdu).not.toContain("\ufffd");
  });
  it("pauses in the way the machine is set to", () => {
    const m = { code: 1001, name: "Ali" };
    expect(memberCommands(att, m, "paused")).toEqual(["DATA UPDATE USERINFO PIN=1001\tName=Ali\tPri=0\tGrp=2"]);
    expect(memberCommands({ ...att, pauseMethod: "delete" }, m, "paused")).toEqual(["DATA DELETE USERINFO PIN=1001"]);
    expect(memberCommands(att, m, "removed")).toEqual(["DATA DELETE USERINFO PIN=1001"]);
    const acc = { kind: "access", pauseMethod: "authorize", pauseGroup: 2 } as const;
    expect(memberCommands(acc, m, "paused")[0]).toBe("DATA DELETE userauthorize Pin=1001"); // the door permission goes first
    expect(memberCommands(acc, m, "enabled").at(-1)).toBe("DATA UPDATE userauthorize Pin=1001\tAuthorizeTimezoneId=1\tAuthorizeDoorId=1");
  });
  it("counts 'nothing to delete' as deleted, and nothing else", () => {
    expect(commandWorked("DATA DELETE USERINFO PIN=1", -1)).toBe(true);
    expect(commandWorked("DATA UPDATE USERINFO PIN=1", -1)).toBe(false);
    expect(commandWorked("DATA DELETE USERINFO PIN=1", -1004)).toBe(false);
  });
  it("sends the time zone in hours, or minutes when it isn't whole", () => {
    expect([timeZoneValue("Asia/Karachi", now), timeZoneValue("Asia/Kolkata", now), timeZoneValue("America/New_York", now), timeZoneValue("UTC", now)]).toEqual([5, 330, -5, 0]);
  });
});

describe("text a machine sends", () => {
  it("reads scans in the gym's own time and skips broken lines", () => {
    const r = parseAttlog("1001\t2026-12-22 14:59:58\t0\t1\t0\r\n0042\t2026-12-22 07:00:00\t255\t15\nabc\t2026-12-22 07:00:01\t0\t4\n1001\t2026-02-30 07:00:00\t0\t1\n1001\t2026-12-22 25:00:00\nrubbish\n\n0\t2026-12-22 07:00:00\n", "Asia/Karachi", now);
    expect(r.bad).toBe(4);
    expect(r.scans.map((s) => [s.code, s.at, s.method])).toEqual([["1001", "2026-12-22T09:59:58.000Z", "fingerprint"], ["42", "2026-12-22T02:00:00.000Z", "face"], ["?abc", "2026-12-22T02:00:01.000Z", "card"]]);
  });
  it("doesn't trust a clock that is ahead or was reset", () => {
    const r = parseAttlog("1\t2027-01-01 00:00:00\t0\t1\n2\t2000-01-01 00:03:10\t0\t1\n3\t2026-12-22 15:04:00\t0\t1", "Asia/Karachi", now);
    expect(r.scans.map((s) => [s.clockWrong, s.at])).toEqual([[true, now.toISOString()], [true, now.toISOString()], [false, "2026-12-22T10:04:00.000Z"]]);
  });
  it("reads access-control records, leaving out door sensors and never keeping a card number", () => {
    const r = parseAccessLog(["time=2026-12-22 14:00:00\tpin=1001\tcardno=0\teventaddr=1\tevent=0\tinoutstatus=0\tverifytype=1\tindex=1", "time=2026-12-22 14:00:01\tpin=1002\tcardno=0\tevent=23\tverifytype=15\tindex=2",
      "time=2026-12-22 14:00:02\tpin=0\tcardno=00a1b2c3\tevent=27\tverifytype=4\tindex=3", "time=2026-12-22 14:00:03\tpin=0\tcardno=\tevent=202\tindex=4", "time=2026-12-22 14:00:04\tpin=0\tcardno=0\tevent=8\tindex=5"].join("\n"), "Asia/Karachi", now);
    expect(r.scans.map((s) => [s.code, s.refused, s.opened, s.method])).toEqual([["1001", false, true, "fingerprint"], ["1002", true, false, "face"], ["?card-b2c3", true, false, "card"]]);
    const packed = ((26 * 372 + 11 * 31 + 21) * 86400) + 14 * 3600 + 5;
    expect(unpackTime(packed)).toBe("2026-12-22 14:00:05");
    expect(parseAccessLog(`transaction Cardno=0\tPin=7\tVerified=1\tDoorID=1\tEventType=0\tInOutState=0\tTime_second=${packed}\tIndex=9`, "Asia/Karachi", now).scans[0]).toMatchObject({ code: "7", time: "2026-12-22 14:00:05" });
  });
  it("reads results one per line or one field per line", () => {
    expect(parseResults("ID=1&Return=0&CMD=DATA\nID=2&Return=-1002&CMD=DATA\n")).toEqual([{ id: 1, code: 0 }, { id: 2, code: -1002 }]);
    expect(parseResults("ID=32\nReturn=0\nCMD=Shell\nContent=x")).toEqual([{ id: 32, code: 0 }]);
    expect(parseResults("ID=abc&Return=0\nReturn=0\n&&&")).toEqual([]);
  });
  it("notices a wiped memory only when it happened after the machine was added", () => {
    const old = "OPLOG 13 0 2026-01-01 10:00:00 0 0 0 0", fresh = "OPLOG 13 0 2026-12-22 14:00:00 0 0 0 0";
    expect(parseOperlog(old, "Asia/Karachi", "2026-12-01T00:00:00Z").wiped).toBe(false);
    expect(parseOperlog(fresh, "Asia/Karachi", "2026-12-01T00:00:00Z").wiped).toBe(true);
    expect(parseOperlog("OPLOG 9 0 2026-12-22 14:00:00 1001 0 0 0\nUSER PIN=1002\tName=A\tPri=0\tPasswd=\tCard=\tGrp=1\tTZ=0000000100000000\nFP PIN=1002\tFID=6\tSize=4\tValid=1\tTMP=abcd", "Asia/Karachi", "2026-12-01T00:00:00Z"))
      .toEqual({ wiped: false, changed: [1001], users: [{ code: 1002, group: 1 }] });
  });
  it("reads the counts in a poll", () => {
    expect(parseInfo("Ver 8.0.4.3-20200410,312,300,9000,192.168.1.201,10,7,15,12,111")).toEqual({ firmware: "Ver 8.0.4.3-20200410", users: 312, fingers: 300, faces: 12 });
    expect(parseInfo("nonsense")).toBeNull();
  });
});
