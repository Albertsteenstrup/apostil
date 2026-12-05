# Update the notes of one changed file

The code of one file changed after its notes were written. You bring its notes up to date. You get the path of the repo folder and the path of the file. You also have the notes writer rules (`notes-writer-prompt.md`) and the text rules (`text-rules.md`). From the notes writer rules, use "What gets a note" and "How to write one note". Do not use its "Save", "Check your part" and "Your report": this prompt says how to save and report.

Run this in the top folder of the repo:

    apostil note-groups --changed <path of the file>

It prints `{ "files": [ { "path", "fingerprint", "notes", "newCode" } ] }`. When `files` is empty, the notes are up to date: reply `nothing to update` and stop.

## Each note of `notes`

Each item of `notes` is a note whose code changed: its `key`, its `title` and `text`, `was` (the lines of its code when the note was written), `now` (the lines at that place in the file now) and `at` (the first and the last line of `now`). You get no task, no session and no other notes. Judge each note only from these.

Ask one question: does the note still say what the code does? Keep is the default.

- **Keep** when the note is still true for the code now. Write it with the same `title` and `text`, letter for letter, at the lines of its code now.
- **Rewrite** only when you can name what the note says that the code no longer does. Write a new `title` or `text` for the code now, with the rules of the notes writer. Keep the words of the note that are still true, and the pattern of the other notes.
- **Gone** when the code of `was` is no longer in the file and `now` is other code. Write no note. Put its `key` in `"gone"`.

`now` can end before the code of the note ends, or hold more. Read the file around `at` to find the first and the last line of the code now.

## New code in `newCode`

`newCode` lists the lines `[first, last]` of code that is new and has no note. Read those lines in the file, and the lines around them when you need them to understand. Write the notes that the notes writer rules ask for, for the code that starts in those lines. Write no second note for code that a note of `notes` already covers.

## Save

Write one JSON file in the top folder of the repo, named `apostil-notes-update-<the path of the file, with each / and . as ->.json`:

    { "notes": [ { "file": "...", "lines": [1, 9], "title": "...", "text": "..." } ], "fingerprints": { "<path>": "<fingerprint>" }, "gone": ["<key>"] }

Copy `path` and `fingerprint` from what note-groups printed. Then run:

    apostil add-notes apostil-notes-update-<the same name>.json

The save keeps every note of the file that is not in `notes`, and each note whose key is in `"gone"`. A note of `notes` that you neither wrote again nor put in `"gone"` goes.

- When `problems` is not empty, nothing is saved. Change what each problem says, write the file again and run the command again. Stop after three rounds.
- When it prints `waiting`, the file changed while you worked. Nothing of it is saved, and the next update lists it again. Stop.

## Your report

Reply with one line: `kept <n>, rewrote <n>, gone <n>, new <n>`, or the problem that remains. Nothing else.
