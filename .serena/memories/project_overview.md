# Easy Poster Project Overview

## Purpose
Easy Poster is a web-based poster creation tool for academic presentations and exhibitions. It allows users to create professional-quality posters without design expertise through intuitive drag-and-drop functionality and automatic layout enforcement.

## Tech Stack
- **Frontend**: Vanilla JavaScript, HTML5, CSS3
- **Canvas System**: HTML5 Canvas with CSS Grid Layout
- **Export**: jsPDF for PDF export, html2canvas for image export
- **Fonts**: Noto Sans JP (Japanese text support)
- **No frameworks**: Pure vanilla JavaScript implementation

## Key Features
- Drag-and-drop element positioning
- Column-based layout system (1-3 columns)
- Academic poster templates (title, author, sections)
- Real-time preview
- Multiple export formats (PDF, PNG, JPG)
- Project save/load (.eposter files)
- Undo/redo functionality
- Responsive zoom controls

## Architecture
- **PosterEditor**: Main application class managing all functionality
- **ColumnLayoutManager**: Handles layout constraints and element positioning
- **Layout constraints**: Elements constrained to column boundaries
- **Element types**: text, image, title, author, section

## Current State
The application is functional with basic poster creation capabilities. It includes sophisticated layout management but lacks magnetic snapping/grid alignment features for precise element positioning.