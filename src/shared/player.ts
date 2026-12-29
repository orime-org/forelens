// The browser takes a video's controls away while it plays and the pointer rests. A video is played here to be judged, and
// whoever finds something in it needs the time: for the browser the pointer moves as long as the video plays, also right
// after it has left. It runs inside agents' pages too, turned into text, so it uses nothing from outside.
export function keepControls(view: Document): void {
  const stay = (e: Event): void => {
    if (e.target instanceof HTMLVideoElement && e.target.controls && !e.target.paused) e.target.dispatchEvent(new PointerEvent('pointermove'))
  }
  view.addEventListener('timeupdate', stay, true)
  view.addEventListener('pointerout', (e) => queueMicrotask(() => stay(e)))
}
