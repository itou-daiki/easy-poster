class PosterEditor {
    constructor() {
        this.canvas = document.getElementById('posterCanvas');
        this.layersList = document.getElementById('layersList');
        this.propertiesPanel = document.getElementById('propertiesContent');
        
        this.layers = [];
        this.selectedLayer = null;
        this.layerCounter = 0;
        this.history = [];
        this.historyIndex = -1;
        this.zoom = 1;
        
        // Layout configuration
        this.layoutConfig = {
            orientation: 'portrait',
            columns: 1,
            columnGap: 20,
            margins: {
                top: 25,
                right: 25,
                bottom: 25,
                left: 25
            }
        };
        
        this.columnLayoutManager = new ColumnLayoutManager(this);
        
        this.isDragging = false;
        this.isResizing = false;
        this.dragOffset = { x: 0, y: 0 };
        this.resizeHandle = null;
        
        this.init();
    }
    
    init() {
        this.setupEventListeners();
        this.setupCanvasSize();
        this.updateColumnGapVisibility();
        this.updateCanvasColumnClasses();
        this.showGridGuides(); // Show grid guides initially
        // Initialize layout management
        this.columnLayoutManager.redistributeElements();
        this.saveState();
    }
    
    setupEventListeners() {
        // Header buttons
        document.getElementById('previewBtn').addEventListener('click', () => this.togglePreview());
        document.getElementById('exportBtn').addEventListener('click', () => this.showExportModal());
        document.getElementById('saveProjectBtn').addEventListener('click', () => this.saveProject());
        document.getElementById('importBtn').addEventListener('click', () => this.triggerProjectImport());
        
        // Sidebar controls
        document.getElementById('addTextBtn').addEventListener('click', () => this.addTextLayer());
        document.getElementById('addImageBtn').addEventListener('click', () => this.triggerImageUpload());
        
        // Background controls
        document.getElementById('bgColor').addEventListener('change', (e) => this.updateBackground());
        
        // Size controls
        document.getElementById('posterSize').addEventListener('change', (e) => this.updateCanvasSize());
        document.getElementById('customWidth').addEventListener('input', (e) => this.updateCanvasSize());
        document.getElementById('customHeight').addEventListener('input', (e) => this.updateCanvasSize());
        
        // Layout controls
        document.querySelectorAll('input[name="orientation"]').forEach(radio => {
            radio.addEventListener('change', (e) => this.updateOrientation(e.target.value));
        });
        
        document.querySelectorAll('input[name="columns"]').forEach(radio => {
            radio.addEventListener('change', (e) => this.updateColumnCount(parseInt(e.target.value)));
        });
        
        document.getElementById('columnGap').addEventListener('input', (e) => this.updateColumnGap(parseInt(e.target.value)));
        
        // Magnetic settings controls
        document.getElementById('magneticEnabled').addEventListener('change', (e) => this.updateMagneticEnabled(e.target.checked));
        document.getElementById('gridGuidesEnabled').addEventListener('change', (e) => this.updateGridGuidesEnabled(e.target.checked));
        document.getElementById('snapDistance').addEventListener('input', (e) => this.updateSnapDistance(parseInt(e.target.value)));
        document.getElementById('gridSize').addEventListener('input', (e) => this.updateGridSize(parseInt(e.target.value)));
        
        // Canvas tools
        document.getElementById('undoBtn').addEventListener('click', () => this.undo());
        document.getElementById('redoBtn').addEventListener('click', () => this.redo());
        document.getElementById('zoomInBtn').addEventListener('click', () => this.zoomIn());
        document.getElementById('zoomOutBtn').addEventListener('click', () => this.zoomOut());
        document.getElementById('fitToScreenBtn').addEventListener('click', () => this.fitToScreen());
        
        // Template selection
        document.querySelectorAll('.template-item').forEach(item => {
            item.addEventListener('click', () => this.applyTemplate(item.dataset.template));
        });
        
        // Poster element selection
        setTimeout(() => {
            document.querySelectorAll('.element-btn').forEach(btn => {
                btn.addEventListener('click', () => this.addPosterElement(btn.dataset.element));
            });
        }, 100);
        
        // Canvas events
        this.canvas.addEventListener('click', (e) => this.handleCanvasClick(e));
        this.canvas.addEventListener('mousedown', (e) => this.handleMouseDown(e));
        document.addEventListener('mousemove', (e) => this.handleMouseMove(e));
        document.addEventListener('mouseup', (e) => this.handleMouseUp(e));
        
        // Image upload
        document.getElementById('imageUpload').addEventListener('change', (e) => this.handleImageUpload(e));
        
        // Project import
        document.getElementById('projectImport').addEventListener('change', (e) => this.handleProjectImport(e));
        
        // Export modal
        document.getElementById('closeExportModal').addEventListener('click', () => this.hideExportModal());
        document.getElementById('cancelExport').addEventListener('click', () => this.hideExportModal());
        document.getElementById('confirmExport').addEventListener('click', () => this.exportPoster());
        
        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => this.handleKeyboard(e));
        
        // Click outside to deselect
        document.addEventListener('click', (e) => {
            if (!this.canvas.contains(e.target) && !e.target.closest('.properties-panel')) {
                this.deselectAll();
            }
        });
    }
    
    setupCanvasSize() {
        const size = document.getElementById('posterSize').value;
        this.updateCanvasSize();
    }
    
    updateCanvasSize() {
        const sizeSelect = document.getElementById('posterSize');
        const customControls = document.getElementById('customSizeControls');
        
        if (sizeSelect.value === 'custom') {
            customControls.style.display = 'block';
            const width = document.getElementById('customWidth').value || 400;
            const height = document.getElementById('customHeight').value || 400;
            this.canvas.style.width = width + 'px';
            this.canvas.style.height = height + 'px';
        } else {
            customControls.style.display = 'none';
            const sizes = {
                'a4': { width: 595, height: 842 },
                'a3': { width: 842, height: 1191 },
                'letter': { width: 612, height: 792 },
                'square': { width: 400, height: 400 }
            };
            const size = sizes[sizeSelect.value];
            this.canvas.style.width = size.width + 'px';
            this.canvas.style.height = size.height + 'px';
            this.canvas.className = sizeSelect.value === 'square' ? 'canvas square' : 'canvas';
        }
    }
    
    updateBackground() {
        const bgColor = document.getElementById('bgColor').value;
        this.canvas.style.background = bgColor;
        this.saveState();
    }
    
    updateOrientation(orientation) {
        this.layoutConfig.orientation = orientation;
        this.updateCanvasSizeForOrientation();
        this.columnLayoutManager.redistributeElements();
        this.saveState();
    }
    
    updateColumnCount(columns) {
        this.layoutConfig.columns = columns;
        this.updateColumnGapVisibility();
        this.updateCanvasColumnClasses();
        this.columnLayoutManager.redistributeElements();
        this.saveState();
    }
    
    updateColumnGap(gap) {
        this.layoutConfig.columnGap = gap;
        document.getElementById('gapValue').textContent = gap;
        this.columnLayoutManager.redistributeElements();
        this.saveState();
    }

    
    updateMagneticEnabled(enabled) {
        this.columnLayoutManager.magneticGrid.enabled = enabled;
        if (enabled) {
            this.showGridGuides();
        } else {
            this.hideGridGuides();
            this.hideSnapFeedback();
        }
        this.saveState();
    }
    
    updateGridGuidesEnabled(enabled) {
        this.columnLayoutManager.magneticGrid.showGuides = enabled;
        if (enabled) {
            this.showGridGuides();
        } else {
            this.hideGridGuides();
        }
    }
    
    updateSnapDistance(distance) {
        this.columnLayoutManager.magneticGrid.snapDistance = distance;
        document.getElementById('snapDistanceValue').textContent = distance;
        this.saveState();
    }
    
    updateGridSize(size) {
        this.columnLayoutManager.magneticGrid.gridSize = size;
        document.getElementById('gridSizeValue').textContent = size;
        if (this.columnLayoutManager.magneticGrid.showGuides) {
            this.showGridGuides();
        }
        this.saveState();
    }
    
    updateColumnGapVisibility() {
        const gapGroup = document.getElementById('columnGapGroup');
        gapGroup.style.display = this.layoutConfig.columns > 1 ? 'block' : 'none';
    }
    
    updateCanvasColumnClasses() {
        // Remove existing column classes
        this.canvas.classList.remove('columns-1', 'columns-2', 'columns-3');
        
        // Add current column class
        this.canvas.classList.add(`columns-${this.layoutConfig.columns}`);
        
        // Always show column guides when multiple columns
        if (this.layoutConfig.columns > 1) {
            this.canvas.classList.add('show-column-guides');
        } else {
            this.canvas.classList.remove('show-column-guides');
        }
    }
    
    updateCanvasSizeForOrientation() {
        const sizeSelect = document.getElementById('posterSize');
        const sizes = {
            'a4': this.layoutConfig.orientation === 'portrait' 
                ? { width: 595, height: 842 } 
                : { width: 842, height: 595 },
            'a3': this.layoutConfig.orientation === 'portrait' 
                ? { width: 842, height: 1191 } 
                : { width: 1191, height: 842 },
            'letter': this.layoutConfig.orientation === 'portrait' 
                ? { width: 612, height: 792 } 
                : { width: 792, height: 612 },
            'square': { width: 400, height: 400 }
        };
        
        if (sizeSelect.value !== 'custom' && sizeSelect.value !== 'square') {
            const size = sizes[sizeSelect.value];
            this.canvas.style.width = size.width + 'px';
            this.canvas.style.height = size.height + 'px';
        }
    }
    
    addTextLayer() {
        const layer = this.createLayer('text', {
            text: 'テキストを入力',
            fontSize: 24,
            fontFamily: 'Noto Sans JP',
            fontWeight: 'normal',
            color: '#1e293b',
            textAlign: 'center',
            x: 100,
            y: 100,
            width: 200,
            height: 50
        });
        
        this.renderLayer(layer);
        this.selectLayer(layer);
        this.saveState();
    }
    
    addPosterElement(elementType) {
        try {
            const elementConfig = this.getPosterElementConfig(elementType);
            if (!elementConfig) {
                console.error('Unknown element type:', elementType);
                return;
            }
            
            const layer = this.createLayer(elementConfig.type, elementConfig.properties);
            
            this.renderLayer(layer);
            this.selectLayer(layer);
            this.saveState();
        } catch (error) {
            console.error('Failed to add poster element:', error);
            alert('要素の追加に失敗しました。もう一度お試しください。');
        }
    }
    
    getPosterElementConfig(elementType) {
        const configs = {
            title: {
                type: 'title',
                properties: {
                    text: 'ポスタータイトル',
                    fontSize: 48, // CLAUDE.MD仕様: 48-72pt
                    fontFamily: 'Noto Sans JP',
                    fontWeight: 'bold',
                    color: '#ffffff',
                    textAlign: 'center',
                    x: 50,
                    y: 50,
                    width: 500,
                    height: 80,
                    backgroundColor: '#3b82f6'
                }
            },
            // CLAUDE.MD仕様に合わせて author → affiliation に変更
            affiliation: {
                type: 'affiliation',
                properties: {
                    text: '著者名・所属機関',
                    fontSize: 24, // CLAUDE.MD仕様: 18-24pt
                    fontFamily: 'Noto Sans JP',
                    fontWeight: 'bold',
                    color: '#ffffff',
                    textAlign: 'center',
                    x: 50,
                    y: 150,
                    width: 500,
                    height: 60,
                    backgroundColor: '#3b82f6'
                }
            },
            abstract: {
                type: 'section',
                properties: {
                    heading: '概要',
                    content: '研究の概要をここに記載してください。',
                    headingColor: '#ffffff',
                    headingBackgroundColor: '#3b82f6',
                    contentColor: '#1e293b',
                    x: 50,
                    y: 230,
                    width: 500,
                    height: 200
                }
            },
            background: {
                type: 'section',
                properties: {
                    heading: '背景',
                    content: '研究の背景をここに記載してください。',
                    headingColor: '#ffffff',
                    headingBackgroundColor: '#3b82f6',
                    contentColor: '#1e293b',
                    x: 50,
                    y: 450,
                    width: 500,
                    height: 200
                }
            },
            method: {
                type: 'section',
                properties: {
                    heading: '研究の方法',
                    content: '研究手法をここに記載してください。',
                    headingColor: '#ffffff',
                    headingBackgroundColor: '#3b82f6',
                    contentColor: '#1e293b',
                    x: 50,
                    y: 670,
                    width: 500,
                    height: 200
                }
            },
            results: {
                type: 'section',
                properties: {
                    heading: '結果',
                    content: '研究結果をここに記載してください。',
                    headingColor: '#ffffff',
                    headingBackgroundColor: '#3b82f6',
                    contentColor: '#1e293b',
                    x: 580,
                    y: 230,
                    width: 500,
                    height: 200
                }
            },
            discussion: {
                type: 'section',
                properties: {
                    heading: '考察',
                    content: '結果の考察をここに記載してください。',
                    headingColor: '#ffffff',
                    headingBackgroundColor: '#3b82f6',
                    contentColor: '#1e293b',
                    x: 580,
                    y: 450,
                    width: 500,
                    height: 200
                }
            },
            conclusion: {
                type: 'section',
                properties: {
                    heading: 'まとめ',
                    content: '研究のまとめをここに記載してください。',
                    headingColor: '#ffffff',
                    headingBackgroundColor: '#3b82f6',
                    contentColor: '#1e293b',
                    x: 580,
                    y: 670,
                    width: 500,
                    height: 200
                }
            },
            references: {
                type: 'section',
                properties: {
                    heading: '引用参考文献',
                    content: '参考文献をここに記載してください。',
                    headingColor: '#ffffff',
                    headingBackgroundColor: '#3b82f6',
                    contentColor: '#1e293b',
                    x: 50,
                    y: 890,
                    width: 500,
                    height: 150
                }
            },
            acknowledgments: {
                type: 'section',
                properties: {
                    heading: '謝辞',
                    content: '謝辞をここに記載してください。',
                    headingColor: '#ffffff',
                    headingBackgroundColor: '#3b82f6',
                    contentColor: '#1e293b',
                    x: 580,
                    y: 890,
                    width: 500,
                    height: 150
                }
            }
        };
        
        return configs[elementType] || configs.abstract;
    }
    
    triggerImageUpload() {
        document.getElementById('imageUpload').click();
    }
    
    triggerProjectImport() {
        document.getElementById('projectImport').click();
    }
    
    saveProject() {
        try {
            const projectData = {
                version: '1.0.0',
                metadata: {
                    created: new Date().toISOString(),
                    tool: 'easyPoster',
                    title: 'ポスタープロジェクト'
                },
                canvas: {
                    width: this.canvas.offsetWidth,
                    height: this.canvas.offsetHeight,
                    background: this.canvas.style.background || '#ffffff'
                },
                layers: this.layers.map(layer => ({
                    ...layer,
                    // Remove DOM references and functions
                    element: undefined
                })),
                settings: {
                    zoom: this.zoom,
                    layerCounter: this.layerCounter
                }
            };
            
            const dataStr = JSON.stringify(projectData, null, 2);
            const dataBlob = new Blob([dataStr], { type: 'application/json' });
            
            const link = document.createElement('a');
            link.href = URL.createObjectURL(dataBlob);
            link.download = `poster-project-${new Date().toISOString().slice(0, 10)}.eposter`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(link.href);
            
            // Show success message
            this.showNotification('プロジェクトを保存しました', 'success');
        } catch (error) {
            console.error('Failed to save project:', error);
            this.showNotification('プロジェクトの保存に失敗しました', 'error');
        }
    }
    
    handleImageUpload(e) {
        const file = e.target.files[0];
        if (!file || !file.type.startsWith('image/')) return;
        
        const reader = new FileReader();
        reader.onload = (event) => {
            const layer = this.createLayer('image', {
                src: event.target.result,
                x: 50,
                y: 50,
                width: 200,
                height: 200
            });
            
            this.renderLayer(layer);
            this.selectLayer(layer);
            this.saveState();
        };
        reader.readAsDataURL(file);
    }
    
    handleProjectImport(e) {
        const file = e.target.files[0];
        if (!file) return;
        
        if (!file.name.endsWith('.eposter')) {
            this.showNotification('無効なファイル形式です。.eposterファイルを選択してください', 'error');
            return;
        }
        
        const reader = new FileReader();
        reader.onload = (event) => {
            try {
                const projectData = JSON.parse(event.target.result);
                this.loadProject(projectData);
            } catch (error) {
                console.error('Failed to parse project file:', error);
                this.showNotification('プロジェクトファイルの読み込みに失敗しました', 'error');
            }
        };
        reader.readAsText(file);
        
        // Clear the input
        e.target.value = '';
    }
    
    loadProject(projectData) {
        try {
            // Validate project data
            if (!projectData.version || !projectData.layers) {
                throw new Error('Invalid project file format');
            }
            
            // Clear current project
            this.clearCanvas();
            
            // Restore canvas settings
            if (projectData.canvas) {
                if (projectData.canvas.background) {
                    this.canvas.style.background = projectData.canvas.background;
                }
                if (projectData.canvas.width && projectData.canvas.height) {
                    this.canvas.style.width = projectData.canvas.width + 'px';
                    this.canvas.style.height = projectData.canvas.height + 'px';
                }
            }
            
            // Restore settings
            if (projectData.settings) {
                this.zoom = projectData.settings.zoom || 1;
                this.layerCounter = projectData.settings.layerCounter || 0;
                this.canvas.style.transform = `scale(${this.zoom})`;
            }
            
            // Restore layers
            this.layers = [];
            projectData.layers.forEach(layerData => {
                const layer = { ...layerData };
                this.layers.push(layer);
                this.renderLayer(layer);
            });
            
            this.updateLayersList();
            this.updatePropertiesPanel();
            this.saveState();
            
            this.showNotification('プロジェクトを読み込みました', 'success');
        } catch (error) {
            console.error('Failed to load project:', error);
            this.showNotification('プロジェクトの読み込みに失敗しました', 'error');
        }
    }
    
    createLayer(type, properties) {
        const nameMap = {
            'text': 'テキスト',
            'image': '画像',
            'title': 'タイトル',
            'affiliation': '著者・所属',
            'section': 'セクション'
        };
        
        const layer = {
            id: `layer_${++this.layerCounter}`,
            type,
            name: properties.heading || properties.text || nameMap[type] || type,
            visible: true,
            ...properties
        };
        
        this.layers.push(layer);
        this.updateLayersList();
        return layer;
    }
    
    renderLayer(layer) {
        const element = document.createElement('div');
        element.className = `poster-element ${layer.type}`;
        element.dataset.layerId = layer.id;
        element.style.left = layer.x + 'px';
        element.style.top = layer.y + 'px';
        element.style.width = layer.width + 'px';
        element.style.height = layer.height + 'px';
        
        if (layer.type === 'text') {
            element.textContent = layer.text;
            element.style.fontSize = layer.fontSize + 'px';
            element.style.fontFamily = layer.fontFamily;
            element.style.fontWeight = layer.fontWeight;
            element.style.color = layer.color;
            element.style.textAlign = layer.textAlign;
            element.contentEditable = true;
            
            element.addEventListener('input', (e) => {
                layer.text = e.target.textContent;
                this.saveState();
            });
            
            element.addEventListener('blur', () => {
                this.updatePropertiesPanel();
            });
        } else if (layer.type === 'image') {
            const img = document.createElement('img');
            img.src = layer.src;
            img.style.width = '100%';
            img.style.height = '100%';
            img.style.objectFit = 'cover';
            element.appendChild(img);
        } else if (layer.type === 'title' || layer.type === 'affiliation') {
            element.classList.add('academic-element', `${layer.type}-element`);
            element.textContent = layer.text;
            element.style.fontSize = layer.fontSize + 'px';
            element.style.fontFamily = layer.fontFamily;
            element.style.fontWeight = layer.fontWeight;
            element.style.color = layer.color;
            element.style.textAlign = layer.textAlign;
            element.style.backgroundColor = layer.backgroundColor;
            element.contentEditable = true;
            
            element.addEventListener('input', (e) => {
                layer.text = e.target.textContent;
                this.saveState();
            });
        } else if (layer.type === 'section') {
            element.classList.add('academic-element', 'section-element');
            
            const heading = document.createElement('div');
            heading.className = 'section-heading';
            heading.textContent = layer.heading;
            heading.contentEditable = true;
            
            const content = document.createElement('div');
            content.className = 'section-content';
            content.textContent = layer.content;
            content.contentEditable = true;
            
            // Apply initial styles
            if (layer.headingColor) heading.style.color = layer.headingColor;
            if (layer.headingBackgroundColor) heading.style.backgroundColor = layer.headingBackgroundColor;
            if (layer.contentColor) content.style.color = layer.contentColor;
            
            heading.addEventListener('input', (e) => {
                layer.heading = e.target.textContent;
                layer.name = e.target.textContent || 'セクション';
                this.updateLayersList();
                this.saveState();
            });
            
            content.addEventListener('input', (e) => {
                layer.content = e.target.textContent;
                this.saveState();
            });
            
            element.appendChild(heading);
            element.appendChild(content);
        }
        
        this.canvas.appendChild(element);
    }
    
    updateLayersList() {
        this.layersList.innerHTML = '';
        
        this.layers.forEach(layer => {
            const layerItem = document.createElement('div');
            layerItem.className = 'layer-item';
            layerItem.dataset.layerId = layer.id;
            
            if (this.selectedLayer === layer) {
                layerItem.classList.add('active');
            }
            
            layerItem.innerHTML = `
                <div class="layer-info">
                    <div class="layer-type-icon ${layer.type}">
                        <i class="fas fa-${layer.type === 'text' ? 'font' : 'image'}"></i>
                    </div>
                    <span class="layer-name">${layer.name}</span>
                </div>
                <div class="layer-actions">
                    <button class="layer-btn visibility-btn" title="${layer.visible ? '非表示' : '表示'}">
                        <i class="fas fa-${layer.visible ? 'eye' : 'eye-slash'}"></i>
                    </button>
                    <button class="layer-btn delete-btn" title="削除">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            `;
            
            layerItem.addEventListener('click', (e) => {
                if (!e.target.closest('.layer-btn')) {
                    this.selectLayer(layer);
                }
            });
            
            layerItem.querySelector('.visibility-btn').addEventListener('click', (e) => {
                e.stopPropagation();
                this.toggleLayerVisibility(layer);
            });
            
            layerItem.querySelector('.delete-btn').addEventListener('click', (e) => {
                e.stopPropagation();
                this.deleteLayer(layer);
            });
            
            this.layersList.appendChild(layerItem);
        });
    }
    
    selectLayer(layer) {
        this.deselectAll();
        this.selectedLayer = layer;
        
        const element = this.canvas.querySelector(`[data-layer-id="${layer.id}"]`);
        if (element) {
            element.classList.add('selected');
            this.addResizeHandles(element);
        }
        
        this.updateLayersList();
        this.updatePropertiesPanel();
    }
    
    deselectAll() {
        if (this.selectedLayer) {
            const element = this.canvas.querySelector(`[data-layer-id="${this.selectedLayer.id}"]`);
            if (element) {
                element.classList.remove('selected');
                this.removeResizeHandles(element);
            }
        }
        
        this.selectedLayer = null;
        this.updateLayersList();
        this.updatePropertiesPanel();
    }
    
    addResizeHandles(element) {
        this.removeResizeHandles(element);
        
        const handles = ['nw', 'ne', 'sw', 'se'];
        handles.forEach(position => {
            const handle = document.createElement('div');
            handle.className = `resize-handle ${position}`;
            handle.dataset.position = position;
            element.appendChild(handle);
            
            handle.addEventListener('mousedown', (e) => {
                e.stopPropagation();
                this.startResize(e, position);
            });
        });
    }
    
    removeResizeHandles(element) {
        element.querySelectorAll('.resize-handle').forEach(handle => handle.remove());
    }
    
    updatePropertiesPanel() {
        if (!this.selectedLayer) {
            this.propertiesPanel.innerHTML = '<p class="no-selection">要素を選択してください</p>';
            return;
        }
        
        const layer = this.selectedLayer;
        let html = '';
        
        if (layer.type === 'text' || layer.type === 'title' || layer.type === 'affiliation') {
            html = `
                <div class="property-group">
                    <h4 data-group="${layer.type}">${layer.type === 'text' ? 'テキスト' : layer.type === 'title' ? 'タイトル' : '著者・所属'}</h4>
                    <div class="control-group">
                        <label>内容</label>
                        <input type="text" id="textContent" value="${layer.text}" />
                    </div>
                    <div class="property-row">
                        <select id="fontFamily">
                            <option value="Noto Sans JP" ${layer.fontFamily === 'Noto Sans JP' ? 'selected' : ''}>Noto Sans JP</option>
                            <option value="Inter" ${layer.fontFamily === 'Inter' ? 'selected' : ''}>Inter</option>
                            <option value="serif" ${layer.fontFamily === 'serif' ? 'selected' : ''}>Serif</option>
                            <option value="monospace" ${layer.fontFamily === 'monospace' ? 'selected' : ''}>Monospace</option>
                        </select>
                        <input type="number" id="fontSize" value="${layer.fontSize}" min="8" max="200" />
                    </div>
                    <div class="property-row">
                        <select id="fontWeight">
                            <option value="normal" ${layer.fontWeight === 'normal' ? 'selected' : ''}>標準</option>
                            <option value="bold" ${layer.fontWeight === 'bold' ? 'selected' : ''}>太字</option>
                        </select>
                        <input type="color" id="textColor" value="${layer.color}" />
                    </div>
                    <div class="control-group">
                        <label>配置</label>
                        <select id="textAlign">
                            <option value="left" ${layer.textAlign === 'left' ? 'selected' : ''}>左揃え</option>
                            <option value="center" ${layer.textAlign === 'center' ? 'selected' : ''}>中央揃え</option>
                            <option value="right" ${layer.textAlign === 'right' ? 'selected' : ''}>右揃え</option>
                        </select>
                    </div>
                    ${layer.backgroundColor ? `
                    <div class="control-group">
                        <label>背景色</label>
                        <input type="color" id="backgroundColor" value="${layer.backgroundColor}" />
                    </div>
                    ` : ''}
                </div>
            `;
        } else if (layer.type === 'section') {
            html = `
                <div class="property-group">
                    <h4 data-group="section">セクション</h4>
                    <div class="control-group">
                        <label>見出し</label>
                        <input type="text" id="sectionHeading" value="${layer.heading}" />
                    </div>
                    <div class="control-group">
                        <label>編集方法</label>
                        <p style="font-size: 12px; color: #6b7280; margin: 0; padding: 8px 12px; background: #f9fafb; border-radius: 6px;">
                            <i class="fas fa-info-circle"></i> 本文はキャンバス上で直接編集できます
                        </p>
                    </div>
                </div>
                <div class="property-group">
                    <h4 data-group="heading">見出しスタイル</h4>
                    <div class="property-row">
                        <label>文字色</label>
                        <input type="color" id="headingColor" value="${layer.headingColor || '#ffffff'}" />
                    </div>
                    <div class="property-row">
                        <label>背景色</label>
                        <input type="color" id="headingBackgroundColor" value="${layer.headingBackgroundColor || '#3b82f6'}" />
                    </div>
                </div>
                <div class="property-group">
                    <h4 data-group="content">本文スタイル</h4>
                    <div class="property-row">
                        <label>文字色</label>
                        <input type="color" id="contentColor" value="${layer.contentColor || '#1e293b'}" />
                    </div>
                    <div class="control-group">
                        <label>背景色</label>
                        <p style="font-size: 12px; color: #6b7280; margin: 0; padding: 8px 12px; background: #f8fafc; border-radius: 6px;">
                            <i class="fas fa-info-circle"></i> 本文背景は灰色に固定されています
                        </p>
                    </div>
                </div>
            `;
        }
        
        html += `
            <div class="property-group">
                <h4 data-group="position">位置とサイズ</h4>
                <div class="property-row">
                    <input type="number" id="posX" value="${Math.round(layer.x)}" placeholder="X" />
                    <input type="number" id="posY" value="${Math.round(layer.y)}" placeholder="Y" />
                </div>
                <div class="property-row">
                    <input type="number" id="width" value="${Math.round(layer.width)}" placeholder="幅" min="10" />
                    <input type="number" id="height" value="${Math.round(layer.height)}" placeholder="高さ" min="10" />
                </div>
            </div>
        `;
        
        this.propertiesPanel.innerHTML = html;
        this.bindPropertyEvents();
    }
    
    bindPropertyEvents() {
        if (!this.selectedLayer) return;
        
        const layer = this.selectedLayer;
        
        // Text properties
        const textContent = document.getElementById('textContent');
        if (textContent) {
            textContent.addEventListener('input', (e) => {
                layer.text = e.target.value;
                this.updateLayerElement(layer);
                this.saveState();
            });
        }
        
        const fontFamily = document.getElementById('fontFamily');
        if (fontFamily) {
            fontFamily.addEventListener('change', (e) => {
                layer.fontFamily = e.target.value;
                this.updateLayerElement(layer);
                this.saveState();
            });
        }
        
        const fontSize = document.getElementById('fontSize');
        if (fontSize) {
            fontSize.addEventListener('input', (e) => {
                layer.fontSize = parseInt(e.target.value);
                this.updateLayerElement(layer);
                this.saveState();
            });
        }
        
        const fontWeight = document.getElementById('fontWeight');
        if (fontWeight) {
            fontWeight.addEventListener('change', (e) => {
                layer.fontWeight = e.target.value;
                this.updateLayerElement(layer);
                this.saveState();
            });
        }
        
        const textColor = document.getElementById('textColor');
        if (textColor) {
            textColor.addEventListener('change', (e) => {
                layer.color = e.target.value;
                this.updateLayerElement(layer);
                this.saveState();
            });
        }
        
        const textAlign = document.getElementById('textAlign');
        if (textAlign) {
            textAlign.addEventListener('change', (e) => {
                layer.textAlign = e.target.value;
                this.updateLayerElement(layer);
                this.saveState();
            });
        }
        
        // Position and size
        const posX = document.getElementById('posX');
        if (posX) {
            posX.addEventListener('input', (e) => {
                layer.x = parseInt(e.target.value) || 0;
                this.updateLayerElement(layer);
                this.saveState();
            });
        }
        
        const posY = document.getElementById('posY');
        if (posY) {
            posY.addEventListener('input', (e) => {
                layer.y = parseInt(e.target.value) || 0;
                this.updateLayerElement(layer);
                this.saveState();
            });
        }
        
        const width = document.getElementById('width');
        if (width) {
            width.addEventListener('input', (e) => {
                layer.width = parseInt(e.target.value) || 10;
                this.updateLayerElement(layer);
                this.saveState();
            });
        }
        
        const height = document.getElementById('height');
        if (height) {
            height.addEventListener('input', (e) => {
                layer.height = parseInt(e.target.value) || 10;
                this.updateLayerElement(layer);
                this.saveState();
            });
        }
        
        // Background color
        const backgroundColor = document.getElementById('backgroundColor');
        if (backgroundColor) {
            backgroundColor.addEventListener('change', (e) => {
                layer.backgroundColor = e.target.value;
                this.updateLayerElement(layer);
                this.saveState();
            });
        }
        
        // Section properties
        const sectionHeading = document.getElementById('sectionHeading');
        if (sectionHeading) {
            sectionHeading.addEventListener('input', (e) => {
                layer.heading = e.target.value;
                layer.name = e.target.value || 'セクション';
                this.updateLayerElement(layer);
                this.updateLayersList();
                this.saveState();
            });
        }
        
        
        const headingColor = document.getElementById('headingColor');
        if (headingColor) {
            headingColor.addEventListener('change', (e) => {
                layer.headingColor = e.target.value;
                this.updateLayerElement(layer);
                this.saveState();
            });
        }
        
        const contentColor = document.getElementById('contentColor');
        if (contentColor) {
            contentColor.addEventListener('change', (e) => {
                layer.contentColor = e.target.value;
                this.updateLayerElement(layer);
                this.saveState();
            });
        }
        
        const headingBackgroundColor = document.getElementById('headingBackgroundColor');
        if (headingBackgroundColor) {
            headingBackgroundColor.addEventListener('change', (e) => {
                layer.headingBackgroundColor = e.target.value;
                this.updateLayerElement(layer);
                this.saveState();
            });
        }
        
    }
    
    updateLayerElement(layer) {
        const element = this.canvas.querySelector(`[data-layer-id="${layer.id}"]`);
        if (!element) return;
        
        element.style.left = layer.x + 'px';
        element.style.top = layer.y + 'px';
        element.style.width = layer.width + 'px';
        element.style.height = layer.height + 'px';
        
        if (layer.type === 'text') {
            element.textContent = layer.text;
            element.style.fontSize = layer.fontSize + 'px';
            element.style.fontFamily = layer.fontFamily;
            element.style.fontWeight = layer.fontWeight;
            element.style.color = layer.color;
            element.style.textAlign = layer.textAlign;
        } else if (layer.type === 'title' || layer.type === 'affiliation') {
            element.textContent = layer.text;
            element.style.fontSize = layer.fontSize + 'px';
            element.style.fontFamily = layer.fontFamily;
            element.style.fontWeight = layer.fontWeight;
            element.style.color = layer.color;
            element.style.textAlign = layer.textAlign;
            element.style.backgroundColor = layer.backgroundColor;
        } else if (layer.type === 'section') {
            const heading = element.querySelector('.section-heading');
            const content = element.querySelector('.section-content');
            if (heading) {
                heading.textContent = layer.heading;
                if (layer.headingColor) {
                    heading.style.color = layer.headingColor;
                }
                if (layer.headingBackgroundColor) {
                    heading.style.backgroundColor = layer.headingBackgroundColor;
                }
            }
            if (content) {
                content.textContent = layer.content;
                if (layer.contentColor) {
                    content.style.color = layer.contentColor;
                }
            }
        }
    }
    
    toggleLayerVisibility(layer) {
        layer.visible = !layer.visible;
        const element = this.canvas.querySelector(`[data-layer-id="${layer.id}"]`);
        if (element) {
            element.style.display = layer.visible ? 'block' : 'none';
        }
        this.updateLayersList();
        this.saveState();
    }
    
    deleteLayer(layer) {
        const index = this.layers.indexOf(layer);
        if (index > -1) {
            this.layers.splice(index, 1);
            const element = this.canvas.querySelector(`[data-layer-id="${layer.id}"]`);
            if (element) {
                element.remove();
            }
            
            if (this.selectedLayer === layer) {
                this.selectedLayer = null;
            }
            
            this.updateLayersList();
            this.updatePropertiesPanel();
            this.saveState();
        }
    }
    
    showNotification(message, type = 'info') {
        // Remove existing notifications
        const existingNotification = document.querySelector('.notification');
        if (existingNotification) {
            existingNotification.remove();
        }
        
        const iconMap = {
            'success': 'check-circle',
            'error': 'exclamation-circle',
            'warning': 'exclamation-triangle',
            'info': 'info-circle'
        };
        
        const notification = document.createElement('div');
        notification.className = `notification notification-${type}`;
        notification.innerHTML = `
            <div class="notification-content">
                <i class="fas fa-${iconMap[type] || 'info-circle'}"></i>
                <span>${message}</span>
            </div>
            <button class="notification-close">
                <i class="fas fa-times"></i>
            </button>
        `;
        
        document.body.appendChild(notification);
        
        // Add close event
        notification.querySelector('.notification-close').addEventListener('click', () => {
            notification.remove();
        });
        
        // Auto remove based on type
        const autoRemoveTime = type === 'warning' ? 2000 : 3000;
        setTimeout(() => {
            if (notification.parentNode) {
                notification.remove();
            }
        }, autoRemoveTime);
        
        // Animate in
        setTimeout(() => {
            notification.classList.add('show');
        }, 10);
    }
    
    handleCanvasClick(e) {
        if (e.target === this.canvas) {
            this.deselectAll();
            return;
        }
        
        const element = e.target.closest('.poster-element');
        if (element) {
            const layerId = element.dataset.layerId;
            const layer = this.layers.find(l => l.id === layerId);
            if (layer) {
                this.selectLayer(layer);
            }
        }
    }
    
    handleMouseDown(e) {
        const element = e.target.closest('.poster-element');
        if (!element) return;
        
        if (e.target.classList.contains('resize-handle')) {
            return;
        }
        
        this.isDragging = true;
        this.isShiftPressed = e.shiftKey; // Track Shift key for disabling snap
        
        const rect = element.getBoundingClientRect();
        const canvasRect = this.canvas.getBoundingClientRect();
        
        this.dragOffset = {
            x: e.clientX - rect.left,
            y: e.clientY - rect.top
        };
        
        e.preventDefault();
    }
    
    handleMouseMove(e) {
        if (this.isDragging && this.selectedLayer) {
            const canvasRect = this.canvas.getBoundingClientRect();
            const x = e.clientX - canvasRect.left - this.dragOffset.x;
            const y = e.clientY - canvasRect.top - this.dragOffset.y;
            
            // Check constraint violations before applying
            const violations = this.columnLayoutManager.validateConstraintViolation(this.selectedLayer, x, y);
            
            // Disable snapping if Shift key is pressed
            const disableSnap = e.shiftKey;
            
            // Apply layout constraints with/without magnetic snapping
            const constrainedPosition = this.columnLayoutManager.validateDrag(this.selectedLayer, x, y, disableSnap);
            
            this.selectedLayer.x = Math.max(0, Math.min(constrainedPosition.x, this.canvas.offsetWidth - constrainedPosition.width));
            this.selectedLayer.y = Math.max(0, Math.min(constrainedPosition.y, this.canvas.offsetHeight - this.selectedLayer.height));
            
            // Apply width constraints
            if (constrainedPosition.width) {
                this.selectedLayer.width = constrainedPosition.width;
            }
            
            // Show constraint violations
            if (!violations.valid) {
                violations.violations.forEach(violationType => {
                    this.columnLayoutManager.showConstraintViolation(this.selectedLayer, violationType);
                });
            }
            
            // Show snap feedback only if snapping occurred
            if (constrainedPosition.snapped && !disableSnap) {
                this.showSnapFeedback(this.selectedLayer, constrainedPosition.x, constrainedPosition.y);
            } else {
                this.hideSnapFeedback();
            }
            
            this.updateLayerElement(this.selectedLayer);
            this.updatePropertiesPanel();
        }
        
        if (this.isResizing && this.selectedLayer && this.resizeHandle) {
            this.handleResize(e);
        }
    }
    
    handleMouseUp(e) {
        if (this.isDragging || this.isResizing) {
            this.saveState();
        }
        
        this.isDragging = false;
        this.isResizing = false;
        this.resizeHandle = null;
        
        // Hide snap feedback when dragging ends
        this.hideSnapFeedback();
    }

    
    showSnapFeedback(layer, x, y) {
        this.hideSnapFeedback();
        
        const snapLines = this.columnLayoutManager.getSnapLines(layer, x, y);
        
        // Create vertical snap lines
        snapLines.vertical.forEach(line => {
            const lineElement = document.createElement('div');
            lineElement.className = 'snap-line vertical';
            lineElement.style.position = 'absolute';
            lineElement.style.left = line.x + 'px';
            lineElement.style.top = '0px';
            lineElement.style.width = '1px';
            lineElement.style.height = this.canvas.offsetHeight + 'px';
            lineElement.style.backgroundColor = '#3b82f6';
            lineElement.style.pointerEvents = 'none';
            lineElement.style.zIndex = '1000';
            this.canvas.appendChild(lineElement);
        });
        
        // Create horizontal snap lines
        snapLines.horizontal.forEach(line => {
            const lineElement = document.createElement('div');
            lineElement.className = 'snap-line horizontal';
            lineElement.style.position = 'absolute';
            lineElement.style.left = '0px';
            lineElement.style.top = line.y + 'px';
            lineElement.style.width = this.canvas.offsetWidth + 'px';
            lineElement.style.height = '1px';
            lineElement.style.backgroundColor = '#3b82f6';
            lineElement.style.pointerEvents = 'none';
            lineElement.style.zIndex = '1000';
            this.canvas.appendChild(lineElement);
        });
    }
    
    hideSnapFeedback() {
        const snapLines = this.canvas.querySelectorAll('.snap-line');
        snapLines.forEach(line => line.remove());
    }
    
    showGridGuides() {
        if (!this.columnLayoutManager.magneticGrid.showGuides) return;
        
        this.hideGridGuides();
        
        const gridSize = this.columnLayoutManager.magneticGrid.gridSize;
        const canvasWidth = this.canvas.offsetWidth;
        const canvasHeight = this.canvas.offsetHeight;
        
        // Create vertical grid lines
        for (let x = 0; x <= canvasWidth; x += gridSize) {
            const line = document.createElement('div');
            line.className = 'grid-guide vertical';
            line.style.position = 'absolute';
            line.style.left = x + 'px';
            line.style.top = '0px';
            line.style.width = '1px';
            line.style.height = canvasHeight + 'px';
            line.style.backgroundColor = '#e5e7eb';
            line.style.opacity = '0.5';
            line.style.pointerEvents = 'none';
            line.style.zIndex = '1';
            this.canvas.appendChild(line);
        }
        
        // Create horizontal grid lines
        for (let y = 0; y <= canvasHeight; y += gridSize) {
            const line = document.createElement('div');
            line.className = 'grid-guide horizontal';
            line.style.position = 'absolute';
            line.style.left = '0px';
            line.style.top = y + 'px';
            line.style.width = canvasWidth + 'px';
            line.style.height = '1px';
            line.style.backgroundColor = '#e5e7eb';
            line.style.opacity = '0.5';
            line.style.pointerEvents = 'none';
            line.style.zIndex = '1';
            this.canvas.appendChild(line);
        }
    }
    
    hideGridGuides() {
        const gridGuides = this.canvas.querySelectorAll('.grid-guide');
        gridGuides.forEach(guide => guide.remove());
    }
    
    toggleGridGuides() {
        this.columnLayoutManager.magneticGrid.showGuides = !this.columnLayoutManager.magneticGrid.showGuides;
        if (this.columnLayoutManager.magneticGrid.showGuides) {
            this.showGridGuides();
        } else {
            this.hideGridGuides();
        }
    }
    
    startResize(e, position) {
        this.isResizing = true;
        this.resizeHandle = position;
        e.preventDefault();
    }
    
    handleResize(e) {
        if (!this.selectedLayer || !this.resizeHandle) return;
        
        const canvasRect = this.canvas.getBoundingClientRect();
        const x = e.clientX - canvasRect.left;
        const y = e.clientY - canvasRect.top;
        
        const layer = this.selectedLayer;
        const position = this.resizeHandle;
        
        let newX = layer.x;
        let newY = layer.y;
        let newWidth = layer.width;
        let newHeight = layer.height;
        
        if (position.includes('n')) {
            newHeight = layer.height + (layer.y - y);
            newY = y;
        }
        if (position.includes('s')) {
            newHeight = y - layer.y;
        }
        if (position.includes('w')) {
            newWidth = layer.width + (layer.x - x);
            newX = x;
        }
        if (position.includes('e')) {
            newWidth = x - layer.x;
        }
        
        // Apply layout constraints for resizing
        const constrainedSize = this.columnLayoutManager.validateResize(layer, newWidth, newHeight);
        
        // Use constrained width and height
        newWidth = constrainedSize.width;
        newHeight = constrainedSize.height;
        
        // For fixed elements, update X position if needed
        if (this.columnLayoutManager.isFixedElement(layer)) {
            const config = this.layoutConfig;
            newX = config.margins.left; // Fixed elements start at left margin
        } else {
            // For section elements, maintain column position
            const columnPos = this.columnLayoutManager.getColumnPosition(layer.columnIndex || 0);
            newX = columnPos.x;
        }
        
        newX = Math.max(0, Math.min(newX, this.canvas.offsetWidth - newWidth));
        newY = Math.max(0, Math.min(newY, this.canvas.offsetHeight - newHeight));
        
        layer.x = newX;
        layer.y = newY;
        layer.width = newWidth;
        layer.height = newHeight;
        
        this.updateLayerElement(layer);
        this.updatePropertiesPanel();
    }
    
    applyTemplate(templateName) {
        this.clearCanvas();
        
        switch (templateName) {
            case 'academic':
                this.canvas.style.background = '#ffffff';
                // Add title
                this.addPosterElement('title');
                // Add affiliation with slight delay to ensure proper layering
                setTimeout(() => this.addPosterElement('affiliation'), 50);
                break;
                
            default:
                this.canvas.style.background = '#ffffff';
                break;
        }
        
        this.saveState();
    }
    
    clearCanvas() {
        this.layers = [];
        this.selectedLayer = null;
        this.canvas.innerHTML = '';
        this.updateLayersList();
        this.updatePropertiesPanel();
    }
    
    togglePreview() {
        this.deselectAll();
        // Add preview functionality here
    }
    
    showExportModal() {
        document.getElementById('exportModal').classList.add('active');
    }
    
    hideExportModal() {
        document.getElementById('exportModal').classList.remove('active');
    }
    
    async exportPoster() {
        const format = document.getElementById('exportFormat').value;
        const quality = document.getElementById('exportQuality').value;
        
        const loadingBtn = document.getElementById('confirmExport');
        loadingBtn.classList.add('loading');
        loadingBtn.disabled = true;
        
        try {
            if (format === 'pdf') {
                await this.exportToPDF();
            } else {
                await this.exportToImage(format, quality);
            }
        } catch (error) {
            console.error('Export failed:', error);
            alert('エクスポートに失敗しました。');
        } finally {
            loadingBtn.classList.remove('loading');
            loadingBtn.disabled = false;
            this.hideExportModal();
        }
    }
    
    async exportToImage(format, quality) {
        const dpiScale = {
            'low': 1,
            'medium': 2,
            'high': 4
        };
        
        const scale = dpiScale[quality];
        
        const canvas = await html2canvas(this.canvas, {
            scale: scale,
            backgroundColor: null,
            useCORS: true,
            allowTaint: true
        });
        
        canvas.toBlob((blob) => {
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `poster.${format}`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        }, `image/${format}`, format === 'jpg' ? 0.9 : 1);
    }
    
    async exportToPDF() {
        const { jsPDF } = window.jspdf;
        
        const canvas = await html2canvas(this.canvas, {
            scale: 2,
            backgroundColor: null,
            useCORS: true,
            allowTaint: true
        });
        
        const imgWidth = this.canvas.offsetWidth;
        const imgHeight = this.canvas.offsetHeight;
        const pdf = new jsPDF({
            orientation: imgWidth > imgHeight ? 'landscape' : 'portrait',
            unit: 'px',
            format: [imgWidth, imgHeight]
        });
        
        pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, imgWidth, imgHeight);
        pdf.save('poster.pdf');
    }
    
    zoomIn() {
        this.zoom = Math.min(this.zoom * 1.2, 3);
        this.canvas.style.transform = `scale(${this.zoom})`;
    }
    
    zoomOut() {
        this.zoom = Math.max(this.zoom / 1.2, 0.3);
        this.canvas.style.transform = `scale(${this.zoom})`;
    }
    
    fitToScreen() {
        const wrapper = document.querySelector('.canvas-wrapper');
        const wrapperRect = wrapper.getBoundingClientRect();
        const canvasRect = this.canvas.getBoundingClientRect();
        
        const scaleX = (wrapperRect.width - 80) / this.canvas.offsetWidth;
        const scaleY = (wrapperRect.height - 80) / this.canvas.offsetHeight;
        
        this.zoom = Math.min(scaleX, scaleY, 1);
        this.canvas.style.transform = `scale(${this.zoom})`;
    }
    
    saveState() {
        const state = {
            layers: JSON.parse(JSON.stringify(this.layers)),
            background: this.canvas.style.background,
            canvasStyle: {
                width: this.canvas.style.width,
                height: this.canvas.style.height
            }
        };
        
        this.history = this.history.slice(0, this.historyIndex + 1);
        this.history.push(state);
        this.historyIndex++;
        
        if (this.history.length > 50) {
            this.history.shift();
            this.historyIndex--;
        }
    }
    
    undo() {
        if (this.historyIndex > 0) {
            this.historyIndex--;
            this.restoreState(this.history[this.historyIndex]);
        }
    }
    
    redo() {
        if (this.historyIndex < this.history.length - 1) {
            this.historyIndex++;
            this.restoreState(this.history[this.historyIndex]);
        }
    }
    
    restoreState(state) {
        this.clearCanvas();
        this.layers = JSON.parse(JSON.stringify(state.layers));
        this.canvas.style.background = state.background;
        this.canvas.style.width = state.canvasStyle.width;
        this.canvas.style.height = state.canvasStyle.height;
        
        this.layers.forEach(layer => {
            this.renderLayer(layer);
        });
        
        this.updateLayersList();
        this.updatePropertiesPanel();
    }
    
    handleKeyboard(e) {
        if (e.ctrlKey || e.metaKey) {
            switch (e.key) {
                case 'z':
                    e.preventDefault();
                    if (e.shiftKey) {
                        this.redo();
                    } else {
                        this.undo();
                    }
                    break;
                case 'y':
                    e.preventDefault();
                    this.redo();
                    break;
            }
        }
        
        if (e.key === 'Delete' && this.selectedLayer) {
            e.preventDefault();
            this.deleteLayer(this.selectedLayer);
        }
    }
}

