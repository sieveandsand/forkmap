import { z } from 'zod';

// The page's Content Security Policy forbids eval. zod probes for it while building schemas,
// so this must run before any schema module is evaluated: main.tsx imports it first.
z.config({ jitless: true });
