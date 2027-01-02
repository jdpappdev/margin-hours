# Margin Hours

Find uninterrupted time between the things already on your schedule. This small browser app turns a day and its fixed commitments into a timeline and shows which openings fit the session you have in mind.

## Run it

Use Node.js 20 or newer. No dependencies to install.

```sh
npm start
```

Open http://127.0.0.1:4587. The sample day is editable. Use the date picker or arrow buttons to plan different days. Each date is saved separately on the current browser origin. The planner uses 24-hour times and makes no external requests.

The planner reopens on the last selected date. Use **Today** to return to the current date.

Expand **Week at a glance** to compare saved days and open any date in the week. Availability respects each day's buffers and earliest focus start.

Use **Find commitments across days** to search saved commitment names or dates and jump to the matching day.

Use **Back up all days** to download a JSON backup. Restoring adds missing dates and leaves existing dates unchanged. Invalid backups are rejected before any dates are restored.

Set preparation and recovery minutes independently to reserve time before and after commitments. The timeline shows reserved time as striped sections, and focus windows use only the time left. Set either value to zero to disable that buffer.

Set **Earliest focus start** to exclude earlier gaps from focus suggestions, such as when planning the rest of today. Leave it blank to consider the whole day.

Use **Edit** beside a commitment to move or rename it. Saving updates the timeline with the new times.

Use **Repeat** to add a commitment on selected weekdays across a date range of up to 90 days. Repeats are independent entries you can edit individually. Existing commitments are kept and exact duplicates are skipped. New days use the current day's settings.

**Undo repeat batch** restores the most recent batch while this tab remains open. Days edited after the batch are left unchanged.

Use **Copy from another day** to add commitments from a saved date to the current plan. Existing commitments remain in place and exact duplicates are skipped. You can also copy day settings, including hours, focus length, and buffers, while keeping the current commitments.

The commitment list flags overlapping bookings. Back-to-back bookings are allowed, and overlapping minutes count only once on the timeline.

After removing a commitment, **Undo removal** restores its original name and times. You can undo the most recent removal until you reload or close the page.

Open **Import or export commitments** to download your commitments as a text file or paste a list into the planner. Use one commitment per line, such as `09:30–10:15 Team sync`. Pasting adds to your current list. If a line needs fixing, the app gives its line number and leaves the schedule unchanged. The text file contains commitment names and times. Day settings stay in your browser.

You can also import a previously downloaded text file up to 1 MB. Import adds commitments to the current day and rejects the entire file if a line is invalid. File and pasted imports skip commitments with the same times and name, ignoring name capitalization.

Choose a calendar date and download an `.ics` file to import the commitments into a calendar app. Times are floating local times, so select the intended date and check the calendar's time zone when importing.

Use **Reserve this session** to add the earliest fitting focus session to fixed commitments, or reserve a different fitting window from the list. Enter a session name first if desired. You can edit or remove it like any other commitment.

Expand **Choose an exact time** to choose a start and duration within a fitting window. The duration must be at least the requested focus time.

Use **Copy matching windows** to share the ranges that fit your focus session as plain text. The export contains times and durations only. If the browser blocks clipboard access, the app selects the text for manual copying.

Use **Show only windows that fit** to hide shorter gaps in the list. The timeline still shows the entire day.

Run the planner checks with `npm test`.

## Design notes

The timeline clips appointments to the day and merges overlap before calculating open time. A text list describes each opening, including those that are too short. The local server gives the app a stable origin because storage behavior for files opened directly can vary by browser. [MDN Web Storage reference](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage)
