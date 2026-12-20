# All work — Redesign ("What do I do first?")

A production-studio work tracker redesigned so overdue, blocked, and urgent work is immediately visible — without dropping any underlying job data.

Live Demo : https://wyrdwpart1.vercel.app/ 
## The 3 Questions at 10:00 AM (answered in < 5 seconds)

1. **What is broken, overdue, or urgent right now?**
   - Answered by the **KPI triage strip** at the top (`Overdue`, `Blocked`, `Due today`, `Client review`, `Urgent open`, `Completed`) — every card is also a one-click filter.
   - Answered by the default **Needs attention now** group pinned to the top with semantic left severity bars (red = overdue, amber/orange = blocked, gold = due today) and relative due dates (`3d overdue`, `Due today`, `In 2d`).
2. **Who is holding each job, and what is waiting on the client?**
   - Answered by resolving owner initials from `data/people-and-clients.json` into full names and roles (sidebar **Team workload** list with live open + at-risk counts, owner filter dropdown, avatar tooltips, and job detail drawer).
   - Answered by separating **Waiting on client** (`client_review`) into its own visible group and quick-filter chip.
3. **Where do we stand per client/brand — and what is the full context of any job?**
   - Answered by turning the sidebar **Clients** list into live filters with overdue/blocked risk badges.
   - Answered by clicking any job row to open the **Job Detail Drawer**, which displays every field (`id`, `title`, `client`, `brand`, `type`, `status`, `priority`, full owner names + roles, due date + relative days) plus an in-session quick status updater.

## What I Removed, Grouped, and Moved (and Why)

| Change | Why |
| --- | --- |
| **Grouped** flat 50-row table into *Needs attention now*, *Waiting on client*, *In progress & upcoming*, and *Completed* | Flat lists give late and blocked work the same visual weight as finished jobs. Grouping lets the eye triage immediately. |
| **Collapsed** *Completed* by default | Done items still count toward totals and are one click away, without cluttering the morning scan. |
| **Moved** full metadata (owner roles, full formatted dates, quick status updates) into a click-to-open **Detail Drawer** | Keeps every row scannable on both laptop and phone while preserving 100% of the data. |
| **Kept** a **Table view** toggle | Power users can still scan or sort all columns in a compact table alongside the default Grouped view. |
| **Removed** dead sidebar links (*Admin*, *Hiring*) | Every visible link in the navigation now filters real data from `data/`. |

## Required States & Features

- **Real data** fetched from `data/work-items.json` and `data/people-and-clients.json` (no hardcoded mockups).
- **Three data states** in the top bar:
  - `Normal` (50 real items)
  - `Empty` (0 items with clear empty state & reset action)
  - `5× Load` (250 deterministically expanded items with progressive "Show more" pagination inside each group)
- **Light & Dark themes** (persisted in `localStorage`, respects system preference).
- **Laptop & Phone responsive layout** with slide-over navigation drawer on narrow screens.
- **Working search & filters**: live search (`/` shortcut), quick chips, client/owner/priority/type dropdowns, sort options, and KPI click-to-filter.

## Run Locally

No build step required:

```bash
python3 -m http.server 8000
# or: npx serve .
```

Then open `http://localhost:8000`.

## Note on AI Tools

AI assistance was used to structure the HTML/CSS/JS implementation, verify data edge cases (relative date math, 5× stress test generation, and responsive breakpoints), and refine the documentation. All design decisions, triage hierarchy, and component structures were reviewed and tailored to the assignment brief.
