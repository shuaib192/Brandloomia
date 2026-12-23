# AI builder

Status: **Proposed**. Added 2026-12-22 at the request of the frontend owner; not yet in PRD or MVP-SCOPE.

A signed-in user describes a change in chat; the site draft changes and a preview redraws. Nothing is published until they press Publish.

## Flow

1. `/dashboard/builder` posts the message, the last four turns and the previewed page to `POST /dashboard/ai` (a Next.js route handler).
2. The handler checks the Origin, confirms the session with `GET /auth/me` and applies the per-user limit.
3. It reads the site, pages and current page from the API and sends a compact copy to the model.
4. The model returns JSON: a reply and a list of actions.
5. Each action is applied through the public API **with the user's own cookie**, so tenancy, permissions, plan limits and validation apply unchanged. The handler has no database access and no extra privileges.
6. `/preview` redraws from `GET /site/preview` using the same components as the live site.

## What it can and cannot do

Does straight away: rebuild whole pages for a business (old sections are hidden, not deleted, and old services and FAQs unpublished); add, edit, show/hide and reorder sections; add and rename pages; change the design template, menus, colours, fonts, contact details and social links; add services, FAQs, testimonials, team members and draft blog posts; place an attached picture on a section or set it as the logo.

Only after the user presses a confirm button: publish or unpublish the site, publish a post, delete a section, page, service, FAQ or post. The server returns the step and the browser calls the API itself; the model cannot run it.

Never: payments, billing, staff, domains, passwords or account changes.

Pictures are uploaded by the browser through the media API (MEDIA-STORAGE.md), so storage must be configured. The model sees only the file name, not the picture.

The prompt forbids inventing testimonials, people, prices or contact details; that is an instruction to the model, not a guarantee.

Page, section, theme and contact edits stay in the draft until the site is published. Services, FAQs, testimonials and team members are records: they appear on the site at the next publish.

## Safety for small requests

Whole-page rebuilds, hiding records and restyling are accepted only when the message asks for them (a word check in `ai-builder.ts`), so "make the banner static" can't wipe the site. The last change can be undone: the draft is read before and after, and the browser applies the difference in reverse.

## Chat and first-time setup

The chat is kept in the browser's local storage (last 30 messages, per user and business); it is not stored on the server, and old confirm buttons are dropped on reload. A new owner can fill a short form (business, what they sell, location, phone, hours), which is sent as one build request telling the model not to invent facts.

## Full builds and find-and-replace

"Build my website" asks the model only for words and colours; the pages are assembled in `ai-full-site.ts`, so none can be skipped. A rebuild may permanently delete the oldest already-hidden sections when a page nears its 40-section limit. `replace_text` changes a whole word or phrase across page text and titles. The website name (`Site.settings.name`) is editable in the site editor and by chat; the signup name is only the default. Changing it also updates `Tenant.name`, so emails, invitations, the dashboard and the "coming soon" page follow; the live site changes at the next publish. The web address is changed separately, in Settings (TEN-3).

Prices ("cake 5000, small chops 2k") are read by code in `ai-prices.ts` and written to the services section, without an AI call.

## Provider and privacy

Groq, OpenAI-compatible chat completions, `openai/gpt-oss-120b` by default, falling back to `openai/gpt-oss-20b` and `qwen/qwen3.8-27b` when one is used up. Failed steps are sent back to the model once to correct. Server environment: `GROQ_API_KEY` (never sent to the browser), optional `GROQ_MODEL` and `GROQ_BASE_URL`.

Sent to Groq: the user's messages, page titles, the current page's section content, theme, contact details, attached file names, and the titles of services, FAQs and posts. The privacy policy says so.

## Limits

- 30 messages per user per hour (`AI_HOURLY_LIMIT`), held in memory: resets on restart and is per server. Move to Redis and plan limits before launch.
- The provider's free tier is small and shared by **all** users of one key. Check console.groq.com/settings/limits.

## Open

- Is this a plan feature, and on which plans? (PLANS-AND-GATING.md)
- Should the orchestration move into `apps/api`?
- Undo (site versions exist only for published snapshots).
