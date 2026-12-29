'use strict';
const svgNS='http://www.w3.org/2000/svg';
function svgElement(tag,props={},content) {
    const el=document.createElementNS(svgNS,tag);
    for(const [k,v] of Object.entries(props)) el.setAttribute(k,String(v));
    if(content != null) el.textContent=content;
    return el;
}
function svgRoot(w,h) {
    return svgElement('svg',{viewBox:'0 0 '+w+' '+h,width:w,height:h,role:'img'});
}
// Generate a small schematic from the same positions and colours as the editable page.
function templateMiniature(page) {
    const {width, height, background} = page.canvas;
    const svg = svgRoot(width, height);
    svg.classList.add('miniature');
    const rect = (x, y, width, height, fill, rx = 0) =>
        svg.append(svgElement('rect', {x, y, width, height, fill, rx}));
    rect(0, 0, width, height, background);
    const design = posterDesigns[page.settings.layout.design];
    for (const layer of page.layers) {
        const title = layer.type === 'title';
        if (!title && layer.type !== 'section') continue;
        const {x, y, width: w, height: h} = layer;
        const band = title ? h : layer.headingHeight;
        if (!title) rect(x, y + band, w, h - band, '#fff');
        rect(x, y, w, band, design.head, design.rounded ? 24 : 0);
        if (design.rule === 'underline') rect(x, y + band - 24, w, 24, design.accent);
        if (design.rule === 'side') rect(x, y, 34, band, design.accent);
        if (design.rule === 'inset') rect(title ? x + w - 70 : x + 28, y + band/4, 22, band/2, design.accent);
        if (title) {
            rect(x + w*.27, y + 62, w*.46, 55, design.text);
            rect(x + w*.37, y + 168, w*.26, 26, design.text);
        } else {
            rect(x + 70, y + 36, Math.min(w*.54, 480), 32, design.text);
            const lines = Math.min(3, Math.floor((h - band - 52)/70));
            for (let i = 0; i < lines; i++)
                rect(x + 60, y + band + 60 + i*70, (w - 120)*(i === lines - 1 ? .62 : 1), 25, '#dce3e9');
        }
    }
    return svg;
}

