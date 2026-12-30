'use strict';

const $ = id => document.getElementById(id);
const all = selector => [...document.querySelectorAll(selector)];
const paper = $('posterCanvas');
const exportDialog = /** @type {HTMLDialogElement} */ ($('exportModal'));
const exportButton = /** @type {HTMLButtonElement} */ ($('confirmExport'));
const viewport = document.querySelector('.canvas-wrapper');
const mobile = matchMedia('(max-width: 820px)');
const draftKey = 'easyPoster.work.v2';
const studioMode = document.documentElement.hasAttribute('data-studio');
const projectHistory = [];
const labels = { title: '題名', affiliation: '発表者・所属', text: '文字', section: '項目', image: '画像', table: '表', shape:'図形', chart:'グラフ' };
const shapeNames = {rect:'四角形', ellipse:'楕円', triangle:'三角形', line:'直線', arrow:'矢印'};
let model = newPoster();
let selected = null;
let zoom = 1;
let fit = 'width';
let previewOrigin = null;
let pointer;
let preview = false;
let currentView = 'paper';
let historyIndex = -1;
let savedState;
let draftTimer;
let noticeTimer;
let lastEdit;
let replaceImage;
let openGeneration = 0;

function notify(message) {
    $('notification').textContent = message;
    $('notification').hidden = false;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { $('notification').hidden = true; }, 3800);
}

function download(blob, extension, title = model.metadata.title) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = (title.trim() || 'poster').replace(/[\\/:*?"<>|]/g, '_') + '.' + extension;
    anchor.click();
    if (studioMode && $('exportModal').open)
        document.dispatchEvent(new Event('poster:export'));
    setTimeout(() => URL.revokeObjectURL(url), 12000);
}

// Only the current tab holds a recovery copy. Do not replace a pending recovery.
function persistDraft() {
    clearTimeout(draftTimer);
    if (!$('draft').hidden || historyIndex < 0) return;
    try {
        sessionStorage.setItem(draftKey, JSON.stringify(model));
        $('saveStatus').textContent = 'このタブに一時保存';
        $('saveStatus').classList.remove('error');
    } catch {
        $('saveStatus').textContent = '一時保存できません。作品を保存してください';
        $('saveStatus').classList.add('error');
    }
}

function scheduleDraft() {
    if (studioMode) {
        document.dispatchEvent(new Event('poster:change'));
        return;
    }
    clearTimeout(draftTimer);
    $('saveStatus').textContent = '一時保存中…';
    draftTimer = setTimeout(persistDraft, 350);
}

// Layers are flat records. Large image strings stay shared between history entries.
function snapshot(value) {
    return {
        ...value, canvas: { ...value.canvas }, metadata: { ...value.metadata },
        settings: { ...value.settings, layout: { ...value.settings.layout }, grid: { ...value.settings.grid } },
        layers: value.layers.map(layer => ({ ...layer }))
    };
}

function commit(key, undoSheet = model.pageIndex) {
    paper.parentElement.querySelector('.entry-guides')?.remove();
    const now = Date.now();
    if(model.deck) refreshSlideTitle();
    const combine = key && key === lastEdit?.key && now - lastEdit.time < 900
        && historyIndex === projectHistory.length - 1 && projectHistory[historyIndex] !== savedState;
    lastEdit = { key, time: now };
    projectHistory.splice(historyIndex + (combine ? 0 : 1));
    projectHistory.push({ state: snapshot(model), undoSheet });
    if (projectHistory.length > 60) projectHistory.shift();
    historyIndex = projectHistory.length - 1;
    updateHistory();
    scheduleDraft();
    checkOverflow();
}

function updateHistory() {
    $('undoBtn').disabled = historyIndex < 1;
    $('redoBtn').disabled = historyIndex + 1 >= projectHistory.length;
}

function replaceProject(next, addHistory = true) {
    openGeneration++;
    $('layerSearch').value='';
    const previousSheet = model.pageIndex;
    model = next;
    selected = null;
    pointer = null;
    lastEdit = null;
    $('projectTitle').value = model.metadata.title;
    draw();
    showPanel('paper');
    panMode(false);
    viewport.scrollTo(0,0);
    fitPaper(preview || model.deck || !model.layers.length ? 'page' : 'width');
    if (addHistory) {
        otherView=null;
        if (studioMode) document.dispatchEvent(new Event('poster:replace'));
        commit(null, previousSheet);
    }
}

function moveHistory(direction) {
    const index = historyIndex + direction;
    if (!projectHistory[index]) return;
    const next = snapshot(projectHistory[index].state);
    const sheet = direction < 0 ? projectHistory[historyIndex].undoSheet : next.pageIndex;
    otherView=null;
    const id = sheet === model.pageIndex ? selected?.id : null;
    const view = currentView;
    const previousView = next.canvas.width === model.canvas.width && next.canvas.height === model.canvas.height
        && model.pageIndex===sheet ? viewPosition() : null;
    historyIndex = index;
    replaceProject(onSheet(next, sheet), false);
    if (id) select(model.layers.find(layer => layer.id === id));
    if(view==="bulk") showPanel(view);
    if (previousView) restoreView(previousView);
    updateHistory();
    scheduleDraft();
}

function saveProject() {
    try {
        download(new Blob([JSON.stringify(model)], { type: 'application/json' }), model.deck?'epresent':'eposter');
        savedState = projectHistory[historyIndex];
        notify('作品ファイルのダウンロードを開始しました。保存先を確認してください。');
    } catch {
        notify('作品を保存できません。空き容量とダウンロード設定を確認してください。');
    }
}

// Validate every page before replacing a local project or creating a Studio copy.
async function readProject(data, repairs) {
    const next = parsePoster(data, false, repairs);
    for (const layer of sheets(next).flatMap(page => page.layers)) {
        if (layer.type === 'image' && layer.src) {
            const img = new Image();
            img.src = layer.src;
            await img.decode();
        }
    }
    return next;
}

async function openProject(data, recovery = false) {
    const generation = openGeneration;
    const before = projectHistory[historyIndex];
    try {
        const repairs = {overlap:false};
        const next = await readProject(data, repairs);
        if (generation !== openGeneration || before !== projectHistory[historyIndex]) {
            notify('編集中のため読み込みを中止しました。もう一度開いてください。');
            return;
        }
        if (!recovery && (studioMode || before !== savedState) && !confirm(studioMode
            ? 'このファイルでStudioの作品を置き換えますか？ 共有先の表示も変わります。'
            : '編集内容を置き換えますか？「戻す」で復元できます。')) return;
        $('draft').hidden = true;
        replaceProject(next);
        if (!recovery && !repairs.overlap) savedState = projectHistory[historyIndex];
        notify(repairs.overlap ? '重なった部分の書式を外して開きました。確認して作品を保存してください。' : '作品を開きました');
    } catch {
        notify('作品の読み込みに失敗しました。ファイルや画像を確認してください。');
    }
}

function bindTemplatePicker() {
    for (const [key, template] of Object.entries(posterTemplates)) {
        const sample = newPoster(key);
        const button = document.createElement('button');
        button.dataset.template = key;
        const preview = document.createElement('span');
        preview.className = 'template-sample';
        preview.setAttribute('aria-hidden', 'true');
        preview.append(templateMiniature(sample));
        if (sample.peer) preview.append(templateMiniature(sample.peer));
        const title = document.createElement('strong');
        title.textContent = template.name;
        const size = document.createElement('small');
        size.id = 'templateSize-' + key;
        size.textContent = 'A0・' + template.pages.length + '枚';
        const description = document.createElement('span');
        description.className = 'template-description';
        description.id = 'templateDescription-' + key;
        description.textContent = template.description;
        button.setAttribute('aria-label', template.name);
        button.setAttribute('aria-describedby', size.id + ' ' + description.id);
        button.append(preview, title, size, description);
        button.onclick = () => startTemplate(key);
        $('newChoices').append(button);
    }
    $('startBlank').onclick = $('newBlank').onclick = () => startTemplate('blank');
    $('newBtn').onclick = $('browseTemplates').onclick = () => $('newDialog').showModal();
}

function startTemplate(template) {
    if ((studioMode || projectHistory[historyIndex] !== savedState) && !confirm(studioMode
        ? 'このひな形でStudioの作品を置き換えますか？ 今の本文や図は消え、共有先の表示も変わります。'
        : '新しい作品に切り替えますか？「戻す」で復元できます。')) return;
    $('newDialog').close();
    replaceProject(template==='example' ? flightExample() : newPoster(template));
}

function updateSize() {
    const size = $('posterSize').value;
    const custom = size === 'custom';
    $('customSizeControls').hidden = !custom;
    if (custom && (!$('customWidth').checkValidity() || !$('customHeight').checkValidity())) {
        $('sizeError').hidden = false;
        return;
    }
    const layout = model.settings.layout;
    let [w, h] = custom ? [$('customWidth').valueAsNumber, $('customHeight').valueAsNumber] : papers[size];
    if (custom) layout.orientation = w > h ? 'landscape' : 'portrait';
    else if (layout.orientation === 'landscape') [w, h] = [h, w];
    model.settings.size = size;
    resizePaper(model, w, h);
    if(layout.margin!=null){
        const mm = Math.min(layout.margin,Math.floor(Math.min(w,h)*.10*25.4/72));
        insetPoster(model,mm);
        layout.margin=mm;
    }
    draw();
    fitPaper();
    commit(custom ? 'custom' : null);
}

function syncPaper() {
    syncBulk();
    syncType();
    $('paperMargin').value=model.settings.layout.margin??'';
    $('spacingNote').textContent='';
    const { size, layout, grid, template } = model.settings;
    const { background, width, height } = model.canvas;
    $('posterSize').value = size;
    $('customSizeControls').hidden = size !== 'custom';
    if (size === 'custom') {
        $('customWidth').value = width;
        $('customHeight').value = height;
    }
    $('sizeError').hidden = true;
    $('bgColor').value = background;
    $('orientationPortrait').checked = layout.orientation === 'portrait';
    $('orientationLandscape').checked = layout.orientation === 'landscape';
    $('columns' + layout.columns).checked = true;
    $('gridGuidesEnabled').checked = grid.showGuides;
    $('magneticEnabled').checked = grid.enabled;
    $('columnGap').value = $('gapValue').textContent = layout.columnGap;
    for (const name of ['gridSize', 'snapDistance']) $(name).value = $(name + 'Value').textContent = grid[name];
    $('templateName').textContent = posterTemplates[template]?.name ?? (template === 'blank' ? '白紙' : '保存したレイアウト');
    const mm = paperMillimeters(model);
    $('paperInfo').textContent = sizes[size] ? size.toUpperCase() + '　' + mm.join(' × ') + ' mm' : width + ' × ' + height + ' px';
    syncSlides();
    $('printSize').textContent = '@page { size: ' + mm[0] + 'mm ' + mm[1] + 'mm; margin: 0; }';
    paper.style.setProperty('--print-scale', mm[0] * 96 / 25.4 / width);
    paper.style.width = width + 'px';
    paper.style.height = height + 'px';
    paper.style.backgroundColor = background;
    paper.style.setProperty('--grid', grid.gridSize + 'px');
    paper.classList.toggle('grid', grid.showGuides);
    paper.classList.toggle('divided', template === 'n2' && layout.columns === 2);
}

function panMode(on) {
    viewport.classList.toggle('panning', on);
    $('panBtn').setAttribute('aria-pressed', String(on));
    const button=$('panBtn');
    button.title=on?'移動を終了':'紙面を移動';
    button.setAttribute('aria-label',button.title);
    button.replaceChildren(toolIcon('panBtn'));
}

function setZoom(value) {
    zoom = bound(value, .04, 4);
    const area = paper.parentElement;
    area.style.width = model.canvas.width * zoom + 'px';
    area.style.height = model.canvas.height * zoom + 'px';
    paper.style.transform = 'scale(' + zoom + ')';
    paper.style.setProperty('--handle', (mobile.matches ? 22 : 11) / zoom + 'px');
    paper.style.setProperty('--line-width', 2 / zoom + 'px');
    if (selected?.type==='shape') placeRotationHandle(paper.querySelector('.rotate-handle'),selected);
    $('fitWidthBtn').setAttribute('aria-pressed',String(fit==='width'));
    $('fitToScreenBtn').setAttribute('aria-pressed',String(fit==='page'));
    $('zoomValue').textContent = Math.round(zoom * 100) + '%';
    $('panBtn').hidden = preview || (model.canvas.height * zoom <= viewport.clientHeight - 24 &&
        model.canvas.width * zoom <= viewport.clientWidth - 24);
    if ($('panBtn').hidden) panMode(false);
    syncSelectionZoom();
}

function fitPaper(mode='page') {
    selectionOrigin=null;
    fit = mode;
    const horizontal=(viewport.clientWidth-24)/model.canvas.width;
    const vertical=(viewport.clientHeight-24)/model.canvas.height;
    setZoom(Math.min(horizontal,mode==='page'?vertical:1,1));
}

function viewPosition() {
    return {fit,zoom,x:viewport.scrollLeft,y:viewport.scrollTop,selectionOrigin};
}

function restoreView(position) {
    selectionOrigin=position.selectionOrigin || null;
    if(position.fit) fitPaper(position.fit);
    else {
        fit='';
        setZoom(position.zoom);
    }
    viewport.scrollTo(position.x,position.y);
}

// Preserve the part being read, even when no element is selected. The paper
// is centered on either axis until that dimension outgrows the viewport.
function zoomBy(factor) {
    const frame=viewport.getBoundingClientRect();
    const origin=paper.getBoundingClientRect();
    const x=frame.left+frame.width/2, y=frame.top+frame.height/2;
    const center=selected?.visible && !viewport.classList.contains('panning') ?
        layerElement(selected).getBoundingClientRect() : null;
    const anchor=(at, start, extent, low, high, scroll)=>{
        const position=start+extent/2;
        if(center && position>low && position<high) return [position,at];
        return scroll===0 && start<=low+14 ? [start,start] : [at,at];
    };
    const [fromX,toX]=anchor(x,center?.left??origin.left,center?.width??origin.width,frame.left,frame.right,viewport.scrollLeft);
    const [fromY,toY]=anchor(y,center?.top??origin.top,center?.height??origin.height,frame.top,frame.bottom,viewport.scrollTop);
    const old=zoom;
    fit='';
    setZoom(zoom * factor);
    const now=paper.getBoundingClientRect();
    viewport.scrollBy(now.left+(fromX-origin.left)*zoom/old-toX,now.top+(fromY-origin.top)*zoom/old-toY);
}

function showPanel(view) {
    currentView = view;
    $('bulkPanel').hidden=view!=='bulk';
    if(view==='bulk'){syncBulk();syncType();}
    $('paperPanel').hidden = view !== 'paper';
    if (view === 'paper') {
        const hint = $('startHint');
        const hasDefaultTitle = model.layers.some(layer =>
            layer.type === 'title' && layer.visible && layer.text === '研究タイトル');
        $('startTitle').hidden=!hasDefaultTitle;
        hint.hidden=!!model.layers.length;
        hint.textContent='「項目」から題名を追加できます。';
    }
    $('propertiesPanel').hidden = view !== 'edit';
    $('mobileLayers').hidden = view !== 'layers';
    document.querySelector('.inspector').setAttribute('data-panel',view);
    all('[data-view]').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.view === view)));
    document.querySelector('.inspector').scrollTop = 0;
}

