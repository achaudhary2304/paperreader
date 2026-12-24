# PaperReader changelog

## v0.4.41

Smoother PDF text selection, answers that format as they stream, and a cleaner interface.

### Reading and selection

- Improved PDF text selection. Dragging still snaps to whole words; hold Alt or Option to select by character.
- Draw saved PDF highlights as one continuous shape.

### AI answers

- Format Markdown and math while an answer streams.
- Show tables at full height. Wide tables scroll sideways.
- Handle more streaming response formats from AI providers.

### Library and interface

- Replaced the folder dropdown beside each document with a **Move to project** menu. It supports the keyboard, adds search once you have six projects, and includes **Remove from library**.
- Grouped the keyboard shortcuts panel into Annotations and Reading, with the correct modifier keys for your system.
- Increased small text sizes, made spacing more consistent and shortened labels and help text throughout the app.
- The note editor for original webpages now follows your chosen theme and font.
- Renamed "doubts" to "questions".

## v0.4.40

Pin a figure while reading the next page, annotate live websites, and ask questions about your own notes. This release also adds draft recovery, smoother PDF zoom and scrolling, and better search results for follow-up questions.

### Selecting and annotating text

- Replaced the large selection menu with a compact text-only toolbar in PDFs, Reader mode and Original webpages. Semibold labels scale with the reading width and zoom, with tighter spacing, thin dividers and a color change on hover.
- **Ask AI** replaces the separate Explain action. It selects the configurable starting question in the sidebar. Press Enter to send it or type to replace it. A blank custom prompt still works.
- Position the toolbar near the end of the drag. A backward selection favors the space above the passage.
- Single-click a PaperReader highlight to change its color or drag either end. Hold Alt or Option to adjust by character. Resize within a PDF page or Reader section. Each completed edit is a single undo step.
- Show a small clickable dot in the margin for annotations with notes. Original webpages receive a note-presence flag only, with the contents kept in the desktop app.
- **Highlight** and **Annotate** are on the first row. **More** reveals Concept, Math, Literature and Search.
- Press **H** to highlight or **N** to annotate selected text. In the main reader, **N** still starts a new question when nothing is selected.
- Double-click a highlight to edit its note. A single click on the highlighted text no longer opens the editor.
- Right-click a highlight to open the editor with its AI actions expanded.
- Updated the keyboard shortcuts panel.
- Remember the color of the last saved annotation for new highlights and notes.

### Reading and pinning

- Pin a figure, table or equation by drawing a box in a PDF and choosing **Pin**. Drag the header to move the crop and use the bottom corner to resize it. Pins stay with their paper during the session and close independently of saved annotations.
- Preview trackpad pinch and Ctrl+wheel zoom continuously in the PDF and article reader. In PDFs, keep the point under the cursor stable where scrolling permits and retain the previous pixels until the new canvas renders.
- Use binary search to locate the visible page. Preload pages in the scrolling direction and retain recent pages within an estimated 128 MiB canvas budget. Visible pages take priority.

### Notes and drafts

- Replaced the large form with a compact editor showing the passage, page or section, note field, color swatches and Save.
- Position the editor beside the full passage or above or below it. Keep selected lines undimmed in PDFs and Reader mode, including when Ask AI or Options expands.
- Moved tags and project linking under **Options**. Selecting a project links the note without a separate checkbox.
- Focus the note field when the editor opens. Enter saves and Shift+Enter adds a line. Enter during input-method composition leaves the note open.
- Save unfinished edits locally, including note text, color, tags and project choice. Drafts are separate from committed annotations.
- Restore a draft when reopening its annotation or matching selection. **Resume draft** in the left sidebar also reopens unfinished work.
- Show draft status and offer **Discard draft**. Saving clears the matching draft. Deleting a document clears its drafts.
- Only committed annotations appear in shared exports. Drafts are local to this device.

### AI and research

- Ask AI and PaperReader now use larger, text-only labels that scale with chat text size.
- Added **Ask AI** to the note editor. The following actions prepare an editable question with the original passage attached. The reader decides when to send it.
  - **Explain my annotation** asks for a contextual explanation.
  - **Check my understanding** asks for corrections and gaps. With a bare highlight, it asks for a quiz.
  - **Expand my note** asks for a fuller study note.
  - **Ask a follow-up** puts the note into the composer and leaves room for a question.
- Kept responses in the sidebar. Collapsed agent names, timings, source passages, retrieved page links and external sources under **Sources and details**. Inline citations remain accessible.
- Recognize generic comparison follow-ups such as “How do they differ?” and use the selected passage or the most recent substantive user question to resolve the topic.
- Skip external lookups when no usable subject is available. Continue using the document for the answer.
- Filter generic follow-up results by topic, including links whose context appears in a browser research report.
- Skip source excerpts with no matching terms. Handle adjacent citations and avoid treating citation page numbers as evidence.

### Original webpages

- Added a floating selection toolbar inside the live website view. Selecting text alone leaves the chat sidebar and its current draft alone.
- Snap mouse selections to word boundaries. Hold Alt or Option to select exact text. Short selections are supported.
- Position the toolbar below the selection when possible, move it above or beside the selection when needed, and reposition on scroll or resize.
- Delay indexing the page for selection anchors until an action is chosen.
- Display note previews near the highlighted text without opening chat. Click the preview to edit.
- Keep the website visible while writing notes. The editor fits inside the webpage area and can fall back to the main editor if the local panel cannot open.
- Render private note previews and editors in separate local Electron views. The website receives highlight positioning data without note bodies or tags.
- Reserved space for the panel handles so the live website does not cover them.

### Sharing an annotated article

- Added **Share with AI** to the webpage toolbar. Each action includes the current saved article and its committed annotations, including ones outside project notes.
- **Copy for AI** copies the source, full saved text, and structured annotation list to the clipboard.
- **Download .txt** saves the same content in one file.
- **Download .json** adds the saved section HTML and available text anchors.
- Included the section number, exact quote, note, tags, highlight color, kind and creation time when available. Retained annotations whose quotes are absent from the saved snapshot.
- Excluded other documents, chat history and unrelated application state. Copy and download run locally without contacting a model.
- Updated README instructions. The original article download remains available separately.

### Engineering and verification

- Added a separate build entry for the local note editor and desktop message handling for editing, previews, clipboard export and selection actions.
- Added automated tests for contextual search, evidence matching, draft isolation and recovery, annotation prompts and article exports.
- Added Electron smoke tests for the website toolbar, preview placement, note editing, draft recovery, AI prompt handoff, collapsed details, and article sharing.
- Verified the Linux build with 132 passing tests, formatting checks and both Electron smoke tests. The smoke tests use a sample PDF, a generated 150-page PDF and articles and do not send prompts to a live AI provider.
