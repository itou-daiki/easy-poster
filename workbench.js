'use strict';

// Controls live outside the artwork so they cannot enter an exported sheet.
const toolPaths = {
    search:'M18 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0zM16 15l6 6',
    magnify:'M18 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0zM16 15l6 6M8 10h6M11 7v6',
    returnView:'M10 4H4v6M14 4h6v6M4 14v6h6M20 14v6h-6M9 9h6v6H9z',
    newBtn:'M3 3h18v18H3z M3 9h18M12 9v12',
    importBtn:'M2 18V5h8l2 3h9v3M2 19l3-8h17l-3 8z',
    saveProjectBtn:'M5 3h12l4 4v14H3V3h2 M7 3v6h9V3M7 21v-8h10v8',
    previewBtn:'M2 12Q12 -3 22 12Q12 27 2 12z M15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0',
    exportBtn:'M6 8V3h12v5M6 17H2V8h20v9h-4 M6 14h12v7H6z M18 11h.5',
    addTextBtn:'M4 7V4h16v3M12 4v16M8 20h8',
    addImageBtn:'M3 4h18v16H3z M3 17l6-6 4 4 3-3 5 5 M17 8a1.3 1.3 0 1 1-2.6 0a1.3 1.3 0 1 1 2.6 0',
    addTableBtn:'M3 4h18v16H3zM3 9h18M3 14.5h18M9 9v11M15 9v11',
    addChartBtn:'M3 20V4M3 20h19M7 16v-5h3v5zM13 16V4h3v12zM19 16V8h3v8z',
    addShapeBtn:'M12 13H3V4h10v7 M21 16a5 5 0 1 1-10 0a5 5 0 1 1 10 0',
    addSectionBtn:'M3 5h18v5H3zM3 14h10M3 18h8 M18 13v8M14 17h8',
    undoBtn:'M9 5L3 11l6 6 M4 11h10q7 0 7 8',
    redoBtn:'M15 5l6 6-6 6M20 11H10q-7 0-7 8',
    focusBtn:'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
    panBtn:'M7 12V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-7a1.5 1.5 0 0 1 3 0v8-5a1.5 1.5 0 0 1 3 0v8a7 7 0 0 1-13 4l-4-6q0-3 3-1l2 2z',
    slidesBtn:'M3 4h18v12H3zM12 16v5M7 21h10M8 8h8M8 11h5',
    startTitle:'M4 16L17 3l4 4L8 20l-5 1zM14 6l4 4',
    sampleBtn:'M2 11L22 3l-7 18-4-7zM11 14L22 3M11 14l-2 6 4-3',
    preflightBtn:'M6 4h12v17H4V4h2M9 3h6v3H9zM7 13l3 3 5-6',
    jumpSpacing:'M3 5h18M3 19h18M12 8v8M9 11l3-3 3 3M9 13l3 3 3-3',
    visible:'M2 12Q12 -2 22 12Q12 26 2 12zM15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0',
    hidden:'M3 3l18 18M6 8l-4 4q6 9 14 6M10 5q7-1 12 7l-3 4',
    delete:'M3 6h18 M6 6l1 15h10l1-15M9 6V3h6v3M10 10v7M14 10v7',
    left:'M4 3v18M7 6h14v4H7zM7 14h9v4H7z',
    center:'M12 2v4M12 10v4M12 18v4M3 6h18v4H3zM7 14h10v4H7z',
    right:'M20 3v18M3 6h14v4H3zM8 14h9v4H8z'
};

function toolIcon(key) {
    const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
    icon.setAttribute('aria-hidden','true');
    icon.setAttribute('class','ui-icon');
    icon.setAttribute('viewBox','0 0 24 24');
    const path=document.createElementNS(icon.namespaceURI,'path');
    path.setAttribute('d',toolPaths[key]);
    icon.append(path);
    return icon;
}