// Column Layout Manager Class
class ColumnLayoutManager {
    constructor(posterEditor) {
        this.posterEditor = posterEditor;
        // CLAUDE.MD仕様に従って修正: title, affiliation が固定要素
        this.fixedElementTypes = ['title', 'affiliation'];
        this.initializeMagneticGrid();
    }
    
    initializeMagneticGrid() {
        this.magneticGrid = {
            enabled: true,
            snapDistance: 10, // pixels
            gridSize: 20, // pixels - size of grid squares
            showGuides: true
        };
    }

    snapToGrid(x, y) {
        if (!this.magneticGrid.enabled) {
            return { x, y };
        }
        
        const gridSize = this.magneticGrid.gridSize;
        const snapDistance = this.magneticGrid.snapDistance;
        
        // Calculate nearest grid points
        const nearestGridX = Math.round(x / gridSize) * gridSize;
        const nearestGridY = Math.round(y / gridSize) * gridSize;
        
        // Check if within snap distance
        const distanceX = Math.abs(x - nearestGridX);
        const distanceY = Math.abs(y - nearestGridY);
        
        return {
            x: distanceX <= snapDistance ? nearestGridX : x,
            y: distanceY <= snapDistance ? nearestGridY : y,
            snapped: distanceX <= snapDistance || distanceY <= snapDistance
        };
    }
    
