'use strict';

const $ = id => document.getElementById(id);
const all = selector => [...document.querySelectorAll(selector)];
const paper = $('posterCanvas');
const exportDialog = /** @type {HTMLDialogElement} */ ($('exportModal'));
const exportButton = /** @type {HTMLButtonElement} */ ($('confirmExport'));
const viewport = document.querySelector('.canvas-wrapper');
const mobile = matchMedia('(max-width: 820px)');
const draftKey = 'easyPoster.work.v2';
const projectHistory = [];
const labels = { title: '題名', affiliation: '所属・班', text: '文字', section: '項目', image: '画像', table: '表', shape:'図形', chart:'グラフ' };
let model = newPoster();
let selected = null;
let zoom = 1;
let fit = true;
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
    const now = Date.now();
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
    const previousSheet = model.pageIndex;
    model = next;
    selected = null;
    pointer = null;
    lastEdit = null;
    $('projectTitle').value = model.metadata.title;
    draw();
    showPanel('paper');
    fitPaper();
    if (addHistory) commit(null, previousSheet);
}

function moveHistory(direction) {
    const index = historyIndex + direction;
    if (!projectHistory[index]) return;
    const next = snapshot(projectHistory[index].state);
    const sheet = direction < 0 ? projectHistory[historyIndex].undoSheet : next.pageIndex;
    const id = sheet === model.pageIndex ? selected?.id : null;
    const view = currentView;
    const previousZoom = !fit && next.canvas.width === model.canvas.width &&
        next.canvas.height === model.canvas.height ? zoom : null;
    historyIndex = index;
    replaceProject(onSheet(next, sheet), false);
    if (previousZoom) {
        fit = false;
        setZoom(previousZoom);
    }
    if (id) select(model.layers.find(layer => layer.id === id));
    if(view==="bulk") showPanel(view);
    updateHistory();
    scheduleDraft();
}

function saveProject() {
    try {
        download(new Blob([JSON.stringify(model)], { type: 'application/json' }), 'eposter');
        savedState = projectHistory[historyIndex];
        notify('作品ファイルのダウンロードを開始しました。保存先を確認してください。');
    } catch {
        notify('作品を保存できません。空き容量とダウンロード設定を確認してください。');
    }
}

async function openProject(data, recovery = false) {
    const generation = openGeneration;
    const before = projectHistory[historyIndex];
    try {
        const repairs = {overlap:false};
        const next = parsePoster(data, false, repairs);
        for (const layer of [...next.layers,...(next.peer?.layers||[])]) {
            if (layer.type === 'image' && layer.src) {
                const img = new Image();
                img.src = layer.src;
                await img.decode();
            }
        }
        if (generation !== openGeneration || before !== projectHistory[historyIndex]) {
            notify('編集中のため読み込みを中止しました。もう一度開いてください。');
            return;
        }
        if (!recovery && before !== savedState && !confirm('編集内容を置き換えますか？「戻す」で復元できます。')) return;
        $('draft').hidden = true;
        replaceProject(next);
        if (!recovery && !repairs.overlap) savedState = projectHistory[historyIndex];
        notify(repairs.overlap ? '重なった部分の書式を外して開きました。確認して作品を保存してください。' : '作品を開きました');
    } catch {
        notify('作品の読み込みに失敗しました。ファイルや画像を確認してください。');
    }
}

function startTemplate(template) {
    if (projectHistory[historyIndex] !== savedState && !confirm('新しい作品に切り替えますか？「戻す」で復元できます。')) return;
    $('newDialog').close();
    replaceProject(newPoster(template));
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
    all('#templateChoices button').forEach(btn => btn.classList.toggle('active', btn.dataset.template === template));
    const mm = paperMillimeters(model);
    $('paperInfo').textContent = sizes[size] ? size.toUpperCase() + '　' + mm.join(' × ') + ' mm' : width + ' × ' + height + ' px';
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
    $('panBtn').textContent = on ? '移動を終了' : '紙面を移動';
}