function nameOf(layer) {
    if (layer.slideRole && !layer.text) {
        const roleNames={panel:'背景の帯',rule:'区切り線',accent:'アクセント',body:'本文を入力',heading:'見出しを入力'};
        if(roleNames[layer.slideRole])return roleNames[layer.slideRole];
    }
    if (layer.type === 'section') return layer.heading || '項目';
    if (layer.type === 'text') return layer.text.trim() || '文字';
    if (layer.type === 'shape') return [shapeNames[layer.shape], layer.text.trim()].filter(Boolean).join('　');
    if (isFigure(layer)) {
        const name = layer.type === 'chart' ? chartNames[layer.chartType] : layer.name || labels[layer.type];
        const caption = layer.caption || layer.chartTitle || layer.yAxisLabel || layer.chartData?.split('\n',1)[0].split(/[,\t]/)[1];
        return [layer.number || name, caption].filter(Boolean).join('　');
    }
    return layer.name || labels[layer.type];
}

function layerElement(layer) {
    return paper.querySelector('[data-layer-id="' + layer.id + '"]');
}

function renderTable(element, layer) {
    const table = document.createElement('table');
    table.style.fontFamily=typeface(layer.fontFamily||font);
    table.style.fontSize = layer.fontSize + 'px';
    let offset=0;
    tableRows(layer.tableData).forEach((values, i) => {
        const row = table.insertRow();
        for (const value of values) {
            const cell = document.createElement(i ? 'td' : 'th');
            richField(cell,layer,'tableData',offset,value);
            offset+=value.length+1;
            if (!i && !model.settings.layout.apa) {
                cell.style.background = layer.headingBackgroundColor;
                cell.style.color = layer.headingColor || '#ffffff';
            }
            row.append(cell);
        }
    });
    element.replaceChildren(table);
    tableSizing(table,layer);
}

function applyGeometry(element, layer) {
    for (const prop of ['width', 'height']) element.style[prop] = layer[prop] + 'px';
    element.style.left = layer.x + 'px';
    element.style.top = layer.y + 'px';
    if (layer.type === 'shape') element.style.setProperty('--rotation', layer.rotation + 'deg');
    element.hidden = !layer.visible;
}

function fitImage(image, layer) {
    if (!image.naturalWidth) return;
    const scale = Math.min(layer.width / image.naturalWidth, layer.height / image.naturalHeight);
    const w = image.naturalWidth * scale;
    const h = image.naturalHeight * scale;
    image.style.width = w + 'px';
    image.style.height = h + 'px';
    image.style.left = (layer.width - w) / 2 + 'px';
    image.style.top = (layer.height - h) / 2 + 'px';
}

// decode() can finish before onload sets the contained rectangle. The bitmap
// renderer and editable slides use that rectangle, not CSS object-fit.
async function prepareImages(root) {
    await Promise.all([...root.querySelectorAll('img')].map(async image => {
        await image.decode();
        const box = image.parentElement;
        if (box?.clientWidth) fitImage(image,{width:box.clientWidth,height:box.clientHeight});
    }));
}

function renderLayer(layer, dest=paper) {
    const el = document.createElement('div');
    el.className = 'poster-element ' + layer.type;
    el.dataset.layerId = layer.id;
    el.style.fontFamily = typeface(layer.fontFamily || font);
    applyGeometry(el, layer);
    const text = (key, className) => {
        const child = document.createElement('div');
        child.className = className;
        child.dataset.field = key;
        richField(child,layer,key);
        child.tabIndex = -1;
        child.addEventListener('input', () => {
            editText(layer,key,child.innerText);
            const field = $('propertiesContent').querySelector('[data-key="' + key + '"]');
            if (field) field.value = layer[key];
            updateList();
            commit(layer.id + key);
        });
        child.addEventListener('blur', () => {
            child.contentEditable = 'false';
            child.scrollTop = 0;
        });
        el.append(child);
        return child;
    };
    const layout=model.settings.layout;
    const body=['table','chart','image'].includes(layer.type) && !layer.badge ? mediaBox(el,layer,layout) : el;
    const h=parseFloat(body.style.height)||layer.height;
    if (layer.type === 'shape') {
        el.append(shapeGraphic(layer));
        const label = document.createElement('div');
        label.className = 'shape-label ' + layer.shape;
        label.style.color = layer.textColor;
        label.style.fontSize = layer.fontSize + 'px';
        label.style.setProperty('--stroke', layer.strokeWidth + 'px');
        label.append(text('text', 'shape-text'));
        el.append(label);
    } else if(layer.type==='chart') {
        try { body.append(chartGraphic(layer,h,layout)); }
        catch(error) {
            body.textContent=error.message;
            body.classList.add('chart-error');
            body.dataset.problemField=error.field || 'chartData';
        }
    } else if (layer.type === 'image') {
        if (layer.src) {
            const image = document.createElement('img');
            // html2canvas does not reproduce object-fit. Use the same contained
            // image rectangle for both the live poster and exported bitmap.
            image.onload = () => fitImage(image, {...layer,height:h});
            image.src = layer.src;
            image.alt = layer.name;
            image.draggable = false;
            body.append(image);
        } else {
            el.classList.add('empty-badge');
            el.textContent = '＋ロゴ';
        }
    } else if (layer.type === 'table') {
        renderTable(body, layer);
    } else if (layer.type === 'section') {
        el.classList.add('section-element');
        el.classList.toggle('flat', !!layer.flat);
        el.classList.toggle('summary', !!layer.summary);
        const heading = text('heading', 'section-heading');
        const content = text('content', 'section-content');
        el.style.setProperty('--heading', layer.headingHeight + 'px');
        heading.style.width = Math.min(layer.tabWidth, layer.width) + 'px';
        heading.style.backgroundColor = layer.headingBackgroundColor;
        heading.style.color = layer.headingColor;
        heading.style.fontSize = layer.headingSize + 'px';
        if (layer.centered || layer.summary) heading.style.justifyContent = 'center';
        content.style.color = layer.contentColor;
        content.style.fontSize = layer.fontSize + 'px';
        if (layer.summary) content.style.paddingLeft = layer.tabWidth + 16 + 'px';
    } else {
        const content = text('text', 'text-content');
        el.classList.toggle('banner', !!layer.banner);
        el.style.backgroundColor = layer.backgroundColor || '';
        content.style.fontSize = layer.fontSize + 'px';
        content.style.fontWeight = layer.fontWeight;
        content.style.color = layer.color;
        content.style.textAlign = layer.textAlign;
    }
    const design = posterDesigns[layout.design];
    if(layer.slideRole && dest===paper && layer.prompt) {
        const body=el.querySelector('.text-content');
        if(body)body.dataset.prompt=layer.prompt;
    }
    if (!model.slideId && design?.accent && (layer.type === 'section' || layer.type === 'title')) {
        el.dataset.design = layout.design;
        const rule = document.createElement('span');
        rule.className = 'design-accent ' + design.rule;
        rule.setAttribute('aria-hidden','true');
        rule.style.backgroundColor = design.accent;
        const section=layer.type==='section';
        el.style.setProperty('--band-width',(section?Math.min(layer.tabWidth,layer.width):layer.width)+'px');
        el.style.setProperty('--band-height',(section?layer.headingHeight:layer.height)+'px');
        el.append(rule);
    }
    const existing = dest===paper ? layerElement(layer) : null;
    if (existing) existing.replaceWith(el);
    else dest.append(el);
    if (dest===paper && layer === selected) {
        markSelected(el, layer);
        if (layer.type === 'table') syncTableSizes(layer);
    }
    return el;
}