function setupWorkbench() {
    const search=$('layerSearch');
    search.parentElement.prepend(toolIcon('search'));
    search.oninput=searchLayers;
    search.onkeydown=event=>{
        if (event.isComposing) return;
        if (event.key==='Enter') $('searchResults').querySelector('button')?.click();
        if (event.key==='Escape') {
            event.preventDefault();
            event.stopPropagation();
            $('clearSearch').click();
        }
    };
    $('clearSearch').onclick=()=>{
        search.value='';
        searchLayers();
        search.focus();
    };
    $('zoomSelection').onclick=toggleSelectionZoom;
    for (const button of all('.header-actions button, .quick button, .canvas-tools button, #startTitle, #sampleBtn, #jumpSpacing, #preflightBtn')) {
        if (!toolPaths[button.id]) continue;
        button.prepend(toolIcon(button.id));
    }
    $('sampleBtn').onclick=$('openExample').onclick=()=>startTemplate('example');
    $('startTitle').onclick=()=>{
        const title=model.layers.find(l=>l.type==='title' && l.visible);
        if(!title)return;
        select(title);
        layerElement(title).scrollIntoView({block:'nearest'});
        const input=/** @type {HTMLTextAreaElement} */ ($('textContent'));
        input.focus();
        input.select();
    };
    $('jumpSpacing').onclick=()=>{
        $('paperMargin').focus({preventScroll:true});
        $('spacingTitle').scrollIntoView({block:'start'});
    };
}

function locateLayer(layer) {
    if (document.body.classList.contains('focus')) toggleFocus();
    panMode(false);
    select(layer);
    if (layer.visible) layerElement(layer).scrollIntoView({block:'nearest',inline:'nearest'});
}

// Search display text only. Never index image data, IDs or saved history.
function searchLayers() {
    const search=$('layerSearch'), results=$('searchResults'), count=$('searchCount');
    const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
    const query=normalize(search.value);
    $('layersList').hidden=!!query;
    $('clearSearch').hidden=!search.value;
    results.hidden=count.hidden=!query;
    results.replaceChildren();
    if (!query) return;
    for (const [index,page] of sheets().entries()) {
        for (const layer of page.layers) {
            const title=nameOf(layer);
            const values=[title,labels[layer.type],layer.text,layer.content,layer.chartTitle,
                layer.chartData,layer.tableData,layer.xAxisLabel,layer.yAxisLabel,layer.caption,
                ...(layer.annotations || []).map(note=>note.text)];
            const match=values.find(s=>s && normalize(s).includes(query));
            if (!match) continue;
            const button=document.createElement('button'), location=document.createElement('small');
            const excerpt=document.createElement('span');
            const source=match.replace(/\s+/g,' ').trim();
            const start=Math.max(0,normalize(source).indexOf(query)-10);
            const block=isFigure(layer) && sections(page).find(s=>contains(s,layerBounds(layer)));
            location.textContent=[(model.peer||model.deck)?(index+1)+'枚目':'',block?.heading,layer.visible?'':'非表示'].filter(Boolean).join(' ・ ');
            excerpt.textContent=(start?'…':'')+source.slice(start,start+58)+(source.length>start+58?'…':'');
            if (location.textContent) button.append(location);
            if (match!==title) {
                const name=document.createElement('strong');
                name.textContent=title.slice(0,48);
                button.append(name);
            }
            button.append(excerpt);
            button.onclick=()=>{
                search.value='';
                changeSheet(index);
                const target=model.layers.find(l=>l.id===layer.id);
                if (target) locateLayer(target);
            };
            results.append(button);
        }
    }
    count.textContent=results.childElementCount ? (model.deck||model.peer?sheets().length+'枚から ':'')+results.childElementCount+'件' : '一致する要素がありません';
}

