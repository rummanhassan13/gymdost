// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isUrdu, type Item, lastTurns } from "../src/components/landing/chat/ChatPanel";
import { ChatWidget } from "../src/components/landing/chat/ChatWidget";
import { CHAT, type ChatReply, type ChatTurn } from "../src/lib/chat";

const reply = (r: Partial<ChatReply> = {}): ChatReply => ({ text: "PKR 25 a member.", mode: "ready", links: [], next: [], ...r });
let gets: number, asked: ChatTurn[][], status: () => Response, answer: () => Response | Promise<Response>;
beforeEach(() => {
  gets = 0; asked = []; status = () => Response.json({ mode: "ready" }); answer = () => Response.json(reply());
  vi.stubGlobal("fetch", vi.fn(async (path: string, init: RequestInit = {}) => {
    expect(path).toBe("/api/chat");
    if (init.method === "GET") { gets++; return status(); }
    asked.push(JSON.parse(String(init.body)).turns);
    return answer();
  }));
});
afterEach(() => { cleanup(); document.body.innerHTML = ""; document.documentElement.style.overflow = ""; vi.unstubAllGlobals(); });

const launcher = () => screen.getByRole("button", { name: "Ask Nafaro" });
const openChat = async () => {
  const user = userEvent.setup();
  render(<ChatWidget />);
  await user.click(launcher());
  return { user, box: await screen.findByRole("dialog", { name: "Ask Nafaro" }) };
};
const input = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your question" });
const phone = () => vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("639px"), addEventListener() {}, removeEventListener() {} }));

describe("opening and closing", () => {
  it("asks the server nothing until opened, then once, and puts the cursor in the input", async () => {
    const { user } = await openChat();
    expect(input()).toBe(document.activeElement);
    expect(await screen.findByText("Quick answers from the Nafaro team.")).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(launcher()).toBe(document.activeElement);
    await user.click(launcher());
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(gets).toBe(1);
  });
  it("asks nothing before it's opened", () => { render(<ChatWidget />); expect(launcher()).toBeTruthy(); expect(gets).toBe(0); });
  it("waits for the opening animation", async () => {
    document.body.innerHTML = '<div id="nafaro-intro"></div>';
    render(<ChatWidget />);
    expect(screen.queryByRole("button")).toBeNull();
    act(() => { document.getElementById("nafaro-intro")!.hidden = true; });
    expect(await screen.findByRole("button", { name: "Ask Nafaro" })).toBeTruthy();
  });
  it("keeps the conversation when closed and opened again", async () => {
    const { user } = await openChat();
    await user.type(input(), "Price?{Enter}");
    await screen.findByText("PKR 25 a member.");
    await user.click(screen.getByRole("button", { name: "Close the chat" }));
    await user.click(launcher());
    expect(screen.getByText("PKR 25 a member.")).toBeTruthy();
  });
  it("on a phone the page behind stays still, and Tab stays inside", async () => {
    phone();
    const { user, box } = await openChat();
    expect(box.getAttribute("aria-modal")).toBe("true");
    expect(document.documentElement.style.overflow).toBe("hidden");
    screen.getByRole("link", { name: "Privacy" }).focus();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Close the chat" }));
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(screen.getByRole("link", { name: "Privacy" }));
    await user.keyboard("{Escape}");
    expect(document.documentElement.style.overflow).toBe("");
  });
});

describe("what it calls itself", () => {
  it("says AI, and that it can be wrong, only when a model answers", async () => {
    status = () => Response.json({ mode: "ai" });
    await openChat();
    expect(await screen.findByText("AI assistant. It can make mistakes, so check anything important.")).toBeTruthy();
  });
  it("doesn't call written answers AI", async () => {
    const { box } = await openChat();
    await screen.findByText("Quick answers from the Nafaro team.");
    expect(box.textContent).not.toContain("AI assistant");
  });
  it("claims neither when the server doesn't say, and goes by the reply", async () => {
    status = () => Response.json({ error: { code: "down", message: "Down" } }, { status: 500 });
    answer = () => Response.json(reply({ mode: "ai" }));
    const { user, box } = await openChat();
    await screen.findByText(/^Prices, the door/);
    expect(box.textContent).not.toContain("Down");
    await user.type(input(), "Hi{Enter}");
    expect(await screen.findByText(/^AI assistant/)).toBeTruthy();
  });
});