function draw() {
    syncPaper();
    paper.replaceChildren();
    model.layers.forEach(l=>renderLayer(l));
    updateList();
    renderProperties();
    checkOverflow();
}

// Check printed content, not the unused area below the last row of a table.
function mediaOverlap(canvas, body) {
    const box = body.closest('.poster-element').getBoundingClientRect();
    const table = body.querySelector('table');
    const bottom = table ? Math.min(box.bottom, table.getBoundingClientRect().bottom) : box.bottom;
    const intersects = r => r.width && r.height && r.top < bottom && r.bottom > box.top &&
        r.left < box.right && r.right > box.left;
    for (const heading of canvas.querySelectorAll('.section-heading')) {
        if (intersects(heading.getBoundingClientRect())) return heading;
    }
    const range = document.createRange();
    for (const content of canvas.querySelectorAll('.section-content')) {
        if (!content.textContent || !intersects(content.getBoundingClientRect())) continue;
        range.selectNodeContents(content);
        if ([...range.getClientRects()].some(intersects)) return content;
    }
}

function printIssues(canvas, page, sheet) {
    const issues = [];
    const fields = { heading:'見出し', content:'本文', text:'文字', tableData:'表', caption:'キャプション' };
    const layers = new Map(page.layers.map(l => [l.id, l]));
    for (const el of canvas.querySelectorAll('[data-field], .graphic-caption, .graphic-body')) {
        if (!el.clientWidth) continue;
        const id = el.closest('.poster-element').dataset.layerId;
        const layer = layers.get(id);
        let field, problem, sectionId;
        if (el.classList.contains('chart-error')) {
            field = el.dataset.problemField || 'chartData';
            problem = el.textContent;
        } else if (el.matches('.chart .graphic-body')) {
            // SVG clips long labels internally without changing the HTML scroll width.
            const svg = el.querySelector('svg');
            const outside = [...svg.querySelectorAll('text')].find(text => {
                const box = text.getBBox();
                // getBBox is in the text's own coordinates, including for the rotated y label.
                const transforms = text.transform.baseVal;
                const matrix = transforms.numberOfItems ? transforms.getItem(0).matrix : undefined;
                const {width,height} = svg.viewBox.baseVal;
                return [box.x,box.x+box.width].some(x=>[box.y,box.y+box.height].some(y=>{
                    const point = new DOMPoint(x,y).matrixTransform(matrix);
                    return point.x < -1 || point.x > width+1 || point.y < -1 || point.y > height+1;
                }));
            });
            if (outside) {
                const title = outside.classList.contains('chart-title');
                field = title ? 'chartTitle' : 'chartData';
                problem = (title ? '見出し' : 'グラフの文字') + 'が枠外です';
            }
        } else if (overflows(el)) {
            field = el.dataset.field || (el.matches('.graphic-caption') ? 'caption' : 'tableData');
            problem = fields[field] + 'が枠外です';
        }
        if (!problem && el.matches('.graphic-body')) {
            const overlap = mediaOverlap(canvas, el);
            if (!overlap) continue;
            const panel = layers.get(overlap.closest('.section-element').dataset.layerId);
            field = layer.type === 'table' ? 'tableData' : layer.type === 'chart' ? 'chartData' : 'caption';
            problem = '「' + panel.heading.trim().replace(/\n/g,' ').slice(0,24) + '」の' + fields[overlap.dataset.field] + 'と重なっています';
            if (overlap.dataset.field === 'content' && contains(sectionBody(panel),layer)) sectionId = panel.id;
        }
        if (!problem) continue;
        const label = (layer.number || nameOf(layer)).trim().slice(0, 24);
        issues.push({sheet, id, field, label, problem, sectionId});
    }
    return issues;
}

function editIssue(issue) {
    exportDialog.close();
    if (preview) togglePreview();
    if (document.body.classList.contains('focus')) toggleFocus();
    panMode(false);
    changeSheet(issue.sheet);
    const layer = model.layers.find(l => l.id === issue.id);
    select(layer);
    layerElement(layer).scrollIntoView({block:'nearest', inline:'nearest'});
    if (issue.compare && $('useTableRow')) {
        $('useTableRow').focus({preventScroll:true});
        $('chartComparison').scrollIntoView({block:'nearest'});
        return;
    }
    const input = $('propertiesContent').querySelector('[data-key="' + issue.field + '"]');
    if (!(input instanceof HTMLElement)) return;
    input.focus({preventScroll:true});
    if (issue.start!=null && input instanceof HTMLTextAreaElement) input.setSelectionRange(issue.start,issue.end);
    input.scrollIntoView({block:'center'});
}

let visibleIssues = [];
let inspectedPeer;
let peerIssues = [];
function checkOverflow() {
    const issues = printIssues(paper, model, model.pageIndex || 0);
    visibleIssues = issues;
    // Edits shared by both pages replace the peer snapshot. Avoid rebuilding
    // the other page while typing or dragging on the current one.
    if (inspectedPeer !== model.peer) {
        inspectedPeer=model.peer;
        peerIssues=model.peer ? measurePrintIssues([model.peer]).map(i=>({...i,sheet:1-model.pageIndex})) : [];
    }
    if(model.peer) {
        for(const [index,button] of [$('sheet1'),$('sheet2')].entries()) {
            const count=(index===model.pageIndex?issues:peerIssues).length;
            button.classList.toggle('has-issue',!!count);
            button.setAttribute('aria-label',(index+1)+'枚目'+(count?'　確認'+count+'件':''));
        }
    }
    const warning = $('overflowWarning');
    const first=issues[0] || peerIssues[0];
    warning.hidden = !first;
    warning.textContent = !first ? '' : !issues.length ? (first.sheet+1)+'枚目　'+first.label+'を確認' :
        issues.length === 1 ? first.problem : issues.length + 'か所を確認';
    warning.title=first?.problem||'';
    warning.onclick = first ? () => editIssue(first) : null;
    if ($('chartFeedback') && selected?.type === 'chart') {
        $('chartFeedback').textContent = layerElement(selected)?.querySelector('.chart-error')?.textContent || '';
        updateChartComparison(selected);
    }
    updateFitButton();
}

function overflows(el) {
    return el.clientWidth && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1);
}

function updateFitButton() {
    const fitText = $('fitText');
    if (fitText) fitText.hidden = !overflows(layerElement(selected).querySelector('.section-heading, .text-content'));
    const media = $('fitMedia');
    if (media) media.hidden = !visibleIssues.some(i=>i.sectionId && (i.id===selected.id || i.sectionId===selected.id));
    const button = $('fitContent');
    if (!button) return;
    const body = layerElement(selected).querySelector('.section-content');
    button.hidden = !body.clientHeight || body.scrollHeight <= body.clientHeight + 1;
}

// Measure on demand with the actual font, wrapping, and emphasis. Keep the
// original size during typing and record the chosen change as one undo step.
function fitTextSize(layer) {
    const heading = layer.type === 'section';
    const key = heading ? 'heading' : 'text';
    const sizeKey = heading ? 'headingSize' : 'fontSize';
    const probe = document.createElement('div');
    probe.style.visibility = 'hidden';
    paper.append(probe);
    let best;
    try {
        let low = 6, high = layer[sizeKey]-1;
        while (low <= high) {
            const size = Math.floor((low+high)/2);
            const candidate = {...layer, [sizeKey]:size};
            if (layer.rich?.[key]) {
                const runs = layer.rich[key].map(r => r.size
                    ? {...r,size:Math.max(6,Math.round(r.size*size/layer[sizeKey]))} : r);
                candidate.rich = {...layer.rich,[key]:runs};
            }
            probe.replaceChildren();
            const el = /** @type {HTMLElement} */ (renderLayer(candidate,probe).querySelector('[data-field="'+key+'"]'));
            // Keep the title clear of the affiliation. Allow one glyph of
            // horizontal slack for margin edits or differences in font metrics.
            if (layer.banner) {
                el.style.height = '60%';
                el.style.width = 'calc(100% - 1em)';
            }
            if (overflows(el)) high = size-1;
            else {
                best = candidate;
                low = size+1;
            }
        }
    } finally {
        probe.remove();
    }
    if (!best) return notify('文字が収まりません。改行を減らすか、文章を短くしてください。');
    Object.assign(layer,best);
    renderLayer(layer);
    renderProperties();
    commit();
    notify('文字サイズを'+layer[sizeKey]+' ptに調整しました。');
}

// A fit can shorten the last section or move its figures. Reject the whole
// change if it trades one clipping or overlap for another.
function verifyFit(next, id = null) {
    const previous = printIssues(paper, model, 0);
    for (const issue of measurePrintIssues([next])) {
        if (issue.id !== id && previous.some(p => p.id === issue.id &&
            p.field === issue.field && p.problem === issue.problem)) continue;
        if (!id) throw Error('「' + issue.label + '」' + issue.problem + '。間隔を小さくしてください。');
        if (issue.field === 'content')
            throw Error('「' + issue.label + '」の本文が収まりません。文章か文字サイズを調整してください。');
        throw Error('「' + issue.label + '」' + issue.problem + '。位置か文字サイズを調整してください。');
    }
}

