# Shared tests a version is known to fail

Made by `node tools/shared-tests.mjs make` from the `fails` marks in `parity/tests`. Do not edit this page.
A marked test still runs. When it passes, the run fails until the mark is taken out, so a mark cannot outlive its bug.

| Version | Test | To-do | Since | Why |
|---|---|---|---|---|
| web version | A note just written with the pencil is selected (`pencil-selects-the-note`) | #2640 | 2026-12-24 | the web leaves nothing selected after a pencil tap; the iPad, which leads, selects the new note |
| iPad app | The note menu copies, cuts, pastes and deletes the note you hold (`note-menu`) | #2715 | 2026-12-25 | the note menu opens at the top of the screen instead of at the note, and Cut, Copy and Paste are off the screen |
