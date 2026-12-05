# TIKET DESIGN SYSTEM

Read this top to bottom once. Copy the recipes. Do not invent styles.
Stack rules (CSS Modules, folders, no `any`) live in `AGENTS.md`. This file is only about how things look.

## 1. The look in 8 rules

1. Dark and flat. Cards are translucent fills with **no border**.
2. Borders exist only on: inputs, tab lists, modals, dividers, and the dropdown menu that pops over. A dropdown **trigger** has no border.
3. Everything is boxy. Radius is `var(--radius-sm)`. Never pills (`9999px`) or circles, except avatars (`var(--radius-full)`).
4. **White means active.** The primary button and the active tab are `--btn-primary-bg` with `--btn-primary-text`. No accent colours. (A selected dropdown item is the one exception: soft fill plus a check, see the Dropdown recipe.)
5. Status colours (success, warning, danger, info) are only for real status.
6. No glows, gradients, shadows on cards, icon boxes, or decorative badges.
7. Less is more. Show a fact once. Main action first. Detail on demand (section 8).
8. Every page must work at 360px wide (section 7).

## 2. Tokens (from `app/globals.css`). Use ONLY these. Never hex or rgb in `.module.css`.

| Need                      | Token                                                                                         |
| ------------------------- | --------------------------------------------------------------------------------------------- |
| Card fill                 | `--surface` (hover `--surface-hover`)                                                         |
| Soft fill, default        | `--color-soft-bg-subtle`                                                                      |
| Soft fill, hover / button | `--color-soft-bg` then `--color-soft-bg-hover`                                                |
| Soft fill, selected row   | `--color-soft-bg-active`                                                                      |
| Popover / modal fill      | `--surface-popover`, shadow `--shadow-popover`                                                |
| Border                    | `--border-subtle` (focus: `--border-strong`)                                                  |
| Text                      | `--text-primary`, `--text-secondary`, `--text-muted` (button text: `--color-text-soft`)       |
| Primary button            | `--btn-primary-bg`, `--btn-primary-text`                                                      |
| Status                    | `--status-success` / `-warning` / `-danger` / `-info`, backgrounds end in `-bg`               |
| Dark overlay              | `--bg-opacity-10` to `--bg-opacity-100`, `--color-overlay`                                    |
| Blur                      | `--blur-md` cards, `--blur-lg` modals                                                         |
| Radius                    | `--radius-sm` (8px, everything), `--radius-lg` (20px, modals only), `--radius-full` (avatars) |
| Weight                    | `--font-weight-medium` 500, `-semibold` 600, `-bold` 700                                      |

If a colour is missing, add a variable to `:root` in `globals.css`. Do not inline it.

## 3. Type and spacing

| Use                     | Size                                                        | Weight     |
| ----------------------- | ----------------------------------------------------------- | ---------- |
| Page title              | 1.5rem (1.35rem at 640px and below)                         | 600        |
| Section / card title    | 1.05rem                                                     | 600        |
| Body                    | 0.875rem to 0.925rem                                        | 400 to 500 |
| Small / caption         | 0.775rem to 0.825rem, `--text-muted`                        | 400        |
| Table head, field label | 0.7rem, uppercase, `letter-spacing: 0.05em`, `--text-muted` | 500        |

- All numbers and money: `font-variant-numeric: tabular-nums;`
- **Mono font** (`var(--font-mono)`): ONLY for UUIDs and ticket codes (like `EXO-482910`). Nowhere else. Never for money, dates, bank numbers.
- Gaps: `0.25rem` tight, `0.5rem`, `0.75rem`, `1rem` default, `1.5rem` between sections.
- Card padding: `1.25rem 1.5rem` (`1rem` at 600px and below).
- Control height: **36px** (buttons, dropdowns, search). Touch-first screens (scanner): 44px.

## 4. Recipes (copy these)

**Page shell**

```css
.page {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
  width: 100%;
  max-width: 1080px;
  margin: 0 auto;
  padding: 2rem 1.5rem;
  min-width: 0;
}
```

Header = title (+ one line subtitle in `--text-secondary`) on the left, actions on the right. At 640px: stack, buttons become icon-only (36x36, keep `aria-label`).