function fitSectionContent(layer) {
    const body = layerElement(layer).querySelector('.section-content');
    const extra = body.scrollHeight - body.clientHeight;
    if (extra <= 1) return;
    const margin = Math.round((model.settings.layout.margin || 0) * 72 / 25.4);
    if (layer.y + layer.height + extra > model.canvas.height - margin) {
        notify('用紙の下端に収まりません。本文を短くするか、本文サイズを下げてください。');
        return;
    }
    const changed = editBlock(next => {
        const anchor = next.layers.find(l => l.id === layer.id);
        changeHeight(next, anchor, anchor.height + extra);
        verifyFit(next, layer.id);
    }, layer.id);
    if (changed) notify('本文に合わせて高さを広げました。「戻す」で元の配置に戻せます。');
}

// Move the media group together so a corrected overlap doesn't hide the
// next chart. Never commit a partial move or move a fixed item.
function fitSectionMedia(layer) {
    const issue = visibleIssues.find(i => i.sectionId && (i.id===layer.id || i.sectionId===layer.id));
    if (!issue) return;
    const section = model.layers.find(l=>l.id === issue.sectionId);
    const body = layerElement(section).querySelector('.section-content');
    const range = document.createRange();
    range.selectNodeContents(body);
    const bottom = Math.ceil((range.getBoundingClientRect().bottom-paper.getBoundingClientRect().top)/zoom + body.scrollTop) + 12;
    const changed = editBlock(next=>{
        const panel = next.layers.find(l=>l.id===section.id);
        const figures = blockFigures(next,panel).filter(l=>l.visible);
        if (figures.some(l=>l.locked)) throw Error('図表の位置固定を解除してください。');
        const box = blockBounds(figures.map(layerBounds));
        const shift = bottom - box.y;
        if (shift <= 0) throw Error('図表の位置を確認してください。');
        const height = Math.ceil(bottom + box.height + 4 - panel.y);
        if (height > panel.height) changeHeight(next,panel,height);
        for (const item of figures) item.y += Math.ceil(shift);
        verifyFit(next,issue.id);
    }, layer.id);
    if (changed) notify('本文の下に図表を移動しました。');
}

// Use the opposite edge when the control would disappear off the sheet.
function placeRotationHandle(handle,layer) {
    if (!handle) return;
    const radius=(mobile.matches?16:12)/zoom;
    const arm=layer.height/2+radius*2.6;
    const a=layer.rotation*Math.PI/180;
    const clearance=side=>{
        const x=layer.x+layer.width/2+side*arm*Math.sin(a);
        const y=layer.y+layer.height/2-side*arm*Math.cos(a);
        return Math.min(x,y,model.canvas.width-x,model.canvas.height-y);
    };
    const top=clearance(1);
    handle.classList.toggle('below',top<radius && clearance(-1)>top);
}

function markSelected(element, layer) {
    element.classList.add('selected');
    if (layer.locked) return;
    for (const pos of ['nw', 'ne', 'sw', 'se','n','s','w','e']) {
        const handle = document.createElement('span');
        handle.className = 'edit-handle resize-handle ' + pos;
        handle.dataset.resize = pos;
        if (layer.rotation) {
            const directions = ['n','ne','e','se','s','sw','w','nw'];
            handle.style.cursor = directions[(directions.indexOf(pos) + Math.round(layer.rotation / 45) + 8) % 8] + '-resize';
        }
        if (lockedWidth(layer,model) && (pos==='w'||pos==='e')) {
            handle.classList.add('fixed-handle');
            handle.title='クリックして横幅の固定を解除';
        }
        element.append(handle);
    }
    if (layer.type === 'shape') {
        const handle = document.createElement('span');
        handle.className = 'edit-handle rotate-handle';
        handle.title = 'ドラッグで回転（Shiftで15°刻み）';
        placeRotationHandle(handle,layer);
        element.append(handle);
    }
}

function select(layer) {
    if (preview) return;
    if (layer) paper.parentElement.querySelector('.entry-guides')?.remove();
    paper.querySelector('.selected')?.classList.remove('selected');
    paper.querySelectorAll('.edit-handle').forEach(handle => handle.remove());
    selected = layer || null;
    if (selected) markSelected(layerElement(selected), selected);
    updateList();
    renderProperties();
    showPanel(selected ? 'edit' : 'paper');
}

// Nest rows without changing the artwork's stacking order or storing stale parent IDs.
function layerGroups(project) {
    const groups = new Map(), nested = new Set();
    for (const block of project.layers) {
        let items;
        if (block.type === 'section') {
            items = project.layers.filter(l=>isFigure(l) && contains(block,layerBounds(l))).sort((a,b) => {
                const first = layerBounds(a), second = layerBounds(b);
                return first.y - second.y || first.x - second.x;
            });
        } else if (block.type === 'title' && block.banner) {
            items = project.layers.filter(l => ((l.type==='image' && l.badge) || l.type === 'affiliation') && contains(block,l));
        } else continue;
        groups.set(block, items.filter(l => !nested.has(l)));
        items.forEach(l => nested.add(l));
    }
    const outside = sections(project).length ? project.layers.filter(l => isFigure(l) && !nested.has(l)) : [];
    if (outside.length) groups.set(null, outside);
    return { groups, nested, outside };
}

// Capture members once at the start of a move so passing over another
// illustration cannot attach it to the moving section.
function groupMotion(layer) {
    if(layer.type!=='section' && !layer.banner)return;
    const items=layerGroups(model).groups.get(layer);
    if(!items?.length)return;
    const offsets=items.map(child=>({child,dx:child.x-layer.x,dy:child.y-layer.y}));
    return {
        items,
        locked:items.some(child=>child.locked),
        follow() {
            for(const {child,dx,dy} of offsets) {
                child.x=layer.x+dx;
                child.y=layer.y+dy;
                applyGeometry(layerElement(child),child);
            }
        }
    };
}

const fixedMemberMessage='中の要素が位置固定されています。固定を解除するとまとめて移動できます。';

function toggleVisibility(layer) {
    layer.visible=!layer.visible;
    renderLayer(layer);
    updateList();
    if (layer===selected) renderProperties();
    commit();
}

function updateList() {
    syncSelectionZoom();
    const host = $('layersList');
    const { groups, nested, outside } = layerGroups(model);
    const rows = document.createDocumentFragment();
    function makeRow(layer) {
        const row = document.createElement('div');
        row.className = 'layer-item';
        const title = nameOf(layer);
        row.classList.toggle('active', selected === layer);
        row.classList.toggle('muted', !layer.visible);
        const action = (name, label, handler) => {
            const button = document.createElement('button');
            button.className = name;
            if (name==='layer-name') button.textContent=label;
            else {
                button.append(toolIcon(name==='delete-btn'?'delete':layer.visible?'visible':'hidden'));
                button.setAttribute('aria-label',title+'を'+label);
            }
            button.title = name==='layer-name' ? label : label + ' ' + title;
            if (name === 'layer-name') button.setAttribute('aria-pressed', String(selected === layer));
            button.addEventListener('click', handler);
            row.append(button);
        };
        action('layer-name', title, () => locateLayer(layer));
        action('visibility-btn', layer.visible ? '隠す' : '表示', () => toggleVisibility(layer));
        action('delete-btn', '削除', () => deleteLayer(layer));
        return row;
    }
    for (const layer of model.layers) {
        if (nested.has(layer)) continue;
        const block = outside.includes(layer) ? null : layer;
        if (!block && layer !== outside[0]) continue;
        const items = groups.get(block);
        if (!items) {
            rows.append(makeRow(layer));
            continue;
        }
        const group = document.createElement('div');
        group.className = 'layer-group';
        group.setAttribute('role', 'group');
        group.setAttribute('aria-label', block ? nameOf(block) : '項目外');
        if (block) group.append(makeRow(block));
        else {
            const title = document.createElement('h3');
            title.textContent = '項目外';
            group.append(title);
        }
        if (items.length) {
            const children = document.createElement('div');
            children.className = 'layer-children';
            for (const item of items) children.append(makeRow(item));
            group.append(children);
        }
        rows.append(group);
    }
    host.replaceChildren(rows);
    if (!model.layers.length) host.textContent = '文字や図表を追加してください。';
    searchLayers();
    if (!mobile.matches && !host.hidden) host.querySelector('.active')?.scrollIntoView({block:'nearest'});
}

function deleteLayer(layer) {
    if (layer.locked) return notify('固定を解除すると削除できます。');
    if (layer.type==='section') {
        const figures=blockFigures(model,layer);
        if(figures.some(l=>l.locked))return notify('図表の位置固定を解除してください。');
        if((layer.content || figures.length) && !confirm('「'+layer.heading+'」の本文と欄内の図表・文字'+figures.length+'件を削除しますか？「戻す」で復元できます。'))return;
        if(editBlock(p=>{
            const target=p.layers.find(l=>l.id===layer.id);
            removeSection(p,target,blockFigures(p,target));
        })) notify('項目を削除しました。「戻す」で復元できます。');
        return;
    }
    model.layers.splice(model.layers.indexOf(layer), 1);
    layerElement(layer).remove();
    if (selected === layer) select(null);
    else updateList();
    commit();
    notify('削除しました。「戻す」で復元できます。');
}

