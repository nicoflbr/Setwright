# Plan format

Plans are stored in an Excel file (`.xlsx`). Every sheet is a plan, and the sheet name is the plan name. Sheets starting with `_` are ignored. You never have to open the file, the editor in the app does the same.

The first row holds the column titles. Columns are found by title, in any order, in English or German. Additional columns are left alone.

| Column | German | Meaning |
|---|---|---|
| Type | Typ | `Block`, `Exercise`, `Rest` or `Info` |
| Name | Name | Exercise, block or info title |
| Target | Soll | `8`, `8 to 12`, `40 sec`, `2 min`; for blocks the planned time |
| Sets | Sätze | Number of sets, empty means 1 |
| Weight | Gewicht | `16`, or text like `red band` |
| Rest (sec) | Pause | Seconds between sets, or the length of a Rest row |
| Notes | Hinweis | Cue, shown during the exercise |
| Goal | Ziel | Optional, `3x12`; a dash switches the goal off |
| Rule | Regel | How you want to progress, for you and the coach |
| Per side | Je Seite | `x` if the target counts for each side |

## Rows

- **Block** starts a section with its own time. Blocks named warm-up, cool-down, stretching or mobility do not count in goals and totals.
- **Exercise** is something you do and log. Targets in seconds or minutes get the hold timer.
- **Rest** is a pause between exercises. Its timer starts by itself.
- **Info** is shown above the plan before you start.

## Goals

Without a goal, the upper end of the target in every set counts: `8 to 12` with 3 sets means 3 × 12. After two workouts in a row at the goal, Setwright suggests the next step. Changing target, sets, weight or goal starts the count again.

## Supersets

Use one row per set and number them in the name. The log puts them back together as one exercise.

| Type | Name | Target | Weight | Rest |
|---|---|---|---|---|
| Exercise | Push-Up (Set 1) | 8 to 15 | | |
| Exercise | ↳ Row (Set 1) | 8 to 12 | 16 | |
| Rest | Rest | | | 90 |
| Exercise | Push-Up (Set 2) | 8 to 15 | | |

The button **+ Superset** in the editor writes these rows for you.

## Weekdays

Plans with a weekday in their name, like `Mon Push` or `Legs (Tue or Thu)`, are preselected on that day.
