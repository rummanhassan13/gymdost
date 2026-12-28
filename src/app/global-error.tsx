"use client";
import "./globals.css";
import Broken from "./error";

/** The same page for when even the frame around every page fails. */
export default function GlobalError() {
  return <html lang="en"><body><title>Something went wrong | Nafaro</title><Broken /></body></html>;
}
