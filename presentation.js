'use strict';

// The print surface has no editor handles or zoom. One CSS pixel there
// corresponds to one point in the poster's coordinate system.
async function editablePresentation(format) {
    if (!window.PptxGenJS) throw Error('PowerPoint出力機能を読み込めません。');
    const deck = new PptxGenJS();
    const pages = sheets();
    const [w,h] = paperMillimeters(pages[0]);
    deck.defineLayout({name:'Poster', width:w/25.4, height:h/25.4});
    deck.layout = 'Poster';
    deck.title = model.metadata.title;
    deck.author = presentationToolName;
    const host = $('printSheets');
    try {
        buildPrintedPages();
        host.classList.add('render-export');
        await prepareImages(host);
        await document.fonts.ready;
        const canvases = host.querySelectorAll('.canvas');
        pages.forEach((page,index) => {
            const canvas = canvases[index];
            const error = canvas.querySelector('.chart-error');
            if (error) throw Error((index+1)+'枚目のグラフ　'+error.textContent);
            const slide = deck.addSlide();
            slide.background = {color:page.canvas.background.slice(1)};
            const origin = canvas.getBoundingClientRect();
            const layers = new Map(page.layers.map(layer=>[layer.id,layer]));
            for (const element of canvas.children) {
                const layer = layers.get(element.dataset.layerId);
                presentationLayer(slide, layer, element, origin, format);
            }
        });
        return await deck.write({outputType:'blob',compression:true});
    } finally {
        host.classList.remove('render-export');
        host.replaceChildren();
    }
}

function slideBox(x, y, w, h) {
    return {x:x/72, y:y/72, w:w/72, h:h/72};
}

function slideRect(node, origin) {
    const r = node.getBoundingClientRect();
    return slideBox(r.left-origin.left, r.top-origin.top, r.width, r.height);
}

function slideColor(value) {
    if (value.startsWith('#')) return value.slice(1);
    return value.match(/\d+/g).slice(0,3).map(n=>Number(n).toString(16).padStart(2,'0')).join('');
}