    snapToElements(layer, x, y) {
        if (!this.magneticGrid.enabled) {
            return { x, y };
        }
        
        const snapDistance = this.magneticGrid.snapDistance;
        const otherLayers = this.posterEditor.layers.filter(l => l.id !== layer.id);
        let snappedX = x;
        let snappedY = y;
        let snapped = false;
        
        for (const otherLayer of otherLayers) {
            // Check for horizontal alignment (left edges)
            if (Math.abs(x - otherLayer.x) <= snapDistance) {
                snappedX = otherLayer.x;
                snapped = true;
            }
            // Check for horizontal alignment (right edges)
            else if (Math.abs((x + layer.width) - (otherLayer.x + otherLayer.width)) <= snapDistance) {
                snappedX = otherLayer.x + otherLayer.width - layer.width;
                snapped = true;
            }
            // Check for horizontal center alignment
            else if (Math.abs((x + layer.width/2) - (otherLayer.x + otherLayer.width/2)) <= snapDistance) {
                snappedX = otherLayer.x + otherLayer.width/2 - layer.width/2;
                snapped = true;
            }
            
            // Check for vertical alignment (top edges)
            if (Math.abs(y - otherLayer.y) <= snapDistance) {
                snappedY = otherLayer.y;
                snapped = true;
            }
            // Check for vertical alignment (bottom edges)
            else if (Math.abs((y + layer.height) - (otherLayer.y + otherLayer.height)) <= snapDistance) {
                snappedY = otherLayer.y + otherLayer.height - layer.height;
                snapped = true;
            }
            // Check for vertical center alignment
            else if (Math.abs((y + layer.height/2) - (otherLayer.y + otherLayer.height/2)) <= snapDistance) {
                snappedY = otherLayer.y + otherLayer.height/2 - layer.height/2;
                snapped = true;
            }
        }
        
        return { x: snappedX, y: snappedY, snapped };
    }
    