**Card**

```css
.card {
  background: var(--surface);
  backdrop-filter: blur(var(--blur-md));
  border: none;
  border-radius: var(--radius-sm);
  padding: 1.25rem 1.5rem;
  min-width: 0;
}
```

**Buttons** (all: `border:none; border-radius:var(--radius-sm); height:36px; padding:0 0.85rem; font-weight:500`)

- Primary: `background:var(--btn-primary-bg); color:var(--btn-primary-text);` hover `opacity:.9`.
- Secondary: `background:var(--color-soft-bg); color:var(--color-text-soft);` hover `--color-soft-bg-hover`.
- Danger (soft): `background:var(--status-danger-bg); color:var(--status-danger);`
- Icon button: 36x36, secondary colours. Back arrow is `<ChevronLeft size={18} />`.
- Disabled: `opacity:.5; cursor:not-allowed`. One primary button per area.

**Input**

```css
.input {
  height: 36px;
  padding: 0 0.8rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: var(--color-soft-bg-subtle);
  color: var(--text-primary);
  font: inherit;
  outline: none;
}
.input:focus {
  border-color: var(--border-strong);
}
```

Search = input with a left icon (`--text-muted`, `padding-left:2.25rem`).

**Dropdown** (use `@/components/Dropdown` for every picker; never raw `<select>`)
```tsx
<Dropdown<string> borderless options={OPTIONS} value={value} onChange={setValue} btnWidth="100%" />
```
- Always pass `borderless`. The trigger is a soft fill with **no border**, 36px high, chevron on the right.
- The menu that pops over **keeps its 1px `--border-subtle` border**. Do not remove it.
- Selected item: `--color-soft-bg-active` fill, white check icon, weight 600. Hover: `--color-soft-bg-hover`.
- Do not style the trigger with your own `button { border: none }` rule. The prop does it.
- Size it by wrapping it in a div that sets the width (e.g. 180px; 100% at 600px and below), and pass `btnWidth="100%"`.
**Tabs** (use `@/components/ui/tabs`, never hand-made tabs)

```css
.tabsList {
  display: inline-flex;
  gap: 0.25rem;
  height: 40px;
  padding: 0.25rem;
  max-width: 100%;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: var(--color-soft-bg-subtle);
  overflow-x: auto;
}
.tab {
  height: 100%;
  padding: 0 0.85rem;
  border-radius: calc(var(--radius-sm) - 2px);
  color: var(--text-secondary);
  font-size: 0.85rem;
  font-weight: 500;
  white-space: nowrap;
}
.tab[data-state="active"] {
  background: var(--btn-primary-bg);
  color: var(--btn-primary-text);
  font-weight: 600;
}
```

Add `onClick={() => setTab(value)}` on each trigger (tests rely on it). Counts go in a small square badge.

**Badge / status chip**: `background:var(--status-x-bg); color:var(--status-x); border:none; border-radius:calc(var(--radius-sm) - 4px); font-size:.775rem; padding:.15rem .5rem`. Neutral chip: `--color-soft-bg` + `--text-secondary`.

**Selectable row / switch row** (Lu.ma style): a `<label>` with title (0.925rem, 500) and one muted description line on the left, control on the right (radio, checkbox or Switch). Fill `--color-soft-bg-subtle`, hover `--color-soft-bg`, selected `--color-soft-bg-active`. No border. Padding `0.7rem 0.85rem`.

**Stat card**: label (0.8rem `--text-secondary`) + small icon right in `--text-muted`, value `clamp(1.25rem, 3.4vw, 1.55rem)` weight 700, caption 0.775rem `--text-muted`. A "hero" stat (the balance) is bigger: `clamp(1.9rem, 6vw, 2.75rem)`, sits full width with its action button.

**Empty state**: centered, one muted icon, one 0.95rem title, one muted sentence. No border, no dashed box.

**Modal** (use `@/components/Modal` with `withoutPadding`, `width={500}`)

