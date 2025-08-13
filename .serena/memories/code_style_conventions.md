# Code Style and Conventions

## JavaScript Style
- **Classes**: PascalCase (PosterEditor, ColumnLayoutManager)
- **Methods**: camelCase (handleMouseMove, updateLayerElement)
- **Variables**: camelCase (selectedLayer, isDragging)
- **Constants**: camelCase or ALL_CAPS for true constants
- **Event Handlers**: Descriptive names (handleMouseDown, handleCanvasClick)

## CSS Style
- **Classes**: kebab-case (.poster-element, .resize-handle)
- **IDs**: camelCase (#posterCanvas, #layersList)
- **CSS Custom Properties**: kebab-case (--section-gap, --column-gap)

## Code Organization
- **Single File Structure**: All JS code in script.js
- **Class-based Architecture**: Main functionality in PosterEditor class
- **Event-driven**: Heavy use of event listeners
- **Modular Methods**: Each functionality broken into separate methods

## Naming Conventions
- **Element Types**: 'text', 'image', 'title', 'author', 'section'
- **Layer Properties**: x, y, width, height, color, fontSize, etc.
- **Layout Properties**: orientation, columns, columnGap, margins

## Comments and Documentation
- Minimal inline comments
- Self-documenting method names
- JSDoc-style comments for complex functions (when present)

## Error Handling
- Try-catch blocks for file operations and exports
- Console.error for debugging
- User-friendly error messages via showNotification method