    getSnapLines(layer, x, y) {
        const snapDistance = this.magneticGrid.snapDistance;
        const otherLayers = this.posterEditor.layers.filter(l => l.id !== layer.id);
        const snapLines = {
            vertical: [],
            horizontal: []
        };
        
        for (const otherLayer of otherLayers) {
            // Vertical snap lines
            if (Math.abs(x - otherLayer.x) <= snapDistance) {
                snapLines.vertical.push({ x: otherLayer.x, type: 'left' });
            }
            if (Math.abs((x + layer.width) - (otherLayer.x + otherLayer.width)) <= snapDistance) {
                snapLines.vertical.push({ x: otherLayer.x + otherLayer.width, type: 'right' });
            }
            if (Math.abs((x + layer.width/2) - (otherLayer.x + otherLayer.width/2)) <= snapDistance) {
                snapLines.vertical.push({ x: otherLayer.x + otherLayer.width/2, type: 'center' });
            }
            
            // Horizontal snap lines
            if (Math.abs(y - otherLayer.y) <= snapDistance) {
                snapLines.horizontal.push({ y: otherLayer.y, type: 'top' });
            }
            if (Math.abs((y + layer.height) - (otherLayer.y + otherLayer.height)) <= snapDistance) {
                snapLines.horizontal.push({ y: otherLayer.y + otherLayer.height, type: 'bottom' });
            }
            if (Math.abs((y + layer.height/2) - (otherLayer.y + otherLayer.height/2)) <= snapDistance) {
                snapLines.horizontal.push({ y: otherLayer.y + otherLayer.height/2, type: 'center' });
            }
        }
        
        return snapLines;
    }

    
    showConstraintViolation(layer, violationType) {
        const messages = {
            horizontalMove: {
                message: "この要素は横移動できません",
                guide: "縦方向のみ移動可能です"
            },
            columnWidth: {
                message: "幅はカラム内で統一されています", 
                guide: "高さの調整は可能です"
            }
        };
        
        const violation = messages[violationType];
        if (violation && this.posterEditor.showNotification) {
            this.posterEditor.showNotification(violation.message + " - " + violation.guide, 'warning');
        }
    }
    
