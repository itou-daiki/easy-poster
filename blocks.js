'use strict';

const sections = project => project.layers.filter(l => l.type === 'section');
const byTop = (a,b) => a.y - b.y;
const sameColumn = (a,b) => Math.abs(a.x-b.x)<3 && Math.abs(a.width-b.width)<3;
const gapBetween = (a,b) => b.y - a.y - a.height;
const minBlock = (project,p) => Math.ceil(p.headingHeight || 0) +
    Math.max(36, ...blockFigures(project,p).map(layerBounds).map(l=>Math.ceil(l.y+l.height-p.y-p.headingHeight+4)));

function localGap(stack) {
    if (stack.length < 2) return 18;
    const gaps = stack.slice(1).map((s,i)=>Math.max(0,gapBetween(stack[i],s))).sort((a,b)=>a-b);
    return gaps[Math.floor(gaps.length/2)];
}

// Work on the band between adjacent full-width rows, not other sections.
function bandAt(project, anchor) {
    const list = sections(project);
    const frame = blockBounds(list);
    const full = item => item.width >= frame.width-3;
    if (full(anchor)) {
        // Consecutive full-width rows share one stack. Removing a row returns
        // its space to the remaining rows, without resizing either column band.
        const columns=list.filter(l=>!full(l));
        const top=Math.max(0,...columns.filter(l=>l.y<anchor.y).map(l=>l.y+l.height));
        const bottom=Math.min(project.canvas.height,...columns.filter(l=>l.y>anchor.y).map(l=>l.y));
        return {frame,full:true,list:list.filter(l=>full(l)&&l.y>=top&&l.y+l.height<=bottom)};
    }
    const top = Math.max(0, ...list.filter(l=>full(l)&&l.y<anchor.y).map(l=>l.y+l.height));
    const bottom = Math.min(project.canvas.height, ...list.filter(l=>full(l)&&l.y>anchor.y).map(l=>l.y));
    return {frame, list:list.filter(l=>l.y>=top&&l.y+l.height<=bottom)};
}

function columnsOf(items) {
    const groups = [];
    for (const item of [...items].sort(byTop)) {
        const stack = groups.find(col=>sameColumn(col[0],item));
        if (stack) stack.push(item);
        else groups.push([item]);
    }
    return groups;
}

// Measure only on explicit layout operations. A wrapped paragraph (including
// inline sizes and padding) needs more room than the manual resize minimum.
function stackMinimum(project, item, width=item.width) {
    const minimum=minBlock(project,item);
    const heading=item.summary?0:Math.ceil(item.headingHeight);
    if (!item.content) return minimum;
    const body=layerElement(item)?.querySelector('.section-content');
    if(!body?.clientWidth) return minimum;
    const copy=/** @type {HTMLElement} */ (body.cloneNode(true));
    Object.assign(copy.style,{visibility:'hidden',bottom:'auto',width:width+'px'});
    body.parentElement.append(copy);
    const height=copy.offsetHeight;
    copy.remove();
    return Math.max(minimum,heading+height+2);
}

function fitStack(project, stack, top, end, gap, plan, minimum=l=>stackMinimum(project,l)) {
    if (!stack.length) return;
    const minima = stack.map(minimum);
    const spare = end-top-(stack.length-1)*gap-minima.reduce((a,b)=>a+b,0);
    if (spare<0) throw Error('この段に空きが足りません。間隔を小さくするか、図表を縮めてください。');
    const weights = stack.map((l,i)=>Math.max(1,l.height-minima[i]));
    const total = weights.reduce((a,b)=>a+b,0);
    let used=0, y=top;
    stack.forEach((l,i)=>{
        const height = minima[i]+Math.round((used+weights[i])*spare/total)-Math.round(used*spare/total);
        if (l.locked && (l.y!==y||l.height!==height)) throw Error('「'+l.heading+'」の位置固定を解除してください。');
        plan.set(l,{x:l.x,y,width:l.width,height});
        y+=height+gap;
        used+=weights[i];
    });
}