// This is a temporary view of the selected artwork, never a document edit.
let selectionOrigin=null;
function selectionScale(box) {
    return Math.min((viewport.clientWidth-36)/box.width,(viewport.clientHeight-36)/box.height,4);
}
function syncSelectionZoom() {
    const button=$('zoomSelection');
    button.hidden=preview || !(selectionOrigin || selected?.visible);
    if (button.hidden) return;
    const label=selectionOrigin?'表示を戻す':selectionScale(layerBounds(selected))>zoom?'選択を拡大':'選択全体';
    if (button.textContent!==label) button.replaceChildren(toolIcon(selectionOrigin?'returnView':'magnify'),label);
}
function toggleSelectionZoom() {
    if (selectionOrigin) return restoreView(selectionOrigin);
    if (!selected?.visible) return;
    const box=layerBounds(selected);
    selectionOrigin=viewPosition();
    fit='';
    setZoom(selectionScale(box));
    const frame=viewport.getBoundingClientRect(), canvas=paper.getBoundingClientRect();
    viewport.scrollBy(canvas.left+(box.x+box.width/2)*zoom-frame.left-frame.width/2,
        canvas.top+(box.y+box.height/2)*zoom-frame.top-frame.height/2);
}

// Keep incomplete input out of history, downloads and live collaboration.
function openDataEditor(layer) {
    const dialog=$('dataDialog'), input=$('dataInput'), preview=$('dataPreview');
    const apply=$('dataApply'), error=$('dataError'), summary=$('dataSummary');
    const table=layer.type==='table', field=table?'tableData':'chartData';
    const initial=layer[field];
    $('dataHeading').textContent=(table?'表':chartNames[layer.chartType])+'のデータ編集';
    $('dataHelp').textContent=table?'列は半角カンマ（,）で区切り、行ごとに改行します。1行目が見出しです。':chartHelp(layer);
    input.value=initial;
    function update() {
        preview.replaceChildren();
        error.textContent='';
        summary.textContent='プレビュー';
        const value=input.value;
        try {
            if (table) {
                if (value.includes('\t')) throw Error('列は半角カンマ（,）で区切ってください。');
                const rows=tableRows(value);
                const columns=Math.max(...rows.map(row=>row.length));
                summary.textContent='プレビュー　'+rows.length+'行 × '+columns+'列';
                const grid=document.createElement('table');
                for (const [i,values] of rows.entries()) {
                    const row=grid.insertRow();
                    for (const text of values) {
                        const cell=document.createElement(i?'td':'th');
                        cell.textContent=text;
                        row.append(cell);
                    }
                }
                preview.append(grid);
            } else {
                const height=parseFloat(layerElement(layer)?.querySelector('.graphic-body')?.style.height);
                preview.append(chartGraphic({...layer,chartData:value},height || layer.height,model.settings.layout));
            }
        } catch (e) {
            error.textContent=e.message;
        }
        apply.disabled=!!error.textContent;
        preview.hidden=apply.disabled;
    }
    input.oninput=update;
    apply.onclick=()=>{
        const target=$(field);
        if (selected?.id!==layer.id || !target || target.value!==initial || selected.chartType!==layer.chartType || selected.boxMode!==layer.boxMode) {
            error.textContent='編集中に元のデータが変わりました。入力内容をコピーしてから、開き直してください。';
            return;
        }
        if (input.value!==initial) {
            lastEdit=null;
            target.value=input.value;
            target.dispatchEvent(new Event('input',{bubbles:true}));
            lastEdit=null;
        }
        dialog.close();
    };
    dialog.onclose=()=>{
        input.oninput=apply.onclick=null;
        input.value='';
        preview.replaceChildren();
    };
    update();
    dialog.showModal();
}

// Hints belong to the initial workspace only, never to the printable canvas.
function showEntryGuides() {
    if (studioMode) return;
    const host=document.createElement('div');
    host.className='entry-guides';
    host.setAttribute('aria-hidden','true');
    const hints=['研究の目的','参考にした研究','予想と理由','実験の手順','結果の表・グラフ','結果から言えること','引用した資料'];
    sections(model).forEach((section,i)=>{
        const slot=document.createElement('span');
        const {x,y,width,height}=sectionBody(section);
        const horizontal=n=>100*n/model.canvas.width+'%';
        const vertical=n=>100*n/model.canvas.height+'%';
        Object.assign(slot.style,{left:horizontal(x),top:vertical(y),width:horizontal(width),height:vertical(height)});
        slot.append(toolIcon(i===4?'addChartBtn':'startTitle'),hints[i]);
        host.append(slot);
    });
    paper.parentElement.append(host);
}