    validateConstraintViolation(layer, newX, newY) {
        if (this.isFixedElement(layer)) {
            return { valid: true };
        }
        
        const columnPos = this.getColumnPosition(layer.columnIndex || 0);
        let violations = [];
        
        // Check for horizontal movement violation
        if (Math.abs(newX - columnPos.x) > 5) {
            violations.push('horizontalMove');
        }
        
        return {
            valid: violations.length === 0,
            violations: violations
        };
    }
    
    getCanvasDimensions() {
        const canvas = this.posterEditor.canvas;
        return {
            width: parseInt(canvas.style.width) || 595,
            height: parseInt(canvas.style.height) || 842
        };
    }
    
    calculateColumnWidth() {
        const config = this.posterEditor.layoutConfig;
        const canvasDims = this.getCanvasDimensions();
        const contentWidth = canvasDims.width - (config.margins.left + config.margins.right);
        const totalGaps = (config.columns - 1) * config.columnGap;
        return (contentWidth - totalGaps) / config.columns;
    }
    
    getColumnPosition(columnIndex) {
        const config = this.posterEditor.layoutConfig;
        const columnWidth = this.calculateColumnWidth();
        const x = config.margins.left + (columnIndex * (columnWidth + config.columnGap));
        return {
            x: x,
            width: columnWidth
        };
    }
    