function setZoom(value) {
    zoom = bound(value, .04, 4);
    const area = paper.parentElement;
    area.style.width = model.canvas.width * zoom + 'px';
    area.style.height = model.canvas.height * zoom + 'px';
    paper.style.transform = 'scale(' + zoom + ')';
    paper.style.setProperty('--handle', (mobile.matches ? 22 : 11) / zoom + 'px');
    paper.style.setProperty('--line-width', 2 / zoom + 'px');
    $('zoomValue').textContent = Math.round(zoom * 100) + '%';
    $('panBtn').hidden = preview || (model.canvas.height * zoom <= viewport.clientHeight - 24 &&
        model.canvas.width * zoom <= viewport.clientWidth - 24);
    if ($('panBtn').hidden) panMode(false);
}

function fitPaper() {
    fit = true;
    setZoom(Math.min((viewport.clientWidth - 28) / model.canvas.width, (viewport.clientHeight - 28) / model.canvas.height, 1));
}

function zoomBy(factor) {
    fit = false;
    const center = selected || { x: 0, y: 0, ...model.canvas };
    setZoom(zoom * factor);
    viewport.scrollLeft = zoom * (center.x + center.width / 2) - viewport.clientWidth / 2;
    viewport.scrollTop = zoom * (center.y + center.height / 2) - viewport.clientHeight / 2;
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
        hint.hidden = model.layers.length > 0 && !hasDefaultTitle;
        hint.textContent = model.layers.length === 0
            ? '「＋ 項目」から「題名」を選び、研究のタイトルを入力します。'
            : '「研究タイトル」を選んで題名を入力し、各欄に本文を入れます。';
    }
    $('propertiesPanel').hidden = view !== 'edit';
    $('mobileLayers').hidden = view !== 'layers';
    all('[data-view]').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.view === view)));
    document.querySelector('.inspector').scrollTop = 0;
}

