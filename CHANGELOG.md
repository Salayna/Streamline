# Changelog

## 2026-11-30

### Changed

- Text is larger and easier to read across the app.

### Fixed

- Time-to-log alerts come as at most one summary a day for the last day's work, outside quiet hours, instead of one per task.
- Updates from ticket sync are no longer suggested as time to log.
- HTML artifacts can no longer load images, styles, fonts or media from any website.

## 2026-11-29

### Changed

- Invoices, quotes and project value count work in 8-hour days at a day rate, with invoiced totals rounded up to the next half day; existing hourly client rates are converted.

## 2026-11-28

### Changed

- The app is now called Streamline.

### Fixed

- An HTML artifact opened directly no longer stays stuck waiting for its saved data.

### Added

- Share a spec with a secret, read-only link that you can replace or turn off.
- Print a spec or save it as a PDF, from the app or from its shared link.

## 2026-11-27

### Added

- Reminders, once or repeating, sent as notifications at the time you chose, through the API.
- An assistant on your phone: Home speaks first (where things stand, what to start, what needs you, what is worth logging) with one-tap chips, keeps what Briefline told you (briefs and notices) as a feed, and has an optional command bar ("start SHOP-3", "log 30 min on SHOP-3", "what's waiting on me?"). It understands English and French keywords; anything else is left for your agent, which answers over MCP.
- A morning brief and an evening wrap-up, built on a schedule from your own data (what needs you, what waits on others, where to start, what got done, what to log, tomorrow) and pushed to your phone. An agent can write a richer one with save_brief.
- Inbound webhooks: create a secret URL in Settings → Webhooks, POST JSON to it from GitHub, Stripe, CI or an uptime monitor, and it becomes a notification (and a push to your phone). Titles and messages are templates over the posted JSON, with an optional HMAC signature check, duplicate-delivery protection and a rate limit.
- Push notifications to your phone through Apple (APNs): a notification when an agent blocks a task on you or asks or replies on a question thread, and one when an agent worked on a task and you have not logged the time. Settings has the triggers, quiet hours, a test button and the recent notifications.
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