function fullRow(project, anchor) {
    const band=bandAt(project,anchor);
    if (band.full) return;
    if (anchor.locked) throw Error('この項目の位置固定を解除してください。');
    const group=band.list, bounds=blockBounds(group);
    const gap=localGap(group.filter(l=>sameColumn(l,anchor)).sort(byTop));
    const others=group.filter(l=>l!==anchor);
    const before=columnsOf(others.filter(l=>l.y+l.height/2<anchor.y));
    const after=columnsOf(others.filter(l=>l.y+l.height/2>=anchor.y));
    const heights=new Map(others.map(l=>[l,stackMinimum(project,l)]));
    const minimum=l=>heights.get(l);
    const space = cols => Math.max(0,...cols.map(col=>col.reduce((sum,l)=>sum+minimum(l)+gap,0)));
    const above=space(before), below=space(after);
    const maxHeight=bounds.height-above-below;
    const required=stackMinimum(project,anchor,band.frame.width);
    if (maxHeight<required) throw Error('図表や本文が収まりません。間隔を小さくしてから変更してください。');
    const height=bound(anchor.height,required,maxHeight);
    const end=bounds.y+bounds.height;
    const weight=cols=>Math.max(0,...cols.map(col=>col.reduce((n,l)=>n+l.height,0)));
    const y=!before.length ? bounds.y : !after.length ? end-height :
        bound(bounds.y+Math.round((bounds.height-height)*weight(before)/(weight(before)+weight(after))),
            bounds.y+above,end-below-height);
    const plan=new Map([[anchor,{x:band.frame.x,width:band.frame.width,y,height}]]);
    for(const col of before) fitStack(project,col,bounds.y,y-gap,gap,plan,minimum);
    for(const col of after) fitStack(project,col,y+height+gap,end,gap,plan,minimum);
    applyBlockPlan(project,plan);
    anchor.tabWidth=anchor.width;
}

function renumber(project) {
    const numerals = 'ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩⅪⅫ';
    let i=0;
    // Number the two sheets as one study, even after inserting a new section on page 1.
    if(project.peer) project.peer=snapshot(project.peer);
    const pages=project.peer?(project.pageIndex?[project.peer,project]:[project,project.peer]):[project];
    for(const l of pages.flatMap(sections)) {
        if (!/^(?:[Ⅰ-Ⅻ]|\d+)[．　]/.test(l.heading)) continue;
        const prefix = numerals[i] || String(i+1);
        const length=l.heading.match(/^(?:[Ⅰ-Ⅻ]|\d+)/)[0].length;
        l.heading=l.name=l.heading.replace(/^(?:[Ⅰ-Ⅻ]|\d+)/,prefix);
        if(length!==prefix.length && l.rich?.heading) {
            const shift=n=>n>=length?n+prefix.length-length:Math.min(n,prefix.length);
            l.rich={...l.rich,heading:l.rich.heading.map(r=>({...r,from:shift(r.from),to:shift(r.to)})).filter(r=>r.to>r.from)};
        }
        i++;
    }
}