function renderProperties() {
    const layer = selected;
    const host = $('propertiesContent');
    clearRange();
    host.replaceChildren();
    if (!layer) {
        host.textContent = '紙面または一覧から要素を選択してください。';
        return;
    }
    const heading = document.createElement('h2');
    heading.textContent = labels[layer.type] + 'の編集';
    if (layer.type==='section' || layer.number) {
        const context=document.createElement('span');
        context.textContent=layer.number || layer.heading;
        heading.append(context);
    }
    host.append(heading);
    if (layer.type==='table' || layer.type==='chart') {
        const expand=document.createElement('button');
        expand.id='expandData';
        expand.setAttribute('aria-haspopup','dialog');
        expand.append(toolIcon('focusBtn'),'広く入力');
        expand.onclick=()=>openDataEditor(layer);
        heading.append(expand);
    }
    const group = () => {
        const div = document.createElement('div');
        div.className = 'pair';
        host.append(div);
        return div;
    };
    const action = (caption, handler, parent = host) => {
        const btn = document.createElement('button');
        btn.textContent = caption;
        btn.onclick = handler;
        parent.append(btn);
        return btn;
    };
    if (!layer.visible) {
        const banner=document.createElement('div');
        banner.className='hidden-layer';
        banner.append('この要素は非表示です');
        action('紙面に再表示',()=>{
            toggleVisibility(layer);
            layerElement(layer).scrollIntoView({block:'nearest',inline:'nearest'});
        },banner);
        host.append(banner);
    }
    function field(key, name, kind, id = key, parent = host, options = {}) {
        const label = document.createElement('label');
        label.textContent = name;
        const input = document.createElement(['select', 'textarea'].includes(kind) ? kind : 'input');
        if (kind === 'select') {
            for (const [key, title] of Object.entries(options)) input.add(new Option(title, key));
        } else if (kind !== 'textarea') input.type = kind;
        if (kind === 'number') {
            const pos = ['x', 'y'].includes(key);
            input.min = pos ? 0 : key.endsWith('ize') ? 6 : 10;
            input.max = key.endsWith('ize') ? 300 : key==='strokeWidth' ? 30 : 4000;
            if (key==='strokeWidth') input.min=1;
            if (key === 'rotation') {
                input.min = -360;
                input.max = 360;
                input.step = 'any';
                input.disabled = !!layer.locked;
            }
            if (pos && layer.type === 'shape') input.min = -4000;
        }
        if (kind === 'color') label.className = 'swatch';
        input.id = id;
        input.dataset.key = key;
        if (['width','x'].includes(key)) input.disabled=lockedWidth(layer,model)||!!layer.locked;
        if (['height','y'].includes(key) && layer.locked) input.disabled=true;
        input.value = layer[key] ?? '';
        input.oninput = () => {
            if (key === 'tableData' && input.value.includes('\t')) {
                input.value = layer.tableData;
                return notify('表の列は半角カンマ（,）で区切ってください。');
            }
            if (kind === 'number' && (!input.value || !input.checkValidity())) return;
            if (key==='height' && layer.type==='section') return;
            if (key === 'chartType' || key === 'boxMode') {
                const sample = layer.chartData === chartSample(layer);
                layer[key] = input.value;
                if (sample) layer.chartData = chartSample(layer);
                renderLayer(layer);
                renderProperties();
                updateList();
                commit();
                return;
            }
            const move=['x','y'].includes(key) && groupMotion(layer);
            if(move?.locked){syncGeometry();return notify(fixedMemberMessage);}
            if (['text','heading','content','tableData','number','caption'].includes(key)) editText(layer,key,input.value);
            else layer[key] = kind === 'number' ? input.valueAsNumber : input.value;
            if(key==='number'||key==='heading') {
                const context=heading.querySelector('span') || document.createElement('span');
                context.textContent=input.value;
                heading.append(context);
            }
            if (key === 'width' && layer.type === 'section' && !layer.summary) layer.tabWidth = layer.width;
            constrain(layer, model.canvas);
            if(move)move.follow();
            const element=renderLayer(layer);
            if(['tableData','caption','number','fontSize'].includes(key))growTable(layer,element);
            updateList();
            commit(layer.id + key);
        };
        if (kind === 'number') input.onchange = () => { if (selected === layer) syncGeometry(); };
        if (key==='height' && layer.type==='section') input.onchange=()=>{
            if(!input.value || !input.checkValidity()) return syncGeometry();
            if(!editBlock(p=>changeHeight(p,p.layers.find(l=>l.id===layer.id),input.valueAsNumber),layer.id)) syncGeometry();
        };
        label.append(input);
        parent.append(label);
        return input;
    }
    if (layer.type === 'section' || (['table','image','chart'].includes(layer.type) && !layer.badge)) {
        action('図表を本文の下に移動', () => fitSectionMedia(layer)).id = 'fitMedia';
    }
    if (layer.type === 'image') {
        action(layer.src ? '画像を差し替える' : 'ロゴの画像を選ぶ', () => imagePicker(layer));
    } else if (layer.type === 'table') {
        const hint=document.createElement('p');
        hint.className='howto'; hint.textContent='罫線をドラッグして列幅・行の高さを変更できます。ダブルクリックすると内容に合わせます。';
        host.append(hint);
        action('表全体を内容に合わせる',()=>fitTable(layer,'all')).disabled = !!layer.locked || !layer.visible;
        field('tableData', '表のデータ（カンマ区切り）', 'textarea');
        tableSizeControls(host, layer);
        field('fontSize', '文字サイズ', 'number');
        field('headingBackgroundColor', '見出しの色', 'color');
    } else if (layer.type === 'section') {
        const row=group();
        action('1列にする',()=>{
            if(bandAt(model,layer).full)return notify('すでに全幅の項目です。');
            editBlock(p=>fullRow(p,p.layers.find(l=>l.id===layer.id)),layer.id);
        },row);
        action('この下に挿入',()=>openInsert(layer),row);
        row.className='section-actions';
        action('この上に挿入',()=>openInsert(layer,true),row);
        field('heading', '見出し', 'textarea', 'sectionHeading');
        action('見出しの文字を枠に合わせる', () => fitTextSize(layer)).id = 'fitText';
        field('content', '本文', 'textarea', 'sectionContent');
        if (!layer.locked) {
            const fitButton = action('本文に合わせて高さを広げる', () => fitSectionContent(layer));
            fitButton.id = 'fitContent';
        }
        const fonts = group();
        field('headingSize', '見出しサイズ', 'number', 'headingSize', fonts);
        field('fontSize', '本文サイズ', 'number', 'fontSize', fonts);
        field('headingBackgroundColor', '見出しの背景', 'color');
        field('headingColor', '見出しの文字', 'color');
        field('contentColor', '本文の文字', 'color');
        host.append(row);
    } else if (layer.type === 'shape') {
        const choices = document.createElement('div');
        choices.className = 'shape-choices';
        choices.setAttribute('role', 'group');
        choices.setAttribute('aria-label', '図形の種類');
        for (const [shape, name] of Object.entries(shapeNames)) {
            const button = action(name, () => {
                if (layer.shape === shape) return;
                choices.querySelector('[aria-pressed=true]').setAttribute('aria-pressed','false');
                button.setAttribute('aria-pressed','true');
                layer.shape = shape;
                renderLayer(layer);
                updateList();
                commit();
            }, choices);
            button.setAttribute('aria-pressed', String(layer.shape === shape));
            const icon = shapeGraphic({shape, width:30, height:20, strokeWidth:2, color:'currentColor', noFill:true});
            icon.setAttribute('aria-hidden','true');
            button.prepend(icon);
        }
        host.append(choices);
        const angle = group();
        angle.classList.add('rotation-tools');
        const rotation = field('rotation', '回転角度（°）', 'number', 'rotation', angle);
        action('右に90°回転', () => {
            rotation.value = (layer.rotation + 90) % 360;
            rotation.dispatchEvent(new Event('input'));
            syncGeometry();
        }, angle).disabled = !!layer.locked;
        field('text', '図形内の文字', 'textarea', 'shapeText');
        field('fontSize', '文字サイズ', 'number');
        field('textColor', '文字色', 'color');
        field('color','線の色','color','strokeColor');
        field('strokeWidth','線の太さ','number');
        field('backgroundColor','塗りの色','color');
        action(layer.noFill?'塗りを戻す':'塗りなし',()=>{layer.noFill=!layer.noFill;draw();commit();});
    } else if (layer.type === 'chart') {
        field('chartType','種類','select','chartType',host,chartNames);
        if (layer.chartType === 'box') {
            field('boxMode','入力形式','select','boxMode',host,{raw:'測定値',summary:'五数要約'});
        }
        field('chartTitle','グラフのタイトル（任意）','text');
        const data = field('chartData',layer.chartType==='scatter'?'X値とY値（1行目は軸名）':'区分と数値（1行目は列名）','textarea');
        const hint = document.createElement('p');
        hint.className = 'howto';
        hint.textContent = chartHelp(layer);
        const feedback = document.createElement('p');
        feedback.id = 'chartFeedback';
        feedback.setAttribute('role','status');
        feedback.textContent = layerElement(layer).querySelector('.chart-error')?.textContent || '';
        const help=document.createElement('details');
        const instructions=document.createElement('summary');
        instructions.textContent='データの入力方法';
        help.append(instructions,hint);
        const comparison=document.createElement('div');
        comparison.id='chartComparison';
        data.setAttribute('aria-describedby','chartFeedback chartComparison');
        host.append(feedback,comparison,help);
        updateChartComparison(layer);
        const axes = group();
        const xLabel = field('xAxisLabel','横軸名・単位','text','xAxisLabel',axes);
        const yLabel = field('yAxisLabel','縦軸名・単位','text','yAxisLabel',axes);
        const suggest = () => {
            const {x,y} = chartAxes({...layer,xAxisLabel:'',yAxisLabel:''}, chartRows(layer.chartData)[0]);
            xLabel.placeholder = x || '1列目の名前';
            yLabel.placeholder = y || '2列目の名前';
        };
        suggest();
        data.addEventListener('input',suggest);
        if (['bar','box'].includes(layer.chartType)) annotationControls(host,layer,data);
        field('color','グラフの色','color','chartColor');
        field('fontSize','文字サイズ','number');
    } else {
        field('text', layer.type === 'title' ? '研究の題名' : layer.type === 'affiliation' ? '発表者・所属' : '内容', 'textarea', 'textContent');
        action('文字サイズを枠に合わせる', () => fitTextSize(layer)).id = 'fitText';
        field('fontFamily', '書体', 'select', 'fontFamily', host, {
            'Noto Sans JP': 'Noto Sans JP', 'BIZ UDPGothic': 'BIZ UDPゴシック', Inter: 'Inter', serif: '明朝', monospace: '等幅'
        });
        const fonts = group();
        field('fontSize', '文字サイズ', 'number', 'fontSize', fonts);
        field('fontWeight', '太さ', 'select', 'fontWeight', fonts, { normal: '標準', bold: '太字' });
        field('textAlign', '揃え方', 'select', 'textAlign', host, { left: '左揃え', center: '中央揃え', right: '右揃え' });
        field('color', '文字色', 'color', 'textColor');
        if (layer.backgroundColor) field('backgroundColor', '背景色', 'color');
    }
    if(['image','chart','table'].includes(layer.type)&&!layer.badge) {
        const caption=group();
        caption.classList.add('caption-fields');
        field('number','図表番号','text','figureNumber',caption);
        field('caption','キャプション','text','caption',caption);
        const dataField=$('chartData') || $('tableData');
        if(dataField) ($('chartComparison') || dataField.closest('label')).after(caption);
    }
    if(['table','shape','chart'].includes(layer.type))
        action('この要素をSVGで保存',()=>{
            clearGuides();
            const issue=layerElement(layer).querySelector('.chart-error');
            if(issue)return notify(issue.textContent);
            const { width, height } = layerBounds(layer);
            download(exportSVG(layerElement(layer),width,height),'svg');
        }).disabled=!layer.visible;
    if (layer.type==='section'||layer.type==='title')
        action(lockedWidth(layer,model)?'横幅の固定を解除':'横幅を固定',toggleWidthLock);
    if(isFigure(layer)) alignmentTools(layer,host);
    const pos = group();
    field('x', '左から', 'number', 'posX', pos);
    field('y', '上から', 'number', 'posY', pos);
    const size = group();
    field('width', '幅', 'number', 'width', size);
    field('height', '高さ', 'number', 'height', size);
    const order = group();
    function reorder(front) {
        model.layers.splice(model.layers.indexOf(layer), 1);
        if (front) model.layers.push(layer);
        else model.layers.unshift(layer);
        draw();
        commit();
    }
    action('最前面へ', () => reorder(true), order);
    action('最背面へ', () => reorder(false), order);
    const tools = group();
    action('複製', () => duplicateLayer(layer), tools);
    action(layer.locked ? '固定解除' : '位置を固定', () => {
        layer.locked = !layer.locked;
        select(layer);
        commit();
    }, tools);
    action('選択を解除', () => select(null));
    action('削除', () => deleteLayer(layer));
    updateFitButton();
}

