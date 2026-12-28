import { PRODUCT } from "./product";

/** Facts about the film on the homepage, for search engines. `says` is the text of public/film/nafaro-film.en.vtt; a test compares them. */
export const FILM = {
  name: "Hisaab kis ke paas? The Nafaro film",
  about: `A 32-second film about a gym whose accounts are spread over a register, a phone and one employee's memory, until everything is in Nafaro.${PRODUCT.autoMessages ? "" : " In the film the fee messages leave by themselves. Today gym staff send each one with a tap."}`,
  file: "/film/nafaro-film-1080.mp4",
  seconds: 32,
  uploaded: "2026-12-28",
  says: "Your gym is yours. But who has the accounts? Some in a register. Some on a phone. The rest? Usman knows. And Usman? On leave today. Now it's all in Nafaro. In one place. Who came in, whose fee is due: it's all in front of you. The message sends itself. AI reads the receipt. Who took the cash? The name is on record. Fee still due? The door won't open either. Now Usman can take all the time off he wants. The gym is yours. Now, so are the accounts.",
};
