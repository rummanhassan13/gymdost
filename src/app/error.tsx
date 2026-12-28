"use client";
import { Stop, stopLink } from "@/components/Stop";

/** When a page can't be made, for example because the database doesn't answer. What went wrong is in the server log. */
export default function Broken() {
  return <Stop title="Something went wrong on our side" body="Nothing you saved is lost. Please try again in a minute."><button type="button" className={stopLink} onClick={() => window.location.reload()}>Try again</button></Stop>;
}
