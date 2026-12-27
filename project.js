// Paper coordinates use one unit per point, as in the original .eposter files.
const papers = {
    a2: [1191, 1684], a3: [842, 1191], a4: [595, 842],
    letter: [612, 792], square: [400, 400]
};
const navy = '#050a30';
const ink = '#17202c';
const bound = (n, min, max) => Math.max(min, Math.min(n, max));
const font = 'Noto Sans JP';
const sectionTitles = ['背景・研究動機', '目的', '方法', '結果', '考察', '引用参考文献'];
const sizes = { a2: [420, 594], a3: [297, 420], a4: [210, 297], letter: [215.9, 279.4] };

// Each row describes a separate editable panel. [column, top, bottom, label, tab width]
const templates = {
    main: [
        [0, 204, 369, 'Ⅰ　疑問'],
        [0, 403, 775, 'Ⅱ　フィールドワーク／先行研究'],
        [0, 809, 1150, 'Ⅲ　専門家からの意見'],
        [0, 1184, 1648, 'Ⅳ　リサーチクエスチョンと探究計画'],
        [1, 204, 1000, 'Ⅴ　実践／検証及びその結果'],
        [1, 1027, 1377, 'Ⅵ　今後の課題'],
        [1, 1404, 1650, '引用参考文献']
    ],
    pre: [
        [2, 192, 289, '概要', 170],
        [0, 308, 969, 'Ⅰ　日田の課題', 509],
        [0, 989, 1652, 'Ⅱ　事例研究', 509],
        [1, 308, 878, 'Ⅲ　改善案', 509],
        [1, 903, 1381, 'Ⅳ　本探究に向けたRQと探究計画', 509],
        [1, 1404, 1652, '引用参考文献', 509]
    ],
    plan: [
        [0, 209, 868, 'Ⅰ　背景・研究動機'],
        [0, 902, 1115, 'Ⅱ　リサーチクエスチョン'],
        [0, 1142, 1650, 'Ⅲ　仮説'],
        [1, 209, 868, 'Ⅳ　研究方法'],
        [1, 902, 1378, 'Ⅴ　研究計画'],
        [1, 1404, 1650, '引用参考文献']
    ],
    academic: sectionTitles.map((title, i) => {
        const top = 204 + i % 3 * 490;
        return [Math.floor(i / 3), top, top + 466, title];
    })
};

function createPoster(template = 'main') {
    if (Object.hasOwn(researchLayouts, template)) return researchPoster(template);
    const blank = template === 'blank';
    const project = {
        version: '2.0.0',
        metadata: { title: '無題のポスター', tool: 'easyPoster' },
        canvas: { width: 1191, height: 1684, background: blank ? '#ffffff' : '#d9d9d9' },
        layers: [],
        settings: {
            template, size: 'a2', layerCounter: 0,
            layout: { orientation: 'portrait', columns: blank ? 1 : 2, columnGap: 25 },
            grid: { enabled: true, showGuides: false, snapDistance: 6, gridSize: 20 }
        }
    };
    if (blank) return project;
    addLayer(project, {
        type: 'title', name: '題名', x: 30, y: 43, width: 1131, height: 140,
        text: '研究タイトル', fontSize: 34, fontWeight: 'bold', color: '#ffffff',
        textAlign: 'center', backgroundColor: navy, banner: true
    });
    addLayer(project, {
        type: 'affiliation', name: '所属・班・発表者', x: 166, y: 131, width: 970, height: 44,
        text: '学校名　　学年・班　　発表者名', fontSize: 19, fontWeight: 'bold',
        color: '#ffffff', textAlign: template === 'main' ? 'left' : 'center'
    });
    addLayer(project, { type: 'image', badge: true, name: '校章', src: '', x: 45, y: 66, width: 100, height: 100 });
    for (const [column, y, bottom, heading, tabWidth] of templates[template]) {
        addLayer(project, {
            type: 'section', name: heading, heading, content: '',
            x: column === 1 ? 608 : 30, y, width: column === 2 ? 1131 : 553,
            height: bottom - y, columnIndex: column, tabWidth: tabWidth || 553,
            summary: column === 2, centered: heading === '引用参考文献',
            fontSize: 21, headingSize: column === 2 ? 28 : 25, headingHeight: template === 'pre' ? 57 : 61,
            headingColor: '#ffffff', headingBackgroundColor: navy, contentColor: ink
        });
    }
    if (template === 'academic') {
        addLayer(project, { type: 'table', name: '結果の表', x: 632, y: 410, width: 505, height: 225,
            tableData: '調査項目\t測定結果\n項目A\t—\n項目B\t—', fontSize: 21, headingBackgroundColor: navy });
    }
    return project;
}

