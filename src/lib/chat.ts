/** What the website's chat and its server say to each other. */
export const CHAT = { maxText: 500, maxTurns: 12 } as const;

export interface ChatTurn { role: "visitor" | "nafaro"; text: string }
export interface ChatLink { label: string; href: string }
/** GET /api/chat. "ai": a model answers in its own words. "ready": no model is set up, so the chat gives our own written answers. */
export interface ChatStatus { mode: "ai" | "ready" }
/** POST /api/chat with { turns: ChatTurn[] }, the last one from the visitor. */
export interface ChatReply {
  text: string;
  mode: "ai" | "ready";
  /** Pages of our own site, never anything else. */
  links: ChatLink[];
  /** Questions the visitor may want to ask next. */
  next: string[];
}