function insertSection(project,anchor,before,title) {
    const band=bandAt(project,anchor);
    const stack=band.list.filter(l=>sameColumn(l,anchor)).sort(byTop);
    const newBlock = { ...anchor, visible:true, heading:title, name:title, content:'', locked:false,
        height:Math.min(anchor.height,210), summary:false, centered:!!anchor.flat, tabWidth:anchor.width,
        ...sharedColors(project) };
    delete newBlock.rich;
    if (/^[Ⅰ-Ⅻ][．　]/.test(anchor.heading) && !/謝辞|参考文献/.test(title)) {
        newBlock.heading='Ⅰ'+anchor.heading[1]+title;
    }
    const gap=stack.length===1 ? project.settings.layout.autoDistance ?? 18 : localGap(stack);
    const first=stack[0], last=stack.at(-1);
    const plan=new Map();
    const end=last.y+last.height;
    stack.splice(stack.indexOf(anchor)+(before?0:1),0,newBlock);
    // An insertion has no figures yet; measure it outside the existing paper.
    newBlock.y=-10000;
    fitStack(project,stack,first.y,end,gap,plan,item=>item===newBlock
        ? Math.ceil(item.headingHeight+item.fontSize*2.55) : stackMinimum(project,item));
    applyBlockPlan(project,plan);
    const item=addLayer(project,newBlock);
    project.layers.pop();
    project.layers.splice(project.layers.indexOf(anchor)+(before?0:1),0,item);
    renumber(project);
    return item;
}

function removeSection(project,block,figures) {
    const stack=bandAt(project,block).list.filter(l=>sameColumn(l,block)).sort(byTop);
    const keep=stack.filter(l=>l!==block);
    if (keep.length) {
        const plan=new Map();
        fitStack(project,keep,stack[0].y,stack.at(-1).y+stack.at(-1).height,localGap(stack),plan);
        applyBlockPlan(project,plan);
    }
    project.layers=project.layers.filter(l=>l!==block&&!figures.includes(l));
    renumber(project);
}

function openInsert(anchor=selected, before=false) {
    const list=sections(model);
    const picker=$('insertAnchor');
    picker.replaceChildren();
    $('insertOptions').hidden=!list.length;
    for(const l of list) for (const side of ['before','after']) {
        picker.add(new Option('「'+l.heading+'」の'+(side==='before'?'前':'後'),side+':'+l.id));
    }
    const target=list.includes(anchor)?anchor:list.find(l=>l.heading.includes('参考文献')) || list.at(-1);
    if (target) picker.value=((before || (!list.includes(anchor)&&target.heading.includes('参考文献'))) ? 'before':'after')+':'+target.id;
    $('sectionDialog').showModal();
}

function editBlock(operation,focus) {
    try {
        const next = snapshot(model);
        const item = operation(next);
        if(next.settings.layout.autoGap && !focus) autoAdjust(next,false);
        model=next;
        selected=null;
        draw();
        select(model.layers.find(l=>l.id===(item?.id||focus)));
        commit();
        return true;
    } catch (error) {
        notify(error.message);
        return false;
    }
}

function syncBulk() {
    const c=sharedColors(model);
    for(const button of $('designChoices').children) {
        button.setAttribute('aria-pressed',String(button.dataset.design===model.settings.layout.design));
    }
    $('allBackground').value=c.headingBackgroundColor;
    $('allHeading').value=c.headingColor;
    $('allBody').value=c.contentColor;
    $('lockWidths').checked=model.settings.layout.lockWidths!==false;
    $('contrastNote').hidden=contrastRatio(c.headingColor,c.headingBackgroundColor)>=4.5;
    const spaces={x:[],y:[]};
    function read(node) {
        if (!node.children) return;
        const {axis,children}=node;
        children.forEach((child,i)=>{
            if (i) {
                const prev=children[i-1].box;
                spaces[axis].push(child.box[axis]-prev[axis]-prev[axis==='x'?'width':'height']);
            }
            read(child);
        });
    }
    try {
        if(sections(model).length) read(blockTree(sections(model)));
        const format = values => values.length? [...new Set(values.map(v=>+(v*25.4/72).toFixed(1)))].join('・')+' mm':'なし';
        $('currentGaps').textContent='現在の上下 '+format(spaces.y)+' ／ 左右 '+format(spaces.x);
    } catch(error) { $('currentGaps').textContent=error.message; }
    $('verticalGap').disabled=!spaces.y.length;
    $('horizontalGap').disabled=!spaces.x.length;
    $('applySpacing').disabled=!spaces.x.length&&!spaces.y.length;
}

