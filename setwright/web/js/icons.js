// One set of line icons for the whole app, drawn on a 24 by 24 grid.
const paths = {
  train: "M6 7v10M3 9.5v5M18 7v10M21 9.5v5M6 12h12", plans: "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01", history: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0",
  progress: "M5 20v-8M12 20V4M19 20v-11", phone: "M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1M11 18h2", sound: "M4 9v6h4l5 4V5L8 9zM17 9a4 4 0 0 1 0 6", mute: "M4 9v6h4l5 4V5L8 9zM17 10l4 4M21 10l-4 4",
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M17 7a2 2 0 1 1-4 0a2 2 0 0 1 4 0M11 17a2 2 0 1 1-4 0a2 2 0 0 1 4 0", play: "M7 5l12 7-12 7z", pause: "M8 5v14M16 5v14", note: "M4 20h4L19 9l-4-4L4 16z", flag: "M5 21V4h13l-3 4 3 4H5",
  up: "M12 19V5M6 11l6-6 6 6", down: "M12 5v14M6 13l6 6 6-6", copy: "M9 9h11v11H9zM5 15H4V4h11v1", trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13", more: "M5 12h.01M12 12h.01M19 12h.01", plus: "M12 5v14M5 12h14", minus: "M5 12h14",
  tempo: "M9 4h6l4 16H5zM7 14h10M12 14l5-8", back: "M19 12H5M11 6l-6 6 6 6", check: "M5 12l5 5L20 7", open: "M10 5H5v14h14v-5M14 4h6v6M20 4l-9 9", calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4", image: "M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 4M15 9h.01",
};
export const icon = name => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