function addLayer(project, definition) {
    const layer = {
        visible: true, fontFamily: font, ...definition,
        id: 'layer_' + ++project.settings.layerCounter
    };
    constrain(layer, project.canvas);
    project.layers.push(layer);
    return layer;
}

function constrain(layer, canvas) {
    layer.width = bound(Math.round(layer.width), 10, canvas.width);
    layer.height = bound(Math.round(layer.height), 10, canvas.height);
    layer.x = bound(Math.round(layer.x), 0, canvas.width - layer.width);
    layer.y = bound(Math.round(layer.y), 0, canvas.height - layer.height);
}

function resizePaper(project, width, height) {
    const { canvas, layers } = project;
    const sx = width / canvas.width, sy = height / canvas.height;
    const ratio = Math.min(width, height) / Math.min(canvas.width, canvas.height);
    Object.assign(canvas, { width, height });
    for (const item of layers) {
        item.x *= sx;
        item.y *= sy;
        item.width *= sx;
        item.height *= sy;
        for (const prop of ['headingSize', 'fontSize']) {
            if (item[prop]) item[prop] = bound(Math.round(item[prop] * ratio), 6, 300);
        }
        if (item.headingHeight) item.headingHeight *= sy;
        if (item.tabWidth) item.tabWidth *= sx;
        constrain(item, canvas);
    }
}

// Apply explicit column changes to sections. Free text, figures and tables retain their positions.
function arrangeSections(project) {
    const { columns, columnGap } = project.settings.layout;
    const { width, height } = project.canvas;
    const margin = Math.round(width * .025);
    const gap = Math.min(columnGap, Math.floor(Math.min(width, height) / 12));
    const sections = project.layers.filter(l => l.type === 'section' && !l.summary);
    if (!sections.length) return;
    const top = Math.max(margin, ...project.layers
        .filter(l => l.type === 'title' || l.type === 'affiliation' || l.summary)
        .map(l => l.y + l.height + gap));
    const rows = Math.ceil(sections.length / columns);
    const rowGap = Math.max(0, Math.min(gap, Math.floor((height - top) / (rows * 4))));
    const h = Math.floor((height - top - margin - (rows - 1) * rowGap) / rows);
    const w = Math.floor((width - margin * 2 - (columns - 1) * gap) / columns);
    if (h < 40 || w < 60) throw Error('用紙を大きくするか、段数を調整してください。');
    sections.forEach((layer, i) => {
        const col = Math.floor(i / rows);
        Object.assign(layer, {
            x: margin + col * (w + gap), y: top + i % rows * (h + rowGap),
            width: w, height: h, columnIndex: col, tabWidth: w
        });
    });
}

function paperMillimeters(project) {
    const { canvas, settings } = project;
    const mm = sizes[settings.size] || [canvas.width * 25.4 / 72, canvas.height * 25.4 / 72];
    return sizes[settings.size] && settings.layout.orientation === 'landscape' ? [mm[1], mm[0]] : mm;
}

function tableRows(text) {
    const lines = text.replace(/\r\n?/g, '\n').trimEnd().split('\n');
    const separator = text.includes('\t') ? '\t' : ',';
    return lines.map(line => line.split(separator));
}

