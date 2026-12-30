import { act, createElement, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { patchGlobals } from "./testHarness.mjs";

// The probe renders no DOM nodes. React still runs real effects, cleanup and updates.
export function mountHook(t, useValue) {
  const restoreGlobals = patchGlobals({
    window: {
      setTimeout: (...args) => globalThis.setTimeout(...args),
      clearTimeout: (...args) => globalThis.clearTimeout(...args),
      location: { origin: "http://localhost" },
      HTMLIFrameElement: class {},
    },
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  const root = createRoot(
    Object.assign(new EventTarget(), {
      nodeType: 1,
      tagName: "DIV",
      ownerDocument: new EventTarget(),
    }),
  );
  t.after(async () => {
    await act(() => root.unmount());
    restoreGlobals();
  });
  let current;
  function Probe(props) {
    const value = useValue(props);
    useEffect(() => {
      current = value;
    }, [value]);
    return null;
  }
  return async (props) => {
    await act(async () => root.render(createElement(Probe, props)));
    return current;
  };
}
