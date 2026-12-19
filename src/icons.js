const paths={
  paw:'M3 9a1.8 2.2 0 1 0 3.6 0A1.8 2.2 0 1 0 3 9M17.4 9A1.8 2.2 0 1 0 21 9a1.8 2.2 0 1 0-3.6 0M7.3 5a1.8 2.4 0 1 0 3.6 0A1.8 2.4 0 1 0 7.3 5M13.1 5a1.8 2.4 0 1 0 3.6 0 1.8 2.4 0 1 0-3.6 0M5 17q6.8-13 14 0 1 5-4 3l-3-1-3 1q-5 2-4-3',
  moon:'M20.8 14.2A9 9 0 0 1 9.8 3.1 9 9 0 1 0 20.8 14.2 M17 2v6m-3-3h6 M21 8v3m-1.5-1.5h3',
  sun:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5 M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
  dusk:'M3 17h18 M6 21h12 M6 14a6 6 0 0 1 12 0 M1 13h2m18 0h2M12 2v3M4 5l2 2M20 5l-2 2',
  snow:'M12 2v20M3.34 7l17.32 10M3.34 17 20.66 7M9 4l3 3 3-3M9 20l3-3 3 3 M4 10l4-.8-1-4M20 14l-4 .8 1 4 M20 10l-4-.8 1-4 M4 14l4 .8-1 4',
  camera:'M9 5l1-2h4l1 2h4q2 0 2 2v11q0 2-2 2H5q-2 0-2-2V7q0-2 2-2z M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  view:'M4 7h11v10H4q-1 0-1-1V8q0-1 1-1zM15 10l6-3v10l-6-3',
  grid:'M3 3h18v18H3zM9 3v18M15 3v18M3 9h18M3 15h18',
  iris:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M3 8h11.3 M11 2l5.65 10 M20 6l-5.65 10 M21 16H9.7 M13 22L7.35 12 M4 18L9.7 8',
  tracking:'M2 8h4M1 12h5M2 16h4 M9 8V5h3M18 5h3v3M21 16v3h-3M12 19H9v-3 M18 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  highlight:'M3 8V4h4M17 4h4v4M21 16v4h-4M7 20H3v-4 M12 6l5 6-5 6-5-6z',
  eye:'M2 12Q12-3 22 12Q12 27 2 12 M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  remove:'M5 12h14',add:'M5 12h14M12 5v14',play:'M7 4l12 8-12 8z',
  sound:'M3 9h4l5-4v14l-5-4H3z M16 8q4 4 0 8 M19 5q7 7 0 14',
  mute:'M3 9h4l5-4v14l-5-4H3z M16 9l6 6 M16 15l6-6',
  settings:'M4 7h4m4 0h8M4 17h8m4 0h4 M12 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M16 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  full:'M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5',
  exit:'M4 9h5V4 M15 4v5h5 M20 15h-5v5 M4 15h5v5',
  pause:'M8 5v14M16 5v14',
  route:'M9 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0 M9 6h8q6 0 3 4l-2 2H7q-5 0-4 4t5 2h7 M20 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  drop:'M2 19 10 5l8 14z M7 11l3 2 2-2 M20 4v10m-3-3 3 3 3-3',
  fast:'M5 5l7 7-7 7 M13 5l7 7-7 7',
  left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',
  flag:'M5 21V4Q9 2 13 4t7 0v10q-3 2-7 0t-8 0',
  peak:'M2 19 12 4l10 15z M8 11l2 2 2-2 3 3'
}
export function icon(k){
  return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="'+(k==='pause'?3.6:k==='fast'?2.6:1.9)+'" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[k]+'"/></svg>'
}
for(const e of document.querySelectorAll('[data-svg]'))e.innerHTML=icon(e.dataset.svg)