// Align the visible outline (including rotation) to the containing section.
// An independent object outside a section uses the paper as its reference.
function alignmentTools(layer,host) {
    const frameFor=()=>sections(model).find(l=>l.visible && contains(sectionBody(l),layerBounds(layer)));
    const group=document.createElement('fieldset');
    group.className='align-tools';
    const legend=document.createElement('legend');
    const updateLabel=()=>{ legend.textContent=frameFor()?'項目内で整列':'用紙に整列'; };
    updateLabel();
    group.addEventListener('geometrychange',updateLabel);
    group.append(legend);
    for (const [key,label,fraction] of [['left','左揃え','0'],['center','中央揃え','0.5'],['right','右揃え','1']]) {
        const button=document.createElement('button');
        button.type='button';
        button.dataset.align=key;
        button.title=label;
        button.setAttribute('aria-label',label);
        button.disabled=!!layer.locked;
        button.append(toolIcon(key));
        button.onclick=()=>{
            const rect=layerBounds(layer);
            const section=frameFor();
            const frame=section?sectionBody(section):{x:0,width:model.canvas.width};
            const offset=frame.x+(frame.width-rect.width)*Number(fraction)-rect.x;
            if(Math.abs(offset)<.001)return;
            const nextX=layer.x+offset;
            // At a rotated edge round inward, so the next alignment keeps
            // the same reference block rather than jumping to the paper.
            layer.x=key==='left'?Math.ceil(nextX):key==='right'?Math.floor(nextX):nextX;
            constrain(layer,model.canvas);
            renderLayer(layer);
            syncGeometry();
            updateList();
            commit();
            layerElement(layer).scrollIntoView({block:'nearest',inline:'nearest'});
        };
        group.append(button);
    }
    host.append(group);
}

