import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Node 25+ defines its own localStorage/sessionStorage globals (undefined
// unless Node is started with --localstorage-file). Vitest's jsdom environment
// doesn't replace globals that already exist, so tests and app code would see
// no storage at all. Put jsdom's storage back.
const jsdomWindow = (globalThis as { jsdom?: { window: Window } }).jsdom
  ?.window;
for (const key of ["localStorage", "sessionStorage"] as const) {
  if (!globalThis[key] && jsdomWindow?.[key]) {
    Object.defineProperty(globalThis, key, {
      value: jsdomWindow[key],
      configurable: true,
      writable: true,
    });
  }
}

afterEach(() => {
  cleanup();
  globalThis.localStorage?.clear?.();
  globalThis.sessionStorage?.clear?.();
});