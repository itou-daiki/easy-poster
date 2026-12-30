'use strict';

// The editor always works on the current page. deck holds the remaining
// pages in order. Slide IDs survive reordering, independently of layer IDs.
function deckPages(project) {
    const pages=project.deck.slice();
    pages.splice(project.pageIndex,0,project);
    return pages;
}
function slidePage({deck,pageIndex,...page}) { return page; }
function assembleDeck(pages,index,metadata) {
    if(!pages.length || pages.length>40) throw Error('スライドは1作品40枚までです。内容を分けてください。');
    const rest=pages.map(page=>({...slidePage(page),metadata:{...metadata}}));
    const active=rest.splice(index,1)[0];
    return {...snapshot(active),deck:rest,pageIndex:index};
}
function newSlideId() {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
}

const slideCourses={
    experiment:{name:'比較実験',design:'ocean',hint:'条件を変えて比べる',steps:[
        ['background','背景と先行研究','何が分かっていて、何がまだ分からない？'],
        ['question','問いと仮説','何を変えると、どんな違いが出ると予想した？'],
        ['method','実験方法','変えた条件、そろえた条件、測定回数を示そう'],
        ['result','比較結果','差が分かる数値と単位、ばらつきを示そう'],
        ['discussion','考察','別の説明は考えられる？'],
        ['answer','結論と今後の課題','問いへの答えと、次に確かめたいことは？']
    ]},
    survey:{name:'調査・観察',design:'leaf',hint:'傾向や変化を示す',steps:[
        ['background','調査の背景','どんな変化に気づいた？'],
        ['question','調査の問い','何と何の関係を調べる？'],
        ['method','対象と調査方法','いつ、どこで、何件をどう記録した？'],
        ['result','調査結果','全体の傾向と例外を図表にしよう'],
        ['discussion','結果から読み取れること','調査対象に偏りはなかった？'],
        ['answer','まとめと次の調査','どこまで言えて、何が残った？']
    ]},
    interview:{name:'聞き取り・文献',design:'ink',hint:'複数の視点を読む',steps:[
        ['question','出発点となった問い','どんな疑問から始めた？'],
        ['background','背景とこれまでの議論','先行研究ではどう説明されている？'],
        ['method','資料の選び方と読み方','どの資料をどんな視点で読んだ？'],
        ['result','共通点と違い','公開できる引用と出典を示そう'],
        ['discussion','解釈と根拠','どの言葉が解釈を支えている？'],
        ['answer','問いへの答え','ほかの解釈も踏まえて、何が言える？']
    ]},
    build:{name:'制作・開発',design:'clay',hint:'試作と改善を伝える',steps:[
        ['background','解決したい課題','誰がどんな場面で困っている？'],
        ['question','制作のねらい','どんな状態を目指した？'],
        ['method','設計と工夫','どんな理由でこの形にした？'],
        ['result','試作品と評価','写真や記録で改善の前後を比べよう'],
        ['discussion','改善した点','評価を受けて何を変えた？'],
        ['answer','成果と次の課題','目標にどこまで近づけた？']
    ]},
    action:{name:'地域・実践',design:'classic',hint:'活動と変化を伝える',steps:[
        ['background','現場で見つけた課題','どこで、どんな課題を見つけた？'],
        ['question','活動の目的','誰にどんな変化を届けたい？'],
        ['method','実践の内容','いつ、どんな方法で取り組んだ？'],
        ['result','活動後の変化','変化を確かめた記録や数値は？'],
        ['discussion','うまくいった理由と限界','ほかの要因はなかった？'],
        ['answer','提案と次の一歩','誰とどんなことを続けたい？']
    ]}
};
const slideSections={
    'タイトル':'cover','著者・所属':'author','要旨':'background','興味・関心':'background',
    '背景':'background','先行研究':'background','問い・目的':'question','リサーチクエスチョン':'question',
    '仮説':'question','制作・活動のねらい':'question','方法':'method','結果':'result','考察':'discussion',
    '結論・意義':'answer','限界と今後の課題':'answer','参考文献':'sources'
};
const slidePalette={
    classic:['#122343','#5367ce','#c3ceff','#f3f5fa'],
    ink:['#263036','#556369','#e3dac6','#f6f4ef'],
    leaf:['#10493f','#087465','#a8e5c8','#eff7f1'],
    ocean:['#153e83','#1261a3','#6be0df','#eef5fe'],
    clay:['#802d42','#ad3c35','#ffcb84','#fff4e8']
};
function styleSlide(page,key) {
    const [dark,accent,light,pale]=slidePalette[key];
    page.settings.layout.design=key;
    const cover=page.layers.some(l=>l.slideRole==='cover');
    page.canvas.background=cover?dark:'#ffffff';
    const ornaments={
        classic:[[730,0,230,540],[730,0,14,540],[780,225,133,90]],
        leaf:[[775,0,185,540],[775,0,16,540],[823,405,87,87]],
        ocean:[[755,0,205,540],[755,0,205,30],[755,405,115,105]],
        ink:[[0,510,960,30],[55,115,850,4],[839,54,66,10]],
        clay:[[754,0,206,540],[754,338,206,26],[754,364,206,176]]
    };
    if(cover) {
        for(const [i,role] of ['panel','rule','accent'].entries()){
            const shape=page.layers.find(l=>l.slideRole===role && l.locked);
            if(shape){
                const [x,y,width,height]=ornaments[key][i];
                Object.assign(shape,{x,y,width,height});
            }
        }
    }
    for(const l of page.layers) {
        if(!l.slideRole)continue;
        if(l.slideRole==='panel')l.backgroundColor=cover?accent:pale;
        else if(l.slideRole==='rule')l.backgroundColor=cover?light:accent;
        else if(l.slideRole==='accent')l.backgroundColor=light;
        else l.color=cover?(l.slideRole==='tag'?light:'#ffffff'):
            l.slideRole==='tag'?accent:l.slideRole==='body'?ink:dark;
        l.fontFamily=key==='ink' && ['cover','heading'].includes(l.slideRole)?'serif':font;
    }
}

