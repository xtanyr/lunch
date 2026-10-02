# Lunch Responsive Fixes Implementation Plan

> **For agentic workers:** Execute this approved audit task by task; use the existing review evidence as the failing browser cases and record the passing cases after each block.

**Goal:** Resolve UI-01–UI-09 from the layout audit, then finish the related city copy, empty states, and local CSS build.

**Architecture:** Preserve React routes, data contracts, admin sessions, and ordering rules. Reuse the existing Input/Select/Button components and theme variables; keep wide tables in their own scroll containers. Verify against isolated synthetic data.

**Tech Stack:** React, TypeScript, Vite, existing Tailwind v3 utility syntax, Vitest, Codex browser.

**Spec:** `.design/checkup-report.md` (approved by the user's request to fix every finding in order).

## Global Constraints

- Preserve production `.env` and working order data; use `.superpowers/ui-audit/data` for browser checks.
- Preserve API and backend behavior; these fixes target the frontend.
- Keep native keyboard semantics and visible, associated form labels.
- Preserve all three palettes, readable text, and selected/disabled states.
- Use browser checks for CSS changes; avoid tests that only mirror class names.
- Keep changes reviewable in the current workspace; commits, push and deployment are not part of this request.

## Review Focus

- 320 px with the longest theme, cafe, dish, employee and department labels.
- Keyboard selection, deselection, replacement and disabled states of SPB dishes.
- Switching an office to a cafe and back, including unknown stored addresses.
- Every admin tab, forms with long/entered values, and labels unique within the rendered page.
- All palette/white-surface pairs, locally scrolling tables, and built assets without runtime Tailwind CDN.

## Task 1: Mobile admin layouts and labels — UI-01/02/03, admin part of UI-09

**Files:** `OmskAdmin.tsx`, `SpbAdmin.tsx`, `AdminPage.tsx`, `AdminMenuManager.tsx`.

- [ ] Add local tab scrolling, wrapping headers/actions and full-width mobile filters.
- [ ] Turn compact item forms into responsive grids with associated labels and units; enlarge/name actions.
- [ ] Align shared admin surfaces with existing theme variables.
- [ ] Verify 320/360/768/1440 px, all Omsk tabs, and the shared editor in the browser. Expected: document width equals available viewport width; only tables/tabs scroll locally.

## Task 2: Readable palettes — UI-04

**Files:** `OrderForm.tsx`, `CategoryAsList.tsx`, `AggregatedOrderSummary.tsx`, `AdminMenuConfig.tsx`, `theme/palettes.ts`.

- [ ] Align surfaces, primary/secondary text and borders with theme tokens.
- [ ] Correct pink primary contrast for existing white-text controls.
- [ ] Verify light, dark and pink public/admin surfaces. Expected: dish names and labels remain readable; normal active button text contrast at least 4.5:1.

## Task 3: Native choices and responsive order views — UI-05/06/07/08

**Files:** `App.tsx`, `OmskApp.tsx`, `SpbApp.tsx`, `SpbOrderForm.tsx`, `Header.tsx`, `IndividualOrdersList.tsx`.

- [ ] Replace hover-only address/city controls with the existing native Select.
- [ ] Make SPB dish cards semantic toggle buttons; preserve ordering rules.
- [ ] Recompose the header, garnish selector and long order summaries on narrow screens.
- [ ] Verify keyboard, office/cafe switching, dish selection/deselection, and long-content widths.

## Task 4: Shared form and interaction finish — remainder of UI-09

**Files:** Login components, shared UI controls and confirmed remaining consumers.

- [ ] Add visible access-code labels, appropriate input semantics and usable focus/target sizes.
- [ ] Recheck empty menu messaging and selected-address persistence warnings; correct confirmed issues.
- [ ] Recheck confirmation dialogs for small viewports, Escape and focus restoration; repair confirmed barriers with the existing/native primitive.

## Task 5: Local CSS build, copy, regression and report

**Files:** `CitySelector.tsx`, `index.html`, CSS build configuration, `package.json`, lockfile, `.design/fixes-report.md`.

- [ ] Remove implementation labels and translate city-selection copy.
- [ ] Compile the existing Tailwind v3 utilities locally and remove the runtime CDN script.
- [ ] Run `npm run typecheck`, `npm test`, `npm run verify:build`, and diff whitespace checks. Expected: all existing tests pass, entry remains under the build limit, lazy chunks exist, no default source maps.
- [ ] Rewalk the main routes and admin tabs with isolated data, save after screenshots and measurements, obtain a final independent review, and update the audit with resolved IDs and actual verification gaps.