function syncGeometry() {
    if (!selected) return;
    for (const input of all('#propertiesContent input[type=number][data-key]')) input.value = selected[input.dataset.key];
    if (selected.type === 'table') syncTableSizes(selected);
    document.querySelector('.align-tools')?.dispatchEvent(new Event('geometrychange'));
}

function duplicateLayer(layer) {
    insert({ ...layer, x: layer.x + 20, y: layer.y + 20 },true);
}

function insert(definition,copy=false) {
    const layout=model.settings.layout;
    if(!copy && definition.type==='table'){
        const palette=sharedColors(model);
        definition.headingBackgroundColor=palette.headingBackgroundColor;
        definition.headingColor=palette.headingColor;
        definition.fontFamily=layout.tableFont||font;
        definition.fontSize=layout.tableSize||Math.max(6,Math.round(20*sizedRatio(model)));
    }
    if(!copy && (definition.type==='text' || definition.type==='section')){
        if(layout.bodySize)definition.fontSize=layout.bodySize;
        if(layout.bodyFont)definition.fontFamily=layout.bodyFont;
    }
    const layer = addLayer(model, definition);
    renderLayer(layer);
    select(layer);
    commit();
    layerElement(layer).scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

// Prefer the active section, then the results area. Skip text and previously
// placed illustrations so the next insert does not cover them by default.
function insertionBox(kind) {
    const { width, height } = model.canvas;
    const desired = Math.round({ text: 68, table: 154, image: 285, section: 220, chart:310, shape:115 }[kind]*sizedRatio(model));
    const visible = model.layers.filter(item => item.visible);
    const priority = item => item === selected ? 0 :
        /結果|検証|作品の概要/.test(item.heading) ? 1 : /改善案|方法/.test(item.heading) ? 2 : 3;
    const panels = visible.filter(item => item.type === 'section' && !item.summary)
        .sort((a, b) => priority(a) - priority(b) || b.height - a.height);
    const occupied = visible.filter(item => item.type !== 'section').map(layerBounds).sort(byTop);
    if (!panels.length) panels.push({ x: 0, y: 0, width, height, headingHeight: 0 });
    for (const panel of panels) {
        const inset = Math.round(panel.width * .04);
        const x = panel.x + inset;
        const w = panel.width - 2 * inset;
        let y = panel.y + panel.headingHeight + inset;
        const bottom = panel.y + panel.height - inset;
        if (panel.content) {
            const range = document.createRange();
            range.selectNodeContents(layerElement(panel).querySelector('.section-content'));
            y = Math.max(y, (range.getBoundingClientRect().bottom - paper.getBoundingClientRect().top) / zoom + 12);
        }
        for (const item of occupied) {
            if (item.x >= x + w || item.x + item.width <= x || item.y + item.height <= y) continue;
            if (item.y >= y + desired + 10) break;
            y = item.y + item.height + 12;
        }
        if (bottom - y >= desired) return { x, y, width: w, height: desired };
    }
    notify('空きが少ないため、重なりを確認して配置を調整してください。');
    return { x: Math.round(width * .16), y: Math.round(height * .16), width: Math.round(width * .58), height: desired };
}

function imagePicker(layer = null) {
    replaceImage = layer;
    $('imageUpload').click();
}

async function uploadImage(file) {
    if (!file) return;
    const generation = openGeneration;
    const target = replaceImage;
    replaceImage = null;
    try {
        if (!file.type.startsWith('image/')) throw Error();
        const src = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
        const img = new Image();
        img.src = src;
        await img.decode();
        if (generation !== openGeneration) return;
        if (target) {
            if (!model.layers.includes(target)) return;
            target.src = src;
            renderLayer(target);
            select(target);
            commit();
        } else {
            const box = insertionBox('image');
            const scale = Math.min(box.width / img.naturalWidth, box.height / img.naturalHeight);
            insert({ type: 'image', name: '画像', src, ...box,
                width: img.naturalWidth * scale, height: img.naturalHeight * scale });
        }
    } catch {
        notify('画像を読み込めません。PNGやJPEGのファイルを選んでください。');
    }
}

function editDirectly(child) {
    if (!child) return;
    child.contentEditable = 'plaintext-only';
    child.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(child);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
}

function pointerStart(event) {
    if (preview || viewport.classList.contains('panning') || !event.isPrimary || event.button !== 0 || event.target.isContentEditable) return;
    const element = event.target.closest('.poster-element');
    if (!element) return select(null);
    const layer = model.layers.find(l => l.id === element.dataset.layerId);
    const edge = tableEdge(event, layer);
    if(event.target.classList.contains('fixed-handle')) {toggleWidthLock();return;}
    const resize = event.target.dataset.resize;
    const field = event.target.closest('[data-field]') ||
        (layer.type === 'shape' && !event.target.closest('.edit-handle') && element.querySelector('.shape-text'));
    const wasSelected = layer === selected;
    if (!wasSelected) select(layer);
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, layer, element,
        start: { ...layer }, resize, field, wasSelected, moved: false, group:resize?null:groupMotion(layer),
        original:layer.type==='section'?snapshot(model):null };
    if (event.target.classList.contains('rotate-handle')) {
        const box = element.getBoundingClientRect();
        const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
        pointer.angle = (x, y) => Math.atan2(y - cy, x - cx) * 180 / Math.PI;
    }
    if (edge) {
        pointer.edge = edge;
        pointer.dimensions = tableDimensions(element.querySelector('table'));
        // Keep click events on the same cell for double-click auto-fit.
        event.target.setPointerCapture(event.pointerId);
    } else paper.setPointerCapture(event.pointerId);
}

function resizeRotated(layer, start, resize, dx, dy) {
    const radians = start.rotation * Math.PI / 180;
    const c = Math.cos(radians), s = Math.sin(radians);
    const horizontal = resize.includes('w') ? -1 : resize.includes('e') ? 1 : 0;
    const vertical = resize.includes('n') ? -1 : resize.includes('s') ? 1 : 0;
    // Measure the drag on the rotated axes, keeping the opposite edge anchored.
    layer.width = bound(Math.round(start.width + horizontal * (c * dx + s * dy)), 10, model.canvas.width);
    layer.height = bound(Math.round(start.height + vertical * (c * dy - s * dx)), 10, model.canvas.height);
    const dw = layer.width - start.width, dh = layer.height - start.height;
    layer.x = start.x + (c * horizontal * dw - s * vertical * dh - dw) / 2;
    layer.y = start.y + (s * horizontal * dw + c * vertical * dh - dh) / 2;
}

function pointerMove(event) {
    if (!pointer || pointer.id !== event.pointerId || pointer.layer.locked) return;
    const { start, layer, resize, element } = pointer;
    const dx = (event.clientX - pointer.x) / zoom;
    const dy = (event.clientY - pointer.y) / zoom;
    if (!pointer.moved && Math.hypot(dx, dy) * zoom < 4) return;
    if(pointer.group?.locked) {
        notify(fixedMemberMessage);
        pointer=null;
        return;
    }
    pointer.moved = true;
    if (pointer.edge) {
        sizeTablePart(layer, element, start, pointer.dimensions, pointer.edge, pointer.edge[0] === 'col' ? dx : dy);
        return;
    }
    if (pointer.angle) {
        const step = event.shiftKey ? 15 : 1;
        const delta = pointer.angle(event.clientX, event.clientY) - pointer.angle(pointer.x, pointer.y);
        layer.rotation = (Math.round((start.rotation + delta) / step) * step % 360 + 360) % 360;
        applyGeometry(element, layer);
        syncGeometry();
        return;
    }
    const fixed=lockedWidth(layer,model);
    if (resize && start.rotation) {
        resizeRotated(layer, start, resize, dx, dy);
    } else if (resize) {
        const left=resize.includes('w'), top=resize.includes('n');
        if (!fixed && (left||resize.includes('e'))) {
            layer.width=bound(start.width+(left?-dx:dx),10,left?start.x+start.width:model.canvas.width-start.x);
            if(left)layer.x=start.x+start.width-layer.width;
        }
        if(top||resize.includes('s')){
            layer.height=bound(start.height+(top?-dy:dy),10,top?start.y+start.height:model.canvas.height-start.y);
            if(top)layer.y=start.y+start.height-layer.height;
        }
    } else {
        if(!fixed) layer.x=start.x+dx;
        layer.y=start.y+dy;
    }
    constrain(layer,model.canvas);
    alignLayer(layer,start,resize,event.shiftKey || (resize && start.rotation),pointer.group?.items);
    pointer.group?.follow();
    if(layer.type==='section' && resize?.includes('s')) {
        const next=snapshot(pointer.original);
        const copy=next.layers.find(l=>l.id===layer.id);
        try {
            changeHeight(next,copy,layer.height);
            pointer.failure=null;
        } catch(error){
            pointer.failure=error.message;
            Object.assign(layer,start);
        }
        for(const l of next.layers) {
            const live=model.layers.find(item=>item.id===l.id);
            if(live!==layer){
                Object.assign(live,l);
                applyGeometry(layerElement(live),live);
            }
        }
    }
    if (layer.type==='section' && layer.width!==start.width) layer.tabWidth=layer.width;
    applyGeometry(element,layer);
    const heading=element.querySelector('.section-heading');
    if(heading)heading.style.width=Math.min(layer.tabWidth,layer.width)+'px';
    const image = element.querySelector('img');
    if (image) fitImage(image, layer);
    syncGeometry();
}

function pointerFinish(event) {
    if (!pointer || pointer.id !== event.pointerId) return;
    clearGuides();
    const { layer, moved, field, wasSelected, resize, start, original, failure, angle, group } = pointer;
    pointer = null;
    if(original && (event.type==='pointercancel'||failure)) {
        model=original;selected=model.layers.find(l=>l.id===layer.id);draw();
        if(failure)notify(failure);
        return;
    }
    if (event.type === 'pointercancel') {
        Object.assign(layer, start);
        group?.follow();
        renderLayer(layer);
        syncGeometry();
    } else if (moved) {
        if (angle) {
            constrain(layer, model.canvas);
            syncGeometry();
        }
        if (original && model.settings.layout.autoGap && !resize) {
            try{autoAdjust(model,false);}
            catch(e){
                model=original;selected=model.layers.find(l=>l.id===layer.id);
                draw();notify(e.message);return;
            }
            draw();
        } else {
            renderLayer(layer);
            updateList();
        }
        commit();
    } else if (layer.badge && !layer.src) {
        imagePicker(layer);
    } else if (wasSelected && field && !resize) {
        editDirectly(field);
    }
}

