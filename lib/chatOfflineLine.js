// When the website chat says "Reconnecting…" over the message box: only after
// this long without a connection, as most are back before anyone would notice
// and the line moves the box. Apart from React, so it can be tested in Node.
export const OFFLINE_LINE_MS = 2500;

// set(true) while there's no connection (again on each try changes nothing),
// set(false) once there is. onChange(shown) as the line comes and goes.
export function offlineLine({ onChange, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id) }) {
  let timer = null;
  let shown = false;
  const stop = () => {
    if (timer !== null) clearTimer(timer);
    timer = null;
  };
  return {
    set(waiting) {
      if (!waiting) {
        stop();
        if (shown) onChange((shown = false));
        return;
      }
      if (shown || timer !== null) return;
      timer = setTimer(() => {
        timer = null;
        onChange((shown = true));
      }, OFFLINE_LINE_MS);
    },
    stop
  };
}