    getContentStartY() {
        const config = this.posterEditor.layoutConfig;
        const titleElements = this.posterEditor.layers.filter(layer => 
            this.fixedElementTypes.includes(layer.type)); // elementType → type に修正
        
        let maxY = config.margins.top;
        titleElements.forEach(element => {
            const elementBottom = element.y + element.height + 20; // 20px gap after title elements
            maxY = Math.max(maxY, elementBottom);
        });
        
        return maxY;
    }
    
    isFixedElement(layer) {
        // layer.type プロパティを使用して判定（CLAUDE.MD仕様に合わせる）
        return this.fixedElementTypes.includes(layer.type);
    }
    
    redistributeElements() {
        const config = this.posterEditor.layoutConfig;
        
        // Position fixed elements (title, author) first
        this.positionFixedElements();
        
        // Position column elements
        this.positionColumnElements();
        
        // Re-render all layers
        this.posterEditor.layers.forEach(layer => {
            if (layer.element) {
                this.updateElementPosition(layer);
            }
        });
    }
    
    positionFixedElements() {
        const config = this.posterEditor.layoutConfig;
        const canvasDims = this.getCanvasDimensions();
        const contentWidth = canvasDims.width - (config.margins.left + config.margins.right);
        
        let currentY = config.margins.top;
        
        this.posterEditor.layers
            .filter(layer => this.isFixedElement(layer))
            .sort((a, b) => {
                // CLAUDE.MD仕様に従い、title → affiliation の順序
                const order = { 'title': 0, 'affiliation': 1 };
                return order[a.type] - order[b.type];
            })
            .forEach(layer => {
                layer.x = config.margins.left;
                layer.y = currentY;
                layer.width = contentWidth;
                currentY += layer.height + 20; // 20px gap between fixed elements
            });
    }
    