function shortcuts(event) {
    if (event.isComposing || document.querySelector('dialog[open]')) return;
    if (!$('draft').hidden) {
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
            event.preventDefault();
            $('backupDraft').click();
        }
        return;
    }
    if (model.deck && ['PageUp','PageDown'].includes(event.key) && (preview || event.altKey)) {
        event.preventDefault();
        changeSheet(model.pageIndex+(event.key==='PageUp'?-1:1));
        return;
    }
    if (model.peer && event.altKey && !event.ctrlKey && !event.metaKey && ['PageUp','PageDown'].includes(event.key)) {
        event.preventDefault();
        changeSheet(event.key==='PageUp'?0:1);
        $('sheet'+(model.pageIndex+1)).focus();
        return;
    }
    if (event.key === 'Escape') {
        if (preview) togglePreview();
        else if (viewport.classList.contains('panning')) panMode(false);
        else if (event.target.isContentEditable) event.target.blur();
        else if (document.body.classList.contains('focus')) toggleFocus();
        else select(null);
        return;
    }
    const modifier = event.metaKey || event.ctrlKey;
    if (modifier && event.key.toLowerCase() === 's') {
        event.preventDefault();
        saveProject();
        return;
    }
    if (!preview && modifier && !event.altKey && ['b','u'].includes(event.key.toLowerCase())
        && (event.target.isContentEditable || event.target.closest('#propertiesContent'))) {
        captureRange();
        if (rangeEdit) {
            event.preventDefault();
            styleRange(event.key.toLowerCase()==='b'?'bold':'underline');
        }
        return;
    }
    if (preview || event.target.isContentEditable || event.target.matches('select,input,textarea')) return;
    const key = event.key.toLowerCase();
    if (modifier && (key === 'z' || key === 'y')) {
        event.preventDefault();
        moveHistory(key === 'y' || event.shiftKey ? 1 : -1);
    }
    if (!selected) return;
    if (modifier && key==='d' && !event.altKey) {
        event.preventDefault();
        duplicateLayer(selected);
        return;
    }
    if (key === 'delete' || key === 'backspace') {
        event.preventDefault();
        deleteLayer(selected);
        return;
    }
    const dir = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[key];
    if (!dir || selected.locked) return;
    event.preventDefault();
    if (dir[0] && lockedWidth(selected,model)) return;
    const group=groupMotion(selected);
    if(group?.locked)return notify(fixedMemberMessage);
    selected.x += dir[0] * (event.shiftKey ? 10 : 1);
    selected.y += dir[1] * (event.shiftKey ? 10 : 1);
    constrain(selected, model.canvas);
    group?.follow();
    renderLayer(selected);
    updateList();
    syncGeometry();
    commit(selected.id + 'move');
}

function toggleFocus() {
    const focused = document.body.classList.toggle('focus');
    const button=$('focusBtn');
    button.setAttribute('aria-pressed',String(focused));
    button.title=focused?'パネル表示':'広く使う';
    button.setAttribute('aria-label',button.title);
    if(fit) fitPaper(fit);
}

function togglePreview() {
    if (preview && document.body.classList.contains('studio-viewer')) return;
    if (!preview) {
        previewOrigin={...viewPosition(),view:currentView,id:selected?.id,sheet:model.pageIndex,
            scroll:document.querySelector('.inspector').scrollTop};
        panMode(false);
        select(null);
    }
    preview = !preview;
    document.body.classList.toggle('preview', preview);
    paper.inert = preview;
    const button=$('previewBtn');
    button.lastChild.textContent=preview?'編集に戻る':'プレビュー';
    button.setAttribute('aria-pressed',String(preview));
    if (preview) return fitPaper();
    if (previewOrigin && previewOrigin.sheet===model.pageIndex) {
        if(previewOrigin.id) select(model.layers.find(l=>l.id===previewOrigin.id));
        showPanel(previewOrigin.view);
        restoreView(previewOrigin);
        document.querySelector('.inspector').scrollTop=previewOrigin.scroll;
    } else {
        // Closing the preview on the other sheet is also a sheet switch.
        if (otherView) restoreView(otherView);
        else fitPaper('width');
        otherView=previewOrigin;
    }
    previewOrigin=null;
}

function exportSettings() {
    const format = $('exportFormat').value;
    for (const button of all('[data-export]')) {
        button.setAttribute('aria-pressed',String(format===button.dataset.export));
    }
    if (!exportButton.hasAttribute('aria-busy')) {
        const target = !model.peer && !model.deck ? '' : ['pdf','pptx','canva'].includes(format) ? (model.deck?'全'+sheets().length+'枚を':'2枚とも') : (model.pageIndex + 1) + '枚目を';
        exportButton.textContent = target + 'ダウンロード';
    }
    const tips = {
        svg: '図形・グラフ・文字を拡大できます。',
        pptx: '用紙ごとに1スライドを作ります。文字・図形・表を編集できます。箱ひげ図や注記付きグラフなどは図形と文字に分かれます。',
        canva: 'ダウンロードした .pptx をCanvaにアップロードしてください。表やグラフは文字と図形に分かれます。フォントや配置が変わる場合があります。'
    };
    $('exportQuality').disabled = !!tips[format];
    $('qualityLabel').hidden = !!tips[format];
    if (tips[format]) {
        $('exportSize').textContent = tips[format];
        return 1;
    }
    const { width, height } = model.canvas;
    const scale = { low: 1, medium: 2, high: 4 }[$('exportQuality').value];
    const maxScale = Math.floor(Math.sqrt(33554432 / (width * height)));
    const factor = Math.min(scale, maxScale);
    const mm = paperMillimeters(model);
    $('exportSize').textContent = width * factor + ' × ' + height * factor + ' px　' +
        Math.round(width * factor * 25.4 / mm[0]) + ' dpi 相当' + (scale > factor ? '（用紙に合わせて調整）' : '') +
        (format==='pdf'?'。原寸で印刷するときは、用紙サイズを合わせて倍率を100%にします。':'');
    return factor;
}

function measurePrintIssues(pages) {
    const host = $('printSheets');
    // Measure the same unscaled, visible layers used for printing, including the other sheet.
    try {
        buildPrintedPages(pages);
        host.classList.add('render-export');
        return [...host.querySelectorAll('.canvas')].flatMap((canvas, index) =>
            printIssues(canvas, pages[index], index));
    } finally {
        host.classList.remove('render-export');
        host.replaceChildren();
    }
}

function showExport() {
    $('notification').hidden = true;
    const review = inspectPoster();
    const list = $('exportIssues');
    const prefix = i => model.peer || model.deck ? (i + 1) + '枚目　' : '';
    list.replaceChildren();
    for (const issue of review.printIssues) {
        const button = document.createElement('button');
        const row = document.createElement('span');
        const subject = document.createElement('strong');
        subject.textContent = prefix(issue.sheet) + issue.label;
        row.append(subject, '　' + issue.problem);
        button.append(row);
        button.onclick = () => editIssue(issue);
        list.append(button);
    }
    $('printBtn').textContent = model.deck ? '全'+sheets().length+'枚を印刷・PDF保存' : model.peer ? '2枚とも印刷・PDF保存' : '印刷・PDF保存';
    $('exportPaper').textContent = $('paperInfo').textContent + (model.peer ? '　全2枚' : '');
    const update = () => {
        updateExportReview(review);
        exportSettings();
    };
    $('exportFormat').onchange = update;
    update();
    exportDialog.showModal();
    exportDialog.scrollTop = 0;
}

async function exportPoster() {
    const button = exportButton;
    const format = $('exportFormat').value;
    button.setAttribute('aria-busy','true');
    button.disabled = true;
    button.textContent = '出力中…';
    try {
        if (format === 'pptx' || format === 'canva') {
            download(await editablePresentation(format), 'pptx');
            $('exportModal').close();
            return;
        }
        if (format==='svg'){
            await document.fonts.ready;
            download(exportSVG(paper,model.canvas.width,model.canvas.height,model.canvas.background),'svg');
            exportDialog.close();
            return;
        }
        if (!window.html2canvas || (format === 'pdf' && !window.jspdf)) {
            throw Error('出力機能を読み込めません。通信環境を確認するか「印刷」を使ってください。');
        }
        await document.fonts.ready;
        const { width, height } = model.canvas;
        if(format==='pdf' && (model.peer || model.deck)) {
            await saveTwoPagePDF(exportSettings());
            exportDialog.close();
            return;
        }
        await prepareImages(paper);
        const canvas = await html2canvas(paper, {
            scale: exportSettings(), width, height, logging: false, backgroundColor: null,
            onclone(doc) {
                const copy = doc.getElementById('posterCanvas');
                doc.body.replaceChildren(copy);
                copy.style.transform = 'none';
                copy.classList.remove('grid');
                copy.querySelectorAll('[data-prompt]').forEach(node=>node.removeAttribute('data-prompt'));
                copy.querySelectorAll('.edit-handle, .empty-badge').forEach(node => node.remove());
                copy.querySelectorAll('.selected').forEach(node => node.classList.remove('selected'));
            }
        });
        if (format === 'pdf') {
            const mm = paperMillimeters(model);
            const pdf = new window.jspdf.jsPDF({
                orientation: width > height ? 'landscape' : 'portrait', unit: 'mm', format: mm
            });
            pdf.addImage(canvas, 'PNG', 0, 0, ...mm, undefined, 'FAST');
            download(pdf.output('blob'), 'pdf');
        } else {
            const blob = await new Promise(resolve => canvas.toBlob(resolve, format === 'jpg' ? 'image/jpeg' : 'image/png', .95));
            if (!blob) throw Error('画像を保存できません。解像度を下げてください。');
            download(blob, format);
        }
        exportDialog.close();
    } catch (error) {
        $('exportWarning').textContent = '出力できませんでした。' + error.message;
    } finally {
        button.removeAttribute('aria-busy');
        button.disabled = false;
        exportSettings();
    }
}

function updateMobile() {
    const host = mobile.matches ? $('mobileLayers') : document.querySelector('.layer-panel');
    host.append($('layerBrowser'));
    if (!mobile.matches && currentView === 'layers') showPanel('paper');
    $('actionHint').textContent = mobile.matches ? '文字を2回タップで編集' : '文字をダブルクリックで編集';
}

