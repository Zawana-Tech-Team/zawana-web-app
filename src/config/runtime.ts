import { resolveApiBase } from "./api";
export const API_BASE_URL = resolveApiBase(
  import.meta.env.VITE_API_URL,
  typeof location === "undefined" ? "http://localhost" : location.origin,
  import.meta.env.PROD,
);
