import { z } from "zod";

// Zod's JIT probe uses new Function. Disable it before defining schemas so
// browser validation works under CSP without allowing unsafe-eval.
z.config({ jitless: true });
export { z };