function bindBulk() {
    for(const [key,d] of Object.entries(posterDesigns)) {
        const button=document.createElement('button');
        button.dataset.design=key;
        const preview=document.createElement('span');
        preview.className='design-preview';
        preview.setAttribute('aria-hidden','true');
        preview.style.backgroundColor=d.paper;
        preview.style.setProperty('--band',d.head);
        preview.style.setProperty('--type',d.text);
        preview.style.setProperty('--accent',d.accent||d.head);
        preview.dataset.rule=d.rule||'';
        for(let i=0;i<5;i++)preview.append(document.createElement('span'));
        button.append(preview,d.name);
        button.onclick=()=>{
            sharedEdit(p=>applyDesign(p,key));
            draw();commit();
        };
        $('designChoices').append(button);
    }
    function apply(colors,key) {
        sharedEdit(p=>recolor(p,colors));
        draw();
        commit(key);
    }
    for(const button of all('[data-shade]')) {
        button.style.backgroundColor=button.dataset.shade;
        button.onclick=()=>apply({headingBackgroundColor:button.dataset.shade,headingColor:'#ffffff'});
    }
    for (const [id,field] of Object.entries({allHeading:'headingColor',allBody:'contentColor',allBackground:'headingBackgroundColor'}))
        $(id).oninput=()=>apply({[field]:$(id).value},id);
    $('lockWidths').onchange=()=>{
        model.settings.layout.lockWidths=$('lockWidths').checked;
        draw();
        commit();
    };
    $('spacingForm').onsubmit=event=>{
        event.preventDefault();
        const gaps={};
        for (const [axis,id] of [['x','horizontalGap'],['y','verticalGap']]) {
            if (!$(id).disabled && $(id).value!=='') gaps[axis]=Math.round($(id).valueAsNumber * 72/25.4);
        }
        const msg=$('spacingNote');
        if (!Object.keys(gaps).length) { msg.textContent='変更する間隔を入力してください。'; return; }
        try {
            const next=snapshot(model);
            spaceSections(next,gaps);
            verifyFit(next);
            if(selected)selected=next.layers.find(l=>l.id===selected.id);
            model=next;
            if(gaps.y!==undefined)model.settings.layout.autoDistance=gaps.y;
            draw();
            commit();
            $('spacingForm').reset();
            msg.textContent='間隔をそろえました。'+($('overflowWarning').hidden?'':'印刷前の指摘を確認してください。');
        } catch(error) { msg.textContent=error.message; }
    };
}


function clearGuides() {
    for (const guide of paper.querySelectorAll('.align-guide')) guide.remove();
}

