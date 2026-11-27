# Changelog

## 2026-11-27

### Added

- Agents can draft the weekly client update (save_client_digest); it replaces the built one when you copy it.
- A "Log this?" nudge on the home page turns agent work on a task into time you can log or dismiss with one click.
- A Week page with planned tasks per day, tracked time, and a cap on how many clients with an active project you juggle; plan a task for a day from its page.
- Sent invoices that nobody paid and quotes that nobody accepted show in the waiting-on-others list on the home page.
- Quote this epic: a quote whose lines are the epic's tasks at their estimates and the client's rate, with the epic's specs as the scope.
- A quote calculator for clients: a page that lists the project's epics with their price and totals the ones they tick; it is also shown on the public status page.
- Epic templates: save an epic's tasks and specs as a template, then start a new epic from it in any project.
- Task estimates next to tracked time, with the over-estimate shown per task and per project.
- A handover document of a project (notes, epics, tasks, specs) to download as markdown.
- A Now card on the home page suggests one task to work on (already started first), lets you skip it or start a timer, and warns when too many tasks are in progress.
- Projects that are leads or quoted show their pipeline stage on the home page and stay out of the Now suggestions.
- A Now card on the home page suggests one task to work on (already started first), lets you skip it or start a timer, and warns when too many tasks are in progress.
- Projects that are leads or quoted show their pipeline stage on the home page and stay out of the Now suggestions.
- Quotes and invoices: draft an invoice from a project's unbilled tracked time and scope changes (never billed twice), edit lines, tax and dates, and print or save it as a PDF. Accepting a quote moves the project to active.
- Scope changes: record work beyond the original scope with its price; it is added to the next invoice.
- Time tracking: one timer at a time that shows in the sidebar, manual time logging on tasks, and a per-project view of tracked time, its value at the client rate and the budget used against the work done.
- Clients: a Clients page for who you work for and their hourly rate, and each project can have a client, a budget and a pipeline stage.
- A public, read-only client status page per project (progress, what shipped this week, what you need from the client), plus a paste-ready weekly update.
- Blocked tasks say who they wait on (you, the client or someone else), and the home page lists what is waiting on you and on others.
- HTML artifacts: a spec of kind Artifact runs a full HTML page in a sandboxed frame, and agents can publish one with add_spec.
- Artifacts open full screen on their own page, which also works on a phone.
- Artifacts keep their own data in Briefline's database (window.briefline.db), so no external database or service is needed.

### Fixed

- The list of unpaid invoices and unaccepted quotes now works over the API.

### Changed

- The app has a dense, Linear-style look: a white canvas, flat rows with faint dividers, a compact sidebar, one green accent, a near-black dark mode and a time-of-day greeting.
- The home page now opens with a "Needs you" list of recent agent changes, above a roomier project grid.
