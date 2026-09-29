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

## Modularity and Scope Creep
- Stick strictly to the task assigned. Do not rewrite components or reorganize unrelated elements if the task is strictly about a bug fix or phantom classes. 
- If a component requires a rewrite for UX/UI reasons that fall outside the immediate scope, note it down and raise it with the user for a separate task.

## Data Layer vs. Presentation Layer
- Formatting (like Markdown) should either be properly rendered (e.g., via `react-markdown`) or parsed/stripped at the data synchronization layer (e.g., when syncing registry to the database).
- **Do not** add temporary presentation-layer hacks (like regex markdown strippers) inside React components.