// Check the whole file before changing the open work. Version 1 stored dimensions
// and a CSS background, but did not store the selected paper or grid settings.
function parsePoster(data) {
    const fail = () => { throw Error('作品ファイルの形式を確認してください。'); };
    if (!/^([12])\./.test(data?.version) || !Array.isArray(data.layers) || !data.canvas) fail();
    const { width, height, background = '#ffffff' } = data.canvas;
    if (![width, height].every(n => Number.isInteger(n) && n >= 100 && n <= 2000)) fail();
    if (!/^#[\da-f]{6}$/i.test(background) && !/^rgb\(\s*\d+,\s*\d+,\s*\d+\s*\)$/.test(background)) fail();
    const color = document.createElement('canvas').getContext('2d');
    color.fillStyle = background;
    const result = createPoster('blank');
    result.canvas = { width, height, background: color.fillStyle };
    if (typeof data.metadata?.title === 'string') result.metadata.title = data.metadata.title.slice(0, 100);
    const { layout = {}, grid = {}, size, template } = data.settings || {};
    const inferred = Object.keys(papers).find(k =>
        papers[k][0] === Math.min(width, height) && papers[k][1] === Math.max(width, height));
    const integer = (val, min, max, fallback) => Number.isInteger(val) ? bound(val, min, max) : fallback;
    result.settings.size = size === 'custom' ? 'custom' : inferred || 'custom';
    result.settings.template = (Object.hasOwn(templates, template) || Object.hasOwn(researchLayouts, template)) ? template : 'blank';
    result.settings.layout = {
        orientation: width > height || (width === height && layout.orientation === 'landscape') ? 'landscape' : 'portrait',
        columns: integer(layout.columns, 1, 3, 1),
        columnGap: integer(layout.columnGap, 0, 100, 25)
    };
    result.settings.grid = {
        enabled: grid.enabled !== false, showGuides: grid.showGuides === true,
        gridSize: integer(grid.gridSize, 5, 100, 20), snapDistance: integer(grid.snapDistance, 1, 30, 6)
    };
    const seen = new Set();
    for (const item of data.layers) {
        if (!item || !['text', 'title', 'affiliation', 'section', 'image', 'table'].includes(item.type)
            || ![item.x, item.y, item.width, item.height].every(Number.isFinite)
            || item.width <= 0 || item.height <= 0 || !/^layer_\d+$/.test(item.id) || seen.has(item.id)) fail();
        seen.add(item.id);
        const layer = { type: item.type, x: item.x, y: item.y, width: item.width, height: item.height, visible: item.visible !== false };
        for (const key of ['name', 'text', 'heading', 'content', 'src', 'tableData']) {
            if (item[key] !== undefined && typeof item[key] !== 'string') fail();
            if (item[key] !== undefined) layer[key] = item[key];
        }
        for (const key of ['color', 'backgroundColor', 'headingColor', 'headingBackgroundColor', 'contentColor']) {
            if (item[key] === undefined) continue;
            if (!/^#[\da-f]{6}$/i.test(item[key])) fail();
            layer[key] = item[key];
        }
        for (const key of ['badge', 'banner', 'summary', 'centered', 'locked', 'flat']) layer[key] = item[key] === true;
        layer.fontSize = integer(item.fontSize, 6, 300, 18);
        layer.headingSize = integer(item.headingSize, 6, 300, 18);
        layer.headingHeight = bound(Number(item.headingHeight) || 46, 10, 2000);
        layer.tabWidth = bound(Number(item.tabWidth) || layer.width, 10, 2000);
        layer.fontWeight = item.fontWeight === 'bold' ? 'bold' : 'normal';
        layer.fontFamily = [font, 'Inter', 'serif', 'monospace', 'BIZ UDPGothic'].includes(item.fontFamily) ? item.fontFamily : font;
        layer.textAlign = ['left', 'center', 'right'].includes(item.textAlign) ? item.textAlign : 'left';
        if (layer.type === 'image' && !(layer.badge && layer.src === '') && !/^data:image\/[a-z0-9.+-]+;base64,/i.test(layer.src)) fail();
        if (layer.type === 'table' && typeof layer.tableData !== 'string') fail();
        if (layer.type === 'section' && (typeof layer.content !== 'string' || typeof layer.heading !== 'string')) fail();
        if (['title', 'affiliation', 'text'].includes(layer.type) && typeof layer.text !== 'string') fail();
        addLayer(result, layer);
    }
    return result;
}

// Preserve the proportions of the source table cells on an A2 sheet.
// Each entry is [x, y, width, height, heading, heading height].
const researchLayouts = {
    z: [
        [0, 80, 261, 106, 'Ⅰ．はじめに'],
        [279, 80, 261, 106, 'Ⅱ．研究方法'],
        [0, 196, 540, 392, 'Ⅲ．結果'],
        [0, 598, 261, 98, 'Ⅳ．考察'],
        [279, 598, 261, 98, 'Ⅴ．まとめと今後の課題'],
        [0, 706, 540, 73, 'Ⅵ．引用・参考文献']
    ],
    n: [
        [17, 95, 506, 92, '要約'],
        [17, 196, 236, 185, 'Ⅰ．はじめに'],
        [17, 391, 236, 185, 'Ⅱ．研究方法'],
        [17, 586, 236, 184, 'Ⅲ．結果'],
        [287, 196, 236, 185, 'Ⅳ．考察'],
        [287, 391, 236, 185, 'Ⅴ．まとめと今後の課題'],
        [287, 586, 236, 184, '引用・参考文献']
    ],
    n2: [
        [17, 109, 236, 186, 'Ⅰ．背景'],
        [17, 321, 236, 212, 'Ⅱ．RQと研究方法'],
        [17, 560, 236, 212, 'Ⅲ．結果①'],
        [287, 109, 236, 212, 'Ⅲ．結果②'],
        [287, 348, 236, 159, 'Ⅳ．まとめと今後の課題'],
        [287, 533, 236, 106, 'Ⅴ．謝辞'],
        [287, 665, 236, 107, '引用・参考文献']
    ],
    n2summary: [
        [17, 95, 506, 92, '要約'],
        [17, 196, 236, 162, 'Ⅰ．はじめに'],
        [17, 381, 236, 184, 'Ⅱ．研究方法'],
        [17, 588, 236, 182, 'Ⅲ．結果①'],
        [287, 196, 236, 185, 'Ⅲ．結果②'],
        [287, 404, 236, 138, 'Ⅳ．考察'],
        [287, 565, 236, 91, 'Ⅴ．まとめと今後の課題'],
        [287, 679, 236, 91, '引用・参考文献']
    ],
    wide2: [
        [15, 69, 750, 68, 'Ⅰ．はじめに'],
        [15, 144, 363, 133, 'Ⅱ．研究方法①'],
        [15, 284, 363, 134, 'Ⅲ．結果と考察①'],
        [402, 144, 363, 133, 'Ⅳ．研究方法②'],
        [402, 284, 363, 134, 'Ⅴ．結果と考察②'],
        [15, 426, 750, 66, 'Ⅵ．まとめと今後の課題', 16],
        [15, 499, 750, 34, 'Ⅶ．引用・参考文献', 17]
    ],
    wide3: [
        [20, 68, 740, 66, 'Ⅰ．はじめに'],
        [20, 141, 220, 131, 'Ⅱ．研究方法①'],
        [20, 279, 220, 131, 'Ⅲ．結果・考察①'],
        [280, 141, 220, 131, 'Ⅳ．研究方法②'],
        [280, 279, 220, 131, 'Ⅴ．結果・考察②'],
        [540, 141, 220, 131, 'Ⅵ．研究方法③'],
        [540, 279, 220, 131, 'Ⅶ．結果・考察③'],
        [20, 418, 740, 66, 'Ⅷ．まとめと結論', 16],
        [20, 491, 740, 42, 'Ⅸ．引用・参考文献', 16]
    ]
};

function researchPoster(key) {
    const project = createPoster('blank');
    const wide = key.startsWith('wide');
    const z = key === 'z';
    const color = z || key === 'n' ? '#4472c4' : '#0070c0';
    const layout = project.settings.layout;
    project.settings.template = key;
    layout.columns = key === 'wide3' ? 3 : 2;
    layout.orientation = wide ? 'landscape' : 'portrait';
    if (wide) Object.assign(project.canvas, { width: 1684, height: 1191 });
    const xScale = project.canvas.width / (wide ? 780 : 540);
    const yScale = project.canvas.height / (wide ? 540 : 780);
    const place = (x, y, w, h) => ({
        x: x * xScale, y: y * yScale, width: w * xScale, height: h * yScale
    });
    const margin = researchLayouts[key][0][0];
    const w = (wide ? 780 : 540) - margin * 2;
    const top = wide ? 7 : 10;
    const titleHeight = wide ? 31 : z ? 27 : key === 'n2' ? 49 : 42;
    addLayer(project, {
        type: 'title', name: '題名', text: '研究タイトル', color: '#ffffff', backgroundColor: color,
        textAlign: 'center', fontWeight: 'bold', fontSize: z ? 32 : wide ? 34 : 40,
        ...place(margin, top, w, titleHeight)
    });
    addLayer(project, {
        type: 'affiliation', name: '所属・発表者', text: '学校名　　発表者名',
        fontSize: 20, color: ink, fontWeight: 'normal', textAlign: 'center',
        ...place(margin, top + titleHeight, w, wide ? 24 : 38)
    });
    for (const [x, y, width, height, heading, bar] of researchLayouts[key]) {
        addLayer(project, {
            type: 'section', heading, name: heading, content: '', flat: true, centered: true,
            ...place(x, y, width, height),
            headingHeight: Math.round((bar || (wide ? 17 : key === 'n2' ? 27 : 24)) * yScale),
            tabWidth: width * xScale, headingBackgroundColor: color,
            headingColor: '#ffffff', headingSize: wide ? 21 : 26, contentColor: ink,
            fontSize: height < 50 ? 16 : wide ? 19 : 21
        });
    }
    return project;
}
