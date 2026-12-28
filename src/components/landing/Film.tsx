"use client";
import { useEffect, useRef, useState } from "react";
import poster from "./img/tour-film-poster.webp";

/** The film. Only its picture loads with the page; the film itself starts loading when somebody presses play. */
export function Film() {
  const [src, setSrc] = useState(""), video = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (src) video.current?.focus(); }, [src]);
  const play = () => {
    const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    setSrc(!saving && matchMedia("(min-width: 900px)").matches ? "/film/nafaro-film-1080.mp4" : "/film/nafaro-film-720.mp4");
  };
  return (
    <div className="relative aspect-video overflow-hidden rounded-panel bg-iron shadow-[0_40px_90px_-50px_rgba(15,24,28,.7)]">
      {src ? (
        <video ref={video} src={src} poster={poster.src} controls autoPlay playsInline className="size-full">
          <track kind="captions" src="/film/nafaro-film.en.vtt" srcLang="en" label="English" />
          <track kind="captions" src="/film/nafaro-film.ur-Latn.vtt" srcLang="ur-Latn" label="Roman Urdu" />
        </video>
      ) : (
        <button type="button" onClick={play} aria-label="Play the film, 32 seconds, with sound" className="group absolute inset-0 block size-full text-left">
          <img src={poster.src} width={poster.width} height={poster.height} alt="A gym owner, and the question “Hisaab kis ke paas?”" className="size-full object-cover" />
          <span data-dot="hide" className="absolute bottom-[8%] left-[6%] block size-14 md:bottom-[calc(50%-48px)] md:left-[calc(50%-48px)] md:size-24">
            <span className="mo-pop flex size-full items-center justify-center rounded-full bg-marigold text-iron shadow-[0_10px_30px_-8px_rgba(0,0,0,.6)] transition-transform duration-200 group-hover:scale-105">
              <svg viewBox="0 0 24 24" className="ml-[6%] w-[42%]" aria-hidden><path d="M6 4.2v15.6c0 .9 1 1.5 1.8 1L20.4 13c.8-.5.8-1.5 0-2L7.8 3.2C7 2.7 6 3.3 6 4.2Z" fill="currentColor" /></svg>
            </span>
          </span>
        </button>
      )}
    </div>
  );
}
