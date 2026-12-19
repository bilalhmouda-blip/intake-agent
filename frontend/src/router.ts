// frontend/src/router.ts
import { useEffect, useState } from "react";

export type Route =
  | { name: "intakes" }
  | { name: "new" }
  | { name: "intake"; id: string }
  | { name: "activity" };

function parse(hash: string): Route {
  const path = hash.replace(/^#/, "") || "/";
  const m = path.match(/^\/intakes\/([\w-]+)$/);
  if (m) return { name: "intake", id: m[1] };
  if (path === "/new") return { name: "new" };
  if (path === "/activity") return { name: "activity" };
  return { name: "intakes" };
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parse(window.location.hash));
  useEffect(() => {
    const on = () => { setRoute(parse(window.location.hash)); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}

export const go = (path: string) => { window.location.hash = path; };