// snapDistance is a screen distance. Zoom must not change the effort
// required to line up an edge. Prefer other objects over the background grid.
function alignLayer(layer, start, resize, bypass, moving=[]) {
    clearGuides();
    const {grid}=model.settings;
    if (bypass || !grid.enabled) return;
    const neighbors=model.layers.filter(l=>l!==layer && l.visible && !moving.includes(l)).map(l=>({...layerBounds(l),id:l.id}));
    const frame = layerBounds(layer);
    for(const [axis,size,low,high] of [['x','width','w','e'],['y','height','n','s']]) {
        if (axis==='x' && lockedWidth(layer,model)) continue;
        if (resize && !resize.includes(low) && !resize.includes(high)) continue;
        const near=resize?.includes(low);
        const candidates=resize ? [near?0:1] : [0,.5,1];
        let best;
        const offer=(delta,position,kind,other)=>{
            if (Math.abs(delta)*zoom>grid.snapDistance) return;
            if (best && Math.abs(delta)>=Math.abs(best.delta)) return;
            const coord=frame[axis]+(!resize||near?delta:0);
            const len=frame[size]+(resize?(near?-delta:delta):0);
            if (coord<0 || coord+len>model.canvas[size] || len<10) return;
            best={delta,position,kind,other};
        };
        for(const obj of [...neighbors,{x:0,y:0,...model.canvas}]) {
            for (const factor of candidates) for(const neighborFactor of [0,.5,1]) {
                if ((factor===.5)!==(neighborFactor===.5) && !resize) continue;
                const target=Math.round(obj[axis]+obj[size]*neighborFactor);
                offer(target-Math.round(frame[axis]+frame[size]*factor),target,'line',obj);
            }
            if (resize && obj.id) {
                const delta=(obj[size]-layer[size])*(near?-1:1);
                offer(delta,near?start[axis]+start[size]-obj[size]:start[axis]+obj[size],'size',obj);
            }
        }
        if (!best) {
            const edge=Math.round(frame[axis]+(resize&&!near?frame[size]:0));
            const point=Math.round(edge/grid.gridSize)*grid.gridSize;
            offer(point-edge,point,'grid');
        }
        if (!best) continue;
        if (!resize || near) layer[axis]+=best.delta;
        if (resize) layer[size]+=best.delta*(near?-1:1);
        const guide=document.createElement('div');
        guide.className='align-guide guide-'+axis;
        guide.setAttribute('aria-hidden','true');
        guide.style[axis==='x'?'left':'top']=best.position+'px';
        const caption=document.createElement('span');
        caption.style.fontSize=12/zoom+'px';
        caption.textContent=(best.kind==='size'?'同じ':'')+(resize?(axis==='x'?'幅 ':'高さ '):(axis==='x'?'横 ':'縦 '))+
            ((resize?layer[size]:best.position)*25.4/72).toFixed(1)+' mm';
        guide.append(caption);
        paper.append(guide);
        if (best.kind==='size') {
            const frame=document.createElement('div');
            frame.className='align-guide guide-match';
            applyGeometry(frame,best.other);
            paper.append(frame);
        }
    }
}


// The upper edge of the edited block stays in place. The items following
// it keep their gaps. If the paper ends, only the last panel absorbs excess.
function changeHeight(project, anchor, requested) {
    const delta = Math.round(requested) - anchor.height;
    if (!delta) return;
    if (anchor.locked || requested<minBlock(project,anchor))
        throw Error('見出しや図表を収められる高さを指定してください。');
    const group = bandAt(project,anchor);
    const allBlocks=sections(project);
    const subsequent = allBlocks.filter(s => s.y >= anchor.y+anchor.height &&
        s.x<anchor.x+anchor.width && s.x+s.width>anchor.x).sort(byTop);
    const plan=new Map();
    const bounds = l=>({x:l.x,y:l.y,width:l.width,height:l.height});
    const full = subsequent.find(l=>l.width>=group.frame.width-3);
    const same = subsequent.filter(l=>!full || l.y<full.y);
    if (same.some(l=>l.locked)) throw Error('下の項目の位置固定を解除してください。');
    plan.set(anchor,{ ...bounds(anchor), height: requested });
    for (const l of same) plan.set(l,{ ...bounds(l), y:l.y+delta });
    let shift = delta;
    if (full && delta<0 && !group.full) {
        const adjacentEdge=Math.max(0,...group.list.filter(l=>!plan.has(l)).map(l=>l.y+l.height));
        const previousGap=full.y-Math.max(...group.list.map(l=>l.y+l.height));
        shift=Math.max(delta, adjacentEdge+previousGap-full.y);
    }
    if (full && shift) {
        for (const l of allBlocks.filter(b=>b.y>=full.y)) {
            if(l.locked) throw Error('下の項目の位置固定を解除してください。');
            plan.set(l,{...bounds(l),y:l.y+shift});
        }
    }
    const bottom=project.canvas.height-Math.round((project.settings.layout.margin||0)*72/25.4);
    for (const [l,next] of plan) {
        const excess = next.y+next.height-bottom;
        if (excess>0 && l!==anchor) next.height-=excess;
        if (next.y+next.height>bottom || next.height<minBlock(project,l))
            throw Error('用紙の下端に収まりません。高さを小さくしてください。');
    }
    applyBlockPlan(project,plan);
}


