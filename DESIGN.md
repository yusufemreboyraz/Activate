# Activate · Design

This file is normative. When code and this file disagree, fix one of them in the same change.

## What Activate is, in one breath

Activate shows who on a Slack team is active right now and how long each person was active in Slack today, this week and this year. Data comes from Slack presence, read every 2 minutes. It measures time **online in Slack**, not work, and the interface says so.

People who use it:
- **A teammate** opens it to see their own day and who is around.
- **A lead** glances at the team and opens a person to see their day.
- **An admin** connects a workspace.

## Point of view

Activate looks like **printed matter that is alive**. It is not a "SaaS dashboard". It is **Afiş**: a concert poster for today's team, with data set like type on it, and the page moves only when the data moves. There is one look; a second, terminal-style theme ("Sinyal") was removed on 2026-11-30.

| | |
|---|---|
| Ground | poster stock `#f1eee4` |
| Ink | `#111111` |
| "Active" | lime `#c8d42c` sticker on ink |
| "Uzakta" | stone `#8a8577` sticker, card prints on plain paper |
| Accents | six tile tones (pink, sky, orange, lilac, yellow, mint), shown **only while a person is active** |
| Display type | Syne ExtraBold, upper case, tracking −0.045em |
| Text type | Manrope |
| Edges | 2.5px ink border, square corners, 5px hard shadow |
| Motion | stamp: overshoot `cubic-bezier(.2,1.5,.35,1)`, 180–320ms |
| Focus | 3px ink outline, 3px offset |

Pick colours from the tokens in `app/styles/tokens.css`, never from literals in components.

## Rules

