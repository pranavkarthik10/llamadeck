/// <reference types="vite/client" />

import type { LlamaDeckApi } from "../shared/types";

declare global {
  interface Window {
    llamaDeck: LlamaDeckApi;
  }
}