function bindControls() {
    setupWorkbench();
    bindType();bindBulk();bindEditor();
    $('addChartBtn').onclick=()=>insert({type:'chart',name:'グラフ',chartType:'bar',boxMode:'raw',chartTitle:'',
        chartData:chartSample({chartType:'bar'}),color:'#145a87',fontSize:Math.round(19*sizedRatio(model)),...insertionBox('chart')});
    $('addShapeBtn').onclick=()=>insert({type:'shape',name:'図形',shape:'rect',rotation:0,strokeWidth:4,
        text:'',textColor:ink,fontSize:Math.round(20*sizedRatio(model)),color:'#145a87',backgroundColor:'#dceeff',...insertionBox('shape')});
    bindTemplatePicker();
    bindSlides();
    $('studioGuideBtn').hidden = studioMode;
    $('studioGuideBtn').onclick = () => $('studioGuide').showModal();
    $('downloadForStudio').onclick = saveProject;
    all('[data-view]').forEach(button => button.onclick = () => showPanel(button.dataset.view));
    $('saveProjectBtn').onclick = saveProject;
    $('importBtn').onclick = () => $('projectImport').click();
    $('projectImport').onchange = async e => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file) return;
        try {
            await openProject(JSON.parse(await file.text()));
        } catch {
            notify('作品の読み込みに失敗しました。ファイルを確認してください。');
        }
    };
    $('projectTitle').oninput = e => {
        model.metadata.title = e.target.value;
        commit('title');
    };
    $('addTextBtn').onclick = () => insert({
        type: 'text', text: 'テキストを入力', fontSize: 24, fontWeight: 'normal',
        textAlign: 'left', color: ink, ...insertionBox('text')
    });
    $('addSectionBtn').onclick = () => openInsert();
    all('[data-element]').forEach(button => button.onclick = () => {
        $('sectionDialog').close();
        const type = button.dataset.element;
        if (type === 'title' || type === 'affiliation') {
            const title = type === 'title';
            const box = insertionBox('text');
            insert({
                ...box, type, name: button.textContent, height: title ? 100 : 60,
                text: title ? '研究タイトル' : '発表者名・所属',
                textAlign: 'center', fontSize: title ? 36 : 24, fontWeight: 'bold',
                color: title ? sharedColors(model).headingColor : ink,
                backgroundColor: title ? sharedColors(model).headingBackgroundColor : '#ffffff'
            });
            return;
        }
        const box = insertionBox('section');
        const heading = type === 'custom' ? '見出し' : button.textContent;
        const [side,id]=$('insertAnchor').value.split(':');
        if(id) return editBlock(p=>insertSection(p,p.layers.find(l=>l.id===id),side==='before',heading));
        const ratio=sizedRatio(model);
        insert({type:'section',heading,content:'',...box,tabWidth:box.width,headingHeight:Math.round(54*ratio),
            fontSize:Math.round(21*ratio),headingSize:Math.round(25*ratio),...sharedColors(model)});
    });
    $('addTableBtn').onclick = () => insert({
        type: 'table', name: '表', ...insertionBox('table'), tableData: '項目,値\nA,12\nB,18', fontSize: 20, headingBackgroundColor: navy
    });
    $('addImageBtn').onclick = () => imagePicker();
    $('imageUpload').onchange = e => { uploadImage(e.target.files[0]); e.target.value = ''; };
    $('posterSize').onchange = updateSize;
    $('customWidth').oninput = $('customHeight').oninput = updateSize;
    all('[name=orientation]').forEach(input => input.onchange = () => {
        sharedEdit(p=>{
            p.settings.layout.orientation=input.value;
            const {width,height}=p.canvas;
            resizePaper(p,height,width);
            if (p.settings.layout.margin!=null) insetPoster(p,p.settings.layout.margin);
        });
        draw();
        fitPaper();
        commit();
    });
    $('bgColor').oninput = e => {
        model.canvas.background = paper.style.backgroundColor = e.target.value;
        commit('bg');
    };
    const arrange = () => {
        const previous = snapshot(model);
        model.settings.layout.columns = Number(document.querySelector('[name=columns]:checked').value);
        model.settings.layout.columnGap = Number($('columnGap').value);
        try {
            arrangeSections(model);
            draw();
            commit();
        } catch (error) {
            model = previous;
            selected = null;
            draw();
            notify(error.message);
        }
    };
    all('[name=columns]').forEach(input => input.onchange = arrange);
    $('columnGap').onchange = arrange;
    $('columnGap').oninput = () => { $('gapValue').textContent = $('columnGap').value; };
    for (const [id, key] of Object.entries({ magneticEnabled: 'enabled', gridGuidesEnabled: 'showGuides', gridSize: 'gridSize', snapDistance: 'snapDistance' })) {
        $(id).oninput = e => {
            model.settings.grid[key] = e.target.type === 'checkbox' ? e.target.checked : e.target.valueAsNumber;
            syncPaper();
            commit(id);
        };
    }
    $('panBtn').onclick = () => panMode(!viewport.classList.contains('panning'));
    let panStart;
    viewport.addEventListener('pointerdown', event => {
        if (!viewport.classList.contains('panning') || event.pointerType !== 'mouse') return;
        viewport.setPointerCapture(event.pointerId);
        panStart = { x: event.clientX + viewport.scrollLeft, y: event.clientY + viewport.scrollTop };
        event.preventDefault();
    });
    viewport.addEventListener('pointermove', event => {
        if (!panStart) return;
        viewport.scrollLeft = panStart.x - event.clientX;
        viewport.scrollTop = panStart.y - event.clientY;
    });
    viewport.addEventListener('lostpointercapture', () => { panStart = null; });
    $('zoomInBtn').onclick = () => zoomBy(1.25);
    $('zoomOutBtn').onclick = () => zoomBy(.8);
    $('fitToScreenBtn').onclick = () => fitPaper();
    $('fitWidthBtn').onclick = () => fitPaper('width');
    $('focusBtn').onclick = toggleFocus;
    $('undoBtn').onclick = () => moveHistory(-1);
    $('redoBtn').onclick = () => moveHistory(1);
    $('previewBtn').onclick = togglePreview;
    $('exportBtn').onclick = showExport;
    for (const button of all('[data-export]')) {
        button.onclick=()=>{
            $('exportFormat').value=button.dataset.export;
            if (button.dataset.export==='pdf') $('exportQuality').value='high';
            $('exportFormat').dispatchEvent(new Event('change'));
        };
    }
    $('preflightBtn').onclick = showPreflight;
    $('reviewExport').onclick = () => {
        $('exportModal').close();
        showPreflight();
    };
    $('exportQuality').onchange = exportSettings;
    $('cancelExport').onclick = () => $('exportModal').close();
    $('confirmExport').onclick = exportPoster;
    $('printBtn').onclick = () => {
        exportDialog.close();
        window.print();
    };
    paper.addEventListener('pointerdown', pointerStart);
    paper.addEventListener('pointermove', pointerMove);
    paper.addEventListener('pointerup', pointerFinish);
    paper.addEventListener('pointercancel', pointerFinish);
    viewport.addEventListener('pointerdown', e => {
        if (e.target === viewport && !viewport.classList.contains('panning')) select(null);
    });
    document.addEventListener('keydown', shortcuts);
    // Fitting can itself resize the toolbar and canvas. Wait until the next frame.
    new ResizeObserver(() => {
        if (fit) requestAnimationFrame(() => { if (fit) fitPaper(fit); });
    }).observe(viewport);
    mobile.addEventListener('change', updateMobile);
    updateMobile();
}

function init() {
    bindControls();
    replaceProject(model, false);
    showEntryGuides();
    projectHistory.push({ state: snapshot(model) });
    historyIndex = 0;
    savedState = projectHistory[0];
    updateHistory();
    // The Studio integration owns persistence and access checks. A standalone
    // tab's recovery copy must never become a shared document.
    if (studioMode) return;
    let pendingDraft, draftExtension='eposter';
    try {
        pendingDraft = sessionStorage.getItem(draftKey);
        if (pendingDraft) {
            $('draft').hidden = false;
            document.querySelector('main').inert = true;
            document.querySelector('header').inert = true;
            try {
                const data = JSON.parse(pendingDraft);
                if(Array.isArray(data.deck)){
                    draftExtension='epresent';
                    $('backupDraft').textContent='ファイルで保存（.epresent）';
                }
                $('draftName').textContent = typeof data.metadata?.title === 'string' && data.metadata.title.trim()
                    ? data.metadata.title.slice(0, 100) : '無題のポスター';
                const count = data.layers.length + (data.peer?.layers.length || 0) + (data.deck||[]).reduce((n,s)=>n+s.layers.length,0);
                const sheets = data.deck ? 'スライド'+(data.deck.length+1)+'枚' : data.peer ? `用紙2枚（${data.pageIndex + 1}枚目を編集中）` : '用紙1枚';
                const elements = document.createElement('span');
                elements.textContent = `配置した要素 ${count}点`;
                $('draftInfo').replaceChildren(sheets, elements);
            } catch {
                $('draftName').textContent = '作品情報を読み取れません';
                $('draftInfo').textContent = '破棄する前に元のデータをファイルに保存できます。';
            }
            $('restoreDraft').focus();
        }
    } catch {
        $('saveStatus').textContent = 'このタブでは一時保存できません';
    }
    $('backupDraft').onclick = () => {
        try {
            // Keep the original bytes available even when an image cannot be decoded.
            download(new Blob([pendingDraft], { type: 'application/json' }), draftExtension, $('draftName').textContent);
            $('draftStatus').textContent = 'ダウンロードを開始しました。保存先を確認してください。';
        } catch {
            $('draftStatus').textContent = 'ダウンロードできません。空き容量と設定を確認してください。';
        }
    };
    function dismiss() {
        pendingDraft = null;
        $('draft').hidden = true;
        document.querySelector('main').inert = false;
        document.querySelector('header').inert = false;
    }
    $('restoreDraft').onclick = async () => {
        try {
            await openProject(JSON.parse(pendingDraft), true);
            if ($('draft').hidden) dismiss();
        } catch {
            notify('一時保存データを開けませんでした。');
        }
    };
    $('discardDraft').onclick = () => {
        if (!confirm('このタブの一時保存を破棄しますか？')) return;
        try { sessionStorage.removeItem(draftKey); } catch { notify('一時保存を消去できませんでした。'); }
        dismiss();
    };
    window.addEventListener('pagehide', () => { if (lastEdit || historyIndex > 0) persistDraft(); });
    window.addEventListener('beforeunload', event => {
        if (projectHistory[historyIndex] !== savedState) {
            persistDraft();
            event.preventDefault();
            event.returnValue = true;
        }
    });
}

init();
