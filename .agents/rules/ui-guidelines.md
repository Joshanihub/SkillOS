---
name: UI/UX Guidelines
description: Guidelines for styling and CSS architecture in the SkillOS Labs Inc project.
---

# UI/UX and CSS Architecture Rules

## CSS Modules
Stop appending to `globals.css`. It is becoming a dumping ground and will create maintenance issues as the application grows.

- **Each new component MUST get its own CSS Module file** (e.g., `ComponentName.module.css`).
- Existing `globals.css` stays for now — we are not migrating it yet.
- All new code must use CSS modules for its specific styling.

## Icon Library Standard
All icons across the platform must use **@phosphor-icons/react v2.1.10** (or the installed version).

- **Import icons from `@phosphor-icons/react`** for client components
- **Import icons from `@phosphor-icons/react/dist/ssr`** for server components and SSR contexts
- **Use consistent icon weights**: `regular` for inactive states, `duotone` or `fill` for active/emphasis states
- **Do not add** lucide-react, react-icons, @heroicons/react, or other icon libraries
- **Custom SVG exceptions**: Only use inline SVG for specialized visualizations (graphs, progress rings, custom data viz) where icon libraries cannot provide the needed functionality

Example:
```tsx
// Client component
import { Warning, CheckCircle } from "@phosphor-icons/react";

// Server component
import { Warning, CheckCircle } from "@phosphor-icons/react/dist/ssr";

// Usage
<Warning size={20} weight="duotone" />
<CheckCircle size={24} weight="fill" />
```

## Modularity and Scope Creep
- Stick strictly to the task assigned. Do not rewrite components or reorganize unrelated elements if the task is strictly about a bug fix or phantom classes. 
- If a component requires a rewrite for UX/UI reasons that fall outside the immediate scope, note it down and raise it with the user for a separate task.

## Data Layer vs. Presentation Layer
- Formatting (like Markdown) should either be properly rendered (e.g., via `react-markdown`) or parsed/stripped at the data synchronization layer (e.g., when syncing registry to the database).
- **Do not** add temporary presentation-layer hacks (like regex markdown strippers) inside React components.
