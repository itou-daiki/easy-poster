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
        
        this.isDragging = false;
        this.isResizing = false;
        this.dragOffset = { x: 0, y: 0 };
        this.resizeHandle = null;
        
        this.init();
    }
    
    init() {
        this.setupEventListeners();
        this.setupCanvasSize();
        this.saveState();
    }
    
    setupEventListeners() {
        // Header buttons
        document.getElementById('previewBtn').addEventListener('click', () => this.togglePreview());
        document.getElementById('exportBtn').addEventListener('click', () => this.showExportModal());
        
        // Sidebar controls
        document.getElementById('addTextBtn').addEventListener('click', () => this.addTextLayer());
        document.getElementById('addImageBtn').addEventListener('click', () => this.triggerImageUpload());
        
        // Background controls
        document.getElementById('bgColor').addEventListener('change', (e) => this.updateBackground());
        document.getElementById('gradientType').addEventListener('change', (e) => this.toggleGradientControls());
        document.getElementById('gradientColor1').addEventListener('change', (e) => this.updateBackground());
        document.getElementById('gradientColor2').addEventListener('change', (e) => this.updateBackground());
        
        // Size controls
        document.getElementById('posterSize').addEventListener('change', (e) => this.updateCanvasSize());
        document.getElementById('customWidth').addEventListener('input', (e) => this.updateCanvasSize());
        document.getElementById('customHeight').addEventListener('input', (e) => this.updateCanvasSize());
        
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
        
        // Canvas events
        this.canvas.addEventListener('click', (e) => this.handleCanvasClick(e));
        this.canvas.addEventListener('mousedown', (e) => this.handleMouseDown(e));
        document.addEventListener('mousemove', (e) => this.handleMouseMove(e));
        document.addEventListener('mouseup', (e) => this.handleMouseUp(e));
        
        // Image upload
        document.getElementById('imageUpload').addEventListener('change', (e) => this.handleImageUpload(e));
        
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
    
    toggleGradientControls() {
        const gradientType = document.getElementById('gradientType').value;
        const gradientControls = document.getElementById('gradientControls');
        gradientControls.style.display = gradientType === 'none' ? 'none' : 'block';
        this.updateBackground();
    }
    
    updateBackground() {
        const bgColor = document.getElementById('bgColor').value;
        const gradientType = document.getElementById('gradientType').value;
        
        if (gradientType === 'none') {
            this.canvas.style.background = bgColor;
        } else {
            const color1 = document.getElementById('gradientColor1').value;
            const color2 = document.getElementById('gradientColor2').value;
            
            if (gradientType === 'linear') {
                this.canvas.style.background = `linear-gradient(135deg, ${color1}, ${color2})`;
            } else if (gradientType === 'radial') {
                this.canvas.style.background = `radial-gradient(circle, ${color1}, ${color2})`;
            }
        }
        this.saveState();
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
    
    triggerImageUpload() {
        document.getElementById('imageUpload').click();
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
    
    createLayer(type, properties) {
        const layer = {
            id: `layer_${++this.layerCounter}`,
            type,
            name: type === 'text' ? 'テキスト' : '画像',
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
        
        if (layer.type === 'text') {
            html = `
                <div class="property-group">
                    <h4>テキスト</h4>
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
                </div>
            `;
        }
        
        html += `
            <div class="property-group">
                <h4>位置とサイズ</h4>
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
            
            this.selectedLayer.x = Math.max(0, Math.min(x, this.canvas.offsetWidth - this.selectedLayer.width));
            this.selectedLayer.y = Math.max(0, Math.min(y, this.canvas.offsetHeight - this.selectedLayer.height));
            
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
        
        newWidth = Math.max(20, newWidth);
        newHeight = Math.max(20, newHeight);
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
            case 'event':
                this.canvas.style.background = 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)';
                this.addTextLayer();
                this.selectedLayer.text = 'イベント開催';
                this.selectedLayer.fontSize = 48;
                this.selectedLayer.color = '#ffffff';
                this.selectedLayer.fontWeight = 'bold';
                this.selectedLayer.x = 50;
                this.selectedLayer.y = 100;
                this.selectedLayer.width = 500;
                this.updateLayerElement(this.selectedLayer);
                break;
                
            case 'sale':
                this.canvas.style.background = 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)';
                this.addTextLayer();
                this.selectedLayer.text = 'SALE';
                this.selectedLayer.fontSize = 64;
                this.selectedLayer.color = '#ffffff';
                this.selectedLayer.fontWeight = 'bold';
                this.selectedLayer.x = 200;
                this.selectedLayer.y = 150;
                this.selectedLayer.width = 200;
                this.updateLayerElement(this.selectedLayer);
                break;
                
            case 'announcement':
                this.canvas.style.background = 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)';
                this.addTextLayer();
                this.selectedLayer.text = 'お知らせ';
                this.selectedLayer.fontSize = 36;
                this.selectedLayer.color = '#ffffff';
                this.selectedLayer.fontWeight = 'bold';
                this.selectedLayer.x = 100;
                this.selectedLayer.y = 120;
                this.selectedLayer.width = 400;
                this.updateLayerElement(this.selectedLayer);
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

// Initialize the poster editor when the page loads
document.addEventListener('DOMContentLoaded', () => {
    new PosterEditor();
});