function shapeGraphic(l) {
    const {width:w,height:h,color:stroke,strokeWidth:s,shape}=l;
    const el=svgRoot(w,h), border=Math.min(s,w/3,h/3), d=border/2;
    const style={fill:l.noFill?'none':l.backgroundColor,stroke,'stroke-width':border,'stroke-linejoin':'round'};
    if (shape==='ellipse') el.append(svgElement('ellipse',{cx:w/2,cy:h/2,rx:w/2-d,ry:h/2-d,...style}));
    else if(shape==='triangle') el.append(svgElement('polygon',{points:[w/2,d,w-d,h-d,d,h-d].join(' '),...style}));
    else if(shape==='arrow'||shape==='line'){
        const size=Math.min(w*.3,h/2,Math.max(14,4*s));
        el.append(svgElement('line',{x1:0,y1:h/2,x2:shape==='arrow'?w-size/2:w,y2:h/2,stroke,'stroke-width':border}));
        if(shape==='arrow') el.append(svgElement('polygon',{points:[w-size,h/2-size,w,h/2,w-size,h/2+size].join(' '),fill:stroke}));
    } else el.append(svgElement('rect',{x:d,y:d,width:w-border,height:h-border,...style}));
    return el;
}
function chartGraphic(layer, height, layout) {
    const {width, color, fontSize:f, chartType:type} = layer;
    const {header, points} = chartSeries(layer);
    const {brackets, notes} = chartAnnotations(layer, points);
    const baseline = type === 'bar';
    const values = baseline || type === 'line';
    const {minimum,maximum,ticks}=chartScale(
        points.reduce((v,p)=>Math.min(v,p.low),Infinity),
        points.reduce((v,p)=>Math.max(v,p.high),-Infinity),baseline);
    const span = maximum - minimum;
    const svg = svgRoot(width,height);
    const title = layer.chartTitle?.trim();
    const axes = chartAxes(layer,header);
    const family = layout.apa ? 'Arial, sans-serif' : typeface(layer.fontFamily || font);
    svg.setAttribute('font-family', family);
    svg.setAttribute('aria-label', [title,chartNames[type],'横軸 '+axes.x,'縦軸 '+axes.y].filter(Boolean).join('、'));
    const add = (tag, attrs, value) => svg.append(svgElement(tag, attrs, value));
    // Simple strokes also translate directly to editable presentation lines.
    function strokes(name, segments, stroke, width) {
        const group = svgElement('g',{class:name,stroke,'stroke-width':width,fill:'none'});
        for (const [x1,y1,x2,y2] of segments) group.append(svgElement('line',{x1,y1,x2,y2}));
        svg.append(group);
    }
    const digits = n => String(n);
    const measure = document.createElement('canvas').getContext('2d');
    measure.font = f + 'px ' + family;
    const tooSmall = () => { throw Error('グラフを広げるか、文字サイズを小さくしてください。'); };
    function text(x, y, value, room, size = 1, attrs = {}) {
        const natural = measure.measureText(value).width;
        const scale = Math.min(size, room / Math.max(1,natural));
        if (scale < .58 && attrs.class === 'chart-title')
            throw Object.assign(Error('見出しが長すぎます。短くするかグラフを広げてください。'),{field:'chartTitle'});
        if (scale < .58) tooSmall();
        add('text', {x,y,'font-size':f*scale,fill:'#152535','text-anchor':'middle',...attrs}, value);
    }
    const left = Math.max(...ticks.map(t => measure.measureText(digits(t)).width)) * .84 + f * 1.95;
    const scatter = type === 'scatter';
    const right = width - f * (scatter ? 1.6 : .4);
    const headerSpace = title ? 1.55 : 0;
    const top = f * (headerSpace + (values ? 1.5 : .7) + brackets.length*1.7 + notes.reduce((max,list)=>Math.max(max,list.length),0)*1.1);
    const bottom = height - f * (values && minimum < 0 ? 4.35 : 3.35);
    const step = (right - left) / points.length;
    if ((scatter ? right-left < f*6 : step < f*1.1) || bottom-top < f*3) tooSmall();
    const cx = i => left + step * (i+.5);
    const y = value => bottom - (value-minimum) / span * (bottom-top);
    const line = Math.max(1,f*.06);
    add('rect', {width,height,fill:'white'});
    if (title) text(width/2, f*1.15, title, width-f, 1, {class:'chart-title','font-weight':700});
    const xMid = (left+right)/2, yMid = (top+bottom)/2;
    text(f*.7, yMid, axes.y, bottom-top, .94, {class:'axis-y','dominant-baseline':'central',
        transform:'rotate(-90 '+(f*.7)+' '+yMid+')'});
    // Leave space for Japanese font descenders in WebKit as well as Chromium.
    const axisY = height-f*.56;
    text(xMid,axisY,axes.x,right-left,.94,{class:'axis-x'});
    brackets.forEach(({left,right,text:label},i) => {
        const x1 = cx(left), x2 = cx(right), mid = (x1+x2)/2, level = (headerSpace+1.3+i*1.7)*f;
        strokes('bracket',[[x1,level+f*.34,x1,level],[x1,level,x2,level],[x2,level,x2,level+f*.34]],'#152535',line*1.25);
        if (label) text(mid,level-f*.28,label,2*Math.min(mid,width-mid)-f,.9,{class:'annotation'});
    });
    for (const t of ticks) {
        if (baseline && t && Math.abs(y(t)-y(0)) < f*.85) continue;
        add('line',{x1:left,x2:right,y1:y(t),y2:y(t),stroke:'#c0ccd7','stroke-width':line*.55});
        text(left-f*.3,y(t)+f*.28,digits(t),left,.8,{'text-anchor':'end'});
    }
    if (baseline) {
        add('line',{x1:left,x2:right,y1:y(0),y2:y(0),stroke:'#45576a','stroke-width':line});
        if (!ticks.includes(0)) text(left-f*.3,y(0)+f*.28,'0',left,.8,{'text-anchor':'end'});
    }
    if (scatter) {
        const {minimum:min, maximum:max, ticks:xTicks}=chartScale(
            points.reduce((v,p)=>Math.min(v,p.x),Infinity),points.reduce((v,p)=>Math.max(v,p.x),-Infinity));
        const x = v => left + (v-min)/(max-min)*(right-left);
        add('line',{x1:left,x2:left,y1:top,y2:bottom,stroke:'#45576a','stroke-width':line});
        for (const v of xTicks) {
            text(x(v),bottom+f*1.1,digits(v),Math.min(f*3,(right-left)/xTicks.length),.8);
        }
        for (const p of points) add('circle',{cx:x(p.x),cy:y(p.value),r:f*.18,fill:color,'fill-opacity':.8});
        return svg;
    }
    if (type === 'line') {
        add('polyline',{points:points.map((p,i)=>cx(i)+','+y(p.value)).join(' '),fill:'none',stroke:color,'stroke-width':line*1.7});
    }
    points.forEach(({name,value,low,high,q1,q3,values},i) => {
        const x = cx(i);
        text(x, axisY-f*1.4, name, step*.94, .88);
        notes[i].forEach((note,j) => {
            const above = baseline ? y(Math.max(0,high))-f*1.55 : y(high)-f*.5;
            text(x, above-j*f*1.1, note, step*.94, .86, {class:'annotation','font-weight':700});
        });
        if (type === 'dot') {
            const counts = new Map();
            for (const v of values) counts.set(v,(counts.get(v) || 0)+1);
            for (const [v,n] of counts) {
                const gap = Math.min(f*.45,step*.9/n);
                for (let k=0; k<n; k++) add('circle',{cx:x+gap*(k-(n-1)/2),cy:y(v),r:gap*.44,fill:color});
            }
            return;
        }
        if (type === 'box') {
            const half = Math.min(step*.26, f*2.4);
            const cap = at => [x-half*.6,y(at),x+half*.6,y(at)];
            strokes('whisker',[cap(high),[x,y(high),x,y(q3)],[x,y(q1),x,y(low)],cap(low)],color,line*1.4);
            add('rect',{class:'box',x:x-half,y:y(q3),width:half*2,height:y(q1)-y(q3),
                fill:color,'fill-opacity':.18,stroke:color,'stroke-width':line*1.5});
            add('line',{class:'median',x1:x-half,x2:x+half,y1:y(value),y2:y(value),stroke:color,'stroke-width':line*2.6});
            return;
        }
        if (type === 'line') add('circle',{cx:x,cy:y(value),r:f*.18,fill:color});
        else {
            add('rect',{class:'bar',x:x-step*.27,y:Math.min(y(0),y(value)),width:step*.54,height:Math.abs(y(0)-y(value)),fill:color});
            if (high > low) {
                const cap = Math.min(step*.14, f*.65);
                const lines = [[x,y(low),x,y(high)], [x-cap,y(low),x+cap,y(low)], [x-cap,y(high),x+cap,y(high)]];
                strokes('error-outline',lines,'white',line*2.7);
                strokes('error-bar',lines,'#152535',line*1.35);
            }
        }
        text(x, value < 0 ? y(low)+f*1.05 : y(high)-f*.38, String(value), step*.94, .86);
    });
    return svg;
}

