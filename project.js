const presentationToolName = 'easyPresentation';

// Paper coordinates use one unit per point, as in the original .eposter files.
const papers = {
    a0: [2384, 3370], a2: [1191, 1684], a3: [842, 1191], a4: [595, 842],
    letter: [612, 792], square: [400, 400]
};
const navy = '#050a30';
const ink = '#17202c';
// A design changes paper and heading treatments independently of the layout
// template, font settings, chart series and any manually positioned artwork.
const posterDesigns = {
    classic: {name:'標準',paper:'#d9d9d9',head:navy,text:'#ffffff',rounded:true},
    ink: {name:'墨',paper:'#ffffff',head:'#ffffff',text:'#192630',accent:'#253640',rule:'underline'},
    leaf: {name:'若葉',paper:'#f0f6f1',head:'#d5eee3',text:'#0c493e',accent:'#13795e',rule:'side'},
    ocean: {name:'群青',paper:'#edf3fb',head:'#153e83',text:'#ffffff',accent:'#38bed5',rule:'underline'},
    clay: {name:'茜',paper:'#faf1e7',head:'#862f43',text:'#ffffff',accent:'#eda654',rule:'inset',rounded:true}
};

function applyDesign(page,key) {
    if(page.slideId) return styleSlide(page,key);
    const design=posterDesigns[key];
    page.canvas.background=design.paper;
    Object.assign(page.settings.layout,{design:key,rounded:!!design.rounded});
    recolor(page,{headingBackgroundColor:design.head,headingColor:design.text,contentColor:ink});
}
const bound = (n, min, max) => Math.max(min, Math.min(n, max));
const font = 'Noto Sans JP';
const chartNames = {bar:'棒グラフ', line:'折れ線グラフ', box:'箱ひげ図', scatter:'散布図', dot:'ドットプロット'};
const sizes = { a0: [841, 1189], a2: [420, 594], a3: [297, 420], a4: [210, 297], letter: [215.9, 279.4] };

// Each block specifies a column (or the full width) and two lines on a
// 24-row grid. Its order in the array is also its reading order in the list.
const posterTemplates = {
    study: {
        name:'研究の基本', description:'背景から結論までを\n2段に整理', design:'classic', columns:2,
        pages:[[
            [0,0,4,'Ⅰ　背景と目的'], [0,4,10,'Ⅱ　先行研究'],
            [0,10,16,'Ⅲ　研究の問いと仮説'], [0,16,24,'Ⅳ　研究方法'],
            [1,0,14,'Ⅴ　結果'], [1,14,20,'Ⅵ　考察と結論'], [1,20,24,'引用参考文献']
        ]]
    },
    comparison: {
        name:'比較実験', description:'条件Aと条件Bの結果を\n左右に並べて比較', design:'ocean', columns:2,
        pages:[[
            [0,0,5,'Ⅰ　目的と仮説'], [1,0,5,'Ⅱ　実験方法'],
            [0,5,15,'Ⅲ　条件Aの結果'], [1,5,15,'Ⅳ　条件Bの結果'],
            ['full',15,20,'Ⅴ　結果の比較と考察'], [0,20,24,'Ⅵ　結論'], [1,20,24,'引用参考文献']
        ]]
    },
    survey: {
        name:'調査・観察', description:'地図やグラフを\n紙面中央に大きく配置', design:'leaf', columns:3,
        pages:[[
            [0,0,6,'Ⅰ　調査の問い'], [1,0,6,'Ⅱ　対象と期間'], [2,0,6,'Ⅲ　調査方法'],
            ['full',6,18,'Ⅳ　調査結果'],
            [0,18,24,'Ⅴ　考察'], [1,18,24,'Ⅵ　結論と課題'], [2,18,24,'引用参考文献']
        ]]
    },
    development: {
        name:'制作・開発', description:'作品を上段に置き、\n設計や改善の過程を紹介', design:'clay', columns:2,
        pages:[[
            ['full',0,9,'Ⅰ　作品の概要'],
            [0,9,15,'Ⅱ　解決したい課題'], [0,15,24,'Ⅲ　設計と工夫'],
            [1,9,16,'Ⅳ　試作と評価'], [1,16,21,'Ⅴ　改善点と今後の展望'], [1,21,24,'参考資料']
        ]]
    },
    report: {
        name:'詳細な研究報告', description:'1枚目に背景と方法、\n2枚目に結果と考察', design:'ink', columns:2,
        pages:[[
            [0,0,13,'Ⅰ　研究の背景と先行研究'], [0,13,24,'Ⅱ　目的と仮説'],
            [1,0,15,'Ⅲ　研究方法'], [1,15,24,'Ⅳ　分析方法']
        ],[
            ['full',0,11,'Ⅴ　結果'],
            [0,11,20,'Ⅵ　考察'], [0,20,24,'謝辞'],
            [1,11,18,'Ⅶ　結論と今後の課題'], [1,18,24,'引用参考文献']
        ]]
    }
};