function slideFont(style) {
    const family = style.fontFamily.split(',')[0].replace(/["']/g,'').trim();
    return {
        fontFace:family === 'serif' ? 'Yu Mincho' : family, fontSize:parseFloat(style.fontSize),
        bold:Number(style.fontWeight) >= 600, italic:style.fontStyle === 'italic', lang:'ja-JP',
        color:slideColor(style.color), underline:style.textDecorationLine.includes('underline') ? {style:'sng'} : undefined
    };
}

function slideRuns(node) {
    const runs = [];
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let child = walker.nextNode(); child; child = walker.nextNode()) {
        if (child.data) runs.push({text:child.data,options:slideFont(getComputedStyle(child.parentElement))});
    }
    return runs.length ? runs : '';
}

function slideText(slide, node, origin, name, options = {}) {
    const css = getComputedStyle(node);
    const r = node.getBoundingClientRect();
    const left = parseFloat(css.paddingLeft), top = parseFloat(css.paddingTop);
    const box = slideBox(r.x-origin.x+left, r.y-origin.y+top,
        Math.max(1,r.width-left-parseFloat(css.paddingRight)),Math.max(1,r.height-top-parseFloat(css.paddingBottom)));
    slide.addText(slideRuns(node), {
        ...box, ...slideFont(css), margin:0, paraSpaceAfter:0, paraSpaceBefore:0,
        valign:'top', align:css.textAlign === 'start' ? 'left' : css.textAlign,
        lineSpacing:parseFloat(css.lineHeight), objectName:name, ...options
    });
}

function slideBackground(slide, node, origin, name) {
    const style = getComputedStyle(node);
    if (style.backgroundColor === 'rgba(0, 0, 0, 0)') return;
    const radius = parseFloat(style.borderTopRightRadius);
    const diagonal = radius && !parseFloat(style.borderTopLeftRadius);
    slide.addShape(diagonal ? 'round2DiagRect' : radius ? 'roundRect' : 'rect', {
        ...slideRect(node,origin), objectName:name, fill:{color:slideColor(style.backgroundColor)},
        // PptxGenJS emits the single "adj" guide only valid for roundRect.
        // The diagonal preset has two different guides. Use its native defaults.
        line:{type:'none'}, flipH:!!diagonal, rectRadius:diagonal ? undefined : radius/72
    });
}

function presentationLayer(slide, layer, el, origin, format) {
    const rule=el.querySelector('.design-accent');
    if (layer.type === 'shape') return presentationShape(slide,layer,el);
    if (layer.type === 'section') {
        const heading = el.querySelector('.section-heading'), body = el.querySelector('.section-content');
        slideBackground(slide,body,origin,'本文背景');
        slideText(slide,body,origin,'本文');
        slideBackground(slide,heading,origin,'見出し背景');
        slideText(slide,heading,origin,'見出し',{valign:'middle',align:layer.centered || layer.summary ? 'center' : 'left'});
        if(rule)slideBackground(slide,rule,origin,'見出しの飾り');
        return;
    }
    if (el.querySelector('.text-content')) {
        slideBackground(slide,el,origin,'背景');
        slideText(slide,el.querySelector('.text-content'),origin,labels[layer.type]);
        if(rule)slideBackground(slide,rule,origin,'題名の飾り');
        return;
    }
    const caption = el.querySelector('.graphic-caption');
    if (caption) {
        slideBackground(slide,caption,origin,'キャプション背景');
        const number = caption.querySelector('b'), text = caption.querySelector(':scope > span');
        if (number.textContent) slideText(slide,number,origin,'図表番号',{wrap:false,align:'left'});
        if (text.textContent) slideText(slide,text,origin,'キャプション',{align:'left'});
    }
    if (layer.type === 'image') {
        const img = el.querySelector('img');
        slide.addImage({data:img.src, ...slideRect(img,origin), objectName:layer.badge?'ロゴ':'画像'});
    } else if (layer.type === 'table') {
        presentationTable(slide, el.querySelector('table'), origin, format);
    } else if (layer.type === 'chart') {
        presentationChart(slide, layer, el.querySelector('svg'), origin, format);
    }
}

function presentationShape(slide, layer, el) {
    const {x,y,width,height,shape,rotation} = layer;
    const stroke = {color:slideColor(layer.color),width:Math.min(layer.strokeWidth,width/3,height/3)};
    const label = el.querySelector('.shape-text');
    const base = {objectName:shapeNames[shape], rotate:(rotation+360)%360};
    const text = {...slideFont(getComputedStyle(label)), margin:0, align:'center', valign:'middle', paraSpaceAfter:0};
    if (shape === 'line' || shape === 'arrow') {
        slide.addShape('line',{...base, ...slideBox(x,y+height/2,width,0),
            line:{...stroke,endArrowType:shape==='arrow'?'triangle':'none'}});
        if (layer.text) {
            const offset = label.offsetHeight/2 + layer.strokeWidth;
            const angle = rotation * Math.PI/180;
            slide.addText(slideRuns(label),{...base,...text,...slideBox(x+Math.sin(angle)*offset,
                y+height/2-Math.cos(angle)*offset-label.offsetHeight/2,width,label.offsetHeight)});
        }
        return;
    }
    const options = {...base,...slideBox(x,y,width,height),line:stroke,
        fill:layer.noFill ? {transparency:100} : {color:slideColor(layer.backgroundColor)}};
    if (layer.text) slide.addText(slideRuns(label), {...options,...text,shape});
    else slide.addShape(shape,options);
}

function presentationTable(slide, table, origin, format) {
    const rows = Array.from(table.rows);
    const columns = rows.reduce((a,b)=>a.cells.length >= b.cells.length ? a : b);
    const data = rows.map(row => Array.from(row.cells, cell => {
        const css = getComputedStyle(cell);
        const fill = {color:css.backgroundColor === 'rgba(0, 0, 0, 0)' ? 'FFFFFF' : slideColor(css.backgroundColor)};
        const options = {...slideFont(css), align:'center', valign:'middle', fill};
        const text = slideRuns(cell);
        if (format === 'canva') {
            slide.addText(text, {...slideRect(cell,origin), ...options, objectName:'表のセル', margin:0,
                line:css.borderTopStyle === 'none' ? {type:'none'} : {color:slideColor(css.borderTopColor),width:1}});
        }
        const border = ['Top','Right','Bottom','Left'].map(side => ({
            type:css['border'+side+'Style'] === 'none' ? 'none' : 'solid',
            pt:parseFloat(css['border'+side+'Width']), color:slideColor(css['border'+side+'Color'])
        }));
        return {text,options:{...options,border}};
    }));
    if (format === 'canva') return;
    for (const row of data) while (row.length < columns.cells.length) row.push({text:''});
    slide.addTable(data, {...slideRect(table,origin), objectName:'表',autoPage:false,margin:0,
        fontFace:slideFont(getComputedStyle(table)).fontFace, lang:'ja-JP',
        colW:Array.from(columns.cells, cell=>cell.getBoundingClientRect().width/72),
        rowH:rows.map(row=>row.getBoundingClientRect().height/72)});
}

function presentationChart(slide, layer, svg, origin, format) {
    const {points, header} = chartSeries(layer);
    const type = layer.chartType;
    const simpleBar = type === 'bar' && !layer.annotations?.length && points.every(p=>p.low === p.high);
    if (format === 'pptx' && (simpleBar || type === 'line' || type === 'scatter')) {
        const values = points.map(p=>p.value);
        const title = layer.chartTitle?.trim();
        const axes = chartAxes(layer,header);
        const data = type === 'scatter' ? [{name:axes.x,values:points.map(p=>p.x)},{name:axes.y,values}] :
            [{name:axes.y,labels:points.map(p=>p.name),values}];
        const font = layer.fontSize;
        // Match the plotted limits and ticks. PptxGenJS otherwise formats
        // values as integers, even for decimal measurements.
        const {minimum,maximum,ticks}=chartScale(
            values.reduce((n,v)=>Math.min(n,v),Infinity),
            values.reduce((n,v)=>Math.max(n,v),-Infinity),simpleBar);
        slide.addChart(type,data,{...slideRect(svg,origin),objectName:chartNames[type],barDir:'col',
            chartColors:[slideColor(layer.color)],showLegend:false,showTitle:!!title,title,titleFontSize:font,
            dataLabelFormatCode:'General',valAxisLabelFormatCode:'General',
            valAxisMinVal:minimum,valAxisMaxVal:maximum,valAxisMajorUnit:Number((ticks[1]-ticks[0]).toPrecision(14)),
            chartArea:{fill:{color:'FFFFFF'}}, showValue:type!=='scatter',dataLabelPosition:type==='line'?'t':'outEnd',
            catAxisLabelFontSize:font*.85,valAxisLabelFontSize:font*.8,dataLabelFontSize:font*.8,
            showCatAxisTitle:true,catAxisTitle:axes.x,catAxisTitleFontSize:font*.85,
            showValAxisTitle:true,valAxisTitle:axes.y,valAxisTitleFontSize:font*.85,
            lineSize:type==='scatter'?0:Math.max(1,font*.1),lineDataSymbol:'circle',
            lineDataSymbolSize:Math.min(72,Math.max(2,Math.round(font*.4)))});
        return;
    }
    // Canva skips native Office charts. Keep each plotted mark and label
    // editable, including the exact whisker, uncertainty and bracket geometry.
    const r = svg.getBoundingClientRect();
    const x = r.left-origin.left, y = r.top-origin.top;
    for (const node of svg.querySelectorAll('rect,line,circle,polyline,text')) {
        const css = getComputedStyle(node);
        const line = css.stroke === 'none' ? {type:'none'} : {color:slideColor(css.stroke),width:parseFloat(css.strokeWidth)};
        const options = {objectName:chartNames[type],line};
        if (node.tagName === 'text') {
            const b = node.getBBox(), f = parseFloat(css.fontSize);
            const rotate = node.classList.contains('axis-y') ? 270 : 0;
            const end = node.getAttribute('text-anchor') === 'end';
            const pad = Math.max(0,Math.min(f*.25,b.x,r.width-b.x-b.width));
            slide.addText(node.textContent,{...slideBox(x+b.x-pad,y+b.y,b.width+(end?1:2)*pad,b.height),
                ...slideFont(css),objectName:'グラフの文字',color:slideColor(css.fill),margin:0,
                rotate,wrap:false,align:end?'right':'center',valign:'middle'});
        } else if (node.tagName === 'line' || node.tagName === 'polyline') {
            const pts = node.points ? Array.from(node.points) :
                [1,2].map(i=>({x:+node.getAttribute('x'+i),y:+node.getAttribute('y'+i)}));
            for (let i=1; i<pts.length; i++) {
                const a = pts[i-1], b = pts[i];
                slide.addShape('line',{...options,flipV:(b.x-a.x)*(b.y-a.y)<0,
                    ...slideBox(x+Math.min(a.x,b.x),y+Math.min(a.y,b.y),Math.abs(b.x-a.x),Math.abs(b.y-a.y))});
            }
        } else {
            const b = node.getBBox();
            slide.addShape(node.tagName === 'circle'?'ellipse':'rect',{...options,...slideBox(x+b.x,y+b.y,b.width,b.height),
                fill:{color:slideColor(css.fill),transparency:Math.round(100*(1-Number(css.fillOpacity)))}});
        }
    }
}