// Count Japanese glyphs and explicit line breaks conservatively. Keep every
// paragraph and citation intact across continuation slides, including emoji.
function splitSlideText(text,columns=32,lines=7) {
    const parts=[];
    let chunk='',width=0,line=1;
    for (const ch of text) {
        const n=ch==='\n'?0:ch.charCodeAt(0)<128 && !/[MW@]/.test(ch) ? 0.65 : 1;
        if(ch==='\n' || width+n>columns){line++;width=0;}
        if(line>lines) {
            if(ch==='\n'){chunk+=ch;parts.push(chunk);chunk='';line=1;continue;}
            parts.push(chunk);chunk='';line=1;
        }
        chunk+=ch;width+=n;
    }
    if(chunk || !parts.length)parts.push(chunk);
    return parts;
}
function slideFrame(design,tag,heading,text,prompt,media,cover=false,emphasis=false) {
    const page=emptyPoster();
    page.slideId=newSlideId();
    page.slideNotes='';
    page.canvas={width:960,height:540,background:'#ffffff'};
    Object.assign(page.settings,{size:'custom',template:'blank'});
    Object.assign(page.settings.layout,{orientation:'landscape',margin:12,captionSize:16,bodySize:24});
    function add(role,x,y,width,height,size,value='',bold=false,hint='',type='text') {
        return addLayer(page,{type,slideRole:role,x,y,width,height,text:value,prompt:hint,
            fontSize:size,fontWeight:bold?'bold':'normal',textAlign:'left',color:ink});
    }
    function band(role,x,y,w,h) {
        const l=add(role,x,y,w,h,6);
        l.locked=true;l.name='装飾';
    }
    if(cover) {
        band('panel',775,0,185,540);
        band('rule',775,0,16,540);
        band('accent',823,405,87,87);
        add('tag',54,48,684,50,21,tag,true);
        add('cover',48,145,685,235,heading.length>61?27:heading.length>39?34:44,heading,true,'発表タイトルを入力','title');
        add('author',53,408,684,98,21,text,false,'発表者・所属','affiliation');
    } else {
        band('rule',0,0,960,10);
        add('tag',49,32,862,36,16,tag,true);
        add('heading',45,69,875,76,heading.length>24?26:34,heading,true,'見出しを入力');
        if(emphasis && !media) {
            band('panel',50,160,860,321);
            band('rule',50,160,9,321);
        }
        const left=emphasis&&!media?79:49;
        if(media) {
            const box=text?{x:437,y:152,width:473,height:340}:{x:50,y:146,width:860,height:355};
            const figure=addLayer(page,{...media,...box,visible:true,locked:false});
            if(['chart','table'].includes(figure.type))figure.fontSize=text?17:20;
            if(figure.type==='table' && figure.rowHeights) {
                // Poster rows are measured in points. Preserve their proportions
                // inside the slide after reserving room for the caption.
                const rows=figure.rowHeights;
                const factor=Math.min(1,(box.height-54)/Math.max(1,rows.reduce((sum,h)=>sum+h,0)));
                figure.rowHeights=rows.map(h=>Math.floor(h*factor));
            }
        }
        if(!media || text) {
            const short=text.length<=60 && !text.includes('\n');
            add('body',left,emphasis&&!media?192:155,media?356:960-left*2,emphasis&&!media?275:344,
                media?20:short && emphasis?31:short?28:24,text,false,prompt);
        }
    }
    styleSlide(page,design);
    return page;
}