// Old projects contain their complete layout. Only the original key is
// needed for a round trip, never reconstruct sections from a retired preset.
const legacyTemplates = new Set(['main','pre','plan','academic','z','n','n2','n2summary','wide2','wide3','final2','final3']);

function emptyPoster() {
    return {
        version:'2.0.0', metadata:{title:'無題のポスター',tool:presentationToolName},
        canvas:{width:papers.a0[0],height:papers.a0[1],background:'#ffffff'}, layers:[],
        settings:{
            template:'blank', size:'a0', layerCounter:0,
            layout:{orientation:'portrait',columns:1,columnGap:25,design:'classic',margin:20,autoDistance:36},
            grid:{enabled:true,showGuides:false,snapDistance:6,gridSize:20}
        }
    };
}

function templatePage(key,blocks,pageIndex) {
    const page=emptyPoster();
    const {columns,design}=posterTemplates[key];
    page.settings.template=key;
    const layout=page.settings.layout;
    layout.columns=columns;
    layout.columnGap=40;
    const {width,height}=page.canvas;
    const margin=Math.round(layout.margin*72/25.4), inner=width-2*margin;
    const gap=layout.autoDistance;
    let top=margin;
    if(pageIndex===0) {
        const banner=284;
        addLayer(page,{
            type:'title',name:'題名',text:'研究タイトル',banner:true,
            x:margin,y:margin,width:inner,height:banner,fontSize:68,fontWeight:'bold',textAlign:'center'
        });
        addLayer(page,{
            type:'affiliation',name:'発表者・所属',text:'発表者名・所属',fontSize:38,fontWeight:'bold',
            textAlign:'center',x:margin+240,y:margin+178,width:inner-480,height:86
        });
        addLayer(page,{type:'image',badge:true,name:'ロゴ',src:'',x:margin+32,y:margin+42,width:200,height:200});
        top+=banner+gap;
    }
    const x=i=>margin+Math.round(i*(inner+layout.columnGap)/columns);
    const y=i=>top+Math.round(i*(height-margin-top+gap)/24);
    for(const [column,start,end,heading] of blocks) {
        const full=column==='full', left=full?margin:x(column);
        const w=full?inner:x(column+1)-layout.columnGap-left;
        addLayer(page,{
            type:'section',name:heading,heading,content:'',x:left,y:y(start),
            width:w,height:y(end)-y(start)-gap,tabWidth:w,headingHeight:120,
            headingSize:columns===3 && !full?43:50,fontSize:42,centered:heading==='引用参考文献'
        });
    }
    applyDesign(page,design);
    return page;
}