// Original diagram, rendered once when the editable example is requested.
// Measurements are fictional. Derive the graph, means and table from one set.
function flightExample() {
    const rows=[[12,4.1,4.3,4.2],[16,6.6,7.2,6.9],[20,5.4,5.1,5.7]];
    const means=rows.map(([,a,b,c])=>((a+b+c)/3).toFixed(1));
    const art=document.createElement('canvas');
    art.width=2160;art.height=532;
    const g=art.getContext('2d');
    function polygon(fill,...points){
        g.beginPath();
        for(const [x,y] of points)g.lineTo(x,y);
        g.closePath();g.fillStyle=fill;g.fill();
    }
    rows.forEach(([span],i)=>{
        g.save();
        g.translate(360+i*720,16);
        const [base,shade,fold]=[
            ['#63aff2','#1363b5','#103c80'],
            ['#42bdba','#067f87','#064958'],
            ['#ffb554','#ed792b','#a24313']
        ][i];
        const wing=span*14;
        polygon(base,[0,0],[-wing,314],[-38,276],[0,368],[38,276],[wing,314]);
        polygon(shade,[0,0],[wing,314],[38,276],[0,368]);
        polygon(fold,[0,0],[38,276],[0,368],[-38,276]);
        polygon('#ffffff',[0,0],[-7,265],[0,349]);
        polygon('#ffffff55',[0,0],[-wing,314],[-wing*.55,292]);
        polygon('#ffffff33',[0,0],[wing,314],[wing*.55,292]);
        g.strokeStyle='#476987';g.lineWidth=4;g.beginPath();
        g.moveTo(-wing,386);g.lineTo(-wing,422);g.moveTo(wing,386);g.lineTo(wing,422);
        g.moveTo(-wing,404);g.lineTo(wing,404);g.stroke();
        g.textAlign='center';g.fillStyle='#142f50';g.font='bold 56px sans-serif';
        g.fillText(span+' cm',0,488);
        g.restore();
    });
    const page=newPoster('report'), peer=page.peer;
    page.metadata.title='紙飛行機の翼幅と飛距離';
    for(const p of [page,peer]){
        applyDesign(p,'ocean');
        p.canvas.background='#ffffff';
        p.settings.layout.captionSize=40;
    }
    const [title,byline]=page.layers;
    title.text='紙飛行機の翼幅と飛距離の関係';
    title.fontSize=90;
    byline.text='物理実験班　｜　研究ポスターの作例（架空データ）';
    byline.fontSize=42;
    page.layers=page.layers.filter(l=>!l.badge);
    const [method,values,chart,summary]=sections(page);
    function panel(block,heading,content,x,y,width,height){
        Object.assign(block,{heading,content,x,y,width,tabWidth:width,height,headingSize:56,fontSize:48,headingHeight:108});
    }
    panel(method,'Ⅰ　実験方法','同じ重さの紙で翼幅を変え、同じ高さから３回ずつ飛ばした。',57,377,2270,864);
    addLayer(page,{type:'image',name:'翼幅の比較',src:art.toDataURL(),x:112,y:605,width:2160,height:620,number:'図1',caption:'３種類の紙飛行機を上から見た図'});
    panel(values,'Ⅱ　測定結果','',57,1277,1115,870);
    addLayer(page,{type:'table',name:'飛距離',x:86,y:1442,width:1057,height:625,fontSize:47,
        headingBackgroundColor:'#e0edfa',headingColor:'#183d63',rowHeights:[125,125,125,125],
        tableData:['翼幅,１回,２回,３回,平均',...rows.map((r,i)=>[r[0]+' cm',...r.slice(1),means[i]].join(','))].join('\n'),
        number:'表1',caption:'翼幅ごとの飛距離（m）'});
    panel(chart,'Ⅲ　平均飛距離','',1212,1277,1115,870);
    addLayer(page,{type:'chart',name:'平均飛距離',x:1240,y:1418,width:1059,height:704,fontSize:48,color:'#087f89',chartType:'bar',boxMode:'raw',
        chartData:['翼幅（cm）,飛距離（m）',...rows.map((r,i)=>r[0]+','+means[i])].join('\n'),number:'図2',caption:'３回の平均'});
    panel(summary,'Ⅳ　結果の読み取り','平均飛距離は翼幅16 cmで最も長く、6.9 mだった。\n翼幅を20 cmまで広げると、平均飛距離は1.5 m短くなった。\n\n投げ方の違いが結果に影響していないか、２枚目の図3で測定値のばらつきを確かめる。',57,2183,2270,1130);
    summary.fontSize=61;
    const phrase='翼幅16 cm';
    const from=summary.content.indexOf(phrase);
    summary.rich={content:[{from,to:from+phrase.length,bold:true,color:'#075f70'}]};
    const [result,discussion,thanks,conclusion,refs]=sections(peer);
    result.heading='Ⅴ　飛距離のばらつき';
    result.content='同じ翼幅でも飛距離に差が出た。翼幅16 cmでは、最短と最長の差は0.6 mだった。';
    addLayer(peer,{type:'chart',name:'飛距離の分布',chartData:['翼幅（cm）,飛距離（m）',...rows.map(r=>r.join(','))].join('\n'),
        chartType:'dot',boxMode:'raw',fontSize:52,color:'#125aac',number:'図3',caption:'各機の飛距離（１点が１回の測定）',x:137,y:436,width:2110,height:1040});
    discussion.content='翼を広くすると、飛ぶ姿勢が変わった。\n\nただし、手で投げたため、初速や角度の差が飛距離に影響した可能性がある。翼幅だけが原因とは言えない。';
    conclusion.content='今回の３条件では、翼幅16 cmの平均飛距離が最も長かった。\n\n次は発射台を使い、同じ速さと角度で飛ばして確かめたい。';
    thanks.content='機体の製作と測定を分担した実験班に感謝します。';
    refs.heading='図とデータについて';
    refs.content='授業用に作成した架空の測定例。図1は模式図で、実物の縮尺とは異なる。';
    for(const block of sections(peer))block.fontSize=50;
    return page;
}