    positionColumnElements() {
        const config = this.posterEditor.layoutConfig;
        const columnElements = this.posterEditor.layers.filter(layer => !this.isFixedElement(layer));
        const contentStartY = this.getContentStartY();
        
        // Group elements by their target column
        const columnGroups = Array.from({ length: config.columns }, () => []);
        
        columnElements.forEach((element, index) => {
            // Assign element to column (round-robin for now)
            const columnIndex = element.columnIndex !== undefined ? element.columnIndex : index % config.columns;
            element.columnIndex = columnIndex;
            columnGroups[columnIndex].push(element);
        });
        
        // Position elements within each column
        columnGroups.forEach((elements, columnIndex) => {
            const columnPos = this.getColumnPosition(columnIndex);
            let currentY = contentStartY;
            
            elements.forEach(element => {
                element.x = columnPos.x;
                element.y = currentY;
                element.width = columnPos.width;
                element.columnIndex = columnIndex;
                
                // Apply constraints
                this.applyElementConstraints(element);
                
                currentY += element.height + 20; // 20px gap between elements
            });
        });
    }
    
    applyElementConstraints(element) {
        // Ensure elements don't move horizontally within their column
        const columnPos = this.getColumnPosition(element.columnIndex || 0);
        element.x = columnPos.x;
        element.width = columnPos.width;
        
        // Ensure minimum height
        element.height = Math.max(element.height, 60);
    }
    