function newPoster(key='study') {
    if(key==='blank')return emptyPoster();
    const [first,second]=posterTemplates[key].pages.map((blocks,index)=>templatePage(key,blocks,index));
    if(second)Object.assign(first,{peer:second,pageIndex:0});
    return first;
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

// Store the editable, unrotated size. Layout and export use the visible frame.
function layerBounds(layer) {
    if (!layer.rotation) return layer;
    const radians = layer.rotation * Math.PI / 180;
    const c = Math.abs(Math.cos(radians)), s = Math.abs(Math.sin(radians));
    const width = +(layer.width * c + layer.height * s).toFixed(6);
    const height = +(layer.width * s + layer.height * c).toFixed(6);
    return { x: layer.x + (layer.width - width) / 2, y: layer.y + (layer.height - height) / 2, width, height };
}

function constrain(layer, canvas) {
    layer.width = bound(Math.round(layer.width), 10, canvas.width);
    layer.height = bound(Math.round(layer.height), 10, canvas.height);
    const box = layerBounds(layer);
    for (const [axis, size] of [['x','width'], ['y','height']]) {
        const inset = Math.ceil((box[size] - layer[size]) / 2);
        const limit = canvas[size] - layer[size] - inset;
        layer[axis] = limit < inset ? Math.round((canvas[size] - layer[size]) / 2)
            : bound(Math.round(layer[axis]), inset, limit);
    }
}

function resizePaper(project, width, height) {
    const { canvas, layers } = project;
    const sx = width / canvas.width, sy = height / canvas.height;
    const ratio = Math.min(width, height) / Math.min(canvas.width, canvas.height);
    const typeSize = v => bound(Math.round(v*ratio),6,300);
    for(const key of ['bodySize','captionSize','tableSize']) {
        const layout=project.settings.layout;
        if (layout[key]) layout[key]=typeSize(layout[key]);
    }
    Object.assign(canvas, { width, height });
    for (const item of layers) {
        if(item.rich) item.rich=Object.fromEntries(Object.entries(item.rich).map(([key,runs])=>
            [key,runs.map(r=>r.size?{...r,size:typeSize(r.size)}:r)]));
        if(item.rowHeights)item.rowHeights=item.rowHeights.map(h=>Math.round(h*sy));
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
    const margin = Math.round(project.settings.layout.margin == null ? width * .025 : project.settings.layout.margin*72/25.4);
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

function tableRows(text, separator = ',') {
    const lines = text.replace(/\r\n?/g, '\n').trimEnd().split('\n');
    return lines.map(line => line.split(separator));
}

// Check the whole file before changing the open work. Version 1 stored dimensions
// and a CSS background, but did not store the selected paper or grid settings.
function parsePoster(data, onePage = false, repairs = {overlap:false}) {
    const fail = () => { throw Error('作品ファイルの形式を確認してください。'); };
    if (!/^([12])\./.test(data?.version) || !Array.isArray(data.layers) || !data.canvas) fail();
    const { width, height, background = '#ffffff' } = data.canvas;
    if (![width, height].every(n => Number.isInteger(n) && n >= 100 && n <= 4000)) fail();
    if (!/^#[\da-f]{6}$/i.test(background) && !/^rgb\(\s*\d+,\s*\d+,\s*\d+\s*\)$/.test(background)) fail();
    const color = document.createElement('canvas').getContext('2d');
    color.fillStyle = background;
    const result = emptyPoster();
    result.canvas = { width, height, background: color.fillStyle };
    if (typeof data.metadata?.title === 'string') result.metadata.title = data.metadata.title.slice(0, 100);
    const { layout = {}, grid = {}, size, template } = data.settings || {};
    const inferred = Object.keys(papers).find(k =>
        papers[k][0] === Math.min(width, height) && papers[k][1] === Math.max(width, height));
    const integer = (val, min, max, fallback) => Number.isInteger(val) ? bound(val, min, max) : fallback;
    result.settings.size = size === 'custom' ? 'custom' : inferred || 'custom';
    result.settings.template = (Object.hasOwn(posterTemplates, template) || legacyTemplates.has(template)) ? template : 'blank';
    result.settings.layout = {
        orientation: width > height || (width === height && layout.orientation === 'landscape') ? 'landscape' : 'portrait',
        columns: integer(layout.columns, 1, 3, 1),
        columnGap: integer(layout.columnGap, 0, 100, 25)
    };
    result.settings.grid = {
        enabled: grid.enabled !== false, showGuides: grid.showGuides === true,
        gridSize: integer(grid.gridSize, 5, 100, 20), snapDistance: integer(grid.snapDistance, 1, 30, 6)
    };
    result.settings.layout.lockWidths = layout.lockWidths !== false;
    for (const key of ['headingBackgroundColor','headingColor','contentColor']) {
        if (/^#[\da-f]{6}$/i.test(layout[key])) result.settings.layout[key] = layout[key];
    }
    const settings = result.settings.layout;
    settings.design=Object.hasOwn(posterDesigns,layout.design) ? layout.design : 'classic';
    settings.rounded = layout.rounded !== false;
    settings.autoGap = layout.autoGap === true;
    if(Number.isInteger(layout.margin))settings.margin=integer(layout.margin,0,120,20);
    settings.autoDistance = integer(layout.autoDistance, 0, 170, 18);
    settings.preset = ['school','apa','poster','custom'].includes(layout.preset) ? layout.preset : 'school';
    settings.apa = layout.apa === true;
    for(const role of ['body','caption','table']) {
        if (Object.hasOwn(posterFonts,layout[role+'Font'])) settings[role+'Font']=layout[role+'Font'];
        if (Number.isFinite(layout[role+'Size'])) settings[role+'Size']=integer(layout[role+'Size'],6,300,20);
    }
    const seen = new Set();
    for (const item of data.layers) {
        if (!item || !['text', 'title', 'affiliation', 'section', 'image', 'table', 'shape', 'chart'].includes(item.type)
            || ![item.x, item.y, item.width, item.height].every(Number.isFinite)
            || item.width <= 0 || item.height <= 0 || typeof item.id!=='string' || !/^layer_\d+$/.test(item.id) || seen.has(item.id)) fail();
        seen.add(item.id);
        const layer = { type: item.type, x: item.x, y: item.y, width: item.width, height: item.height, visible: item.visible !== false };
        for (const key of ['name', 'text', 'heading', 'content', 'src', 'tableData', 'number', 'caption']) {
            if (item[key] !== undefined && typeof item[key] !== 'string') fail();
            if (item[key] !== undefined) layer[key] = item[key];
        }
        for (const key of ['color', 'backgroundColor', 'headingColor', 'headingBackgroundColor', 'contentColor', 'textColor']) {
            if (item[key] === undefined) continue;
            if (!/^#[\da-f]{6}$/i.test(item[key])) fail();
            layer[key] = item[key];
        }
        for (const key of ['badge', 'banner', 'summary', 'centered', 'locked', 'flat']) layer[key] = item[key] === true;
        layer.fontSize = integer(item.fontSize, 6, 300, 18);
        layer.headingSize = integer(item.headingSize, 6, 300, 18);
        layer.headingHeight = bound(Number(item.headingHeight) || 46, 10, 2000);
        layer.tabWidth = bound(Number(item.tabWidth) || layer.width, 10, width);
        layer.fontWeight = item.fontWeight === 'bold' ? 'bold' : 'normal';
        layer.fontFamily = [font, 'Inter', 'serif', 'monospace', 'BIZ UDPGothic'].includes(item.fontFamily) ? item.fontFamily : font;
        layer.textAlign = ['left', 'center', 'right'].includes(item.textAlign) ? item.textAlign : 'left';
        if (layer.type === 'image' && !(layer.badge && layer.src === '') && !/^data:image\/[a-z0-9.+-]+;base64,/i.test(layer.src)) fail();
        if (layer.type === 'table') {
            if (typeof layer.tableData !== 'string') fail();
            // Preserve column boundaries and rich-text offsets in old tab-delimited tables.
            if (layer.tableData.includes('\t')) layer.tableData = layer.tableData.replaceAll(',', '，').replaceAll('\t', ',');
        }
        if (layer.type === 'section' && (typeof layer.content !== 'string' || typeof layer.heading !== 'string')) fail();
        if (['title', 'affiliation', 'text'].includes(layer.type) && typeof layer.text !== 'string') fail();
        if (item.type === 'chart') {
            if (typeof item.chartData !== 'string' || !Object.hasOwn(chartNames,item.chartType)) fail();
            layer.chartType = item.chartType;
            layer.boxMode = item.boxMode === 'summary' ? 'summary' : 'raw';
            if (item.annotations !== undefined) {
                if (!Array.isArray(item.annotations)) fail();
                layer.annotations = item.annotations.map(note => {
                    if (!note || ![note.from,note.to,note.text].every(s => typeof s === 'string')) fail();
                    return {from:note.from, to:note.to, text:note.text};
                });
            }
            layer.chartData = item.chartData;
            layer.color = item.color || '#145a87';
            layer.chartTitle = typeof item.chartTitle === 'string' ? item.chartTitle : '';
            for (const key of ['xAxisLabel','yAxisLabel']) {
                if (typeof item[key] === 'string') layer[key] = item[key];
            }
        }
        if(data.slideId && ['cover','author','heading','body','tag','rule','number','panel','accent','summary'].includes(item.slideRole)) {
            layer.slideRole=item.slideRole;
            if (typeof item.prompt==='string') layer.prompt=item.prompt.slice(0,100);
        }
        if (item.type === 'shape') {
            if (!['rect','ellipse','line','arrow','triangle'].includes(item.shape)) fail();
            layer.shape = item.shape;
            layer.text = item.text || '';
            layer.textColor = item.textColor || ink;
            layer.rotation = Number.isFinite(item.rotation) ? item.rotation % 360 : 0;
            layer.strokeWidth = integer(item.strokeWidth,1,30,3);
            layer.noFill = item.noFill === true;
            layer.color = item.color || ink;
            layer.backgroundColor = item.backgroundColor || '#dceeff';
        }
        for(const key of ['colWidths','rowHeights']){
            if (Array.isArray(item[key]) && item[key].every(v=>Number.isFinite(v)&&v>=0&&v<=4000)) layer[key]=item[key].slice();
        }
        if(item.rich) {
            layer.rich={};
            for (const key of ['text','heading','content','tableData','number','caption']) {
                if(!Array.isArray(item.rich[key])||typeof layer[key]!=='string')continue;
                layer.rich[key]=item.rich[key].map((r,i,runs)=>{
                    const previous = runs[i-1], next = runs[i+1];
                    if(!Number.isInteger(r.from)||!Number.isInteger(r.to)||r.from<0||r.to<=r.from||r.to>layer[key].length)fail();
                    if(previous && (r.from < previous.from || r.to < previous.to)) fail();
                    // Older edits could assign the same replacement text to several
                    // consecutive styles. Keep the text and only unambiguous styles.
                    const from = Math.max(r.from, previous?.to ?? 0);
                    const to = Math.min(r.to, next?.from ?? r.to);
                    if (from !== r.from || to !== r.to) repairs.overlap = true;
                    const run={from,to,bold:r.bold===true,underline:r.underline===true};
                    if(/^#[a-f0-9]{6}$/i.test(r.color))run.color=r.color;
                    if(r.size)run.size=integer(r.size,6,300,18);
                    return run;
                }).filter(r => r.from < r.to);
            }
        }
        if (Object.hasOwn(posterFonts,item.fontFamily)) layer.fontFamily=item.fontFamily;
        const number=Number(item.id.slice(6));
        if(!Number.isSafeInteger(number) || number>Number.MAX_SAFE_INTEGER-1000000)fail();
        constrain(layer,result.canvas);
        result.layers.push({...layer,id:item.id});
        result.settings.layerCounter=Math.max(result.settings.layerCounter,number);
    }
    if (data.slideId !== undefined || data.deck !== undefined || data.slideNotes !== undefined) {
        if(data.peer || width!==960 || height!==540 || typeof data.slideId!=='string'
            || !/^[a-f0-9]{32}$/.test(data.slideId) || (data.slideNotes!==undefined &&
                (typeof data.slideNotes!=='string'||data.slideNotes.length>6000))) fail();
        result.slideId=data.slideId;
        result.slideNotes=data.slideNotes||'';
        if(onePage) {
            if(data.deck!==undefined || data.pageIndex!==undefined)fail();
        } else {
            if(!Array.isArray(data.deck)||data.deck.length>=40||!Number.isInteger(data.pageIndex)
                || data.pageIndex<0 || data.pageIndex>data.deck.length) fail();
            const ids=new Set([data.slideId]);
            result.deck=data.deck.map(page=>{
                if(!page?.slideId || ids.has(page.slideId))fail();
                ids.add(page.slideId);
                return parsePoster(page,true,repairs);
            });
            result.pageIndex=data.pageIndex;
        }
    }
    if (data.peer) {
        if (onePage || ![0,1].includes(data.pageIndex)) fail();
        const peer=parsePoster(data.peer,true,repairs);
        if (peer.slideId||peer.settings.size!=='a0'||result.settings.size!=='a0'||width!==peer.canvas.width||height!==peer.canvas.height) fail();
        result.peer=peer;
        result.pageIndex=data.pageIndex;
    }
    return result;
}

// A full-width row may sit above, between or below independent columns.
// Partition only at clear gutters. Never infer reading order from the layer list.
function blockBounds(layers) {
    const x = Math.min(...layers.map(l => l.x)), y = Math.min(...layers.map(l => l.y));
    return { x, y, width: Math.max(...layers.map(l => l.x + l.width)) - x,
        height: Math.max(...layers.map(l => l.y + l.height)) - y };
}

function blockTree(items) {
    const box = blockBounds(items);
    if (items.length === 1) return { box, item: items[0] };
    for (const axis of ['x','y']) {
        const size = axis === 'x' ? 'width' : 'height';
        const groups = [];
        let end = -Infinity;
        for (const item of [...items].sort((a,b) => a[axis]-b[axis])) {
            if (item[axis] >= end) groups.push([]);
            groups.at(-1).push(item);
            end = Math.max(end, item[axis] + item[size]);
        }
        // A full-width summary can hide a column break. Split it out
        // before allowing unrelated rows on the left and right to meet.
        if (axis === 'y' && groups.length > 1) {
            const bands = [];
            let previousFull = true;
            for (const group of groups) {
                const full = group.some(l => l.width > box.width * .8);
                if (full || previousFull) bands.push([]);
                bands.at(-1).push(...group);
                previousFull = full;
            }
            if (bands.length > 1) return { box, axis, children: bands.map(blockTree) };
        }
        if (groups.length > 1) return { box, axis, children: groups.map(blockTree) };
    }
    throw Error('重なっている項目を離してから、もう一度お試しください。');
}

function planBlocks(node, target, gaps, plan) {
    const {box, axis, children, item} = node;
    if (item) {
        if (target.width < 40 || target.height < Math.ceil(item.headingHeight || 0) + (item.summary ? 0 : 12))
            throw Error('見出しと本文が収まりません。間隔を小さくしてください。');
        if (item.locked && Object.keys(target).some(k => target[k] !== item[k]))
            throw Error('「' + item.heading + '」の位置固定を解除してから変更してください。');
        plan.set(item, target);
        return;
    }
    const size = axis === 'x' ? 'width' : 'height';
    const cross = axis === 'x' ? 'y' : 'x';
    const span = axis === 'x' ? 'height' : 'width';
    const gap = gaps[axis];
    const total = children.reduce((n,c) => n + c.box[size], 0);
    const available = target[size] - (children.length - 1) * (gap ?? 0);
    const map = (pos, dim, v) => target[pos] + Math.round((v-box[pos]) * target[dim] / box[dim]);
    let used = 0;
    children.forEach((child, i) => {
        const b = child.box;
        const start = gap == null ? map(axis,size,b[axis]) :
            target[axis] + Math.round(used * available / total) + i * gap;
        used += b[size];
        const end = gap == null ? map(axis,size,b[axis]+b[size]) :
            target[axis] + Math.round(used * available / total) + i * gap;
        const side = map(cross,span,b[cross]);
        planBlocks(child, { [axis]: start, [size]: end - start, [cross]: side,
            [span]: map(cross,span,b[cross]+b[span]) - side }, gaps, plan);
    });
}

// Validate every move before writing. Keep tables, captions and figures together
// inside the same body, without stretching a figure or shrinking its text.
function spaceSections(project, gaps) {
    const panels = project.layers.filter(l => l.type === 'section');
    if (panels.length < 2) throw Error('項目を２つ以上配置してください。');
    if (!Object.values(gaps).every(n => Number.isInteger(n) && n >= 0)) throw Error('間隔は０以上の数で指定してください。');
    const tree = blockTree(panels);
    const plan = new Map();
    planBlocks(tree, tree.box, gaps, plan);
    applyBlockPlan(project, plan);
}

const isFigure = l => !l.badge && ['image','table','text','shape','chart'].includes(l.type);
const contains = (b, l) => l.x >= b.x && l.y >= b.y &&
    l.x + l.width <= b.x + b.width && l.y + l.height <= b.y + b.height;

function sectionBody(section, box = section) {
    const h = section.summary ? 0 : Math.ceil(section.headingHeight || 0);
    return { x: box.x, y: box.y + h, width: box.width, height: box.height - h };
}

function blockFigures(project, section) {
    const body = sectionBody(section);
    return project.layers.filter(l => isFigure(l) && contains(body, layerBounds(l)));
}

function applyBlockPlan(project, plan) {
    const panels = Array.from(plan.keys());
    for (const p of panels) {
        const next = plan.get(p);
        const before = sectionBody(p), after = sectionBody(p,next);
        const inside = blockFigures(project,p);
        if (inside.length) {
            const pack = blockBounds(inside.map(layerBounds));
            if (pack.width > after.width || pack.height > after.height)
                throw Error('「' + p.heading + '」の図表が収まりません。間隔を小さくするか、図表を縮めてください。');
            const dx = bound(after.x-before.x, Math.ceil(after.x-pack.x), Math.floor(after.x+after.width-pack.x-pack.width));
            const dy = bound(after.y-before.y, Math.ceil(after.y-pack.y), Math.floor(after.y+after.height-pack.y-pack.height));
            for (const l of inside) {
                if (l.locked && (dx || dy)) throw Error('図表の位置固定を解除してください。');
                plan.set(l, { x: l.x+dx, y: l.y+dy });
            }
        }
    }
    for (const [item, next] of plan) {
        if (next.width && next.width !== item.width)
            item.tabWidth = Math.min(next.width, (item.tabWidth || item.width) * next.width / item.width);
        Object.assign(item, next);
    }
}

function lockedWidth(layer, project) {
    return (layer.type === 'section' || layer.type === 'title') && project.settings.layout.lockWidths !== false;
}
function sharedColors(project) {
    const stored = project.settings.layout;
    const head = project.layers.find(l => l.type === 'section');
    return {
        headingBackgroundColor: stored.headingBackgroundColor ?? head?.headingBackgroundColor ?? navy,
        headingColor: stored.headingColor ?? head?.headingColor ?? '#ffffff',
        contentColor: stored.contentColor ?? head?.contentColor ?? ink
    };
}
function recolor(project, colors) {
    Object.assign(project.settings.layout, colors);
    const hasBanner = project.layers.some(l => l.type === 'title' && l.banner);
    for (const l of project.layers) {
        if (l.type === 'section') Object.assign(l, colors);
        if (l.type === 'table') {
            if (colors.headingBackgroundColor) l.headingBackgroundColor = colors.headingBackgroundColor;
            if (colors.headingColor) l.headingColor = colors.headingColor;
        }
        if (l.type === 'title' && colors.headingBackgroundColor) l.backgroundColor = colors.headingBackgroundColor;
        if (l.type === 'title' || (l.type === 'affiliation' && hasBanner)) {
            if (colors.headingColor) l.color = colors.headingColor;
        }
    }
}

const posterFonts = {
    'Noto Sans JP':'ゴシック', 'BIZ UDPGothic':'BIZ UDPゴシック', 'Yu Gothic':'游ゴシック',
    'Yu Mincho':'游明朝', 'serif':'明朝', 'Arial':'Arial', 'Times New Roman':'Times New Roman',
    'monospace':'等幅'
};
function insetPoster(page,mm) {
    const outer = page.layers.filter(l=>l.type==='title'||l.type==='section');
    if (!outer.length) return;
    const box=blockBounds(outer);
    const m=Math.round(mm*72/25.4);
    const sx=(page.canvas.width-2*m)/box.width, sy=(page.canvas.height-2*m)/box.height;
    if (sx<=0||sy<=0)throw Error('余白を小さくしてください。');
    for(const l of page.layers) {
        const right=m+Math.round((l.x+l.width-box.x)*sx);
        const bottom=m+Math.round((l.y+l.height-box.y)*sy);
        l.x=m+Math.round((l.x-box.x)*sx);
        l.y=m+Math.round((l.y-box.y)*sy);
        l.width=right-l.x;l.height=bottom-l.y;
        if(l.tabWidth)l.tabWidth=Math.round(l.tabWidth*sx);
        if(l.headingHeight)l.headingHeight=Math.round(l.headingHeight*sy);
        constrain(l,page.canvas);
    }
    page.settings.layout.margin=mm;
}