function mediaBox(el,l,layout) {
    const cap=document.createElement('div');
    cap.className='graphic-caption';
    cap.style.fontFamily=typeface(layout.captionFont||font);
    const size=layout.captionSize||Math.round(17*model.canvas.width/1191);
    cap.style.fontSize=size+'px';
    const number=document.createElement('b'),title=document.createElement('span');
    richField(number,l,'number');
    richField(title,l,'caption');
    const show=!!(l.number||l.caption);
    cap.append(number,title);
    const largest=Math.max(size,...[...l.rich?.caption||[],...l.rich?.number||[]].map(r=>r.size||0));
    const capHeight=show?Math.ceil(largest*(layout.apa && l.number && l.caption ? 3:1.6)):0;
    const box=document.createElement('div');
    box.className='graphic-body';
    box.style.height=Math.max(1,l.height-capHeight)+'px';
    if(layout.apa || l.type==='table') el.append(cap,box);else el.append(box,cap);
    if(!show)cap.remove();
    cap.style.height=capHeight+'px';
    return box;
}
function typeface(key){
    return key==='serif'||key==='Yu Mincho'||key==='Times New Roman' ?
        key+', "Yu Mincho", "Hiragino Mincho ProN", serif' : key+', "Hiragino Sans", "Yu Gothic", sans-serif';
}