    updateElementPosition(layer) {
        if (layer.element) {
            layer.element.style.left = layer.x + 'px';
            layer.element.style.top = layer.y + 'px';
            layer.element.style.width = layer.width + 'px';
            layer.element.style.height = layer.height + 'px';
        }
    }
    
    validateDrag(layer, newX, newY, disableSnap = false) {
        let snappedPos = { x: newX, y: newY, snapped: false };
        
        // Apply magnetic snapping only if not disabled
        if (!disableSnap && this.magneticGrid.enabled) {
            snappedPos = this.snapToGrid(newX, newY);
            const elementSnap = this.snapToElements(layer, snappedPos.x, snappedPos.y);
            
            // Use element snapping if it occurred, otherwise use grid snapping
            if (elementSnap.snapped) {
                snappedPos = elementSnap;
            }
        }
        
        // Fixed elements (title, affiliation) can move freely (with/without snapping)
        if (this.isFixedElement(layer)) {
            // 固定要素は100%幅を保持
            const config = this.posterEditor.layoutConfig;
            const canvasDims = this.getCanvasDimensions();
            const contentWidth = canvasDims.width - (config.margins.left + config.margins.right);
            
            return { 
                x: snappedPos.x, 
                y: snappedPos.y, 
                width: contentWidth,
                valid: true,
                snapped: snappedPos.snapped
            };
        }
        
        // Section elements: 横移動禁止、カラム幅統一
        const columnPos = this.getColumnPosition(layer.columnIndex || 0);
        return {
            x: columnPos.x, // Force to column position - 横移動禁止
            y: snappedPos.y, // Allow vertical movement with/without snapping
            width: columnPos.width, // カラム幅統一
            valid: true,
            snapped: snappedPos.snapped
        };
    }
    
    validateResize(layer, newWidth, newHeight) {
        // Fixed elements (title, affiliation) can resize freely
        if (this.isFixedElement(layer)) {
            // 固定要素は100%幅を保持
            const config = this.posterEditor.layoutConfig;
            const canvasDims = this.getCanvasDimensions();
            const contentWidth = canvasDims.width - (config.margins.left + config.margins.right);
            
            return { 
                width: contentWidth, 
                height: Math.max(newHeight, 60),
                valid: true 
            };
        }
        
        // Section elements have fixed width (column width)
        const columnPos = this.getColumnPosition(layer.columnIndex || 0);
        return {
            width: columnPos.width, // Force to column width - カラム幅統一
            height: Math.max(newHeight, 80), // Allow height changes with minimum
            valid: true
        };
    }
}

// Initialize the poster editor when the page loads
document.addEventListener('DOMContentLoaded', () => {
    new PosterEditor();
});