import { act, createElement, useEffect } from "react";
import { createRoot } from "react-dom/client";

// The probe renders no DOM nodes. React still runs real effects, cleanup and updates.
export function mountHook(t, useValue) {
  globalThis.window = { setTimeout, clearTimeout, location: { origin: "http://localhost" }, HTMLIFrameElement: class {} };
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(
    Object.assign(new EventTarget(), {
      nodeType: 1,
      tagName: "DIV",
      ownerDocument: new EventTarget(),
    }),
  );
  t.after(async () => {
    await act(() => root.unmount());
    delete globalThis.window;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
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