function makeDeck(course,design,groups=[],title='') {
    const plan=slideCourses[course];
    if(!plan || !Object.hasOwn(slidePalette,design))throw Error('ひな形とデザインを選んでください。');
    const slots=new Map();
    for(const {section,parts} of groups) {
        const slot=slideSections[section]||'result';
        slots.set(slot,[...(slots.get(slot)||[]),...parts]);
    }
    const body=key=>(slots.get(key)||[]).map(p=>p.text).filter(Boolean).join('\n\n');
    const name=title.trim()||body('cover');
    const pages=[slideFrame(design,plan.name,name,body('author'),'',null,true)];
    const steps=plan.steps.slice();
    if(slots.has('sources'))steps.push(['sources','参考文献・出典','資料名と発行年、参照先を示そう']);
    for(const [key,heading,prompt] of steps) {
        const media=(slots.get(key)||[]).flatMap(p=>p.media?[p.media]:p.image?
            [{type:'image',src:p.image,caption:p.citation||'',number:''}]:[]);
        const highlight=['question','answer'].includes(key);
        const chunks=splitSlideText(body(key),media.length?16:highlight?29:32,media.length?9:highlight?7:8);
        for(let i=0;i<Math.max(media.length,chunks.length);i++){
            if(pages.length===40)throw Error('40枚を超えます。使う記録や図表を絞ってください。');
            const label=heading+(i?'（続き）':'');
            pages.push(slideFrame(design,plan.name,label,chunks[i]||'',prompt,media[i],false,highlight));
        }
    }
    return assembleDeck(pages,0,{title:(name || '無題のスライド').slice(0,100),tool:presentationToolName});
}
function fromPoster() {
    const items=[];
    const sampleAuthor=newPoster().layers[1].text;
    const slotFor=h=>/参考|文献|出典/.test(h)?'参考文献':/先行|背景|課題設定/.test(h)?'背景':
        /仮説|目的|問い|ねらい|課題の設定/.test(h)?'問い・目的':
        /方法|設計|対象|手順/.test(h)?'方法':/結論|まとめ|今後/.test(h)?'結論・意義':/考察|解釈/.test(h)?'考察':'結果';
    for(const page of sheets()){
        const {groups,nested}=layerGroups(page);
        for(const layer of page.layers) {
            if(!layer.visible || layer.badge || nested.has(layer))continue;
            let section=layer.type==='title'?'タイトル':layer.type==='affiliation'?'著者・所属':slotFor(layer.heading||'');
            const parts=[];
            for(const l of [layer,...(groups.get(layer)||[])]) {
                if(!l.visible || l.badge || (l.type==='title' && l.text==='研究タイトル') ||
                    (l.type==='affiliation' && l.text===sampleAuthor))continue;
                if(l.type==='affiliation'){
                    items.push({section:'著者・所属',parts:[{text:l.text}]});
                } else if(['table','chart','image'].includes(l.type))parts.push({media:l});
                else if((l.content || l.text)?.trim())parts.push({text:(l.content||l.text).trim()});
            }
            if(parts.length)items.push({section,parts});
        }
    }
    return items;
}

