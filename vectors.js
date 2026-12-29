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
function chartGraphic(l,height,layout) {
    const {width:w,color}=l, h=height, rows=tableRows(l.chartData);
    const header=rows.shift();
    if (!rows.length || rows.length>30 || header.length!==2 || rows.some(row=>row.length!==2 || !row[0].trim() ||
        !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(row[1].trim()) || !Number.isFinite(Number(row[1]))))
        throw Error('1行目に項目名と単位を書き、次の行から「区分,数値」の2列で1〜30行入力してください。');
    const vals=rows.map(r=>Number(r[1])), high=Math.max(0,...vals), low=Math.min(0,...vals);
    if(!Number.isFinite(high-low)) throw Error('数値の範囲を小さくしてください。');
    const fontSize=l.fontSize, digits=n=>Number(n.toPrecision(4)).toString();
    const max=high===low?1:high;
    const left=Math.max(4,...[max,low,(max+low)/2].map(v=>digits(v).length))*.64*fontSize+9;
    const top=fontSize*2.8, bottom=h-fontSize*2.2;
    const step=(w-left-10)/rows.length;
    if(step<fontSize*1.1 || bottom-top<fontSize*3) throw Error('グラフを広げるか、文字を小さくしてください。');
    const y=v=>bottom-((v-low)/(max-low))*(bottom-top);
    const g=svgRoot(w,h);
    const cx=i=>left+(i+.5)*step;
    const text=(x,y,t,attr={})=>g.append(svgElement('text',{x,y,'font-size':fontSize,fill:'#152535','text-anchor':'middle',...attr},t));
    g.setAttribute('font-family', layout.apa?'Arial, sans-serif':(l.fontFamily||font)+', sans-serif');
    g.setAttribute('aria-label',l.chartTitle || header.join('・'));
    g.append(svgElement('rect',{width:w,height:h,fill:'white'}));
    text(w/2,fontSize*1.2,l.chartTitle || header[1],{'font-weight':700});
    const ticks=new Set([low,0,(max+low)/2,max]);
    for(const t of ticks) {
        if(t!==0 && Math.abs(y(t)-y(0))<fontSize) continue;
        g.append(svgElement('line',{x1:left,x2:w-5,y1:y(t),y2:y(t),stroke:t===0?'#445466':'#becbd7','stroke-width':t===0?2:1}));
        text(left-6,y(t)+fontSize*.32,digits(t),{'text-anchor':'end','font-size':fontSize*.86});
    }
    if(l.chartType==='line')g.append(svgElement('polyline',{points:vals.map((v,i)=>cx(i)+','+y(v)).join(' '),fill:'none',stroke:color,'stroke-width':3}));
    vals.forEach((v,i)=>{
        const x=cx(i);
        g.append(l.chartType==='line'?svgElement('circle',{cx:x,cy:y(v),r:fontSize*.26,fill:color}):
            svgElement('rect',{x:x-step*.28,y:Math.min(y(0),y(v)),width:step*.56,height:Math.abs(y(0)-y(v)),fill:color}));
        text(x,y(v)+(v<0?fontSize*1.1:-fontSize*.43),String(v),{'font-size':fontSize*.9});
        text(x,h-fontSize*.24,rows[i][0]);
    });
    return g;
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
    const add=(type,attrs,t)=>drawing.append(svgElement(type,attrs,t));
    if (background) add('rect',{width:w,height:h,fill:background});
    const pos=r=>({x:(r.left-rect.left)/scale,y:(r.top-rect.top)/scale,width:r.width/scale,height:r.height/scale});
    const alpha=c=>c!=='rgba(0, 0, 0, 0)' && c!=='transparent';
    function visit(node) {
        if (node.hidden||!node.getClientRects().length||node.matches('.align-guide,.resize-handle,.empty-badge'))return;
        const css=getComputedStyle(node), box=pos(node.getBoundingClientRect());
        if(node instanceof SVGSVGElement) {
            const copy=node.cloneNode(true);
            for(const [k,v] of Object.entries(box))copy.setAttribute(k,v);
            drawing.append(copy);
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
            if(child.nodeType===1){visit(child);continue;}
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