- **Words are Turkish**, short and plain. "Aktif" and "uzakta" are the two states (as in Slack's Turkish UI); a stretch of activity is an "aktif aralık", never an "oturum". Durations are written `4sa 12dk`, `45dk`, `<1dk` (never `4s`, which reads as seconds), a zero as `—`, and clock times `14:02`. Days and hours are in Europe/Istanbul. The main page is called "Bugün" everywhere ("Bugüne dön", "Bugüne git").
- **English is the second language**, switched with TR/EN in the header (cookie `activate-lang`, Turkish by default). Same plainness: "active" and "away", a stretch is a "session", durations `4h 12m`, `45m`, `<1m`, the main page "Today". Every string and the date and duration formats for both languages live in `lib/i18n.ts`; components take a `locale` and never hard-code words.
- **Proper names keep their case.** Workspace and person names are never upper- or lower-cased by CSS (`.keep-case`): Turkish case rules turn "AI" into "aı".
- **Summary before detail.** Every page opens with the one number that matters, then the people or sessions behind it.
- **State shows in form.** An active person has a sticker *and* the word "aktif". Colour alone never carries state.
- **Motion follows data.** Animation plays on load (once) and when a value changes after a refresh. Nothing loops for decoration, except the active sticker's slow wobble. `prefers-reduced-motion` turns all of it off.
- **Honesty.** The dashboard says, in a note and the footer, that Slack presence is not work time. Never rank people: the team list is "active first, then alphabetical", never by time.
- **Lead with the live state.** The dashboard hero is "3/7 AKTİF" (who is active right now); the team's total time sits in the sentence under it. Colour on a person card means "active now".
- **Every state is designed:** loading, empty (no workspace, no data yet, no activity that day), error, not found, signed out.
- **Office hours read as plan against reality.** A planned block is a dashed lime box behind the activity on the day strip; once it has started (or has an excuse) its state is a sticker with the word — `yapıldı`, `kısmen %62`, `yapılmadı`, `mazeretli`, `sürüyor`; an hour still to come prints as the plan (dashed box, no sticker). Done needs 90% of the block, so short "away" flickers never fail anyone. The team week is alphabetical like everything else; the summary counts only hours that have ended ("3/5 yapıldı · 2 ofis saati kaldı"), never a ranking.

## Components

| Component | Look |
|---|---|
| Logo | mark (ring-bowl "a", pink dot in the counter; the dot stamps in once on load and on hover) + `ACTI` and a pink tilted `VATE` sticker, written in capitals in the source |
| Person | tile with hard shadow and a `→`; coloured while active, plain paper while away; avatar printed in multiply |
| Presence | rotated `● AKTİF` sticker (wobbles), grey `UZAKTA` sticker |
| Day strip | two labelled lanes over an hour scale: `PLAN` (office hours, coloured by how each went, dashed while still to come) above `AKTİF` (framed bar, ink blocks), a pink now line with a `şimdi` sticker. It shows only the busy part of the day (an hour before the first thing to an hour after the last, at least 8 hours, `lib/stripWindow.ts`); all cards on a page share one window, and a legend above the cards says what the marks mean |
| Office hours | per block: `14:00–18:00` + status sticker (lime done, yellow partly, red missed, dashed grey excused, sky blue while under way); an upcoming block is the time in a dashed box. Your own blocks are buttons (a faint `✎`) that open the excuse dialog for that block |
| Team week | grid of the same colours with a mark per status (`✓ ◐ ✕ ✉ ●`, excused hatched) and a legend above it; a cell opens a centred card with that day's blocks in full, the excuse text and "Günü aç →" |
| Plan editor | one row per day: time ranges, `+ saat ekle`, `⧉ Kopyala`. Kopyala opens a panel under the day: shortcuts `Hafta içi / Hafta sonu / Her gün`, a checkbox per day showing its current hours, `N güne uygula`; after a copy, a `Geri al` line until the next copy |
| Excuse dialog | modal (bottom sheet on phones): `Ne zaman?` chips `Bugün / Yarın / 7 gün / Tarih seç` (date range inside yesterday…+7 days), the hours in range ticked, `Neden?` quick-reason chips + free text, a line saying how many hours it will excuse; opened from a block it shows that block's current excuse with `Mazereti sil` |
| Slack excuse modal (`/activate mazeret`, the reminder button) | the same steps in Block Kit: `Ne zaman?` radio (Bugün / Yarın / 7 gün / Tarih seç, with two date pickers), one checkbox group per day with every hour in range ticked (only the one hour when opened from a reminder), `Neden?` quick-reason radio and a free-text field (your own words win), the channel checkbox. A change of range redraws the modal with `views.update`; an hour's own status shows, with its current excuse beside it |
| Sidebar | paper column with an ink rule on the right: logo and `⇤`, the workspace as an ink chip with a lime name (a dropdown when there are several), `Ara… ⌘K`, the pages (current one ink with a hard shadow, lime on hover; Today shows `5/7`), `TABLOLAR +` with one row per table (emoji + name), `EKİP · 5/7 AKTİF` with a dot per person (lime = active, hollow = away, `SEN` on yours), the yellow update card, then the account and TR/EN at the foot. Phone: a drawer from the left behind ☰ |
| Page header | the same on every page: a small uppercase kicker (workspace · live state, or the section it belongs to), the title in display type (names people typed keep their case), a line under it, the page's controls on the right (‹ › and the date, ‹ › for weeks, `+ YENİ TABLO`), an ink rule below |
| Command palette | centred box with a heavy rule and hard shadow: the query in large type, results grouped (Sayfalar, Kişiler, Tablolar, Satırlar), the selected one in ink, `↑↓ seç · Enter aç · Esc kapat` at the foot |
| Update card | the old full-width notice, now a small yellow card at the foot of the sidebar with the ink `ACTIVATE GÜNCELLENDİ` sticker: reconnect button for Slack admins, "copy the message" for everyone else |
| Subtasks | in the grid, a chevron before the title (it turns when open), indented rows with `↳`, a quiet `↳ + Alt görev` line, and a `▬ 2/4` pill after the parent's title (lime when all done). Cards name their parent (`↳ Sign-in…`). In the panel, a list of bordered rows with a tick box, then a dashed "add a subtask" field that stays ready for the next one |
| Tables list | one poster card per table: emoji, the name in display type (kept in the case it was written, like every name people type), the description, `7 SATIR · Leo Grant · 09:55`; lime on hover. `+ YENİ TABLO` opens the templates (Görevler, İçerik takvimi, Boş tablo) |
| Table grid | a ruled ledger in a heavy frame with hard shadow: a paper header row with a type icon per column, thin ink lines between cells, the title column bold. Option values are tags in the Afiş tones (`grey pink blue orange purple yellow green` → `--bg-2`, `--tone-0…5`); people are a small printed avatar and the name. A header opens its menu (name, type, options, sort, hide, insert, delete); its edge drags to resize; `+` adds a column. Hovering a row shows `AÇ` and `⋯`. Sort arrows sit in the header |
| Board | one column per option, tinted with the option's tone, a dashed column for rows without a value; cards are paper with an ink border and a small hard shadow, dragged between columns (on a phone, `⋯ → Taşı`) |
| Calendar | month grid, Monday first, today's number in a pink box, days outside the month greyed; small cards with only tags and faces; `+` on a day adds a row for it; rows without a date in a dashed `TARİHSİZ` drawer. Phones get a list of the days that have rows |
| Row panel | slides in from the right over a dimmed page (full screen on a phone): title in display type, every column as label + editable value, then the description (rendered markdown; click to edit; to-dos tick in place), who created and last edited it |
| Feature tour | intro card bottom right with a pink tilted `YENİ` sticker; steps are a stock-paper balloon with hard shadow, a lime `3/7` sticker, Geri/İleri, and a dashed pink outline around the real control with the page dimmed behind; a step without its control on the page shows centred; phone: balloon becomes a bottom sheet |
| Notice | bordered panel with an ink `ACTIVATE GÜNCELLENDİ` sticker; yellow with hard shadow when the reader can act (reconnect), plain paper when they can only pass it on |
| Log | ink panel, one row per event: `hh:mm` · NAME · lime `AKTİF OLDU` / grey `UZAKLAŞTI` sticker, newest last |
| Heatmap | square cells, five steps from stock to lime to ink |
| Button | ink border, hard shadow, presses into its shadow |
| Loading | striped skeleton blocks |
| Empty | big poster line + one sentence |
| Live status | `● CANLI · 40 SN ÖNCE GÜNCELLENDİ`, or `SON VERİ 12 DK ÖNCE` after 6 minutes without data |

## Data the UI relies on

- `lib/dashboard.ts` builds what pages show: today's people with their sessions as minutes from local midnight, today's events (became active / went away), a person's day, week and year.
- Pages are server components; `components/live/LiveRefresh.tsx` re-renders them every 30 seconds while the tab is visible.
- Access: a person sees only workspaces they are a member of (`lib/access.ts`); every page and route checks it.