function flightSlides() {
    const first=flightExample();
    const [method,,,summary]=sections(first);
    const [result,discussion,,conclusion,refs]=sections(first.peer);
    const figure=(page,type)=>page.layers.find(l=>l.type===type);
    const deck=makeDeck('experiment','ocean',[
        {section:'タイトル',parts:[{text:first.layers[0].text}]},
        {section:'著者・所属',parts:[{text:'物理実験班　／　授業用の作例（架空データ）'}]},
        {section:'背景',parts:[{text:'紙飛行機の形を変えると、飛び方が変わる。今回は、翼の幅に注目した。'}]},
        {section:'問い・目的',parts:[{text:'翼幅を広くするほど、平均飛距離は長くなるだろうか。'}]},
        {section:'方法',parts:[{text:method.content,media:figure(first,'image')}]},
        {section:'結果',parts:[{media:figure(first,'table')},{media:figure(first,'chart')},{media:figure(first.peer,'chart')}]},
        {section:'考察',parts:[{text:discussion.content}]},
        {section:'結論・意義',parts:[{text:conclusion.content}]},
        {section:'参考文献',parts:[{text:refs.content}]}
    ]);
    const labels=['測定した飛距離','平均飛距離の比較','飛距離のばらつき'];
    const pages=deckPages(deck);
    labels.forEach((heading,i)=>pages[4+i].layers.find(l=>l.slideRole==='heading').text=heading);
    pages[5].slideNotes=summary.content.split('。')[0]+'。';
    pages[6].slideNotes=result.content;
    return deck;
}
function slideLabel(page) {
    return page.layers.find(l=>l.visible && ['cover','heading'].includes(l.slideRole))?.text.trim()
        || page.layers.find(l=>l.visible && !l.slideRole && l.text)?.text || '見出しを入力';
}
function refreshSlideTitle() {
    $('slideName').textContent=slideLabel(model);
}
function syncSlides() {
    const active=!!model.deck;
    document.body.classList.toggle('editing-slides',active);
    $('slideBar').hidden=$('slideTools').hidden=!active;
    $('posterTools').hidden=active;
    $('workExtension').textContent=active?'.epresent':'.eposter';
    $('saveStatus').dataset.extension=$('workExtension').textContent;
    $('downloadForStudio').textContent='作品を保存（'+$('workExtension').textContent+'）';
    document.querySelector('.inspector-tabs [data-view="paper"]').textContent=active?'スライド':'用紙';
    if(!active)return;
    const i=model.pageIndex,n=model.deck.length+1;
    $('paperInfo').textContent='16:9　全'+n+'枚';
    $('slideCount').textContent=(i+1)+' / '+n;
    refreshSlideTitle();
    $('slideNotes').value=model.slideNotes;
    $('slidePrev').disabled=$('moveSlideBack').disabled=i===0;
    $('slideNext').disabled=$('moveSlideForward').disabled=i===n-1;
    $('removeSlide').disabled=n===1;
    $('addSlide').disabled=$('copySlide').disabled=n>=40;
}
function slideOperation(action) {
    const pages=sheets(),i=model.pageIndex;
    let index=i;
    if(action==='removeSlide') {
        if(pages.length===1)return;
        pages.splice(i,1);
        index=Math.min(i,pages.length-1);
    } else if(action==='moveSlideBack'||action==='moveSlideForward') {
        index=i+(action==='moveSlideBack'?-1:1);
        if(index<0||index>=pages.length)return;
        pages.splice(index,0,...pages.splice(i,1));
    } else {
        if(pages.length>=40)return;
        const tag=model.layers.find(l=>l.slideRole==='tag')?.text || '研究発表';
        const page=action==='copySlide'?{...snapshot(slidePage(model)),slideId:newSlideId()}:
            slideFrame(model.settings.layout.design,tag,'','','伝えたいことを入力');
        pages.splice(++index,0,page);
    }
    replaceProject(assembleDeck(pages,index,model.metadata),false);
    commit(null,i);
    if(action==='removeSlide')notify('スライドを削除しました。「戻す」で復元できます。');
}

