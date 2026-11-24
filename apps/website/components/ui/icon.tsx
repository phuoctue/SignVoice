const shapes = {
  search: <><circle cx="10.8" cy="10.8" r="6.3" /><path d="m16 16 4 4" /></>,
  play: <path d="M9 5.5l10 6.5L9 18.5z" />,
  shield: <><path d="M12 22s7-3.5 7-10V5l-7-3-7 3v7c0 6.5 7 10 7 10z" /><path d="m9 12 2 2 4-4" /></>,
  book: <path d="M3 5c4-1 7-1 9 2 2-3 5-3 9-2v14c-4-1-7-1-9 2-2-3-5-3-9-2zM12 7v14" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  layers: <path d="m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5" />,
  camera: <><path d="M3 7h4l2-3h6l2 3h4v13H3z" /><circle cx="12" cy="13" r="3.5" /></>,
  cards: <><rect x="6" y="6" width="15" height="14" rx="2" /><path d="M3 16V4a1 1 0 0 1 1-1h13m-7 10 2 2 4-4" /></>,
  download: <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" />,
  chat: <path d="M3 4h18v12H10l-5 4v-4H3zM7 8h10M7 12h7" />,
  people: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m4 9v-2a5 5 0 0 0-3-5" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /></>,
  moon: <path d="M20.7 15A8.9 8.9 0 0 1 9 3.3 9 9 0 1 0 20.7 15Z" />,
  monitor: <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M12 16v4m-4 0h8" /></>,
};

export function Icon({ name }: { name: keyof typeof shapes }) {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {shapes[name]}
  </svg>;
}

const arrows = { out: "M7 17 17 7M9 7h8v8", next: "M4 12h16m-6-6 6 6-6 6", previous: "M20 12H4m6-6-6 6 6 6", down: "M12 4v16m-6-6 6 6 6-6" };
export type ArrowName = keyof typeof arrows;

/** The web font has no arrows, and looking them up in system fonts slows the first layout. */
export function Arrow({ name }: { name: ArrowName }) {
  return <svg className="arrow" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={arrows[name]} />
  </svg>;
}
