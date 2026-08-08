import { handlers } from "@/lib/auth";

// NextAuth v5 beta — handlers is typed as AppRouteHandlers which is
// compatible at runtime but doesn't satisfy Next.js 15's strict route
// handler constraint. We re-export with explicit types to resolve it.
export const GET  = handlers.GET  as unknown as (req: Request) => Promise<Response>;
export const POST = handlers.POST as unknown as (req: Request) => Promise<Response>;