// Render miniature and presentation canvases with the same layers and geometry
// as the output, without selection handles, private notes or input hints.
function paintSlide(host,page) {
    const previous=model;
    host.replaceChildren();
    host.style.backgroundColor=page.canvas.background;
    host.setAttribute('aria-hidden','true');
    try {
        model=page;
        for(const l of page.layers)if(l.visible)renderLayer(l,host);
    } finally { model=previous; }
}
function showSlideList() {
    const list=$('slideThumbs');
    list.replaceChildren();
    sheets().forEach((page,i)=>{
        const button=document.createElement('button'),frame=document.createElement('span');
        const thumb=document.createElement('span'),label=document.createElement('span');
        thumb.className='canvas';
        frame.className='mini-slide';
        paintSlide(thumb,page);
        frame.append(thumb);
        button.setAttribute('aria-pressed',String(model.pageIndex===i));
        label.textContent=(i+1)+'　'+slideLabel(page);
        button.append(frame,label);
        button.onclick=()=>{$('sortSlides').close();changeSheet(i)};
        list.append(button);
    });
    $('sortSlides').showModal();
    list.children[model.pageIndex].focus();
}
function bindSlidePicker() {
    const dialog=$('slidesDialog');
    let course='experiment',design='ocean';
    function refresh() {
        const plan=slideCourses[course];
        for(const button of all('#deckCourses button'))button.setAttribute('aria-pressed',String(button.dataset.course===course));
        for(const button of all('#deckThemes button'))button.setAttribute('aria-pressed',String(button.value===design));
        const [dark,accent,light]=slidePalette[design];
        const cover=$('deckCover');
        cover.dataset.theme=design;
        cover.style.setProperty('--main',dark);
        cover.style.setProperty('--side',accent);
        cover.style.setProperty('--stripe',light);
        const tag=document.createElement('span'),title=document.createElement('strong');
        tag.textContent=plan.name;
        title.textContent=$('deckTitle').value.trim() || '研究発表タイトル';
        cover.replaceChildren(tag,title);
        $('deckOrder').textContent='表紙 → '+plan.steps.map(s=>s[1]).join(' → ');
        $('deckHelp').textContent='16:9・基本7枚　長い本文や複数の図表は別のスライドに分けます。';
    }
    for(const [key,plan] of Object.entries(slideCourses)) {
        const button=document.createElement('button'),small=document.createElement('small');
        small.textContent=plan.hint;
        button.append(plan.name,small);
        button.dataset.course=key;
        button.onclick=()=>{course=key;design=plan.design;refresh()};
        $('deckCourses').append(button);
    }
    for(const [key,theme] of Object.entries(posterDesigns)) {
        const button=document.createElement('button');
        const [dark,accent,light]=slidePalette[key];
        button.value=key;
        button.style.setProperty('--swatch','linear-gradient(90deg,'+dark+' 56%,'+accent+' 56% 80%,'+light+' 80%)');
        button.textContent=theme.name;
        button.onclick=()=>{design=key;refresh()};
        $('deckThemes').append(button);
    }
    $('slidesBtn').onclick=()=>{
        const title=model.layers.find(l=>l.visible && l.type==='title')?.text;
        const use=$('usePoster');
        use.parentElement.hidden=!!model.deck;
        use.checked=!model.deck && !!(sheets().some(page=>sections(page).some(l=>l.visible && l.content?.trim()))
            || (title && title!=='研究タイトル'));
        $('deckTitle').value=use.checked && title && title!=='研究タイトル'?title:'';
        refresh();
        dialog.showModal();
        dialog.scrollTop=0;
    };
    $('deckTitle').oninput=refresh;
    $('slideSample').onclick=()=>{
        const demo=flightSlides();
        if((studioMode||projectHistory[historyIndex]!==savedState) && !confirm('今の作品を作例に切り替えますか？「戻す」で復元できます。'))return;
        dialog.close();
        replaceProject(demo);
    };
    $('createSlides').onclick=()=>{
        try {
            const groups=$('usePoster').checked?fromPoster():[];
            const next=makeDeck(course,design,groups,$('deckTitle').value);
            if((studioMode || projectHistory[historyIndex]!==savedState) && !confirm(studioMode?
                'この作品をスライドに置き換えますか？ 共同編集者にも変更が反映されます。置き換え前の作品は版の履歴に残ります。':
                '新しいスライドに切り替えますか？ 元の作品には「戻す」で戻れます。'))return;
            dialog.close();
            replaceProject(next);
        }catch(err) { $('deckHelp').textContent=err.message; }
    };
}
function bindSlideShow() {
    const dialog=$('talkDialog'),stage=$('talkStage'),canvas=$('talkCanvas');
    let index=0,timer,start;
    function resize() {
        canvas.style.transform='translate(-50%, -50%) scale('+Math.min(stage.clientWidth/960,stage.clientHeight/540)+')';
    }
    function go(i) {
        const list=sheets();
        index=bound(i,0,list.length-1);
        paintSlide(canvas,list[index]);
        $('talkCount').textContent=(index+1)+' / '+list.length;
        $('talkPrev').disabled=!index;
        $('talkNext').disabled=index===list.length-1;
        resize();
    }
    new ResizeObserver(resize).observe(stage);
    function tick(){
        const sec=Math.floor((Date.now()-start)/1000);
        $('talkTime').textContent=[Math.floor(sec/60),sec%60].map(n=>String(n).padStart(2,'0')).join(':');
    }
    $('playSlides').onclick=()=>{
        dialog.showModal();
        go(model.pageIndex);
        $('talkEnd').focus();
        start=Date.now();tick();timer=setInterval(tick,1000);
    };
    $('talkPrev').onclick=()=>go(index-1);
    $('talkNext').onclick=()=>go(index+1);
    $('talkEnd').onclick=()=>dialog.close();
    $('talkFull').hidden=!document.fullscreenEnabled;
    $('talkFull').onclick=async()=>{
        try {
            if(document.fullscreenElement)await document.exitFullscreen();
            else await dialog.parentElement.requestFullscreen();
        }catch{$('talkFull').hidden=true;}
    };
    document.addEventListener('fullscreenchange',()=>{$('talkFull').textContent=document.fullscreenElement?'縮小':'全画面'});
    dialog.onclose=()=>{
        if(document.fullscreenElement===dialog.parentElement)document.exitFullscreen().catch(()=>{});
        clearInterval(timer);
        canvas.replaceChildren();
    };
    dialog.onkeydown=e=>{
        if(e.key==='Escape')return;
        const dir={ArrowLeft:-1,ArrowUp:-1,PageUp:-1,ArrowRight:1,ArrowDown:1,PageDown:1,' ':1}[e.key];
        if(dir || e.key==='Home' || e.key==='End'){
            e.preventDefault();
            go(dir?index+dir:e.key==='Home'?0:sheets().length-1);
        }
    };
    let down;
    stage.onpointerdown=e=>{down=e.clientX;stage.setPointerCapture(e.pointerId)};
    stage.onpointerup=e=>{
        if(down==null)return;
        const dx=e.clientX-down;
        go(index+(Math.abs(dx)>30?Math.sign(-dx):e.clientX<stage.clientWidth*.3?-1:1));
        down=null;
    };
    stage.onpointercancel=()=>{down=null};
}
function bindSlides() {
    bindSlidePicker();
    bindSlideShow();
    $('slideNext').onclick=()=>changeSheet(model.pageIndex+1);
    $('slidePrev').onclick=()=>changeSheet(model.pageIndex-1);
    $('showSlides').onclick=showSlideList;
    $('sortSlides').onclose=()=>$('slideThumbs').replaceChildren();
    $('deckDesign').onclick=()=>showPanel('bulk');
    for(const id of ['addSlide','copySlide','removeSlide','moveSlideBack','moveSlideForward'])
        $(id).onclick=()=>slideOperation(id);
    $('slideNotes').oninput=()=>{
        model.slideNotes=$('slideNotes').value;
        commit('notes-'+model.slideId);
    };
}