describe("asking", () => {
  it("sends a starter, then offers the reply's own questions and links", async () => {
    answer = () => Response.json(reply({ links: [{ label: "See pricing", href: "/pricing" }, { label: "Bad", href: "https://evil.example" }, { label: "Bad too", href: "//evil.example" }], next: ["Is there a trial?"] }));
    const { user } = await openChat();
    expect(within(screen.getByRole("list", { name: "Questions you can ask" })).getAllByRole("button")).toHaveLength(4);
    await user.click(screen.getByRole("button", { name: "Fingerprint machine chalegi?" }));
    expect(asked).toEqual([[{ role: "visitor", text: "Fingerprint machine chalegi?" }]]);
    expect((await screen.findByRole("link", { name: "See pricing" })).getAttribute("href")).toBe("/pricing");
    expect(screen.queryByText(/^Bad/)).toBeNull();
    expect(screen.queryByRole("button", { name: "What does it cost?" })).toBeNull();
    answer = () => Response.json(reply({ text: "Yes." }));
    await user.click(screen.getByRole("button", { name: "Is there a trial?" }));
    await screen.findByText("Yes.");
    expect(asked[1].map((t) => t.role)).toEqual(["visitor", "nafaro", "visitor"]);
    expect(screen.queryByRole("button", { name: "Is there a trial?" })).toBeNull();
  });
  it("Enter sends, Shift+Enter makes a new line, an empty question goes nowhere", async () => {
    const { user } = await openChat();
    await user.type(input(), "  {Enter}");
    expect(asked).toHaveLength(0);
    await user.clear(input());
    await user.type(input(), "one{Shift>}{Enter}{/Shift}two{Enter}");
    expect(asked[0][0].text).toBe("one\ntwo");
    expect(input().value).toBe("");
    await screen.findByText("PKR 25 a member.");
  });
  it("shows it's working, and sends nothing twice meanwhile", async () => {
    let go!: (r: Response) => void;
    answer = () => new Promise((r) => { go = r; });
    const { user } = await openChat();
    await user.type(input(), "one{Enter}");
    expect(screen.getByText("Nafaro is answering")).toBeTruthy();
    await user.type(input(), "two{Enter}");
    expect(asked).toHaveLength(1);
    expect(input().value).toBe("two");
    await act(async () => go(Response.json(reply())));
    expect(await screen.findByText("PKR 25 a member.")).toBeTruthy();
    expect(screen.queryByText("Nafaro is answering")).toBeNull();
  });
  it("counts letters only near the limit", async () => {
    await openChat();
    expect(input().maxLength).toBe(CHAT.maxText);
    fireEvent.change(input(), { target: { value: "a".repeat(400) } });
    expect(screen.queryByText(/\/ 500/)).toBeNull();
    fireEvent.change(input(), { target: { value: "a".repeat(490) } });
    expect(screen.getByText("490 / 500")).toBeTruthy();
  });
  it("shows the server's error, keeps the question and tries again", async () => {
    answer = () => Response.json({ error: { code: "too_many", message: "Too many questions. Wait a minute." } }, { status: 429 });
    const { user } = await openChat();
    await user.type(input(), "Price?{Enter}");
    expect(await screen.findByText("Too many questions. Wait a minute.")).toBeTruthy();
    expect(screen.getByText("Price?")).toBeTruthy();
    answer = () => Response.json(reply());
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText("PKR 25 a member.");
    expect(asked[1]).toEqual([{ role: "visitor", text: "Price?" }]);
    expect(screen.getAllByText("Price?")).toHaveLength(1);
    expect(screen.queryByText(/Too many/)).toBeNull();
  });
  it("starts over, and a late answer to the old question stays out", async () => {
    let go!: (r: Response) => void;
    answer = () => new Promise((r) => { go = r; });
    const { user } = await openChat();
    await user.type(input(), "one{Enter}");
    await user.click(screen.getByRole("button", { name: "Start over" }));
    await act(async () => { go(Response.json(reply())); await new Promise((r) => setTimeout(r, 20)); });
    expect(screen.queryByText("PKR 25 a member.")).toBeNull();
    expect(screen.getByRole("button", { name: "What does it cost?" })).toBeTruthy();
  });
  it("shows HTML as text", async () => {
    const html = '<img src=x onerror="alert(1)"><b>hi</b>';
    answer = () => Response.json(reply({ text: html }));
    const { user, box } = await openChat();
    fireEvent.change(input(), { target: { value: "<i>me</i>" } });
    await user.keyboard("{Enter}");
    expect(await screen.findByText(html)).toBeTruthy();
    expect(screen.getByText("<i>me</i>")).toBeTruthy();
    expect(box.querySelector("img,b,i")).toBeNull();
  });
});

describe("from the page", () => {
  it("any button opens it, sends its question, and gets the focus back", async () => {
    const user = userEvent.setup();
    render(<><button data-open-chat="" data-ask="What does the AI do?"><b>Ask</b> about the AI</button><button data-open-chat="">Just open</button><ChatWidget /></>);
    await user.click(screen.getByText("Ask"));
    await screen.findByText("PKR 25 a member.");
    expect(asked).toEqual([[{ role: "visitor", text: "What does the AI do?" }]]);
    await user.keyboard("{Escape}");
    expect(document.activeElement?.textContent).toBe("Ask about the AI");
    await user.click(screen.getByText("Just open"));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(asked).toHaveLength(1);
    await user.click(screen.getByText("Ask"));
    await waitFor(() => expect(asked).toHaveLength(2));
    await waitFor(() => expect(screen.getAllByText("PKR 25 a member.")).toHaveLength(2));
  });
  it("a link to a place on this page scrolls there, and on a phone closes the sheet", async () => {
    phone();
    answer = () => Response.json(reply({ links: [{ label: "Book a visit", href: "/#visit" }] }));
    const place = document.createElement("section"); place.id = "visit"; place.scrollIntoView = vi.fn(); document.body.append(place);
    const { user } = await openChat();
    await user.type(input(), "Visit?{Enter}");
    await user.click(await screen.findByRole("link", { name: "Book a visit" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(place.scrollIntoView).toHaveBeenCalled());
  });
});

it("sends at most the last turns, from a visitor's one, without unanswered questions", () => {
  const items: Item[] = Array.from({ length: 21 }, (_, id) => ({ id, role: id % 2 ? "nafaro" : "visitor", text: `t${id}` }));
  const turns = lastTurns(items);
  expect(turns.length).toBeLessThanOrEqual(CHAT.maxTurns);
  expect([turns[0].role, turns.at(-1)!.text]).toEqual(["visitor", "t20"]);
  expect(lastTurns([{ id: 1, role: "visitor", text: "a", failed: true }, { id: 2, role: "visitor", text: "b" }])).toEqual([{ role: "visitor", text: "b" }]);
});
it("knows Urdu script from Roman Urdu", () => {
  expect(isUrdu("کیا فنگر پرنٹ مشین چلے گی؟ Nafaro")).toBe(true);
  expect(isUrdu("Fingerprint machine chalegi?")).toBe(false);
  expect(isUrdu("123")).toBe(false);
});