```
shell:  padding:0; gap:0; max-height:min(88vh,720px); overflow:hidden;
header: padding:1.15rem 1.25rem .9rem; border-bottom:1px solid var(--border-subtle);
body:   padding:1.1rem 1.25rem; gap:1.1rem; max-height:min(calc(88vh - 150px),570px); overflow-y:auto; + class "scrollbar"
footer: padding:1rem 1.25rem; border-top:1px solid var(--border-subtle); background:var(--bg-opacity-30);
        display:flex; justify-content:flex-end; gap:.75rem;   -> [Cancel (secondary)] [Action (primary)]
```

Build it as a `<form onSubmit>`. Primary stays disabled until valid. Block double submit with a ref. Intro line first, then fields, label above each (0.85rem `--text-secondary`).

**Tables** (shadcn `Table`). Wrapper: `background:var(--color-soft-bg-subtle); border-radius:var(--radius-sm)`, no outer border. Head cells use the label style from section 3. Row divider `1px solid var(--border-subtle)`, hover `--surface-hover`.
At 760px and below the table becomes cards. Do it with the shared CSS, never a second layout:

```tsx
import responsive from "@/components/ResponsiveTable/ResponsiveTable.module.css";
<Table className={responsive.table}><TableHeader className={responsive.head}>...
<TableBody className={responsive.body}>
  <TableRow className={`${styles.row} ${responsive.row}`}>
    <TableCell className={`${responsive.cell} ${responsive.cellTitle}`}>name + email</TableCell>
    <TableCell className={responsive.cell} data-label="Status">...</TableCell>
    <TableCell className={`${responsive.cell} ${responsive.cellFull}`} data-label="Notes">...</TableCell>
    <TableCell className={`${responsive.cell} ${responsive.cellAction}`}>buttons</TableCell>
```

Rules: first cell is `cellTitle` (no label). Every other cell needs `data-label`. Long text cells get `cellFull`. Put the wrapper's `overflow:visible; background:transparent` in a 760px media query.

## 5. Icons

`lucide-react` only. Size 14 to 18. Colour `--text-muted` unless it is a status icon.

## 6. Motion

Only `transition: background .2s, color .2s, opacity .2s`. Spinner for loading. No bounce, no slide-ins.

## 7. Responsive (mandatory)

- Breakpoints: **900** (3 columns to 2), **760** (tables to cards), **640** (page padding `1.25rem 1rem`, header stacks, buttons to icons), **600** (toolbars stack, filters go full width).
- Every grid or flex child gets `min-width:0`. Grids use `minmax(0,1fr)`. Never a fixed width that can overflow 360px.
- Wide content scrolls inside its own box (`overflow-x:auto`), never the page.
- Chart height 240px, 200px at 640px and below. Tab lists scroll sideways instead of wrapping.

## 8. What to show (information rules)

- One page has one main job. Put its main action and number first (balance + Withdraw, Scan, Check In).
- Max: 1 hero stat + 2 or 3 small stats, 1 chart, 1 tabbed list.
- Never show the same number twice. Fold small totals into a caption ("After ₹150 fees, ₹250 refunded").
- A table has at most 6 columns. Everything else goes in an expandable row or a detail drawer.
- Optional breakdowns (per ticket tier, per day) start collapsed.
- No explanatory paragraphs. Subtitle is one line. Empty states are one sentence.
- No "Live", "Beta", count or status badges unless the user must act on them (a pending-approval count is fine).

## 9. Banned

`font-mono` outside UUIDs and ticket codes · hex or rgb in `.module.css` · borders on cards or buttons · pills · gradients · glows or neon shadows · tick marks anywhere except the Dropdown selected item · raw `<select>`, `<input type=radio|checkbox>` · `ArrowLeft` · Tailwind outside `@/components/ui/*` · `!important` in new CSS · a second table layout for mobile.

## 10. Before you say "done"

- [ ] Only tokens from section 2. Search your CSS for `#`, `rgb`, `px` radius.
- [ ] Looks right at 360px, 640px, 1080px.
- [ ] One primary button per area. Primary button and active tab are white on black.
- [ ] Used the shared components: `Modal`, `Dropdown` (with `borderless`), `ui/tabs`, `ui/table`, `ResponsiveTable`.
- [ ] No fact shown twice. Table has 6 columns or fewer.
- [ ] Existing `data-testid` values are unchanged; new interactive elements have one.