function nameOf(layer) {
    if (layer.type === 'section') return layer.heading || '項目';
    if (layer.type === 'text') return layer.text.trim() || '文字';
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
    if(layer.type==='shape') el.append(shapeGraphic(layer));
    else if(layer.type==='chart') {
        try { body.append(chartGraphic(layer,h,layout)); }
        catch(error) { body.textContent=error.message; body.classList.add('chart-error'); }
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
            el.textContent = '＋校章';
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
    const existing = dest===paper ? layerElement(layer) : null;
    if (existing) existing.replaceWith(el);
    else dest.append(el);
    if (dest===paper && layer === selected) markSelected(el, layer);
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

function tableOverlap(canvas, body) {
    // A table can fit its own frame while hiding text in another layer.
    // Compare the printed cells and caption with headings and occupied lines,
    // leaving unused space in a section available for figures.
    const box = body.closest('.table').getBoundingClientRect();
    const bottom = Math.min(box.bottom, body.querySelector('table').getBoundingClientRect().bottom);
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
    for (const el of canvas.querySelectorAll('[data-field], .graphic-caption, .table .graphic-body, .chart .graphic-body')) {
        if (!el.clientWidth) continue;
        const id = el.closest('.poster-element').dataset.layerId;
        const layer = layers.get(id);
        let field, problem;
        if (el.classList.contains('chart-error')) {
            field = 'chartData';
            problem = el.textContent;
        } else if (el.matches('.chart .graphic-body')) {
            // SVG clips long labels internally without changing the HTML scroll width.
            const svg = el.querySelector('svg');
            const outside = [...svg.querySelectorAll('text')].find(text => {
                const box = text.getBBox();
                return box.x < -1 || box.x + box.width > svg.viewBox.baseVal.width + 1;
            });
            if (!outside) continue;
            const title = outside === svg.querySelector('text') && layer.chartTitle;
            field = title ? 'chartTitle' : 'chartData';
            problem = (title ? '見出し' : 'グラフの文字') + 'が枠外です';
        } else if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) {
            field = el.dataset.field || (el.matches('.graphic-caption') ? 'caption' : 'tableData');
            problem = fields[field] + 'が枠外です';
        } else if (el.matches('.table .graphic-body')) {
            const overlap = tableOverlap(canvas, el);
            if (!overlap) continue;
            const heading = overlap.closest('.section-element').querySelector('.section-heading');
            field = 'tableData';
            problem = '「' + heading.textContent.trim().replace(/\n/g,' ').slice(0,24) + '」の' + fields[overlap.dataset.field] + 'と重なっています';
        } else continue;
        const label = (layer.number || nameOf(layer)).trim().slice(0, 24);
        issues.push({sheet, id, field, label, problem});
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
    const input = $('propertiesContent').querySelector('[data-key="' + issue.field + '"]');
    if (!(input instanceof HTMLElement)) return;
    input.focus({preventScroll:true});
    input.scrollIntoView({block:'center'});
}

function checkOverflow() {
    const issues = printIssues(paper, model, model.pageIndex || 0);
    const warning = $('overflowWarning');
    warning.hidden = !issues.length;
    warning.textContent = issues.length === 1 ? issues[0].problem : issues.length + 'か所を確認';
    warning.onclick = issues.length ? () => editIssue(issues[0]) : null;
    updateFitButton();
}

function updateFitButton() {
    const button = $('fitContent');
    if (!button) return;
    const body = layerElement(selected).querySelector('.section-content');
    button.hidden = !body.clientHeight || body.scrollHeight <= body.clientHeight + 1;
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

function markSelected(element, layer) {
    element.classList.add('selected');
    if (layer.locked) return;
    for (const pos of ['nw', 'ne', 'sw', 'se','n','s','w','e']) {
        const handle = document.createElement('span');
        handle.className = 'resize-handle ' + pos;
        handle.dataset.resize = pos;
        if (lockedWidth(layer,model) && (pos==='w'||pos==='e')) {
            handle.classList.add('fixed-handle');
            handle.title='クリックして横幅の固定を解除';
        }
        element.append(handle);
    }
}

function select(layer) {
    if (preview) return;
    paper.querySelector('.selected')?.classList.remove('selected');
    paper.querySelectorAll('.resize-handle').forEach(handle => handle.remove());
    selected = layer || null;
    if (selected) markSelected(layerElement(selected), selected);
    updateList();
    renderProperties();
    showPanel(selected ? 'edit' : 'paper');
}

function updateList() {
    const host = $('layersList');
    host.replaceChildren();
    for (const layer of model.layers) {
        const row = document.createElement('div');
        row.className = 'layer-item';
        row.classList.toggle('active', selected === layer);
        row.classList.toggle('muted', !layer.visible);
        const action = (name, label, handler) => {
            const button = document.createElement('button');
            button.className = name;
            button.textContent = label;
            button.title = name==='layer-name' ? label : label + ' ' + nameOf(layer);
            button.addEventListener('click', handler);
            row.append(button);
        };
        action('layer-name', nameOf(layer), () => select(layer));
        action('visibility-btn', layer.visible ? '隠す' : '表示', () => {
            layer.visible = !layer.visible;
            renderLayer(layer);
            updateList();
            commit();
        });
        action('delete-btn', '削除', () => deleteLayer(layer));
        host.append(row);
    }
    if (!model.layers.length) host.textContent = '文字や図表を追加してください。';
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
    host.append(heading);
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
        }
        if (kind === 'color') label.className = 'swatch';
        input.id = id;
        input.dataset.key = key;
        if (['width','x'].includes(key)) input.disabled=lockedWidth(layer,model)||!!layer.locked;
        if (['height','y'].includes(key) && layer.locked) input.disabled=true;
        input.value = layer[key] ?? '';
        input.oninput = () => {
            if (kind === 'number' && (!input.value || !input.checkValidity())) return;
            if (key==='height' && layer.type==='section') return;
            if (['text','heading','content','tableData','number','caption'].includes(key)) editText(layer,key,input.value);
            else layer[key] = kind === 'number' ? input.valueAsNumber : input.value;
            if (key === 'width' && layer.type === 'section' && !layer.summary) layer.tabWidth = layer.width;
            constrain(layer, model.canvas);
            renderLayer(layer);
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
    }
    if (layer.type === 'image') {
        action(layer.src ? '画像を差し替える' : '校章の画像を選ぶ', () => imagePicker(layer));
    } else if (layer.type === 'table') {
        const hint=document.createElement('p');
        hint.className='howto'; hint.textContent='列の境界をダブルクリックすると幅、行の境界なら高さを内容に合わせます。';
        host.append(hint);
        action('表全体を内容に合わせる',()=>fitTable(layer,'all'));
        field('tableData', '表のデータ（タブまたはカンマ区切り）', 'textarea');
        field('fontSize', '文字サイズ', 'number');
        field('headingBackgroundColor', '見出しの色', 'color');
    } else if (layer.type === 'section') {
        const row=group();
        action('1列にする',()=>{
            if(bandAt(model,layer).full)return notify('すでに全幅の項目です。');
            editBlock(p=>fullRow(p,p.layers.find(l=>l.id===layer.id)),layer.id);
        },row);
        action('この下に挿入',()=>openInsert(layer),row);
        action('この上に挿入',()=>openInsert(layer,true));
        action('一括設定',()=>showPanel('bulk'));
        field('heading', '見出し', 'textarea', 'sectionHeading');
        field('content', '本文', 'textarea', 'sectionContent');
        if (!layer.locked) {
            const fitButton = action('本文に合わせて高さを広げる', () => fitSectionContent(layer));
            fitButton.id = 'fitContent';
            updateFitButton();
        }
        const fonts = group();
        field('headingSize', '見出しサイズ', 'number', 'headingSize', fonts);
        field('fontSize', '本文サイズ', 'number', 'fontSize', fonts);
        field('headingBackgroundColor', '見出しの背景', 'color');
        field('headingColor', '見出しの文字', 'color');
        field('contentColor', '本文の文字', 'color');
    } else if (layer.type === 'shape') {
        field('shape','図形','select','shape',host,{rect:'四角形',ellipse:'楕円',triangle:'三角形',line:'直線',arrow:'矢印'});
        field('color','線の色','color','strokeColor');
        field('strokeWidth','線の太さ','number');
        field('backgroundColor','塗りの色','color');
        action(layer.noFill?'塗りを戻す':'塗りなし',()=>{layer.noFill=!layer.noFill;draw();commit();});
    } else if (layer.type === 'chart') {
        field('chartType','種類','select','chartType',host,{bar:'棒グラフ',line:'折れ線グラフ'});
        field('chartTitle','グラフ内の見出し・単位','text');
        field('chartData','区分と数値（1行目は列名）','textarea');
        field('color','グラフの色','color','chartColor');
        field('fontSize','文字サイズ','number');
    } else {
        field('text', '内容', 'textarea', 'textContent');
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
        field('number','図表番号','text','figureNumber');
        field('caption','キャプション','text');
    }
    if(['table','shape','chart'].includes(layer.type))
        action('この要素をSVGで保存',()=>{clearGuides();download(exportSVG(layerElement(layer),layer.width,layer.height),'svg');});
    if (layer.type==='section'||layer.type==='title')
        action(lockedWidth(layer,model)?'横幅の固定を解除':'横幅を固定',toggleWidthLock);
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
    action('複製', () => insert({ ...layer, x: layer.x + 20, y: layer.y + 20 }), tools);
    action(layer.locked ? '固定解除' : '位置を固定', () => {
        layer.locked = !layer.locked;
        select(layer);
        commit();
    }, tools);
    action('選択を解除', () => select(null));
    action('削除', () => deleteLayer(layer));
}

function syncGeometry() {
    if (!selected) return;
    for (const input of all('#propertiesContent input[type=number]')) input.value = selected[input.dataset.key];
}

function insert(definition) {
    const layout=model.settings.layout;
    if(definition.type==='table'){
        const palette=sharedColors(model);
        definition.headingBackgroundColor=palette.headingBackgroundColor;
        definition.headingColor=palette.headingColor;
        definition.fontFamily=layout.tableFont||font;
        definition.fontSize=layout.tableSize||Math.max(6,Math.round(20*sizedRatio(model)));
    }
    if(definition.type==='text' || definition.type==='section'){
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
    const priority = item => item === selected ? 0 : /結果|検証|改善案|方法/.test(item.heading) ? 1 : 2;
    const panels = visible.filter(item => item.type === 'section' && !item.summary)
        .sort((a, b) => priority(a) - priority(b) || b.height - a.height);
    const occupied = visible.filter(item => item.type !== 'section').sort((a, b) => a.y - b.y);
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
    if(event.target.closest('table') && tableEdge(event,layer))return;
    if(event.target.classList.contains('fixed-handle')) {toggleWidthLock();return;}
    const resize = event.target.dataset.resize;
    const field = event.target.closest('[data-field]');
    const wasSelected = layer === selected;
    if (!wasSelected) select(layer);
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, layer, element,
        start: { ...layer }, resize, field, wasSelected, moved: false, original:layer.type==='section'?snapshot(model):null };
    paper.setPointerCapture(event.pointerId);
}

function pointerMove(event) {
    if (!pointer || pointer.id !== event.pointerId || pointer.layer.locked) return;
    const { start, layer, resize, element } = pointer;
    const dx = (event.clientX - pointer.x) / zoom;
    const dy = (event.clientY - pointer.y) / zoom;
    if (!pointer.moved && Math.hypot(dx, dy) * zoom < 4) return;
    pointer.moved = true;
    const fixed=lockedWidth(layer,model);
    if (resize) {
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
    alignLayer(layer,start,resize,event.shiftKey);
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
    const { layer, moved, field, wasSelected, resize, start, original, failure } = pointer;
    pointer = null;
    if(original && (event.type==='pointercancel'||failure)) {
        model=original;selected=model.layers.find(l=>l.id===layer.id);draw();
        if(failure)notify(failure);
        return;
    }
    if (event.type === 'pointercancel') {
        Object.assign(layer, start);
        renderLayer(layer);
        syncGeometry();
    } else if (moved) {
        if (original && model.settings.layout.autoGap && !resize) {
            try{autoAdjust(model,false);}
            catch(e){
                model=original;selected=model.layers.find(l=>l.id===layer.id);
                draw();notify(e.message);return;
            }
            draw();
        } else renderLayer(layer);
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
    if (key === 'delete' || key === 'backspace') {
        event.preventDefault();
        deleteLayer(selected);
        return;
    }
    const dir = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[key];
    if (!dir || selected.locked) return;
    event.preventDefault();
    if (dir[0] && lockedWidth(selected,model)) return;
    selected.x += dir[0] * (event.shiftKey ? 10 : 1);
    selected.y += dir[1] * (event.shiftKey ? 10 : 1);
    constrain(selected, model.canvas);
    renderLayer(selected);
    syncGeometry();
    commit(selected.id + 'move');
}

function toggleFocus() {
    const focused = document.body.classList.toggle('focus');
    $('focusBtn').textContent = focused ? 'パネル表示' : '広く使う';
    fitPaper();
}

function togglePreview() {
    if (!preview) select(null);
    preview = !preview;
    document.body.classList.toggle('preview', preview);
    paper.inert = preview;
    $('previewBtn').textContent = preview ? '編集に戻る' : 'プレビュー';
    $('previewBtn').setAttribute('aria-pressed', preview);
    fitPaper();
}

function exportSettings() {
    const format = $('exportFormat').value;
    const svg = format === 'svg';
    if (!exportButton.disabled) {
        const target = !model.peer ? '' : format === 'pdf' ? '2枚とも' : (model.pageIndex + 1) + '枚目を';
        exportButton.textContent = target + 'ダウンロード';
    }
    $('exportQuality').disabled=svg;
    if(svg){$('exportSize').textContent='図形・グラフ・文字を拡大できます。';return 1;}
    const { width, height } = model.canvas;
    const scale = { low: 1, medium: 2, high: 4 }[$('exportQuality').value];
    const maxScale = Math.floor(Math.sqrt(33554432 / (width * height)));
    const factor = Math.min(scale, maxScale);
    const mm = paperMillimeters(model);
    $('exportSize').textContent = width * factor + ' × ' + height * factor + ' px　' +
        Math.round(width * factor * 25.4 / mm[0]) + ' dpi 相当' + (scale > factor ? '（用紙に合わせて調整）' : '');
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
    const warnings = [];
    const list = $('exportIssues');
    const pages = sheets();
    const prefix = i => model.peer ? (i + 1) + '枚目　' : '';
    list.replaceChildren();
    pages.forEach((page, i) => {
        if (!page.layers.some(l => l.visible && !(l.badge && !l.src))) warnings.push(prefix(i) + '空白の用紙です。');
    });
    for (const issue of measurePrintIssues(pages)) {
        const button = document.createElement('button');
        button.textContent = prefix(issue.sheet) + issue.label + '　' + issue.problem;
        button.onclick = () => editIssue(issue);
        list.append(button);
    }
    if (list.childElementCount) warnings.push('印刷前に確認してください。項目を選ぶと編集に戻れます。');
    if (!$('sizeError').hidden) warnings.push('用紙サイズは変更前の寸法です。');
    $('exportWarning').textContent = warnings.join(' ');
    $('printBtn').textContent = model.peer ? '2枚とも印刷・PDF保存' : '印刷・PDF保存';
    $('exportPaper').textContent = $('paperInfo').textContent + (model.peer ? '　全2枚' : '');
    exportSettings();
    exportDialog.showModal();
    exportDialog.scrollTop = 0;
}

async function exportPoster() {
    const button = exportButton;
    const format = $('exportFormat').value;
    button.disabled = true;
    button.textContent = '出力中…';
    try {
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
        await Promise.all([...paper.querySelectorAll('img')].map(img => img.decode()));
        const { width, height } = model.canvas;
        if(format==='pdf' && model.peer) {
            await saveTwoPagePDF(exportSettings());
            exportDialog.close();
            return;
        }
        const canvas = await html2canvas(paper, {
            scale: exportSettings(), width, height, logging: false, backgroundColor: null,
            onclone(doc) {
                const copy = doc.getElementById('posterCanvas');
                doc.body.replaceChildren(copy);
                copy.style.transform = 'none';
                copy.classList.remove('grid');
                copy.querySelectorAll('.resize-handle, .empty-badge').forEach(node => node.remove());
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
        button.disabled = false;
        exportSettings();
    }
}

function updateMobile() {
    const host = mobile.matches ? $('mobileLayers') : document.querySelector('.layer-panel');
    host.append($('layersList'));
    if (!mobile.matches && currentView === 'layers') showPanel('paper');
    $('actionHint').textContent = mobile.matches ? '文字を2回タップで編集' : '文字をダブルクリックで編集';
}

function bindControls() {
    bindType();bindBulk();bindEditor();
    $('addChartBtn').onclick=()=>insert({type:'chart',name:'グラフ',chartType:'bar',chartTitle:'',
        chartData:'場所,地表面温度（℃）\n日なた,39\n木陰,31',color:'#145a87',fontSize:Math.round(19*sizedRatio(model)),...insertionBox('chart')});
    $('addShapeBtn').onclick=()=>insert({type:'shape',name:'図形',shape:'rect',strokeWidth:4,color:'#145a87',backgroundColor:'#dceeff',...insertionBox('shape')});
    $('studyChoices').innerHTML = $('templateChoices').innerHTML;
    function miniature(sample) {
        const frame = document.createElement('span');
        frame.className = 'miniature';
        frame.setAttribute('aria-hidden', 'true');
        frame.style.aspectRatio = sample.canvas.width + '/' + sample.canvas.height;
        frame.style.backgroundColor = sample.canvas.background;
        for (const layer of sample.layers) {
            if (!['title', 'section'].includes(layer.type)) continue;
            const box = document.createElement('span');
            const percent = (n, full) => n * 100 / full + '%';
            box.style.left = percent(layer.x, sample.canvas.width);
            box.style.top = percent(layer.y, sample.canvas.height);
            box.style.width = percent(layer.width, sample.canvas.width);
            box.style.height = percent(layer.height, sample.canvas.height);
            box.style.backgroundColor = layer.backgroundColor || (layer.flat ? '#f1f1f1' : '#fff');
            box.style.borderColor = layer.headingBackgroundColor || layer.backgroundColor;
            frame.append(box);
        }
        return frame;
    }
    for (const button of all('#newChoices [data-template]')) {
        const sample = newPoster(button.dataset.template);
        const spread = document.createElement('span');
        spread.className = 'template-sheets';
        spread.append(miniature(sample));
        if (sample.peer) spread.append(miniature(sample.peer));
        button.prepend(spread);
    }
    function chooseTemplate(finalOnly) {
        const dialog = /** @type {HTMLDialogElement} */ ($('newDialog'));
        dialog.classList.toggle('final-only', finalOnly);
        dialog.setAttribute('aria-labelledby', finalOnly ? 'finalHeading' : 'templateHeading');
        dialog.showModal();
        const first = dialog.querySelector(finalOnly ? '[data-template=final2]' : '[data-template=main]');
        if (first instanceof HTMLButtonElement) first.focus();
        dialog.scrollTop = 0;
    }
    $('finalTemplates').onclick = () => chooseTemplate(true);
    $('browseTemplates').onclick = () => chooseTemplate(false);
    all('[data-template]').forEach(button => {
        button.onclick = () => startTemplate(button.dataset.template);
    });
    all('[data-view]').forEach(button => button.onclick = () => showPanel(button.dataset.view));
    $('newBtn').onclick = () => chooseTemplate(false);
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
                color: title ? '#ffffff' : ink, backgroundColor: title ? navy : '#ffffff'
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
        type: 'table', name: '表', ...insertionBox('table'), tableData: '項目\t値\nA\t12\nB\t18', fontSize: 20, headingBackgroundColor: navy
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
    $('fitToScreenBtn').onclick = fitPaper;
    $('focusBtn').onclick = toggleFocus;
    $('undoBtn').onclick = () => moveHistory(-1);
    $('redoBtn').onclick = () => moveHistory(1);
    $('previewBtn').onclick = togglePreview;
    $('exportBtn').onclick = showExport;
    $('exportQuality').onchange = $('exportFormat').onchange = exportSettings;
    $('cancelExport').onclick = () => exportDialog.close();
    exportButton.onclick = exportPoster;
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
        if (fit) requestAnimationFrame(() => { if (fit) fitPaper(); });
    }).observe(viewport);
    mobile.addEventListener('change', updateMobile);
    updateMobile();
}

function init() {
    bindControls();
    replaceProject(model, false);
    projectHistory.push({ state: snapshot(model) });
    historyIndex = 0;
    savedState = projectHistory[0];
    updateHistory();
    let pendingDraft;
    try {
        pendingDraft = sessionStorage.getItem(draftKey);
        if (pendingDraft) {
            $('draft').hidden = false;
            document.querySelector('main').inert = true;
            document.querySelector('header').inert = true;
            try {
                const data = JSON.parse(pendingDraft);
                $('draftName').textContent = typeof data.metadata?.title === 'string' && data.metadata.title.trim()
                    ? data.metadata.title.slice(0, 100) : '無題のポスター';
                const count = data.layers.length + (data.peer?.layers.length || 0);
                const sheets = data.peer ? `用紙2枚（${data.pageIndex + 1}枚目を編集中）` : '用紙1枚';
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
            download(new Blob([pendingDraft], { type: 'application/json' }), 'eposter', $('draftName').textContent);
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