// Convert laid-out text lines into SVG text. No HTML foreignObject or canvas
// snapshots. Browser-provided glyph positions retain Japanese line breaks.
function exportSVG(root, w, h, background) {
    const drawing=svgRoot(w,h), rect=root.getBoundingClientRect(), scale=rect.width/w;
    if (background) drawing.append(svgElement('rect',{width:w,height:h,fill:background}));
    const pos=r=>({x:(r.left-rect.left)/scale,y:(r.top-rect.top)/scale,width:r.width/scale,height:r.height/scale});
    const alpha=c=>c!=='rgba(0, 0, 0, 0)' && c!=='transparent';
    function visit(node, parent = drawing) {
        if (node.hidden||!node.getClientRects().length||node.matches('.align-guide,.edit-handle,.empty-badge'))return;
        const add=(type,attrs,t)=>parent.append(svgElement(type,attrs,t));
        const css=getComputedStyle(node), box=pos(node.getBoundingClientRect());
        const rotation = node.style.getPropertyValue('--rotation');
        if (parseFloat(rotation)) {
            // Measure text on its original lines, then rotate the whole group
            // before the browser paints again.
            const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
            const group = svgElement('g', {transform: `rotate(${parseFloat(rotation)} ${cx} ${cy})`});
            parent.append(group);
            node.style.removeProperty('--rotation');
            try { visit(node, group); }
            finally { node.style.setProperty('--rotation', rotation); }
            return;
        }
        if(node instanceof SVGSVGElement) {
            const copy=node.cloneNode(true);
            for(const [k,v] of Object.entries(box))copy.setAttribute(k,v);
            parent.append(copy);
            return;
        }
        if(node.tagName==='IMG'){
            add('image',{...box,href:node.src,preserveAspectRatio:'xMidYMid meet'});
            return;
        }
        if(alpha(css.backgroundColor)) {
            const radii=['TopLeft','TopRight','BottomRight','BottomLeft'].map(side=>
                Math.min(parseFloat(css['border'+side+'Radius'])||0,box.width/2,box.height/2));
            const [a,b,c,d]=radii, {x,y,width,height}=box, right=x+width,end=y+height;
            add('path',{fill:css.backgroundColor,d:'M'+[x+a,y]+'H'+(right-b)+'Q'+[right,y,right,y+b]+'V'+(end-c)+
                'Q'+[right,end,right-c,end]+'H'+(x+d)+'Q'+[x,end,x,end-d]+'V'+(y+a)+'Q'+[x,y,x+a,y]+'Z'});
        }
        if(node.matches('td,th,table')) {
            const {x,y,width,height}=box;
            for(const [side,x1,y1,x2,y2] of [['Top',x,y,x+width,y],['Left',x,y,x,y+height],
                ['Bottom',x,y+height,x+width,y+height],['Right',x+width,y,x+width,y+height]]){
                const stroke=parseFloat(css['border'+side+'Width']);
                if(stroke)add('line',{x1,y1,x2,y2,stroke:css['border'+side+'Color'],'stroke-width':stroke});
            }
        }
        for(const child of node.childNodes) {
            if(child.nodeType===1){visit(child,parent);continue;}
            if(child.nodeType!==3||!child.textContent.trim())continue;
            const r=document.createRange();
            let line, value='';
            function flush(){
                if(!line||!value.trim())return;
                const size=parseFloat(css.fontSize);
                add('text',{x:line.x,y:line.y+(line.height-size)/2+size*.86,fill:css.color,
                    'font-size':size,'font-family':css.fontFamily,'font-style':css.fontStyle,
                    'font-weight':css.fontWeight,'text-decoration':css.textDecorationLine,'xml:space':'preserve'},value);
            }
            for(let i=0;i<child.length;){
                const ch=String.fromCodePoint(child.data.codePointAt(i));
                r.setStart(child,i);i+=ch.length;r.setEnd(child,i);
                // WebKit includes the preceding line's empty caret rectangle
                // after a newline. Its union with the glyph shifts the baseline.
                const rects = r.getClientRects();
                const b = pos(rects.length ? rects[rects.length - 1] : r.getBoundingClientRect());
                if(!b.height||ch==='\n'){flush();line=null;value='';continue;}
                if(!line || Math.abs(line.y-b.y)>1){flush();line=b;value='';}
                value+=ch;
            }
            flush();
        }
    }
    visit(root);
    return new Blob([new XMLSerializer().serializeToString(drawing)],{type:'image/svg+xml;charset=utf-8'});
}
