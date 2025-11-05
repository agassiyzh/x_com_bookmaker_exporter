# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository Overview

This repository contains a single Tampermonkey userscript for exporting X.com (Twitter) bookmarks to Markdown format. It's a self-contained JavaScript utility that runs in the browser.

## Codebase Structure

### Main File
- `save_x_com_bookmarks.js` - The only file in this repository, containing the complete userscript

### Architecture
The codebase follows a functional programming pattern with these core components:

1. **Element Waiting System** (`waitForElement`) - Ensures DOM elements are loaded before processing
2. **UI Creation** - Creates export buttons and progress modals with styled interfaces
3. **Data Extraction** (`extractTweetInfo`) - Extracts tweet metadata from X.com DOM elements
4. **Scroll Loading** (`scrollToLoadMore`) - Dynamically loads more bookmarks by scrolling
5. **Markdown Conversion** (`convertToMarkdown`) - Transforms tweet data to formatted Markdown
6. **File Download** (`downloadMarkdown`) - Downloads the generated file locally

### Key Functions
- `init()` - Entry point, waits for page elements and creates UI
- `createExportButton()` - Creates the floating export button with hover effects
- `exportBookmarks()` - Main orchestration function that coordinates the entire process
- `scrollToLoadMore()` - Handles infinite scroll to load all bookmarks
- `extractTweetInfo()` - Parses tweet data including author, content, images, videos
- `convertToMarkdown()` - Formats collected data into structured Markdown

## Development Workflow

### No Build Process
This is a userscript that runs directly in the browser with Tampermonkey. There is no build system, package manager, or compilation step required.

### Testing
To test changes:
1. Install Tampermonkey browser extension
2. Create a new userscript and copy the code
3. Navigate to https://x.com/i/bookmarks
4. The export button will appear in the top-right corner
5. Click the button to test the export functionality

### Making Changes
Edit the JavaScript file directly and reload the userscript in Tampermonkey to see changes.

## Target Environment

- **Browser**: Chrome, Firefox, Safari with Tampermonkey extension
- **Target URLs**: https://x.com/i/bookmarks and https://twitter.com/i/bookmarks
- **Permissions**: No special @grant permissions required
- **Execution**: Runs at `document-idle`

## Code Patterns

### DOM Manipulation
The code extensively uses `document.querySelector()` with X.com specific selectors like `[data-testid="tweet"]` and `[data-testid="User-Name"]`.

### Asynchronous Operations
Uses `setTimeout()` and `Promise` for handling DOM waiting and scroll operations.

### Error Handling
Includes try-catch blocks and element existence checks to handle X.com's dynamic DOM changes.

### UI Styling
Inline CSS with modern gradients, transitions, and responsive design for the export interface.

## Important Considerations

### X.com Selector Changes
X.com frequently updates their DOM structure. The data-testid selectors may break and need updating when X.com changes their frontend.

### Rate Limiting
The script includes 1.5-second delays during scrolling to avoid being rate-limited by X.com.

### Chinese Interface
All user-facing text and comments are in Chinese, as indicated by the script name and content.

### File Format
Exports to Markdown with structured sections, images, and metadata preservation.