function autoAdjust(project,manual) {
    const blocks=sections(project);
    if(blocks.length<2) {
        if (manual) throw Error('２つ以上の項目を配置してください。');
        return;
    }
    const gaps = { y:project.settings.layout.autoDistance ?? 18 };
    // A freely dragged panel may overlap its neighbour. Repack only
    // panels in an unambiguous column before measuring the whitespace.
    for(const stack of columnsOf(blocks)){
        if(stack.some((l,i)=>i>0 && gapBetween(stack[i-1],l)<0)) {
            const b=blockBounds(stack), plan=new Map();
            fitStack(project,stack,b.y,b.y+b.height,gaps.y,plan);
            applyBlockPlan(project,plan);
        }
    }
    spaceSections(project,gaps);
}

const fontRoles={body:'本文',caption:'図表のキャプション',table:'表内の文字'};
function applyRole(project,role,key,value) {
    const s=project.settings.layout;
    s[role+key]=value;
    for(const layer of project.layers) {
        if((role==='body' && (layer.type==='section'||layer.type==='text')) ||
            (role==='table' && layer.type==='table')) layer['font'+key]=value;
    }
}
function syncType(){
    const s=model.settings.layout;
    $('stylePreset').value=s.preset||'school';
    $('presetNote').textContent=s.apa?'図表番号は太字、題名は上に斜体、表は横罫のみ。文字サイズはポスター用です。':'使用できる書体は端末によって異なります。';
    $('autoGap').checked=!!s.autoGap;
    $('rounded').checked=s.rounded!==false;
    $('square').checked=s.rounded===false;
    for(const role of Object.keys(fontRoles)){
        const item=model.layers.find(l=>l.type===(role==='body'?'section':role));
        $(role+'Font').value=s[role+'Font']||item?.fontFamily||font;
        $(role+'Size').value=s[role+'Size']||item?.fontSize||Math.round((role==='caption'?17:20)*(sizedRatio(model)));
    }
    paper.classList.toggle('square-heads',s.rounded===false);
    paper.classList.toggle('apa',!!s.apa);
    $('pageNav').hidden=!model.peer;
    $('posterSize').disabled=!!model.peer;
    for(let i=0;i<2;i++) $('sheet'+(i+1)).setAttribute('aria-pressed',String(model.pageIndex===i));
}
const sizedRatio = project=>Math.min(project.canvas.width,project.canvas.height)/1191;
function sheets(project = model) {
    if(project.deck) return deckPages(project);
    if(!project.peer) return [project];
    return project.pageIndex ? [project.peer, project] : [project, project.peer];
}
function onSheet(project, index) {
    if (project.deck && index!=null && index!==project.pageIndex && index>=0 && index<=project.deck.length)
        return assembleDeck(deckPages(project),index,project.metadata);
    if (!project.peer || index == null || project.pageIndex === index) return project;
    const {peer, pageIndex, ...page} = project;
    return {...snapshot(peer), metadata:{...page.metadata}, pageIndex:index, peer:page};
}
// Editing viewports are local to this session, separate from document data.
let otherView=null;
function changeSheet(index) {
    if(model.deck) {
        if(index===model.pageIndex || index<0 || index>model.deck.length)return;
        replaceProject(onSheet(model,index),false);
        if(!studioMode)scheduleDraft();
        return;
    }
    if (!model.peer || model.pageIndex === index) return;
    // Navigation updates the recovery copy, never the sheet recorded for redo.
    const previous=preview?null:viewPosition();
    replaceProject(onSheet(model, index), false);
    if (!preview) {
        if (otherView) restoreView(otherView);
        otherView=previous;
    }
    scheduleDraft();
}
function sharedEdit(change) {
    if(model.deck) model.deck=model.deck.map(snapshot);
    if(model.peer) model.peer=snapshot(model.peer);
    sheets().forEach(change);
}
function bindType() {
    $('sheet1').onclick=()=>changeSheet(0);
    $('sheet2').onclick=()=>changeSheet(1);
    $('autoSpace').onclick=()=>{
        const next=snapshot(model);
        try {
            autoAdjust(next,true);
            model=next;selected=null;draw();commit();
            $('spacingNote').textContent='上下の間隔を調整しました。';
        } catch(e){ $('spacingNote').textContent=e.message; }
    };
    $('autoGap').onchange=()=>{
        const active=$('autoGap').checked;
        const next=snapshot(model);
        try {
            if(active) autoAdjust(next,false);
            next.settings.layout.autoGap=active;
            model=next;selected=null;draw();commit();
            $('spacingNote').textContent=active?'項目を追加・削除・移動するたびに上下をそろえます。':'自動調整を解除しました。';
        }catch(error) { $('autoGap').checked=false; $('spacingNote').textContent=error.message; }
    };
    for(const el of all('[name=corner]')) el.onchange=()=>{
        sharedEdit(p=>p.settings.layout.rounded=el.value==='round');draw();commit();
    };
    for(const [role,label] of Object.entries(fontRoles)){
        const group=document.createElement('div');
        group.className='font-pair';
        const family=document.createElement('select'), size=document.createElement('input');
        family.id=role+'Font';
        for(const [key,title] of Object.entries(posterFonts))family.add(new Option(title,key));
        size.type='number';size.min=6;size.max=300;size.id=role+'Size';
        for (const [el,title,key] of [[family,label,'Font'],[size,'pt','Size']]){
            const wrap=document.createElement('label');
            wrap.textContent=title;
            wrap.append(el);group.append(wrap);
            el.setAttribute('aria-label',label+(key==='Size'?'のサイズ':'の書体'));
            el.onchange=()=>{
                if(!el.value||!el.checkValidity()){syncType();return;}
                sharedEdit(p=>{
                    p.settings.layout.preset='custom';
                    applyRole(p,role,key,key==='Size'?Number(el.value):el.value);
                });
                draw();commit();
            };
        }
        $('fontOptions').append(group);
    }
    $('stylePreset').onchange=()=>{
        const name=$('stylePreset').value;
        const preset={school:[font,21,17,20],apa:['Times New Roman',21,18,19],poster:['BIZ UDPGothic',26,21,24]}[name];
        sharedEdit(p=>{
            Object.assign(p.settings.layout,{preset:name,apa:name==='apa'});
            Object.keys(fontRoles).forEach((role,i)=>{
                applyRole(p,role,'Font',preset[0]);
                applyRole(p,role,'Size',Math.max(6,Math.round(preset[i+1]*sizedRatio(p))));
            });
        });
        draw();commit();
    };
}

function buildPrintedPages(pages = sheets()) {
    const host=$('printSheets');
    host.replaceChildren();
    const original=model;
    try {
        for(const page of pages){
            model=page;
            const wrap=document.createElement('div'), canvas=document.createElement('div');
            wrap.className='printed-sheet';
            const [w,h]=paperMillimeters(page);
            wrap.style.width=w+'mm';
            wrap.style.height=h+'mm';
            canvas.className='canvas';
            canvas.classList.toggle('square-heads',page.settings.layout.rounded===false);
            canvas.classList.toggle('apa',!!page.settings.layout.apa);
            Object.assign(canvas.style,{width:page.canvas.width+'px',height:page.canvas.height+'px',backgroundColor:page.canvas.background});
            canvas.style.setProperty('--print-scale',w*96/25.4/page.canvas.width);
            wrap.append(canvas);host.append(wrap);
            for(const layer of page.layers) if(layer.visible && !(layer.badge&&!layer.src))renderLayer(layer,canvas);
        }
    } finally { model=original; }
}
