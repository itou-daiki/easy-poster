const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { readFile } = require('node:fs/promises');
const { execFileSync } = require('node:child_process');
let browser;
before(async()=>{browser=await chromium.launch()});
after(async()=>browser?.close());
async function start(t,width=1360) {
    const page=await browser.newPage({viewport:{width,height:846},hasTouch:width<600});
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    t.after(async()=>{await page.close();assert.deepEqual(errors,[])});
    page.setDefaultTimeout(7000);
    await page.goto(process.env.TEST_URL || 'http://127.0.0.1:19032/');
    return page;
}
async function create(p) {
    await p.click('#slidesBtn');
    await p.click('[data-course="experiment"]');
    await p.fill('#deckTitle','紙の折り方と強度');
    await p.click('#createSlides');
}
async function file(p,selector) {
    const [d]=await Promise.all([p.waitForEvent('download',{timeout:35000}),p.click(selector)]);
    return d.path();
}

test('ポスターとスライドでアプリ名が揃い、旧作品を新しい作成元で保存できる',async t=>{
    const p=await start(t,320);
    assert.match(await p.title(),/^easyPresentation \|/);
    assert.equal(await p.innerText('.brand h1'),'easyPresentation');
    for(const width of [1280,1101,821,390,320]) {
        await p.setViewportSize({width,height:846});
        assert.ok(await p.locator('#projectTitle').evaluate(el=>el.clientWidth>=70),String(width));
        assert.ok(await p.locator('.file-status').evaluate(el=>el.scrollWidth<=el.clientWidth+1),String(width));
    }
    await p.setInputFiles('#projectImport','docs/example.eposter');
    await p.waitForSelector('.chart svg');
    const poster=JSON.parse(await readFile(await file(p,'#saveProjectBtn'),'utf8'));
    assert.equal(poster.metadata.tool,'easyPresentation');
    await p.click('#slidesBtn');
    p.once('dialog',d=>d.accept());
    await p.click('#createSlides');
    const deck=JSON.parse(await readFile(await file(p,'#saveProjectBtn'),'utf8'));
    assert.ok(deck.deck.length);
    assert.ok([deck,...deck.deck].every(page=>page.metadata.tool==='easyPresentation'));
    assert.ok(await p.locator('.header-content').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
});

test('スライドの並べ替え・複製・削除と取り消し、ファイルの往復と台本を確認',async t=>{
    const p=await start(t);
    await create(p);
    const ids=()=>p.evaluate(()=>sheets().map(s=>s.slideId));
    const orig=await ids();
    assert.ok(orig.length>=6);
    assert.equal(new Set(orig).size,orig.length);
    await p.click('#slideNext');
    await p.fill('#slideNotes','自分用の説明');
    await p.click('#copySlide');
    const after=await ids();
    assert.equal(after.length,orig.length+1);
    await p.click('#moveSlideBack');
    assert.equal((await ids())[1],after[2]);
    await p.click('#removeSlide');
    assert.deepEqual(await ids(),orig);
    await p.click('#undoBtn');
    assert.equal((await ids())[1],after[2]);
    const path=await file(p,'#saveProjectBtn');
    const q=await start(t);
    await q.setInputFiles('#projectImport',{name:'deck.eposter',mimeType:'application/json',buffer:await readFile(path)});
    await q.waitForFunction(()=>!!model.deck);
    assert.deepEqual(await q.evaluate(()=>sheets().map(s=>s.slideId)),await ids());
    assert.equal(await q.inputValue('#slideNotes'),'自分用の説明');
    assert.ok(await q.evaluate(()=>sheets().every(s=>s.canvas.width===960&&s.canvas.height===540)));
});
test('5種類の構成と配色、長文、全ページの検証、入れ子や重複IDの拒否', async t=>{
    const p=await start(t);
    const ok=await p.evaluate(()=>{
        const problems=[];
        for(const key of Object.keys(slideCourses))for(const design of Object.keys(posterDesigns)){
            const text='結果が再現するか条件をそろえて調べた。'.repeat(32);
            const deck=makeDeck(key,design,[{section:'結果',parts:[{text}]}]);
            const pages=deckPages(parsePoster(deck));
            if(!pages.flatMap(s=>s.layers).filter(l=>l.slideRole==='body').map(l=>l.text).join('').includes(text))problems.push(key);
            if(pages.some(s=>s.layers.some(l=>l.x<0||l.y<0||l.x+l.width>960||l.y+l.height>540)))problems.push('範囲外');
            for(const prop of [{deck:[]},{slideId:deck.slideId},{canvas:{...deck.canvas,width:800}}]){
                const damaged=structuredClone(deck);
                Object.assign(damaged.deck[0],prop);
                try{parsePoster(damaged);problems.push('破損を許可')}catch{}
            }
        }
        return [Object.keys(slideCourses).length,problems];
    });
    assert.deepEqual(ok,[5,[]]);
});
test('スマホから発表、キー送り、終了と全枚の編集用出力',async t=>{
    const p=await start(t,390);
    await create(p);
    await p.click('#playSlides');
    await p.keyboard.press('ArrowRight');
    assert.match(await p.innerText('#talkCount'),/^2\s*\//);
    await p.keyboard.press('Escape');
    await p.waitForSelector('#talkDialog',{state:'hidden'});
    const total=await p.evaluate(()=>sheets().length);
    for(const format of ['pptx','canva','pdf']){
        await p.click('#exportBtn');
        await p.selectOption('#exportFormat',format);
        const path=await file(p,'#confirmExport');
        if(format==='pdf'){
            assert.equal((String((await readFile(path)).toString('latin1')).match(/\/Type\s*\/Page\b/g)||[]).length,total);
        }else{
            const list=execFileSync('unzip',['-Z1',path],{encoding:'utf8'});
            assert.equal(list.match(/^ppt\/slides\/slide\d+\.xml$/gm).length,total);
            const core=execFileSync('unzip',['-p',path,'docProps/core.xml'],{encoding:'utf8'});
            assert.match(core,/<dc:creator>easyPresentation<\/dc:creator>/);
        }
    }
});

test('10枚の作例は表・グラフが切れず、発表用メモを表示しない。ポスターからの変換でも所属と各図を維持',async t=>{
    const p=await start(t);
    await p.click('#slidesBtn');
    await p.click('#slideSample');
    const check=await p.evaluate(()=>{
        const review=inspectPoster();
        const names=sheets().flatMap(page=>page.layers.map(l=>l.number).filter(Boolean));
        const count=sheets().length;
        const note=sheets()[5].slideNotes;
        changeSheet(5);
        return {issues:review.issues.map(issue=>issue.messages),count,names,note};
    });
    assert.deepEqual(check.issues,[]);
    assert.equal(check.count,10);
    assert.deepEqual(check.names,['図1','表1','図2','図3']);
    assert.ok(check.note);
    await p.click('#playSlides');
    assert.equal((await p.innerText('#talkCanvas')).includes(check.note),false);
    await p.keyboard.press('Escape');
    await p.click('#undoBtn');
    await p.click('#sampleBtn');
    await p.click('#slidesBtn');
    assert.ok(await p.isChecked('#usePoster'));
    p.once('dialog',d=>d.accept());
    await p.click('#createSlides');
    const converted=await p.evaluate(()=>[
        model.layers.find(l=>l.type==='affiliation')?.text,
        ...sheets().flatMap(page=>page.layers.map(l=>l.number).filter(Boolean)),
    ]);
    assert.match(converted[0],/物理実験班/);
    assert.deepEqual(converted.slice(1).sort(),['図1','図2','図3','表1']);
});

test('明暗の選択は端末に残り、作品と印刷には入らない', async t=>{
    const p=await start(t);
    await p.emulateMedia({colorScheme:'dark'});
    const theme=p.getByRole('button',{name:'ダークモード',exact:true});
    assert.equal(await theme.count(),1);
    assert.deepEqual(await p.locator('[data-dit-credit]').evaluateAll(links=>
        links.map(a=>[a.dataset.ditCredit,a.innerText,a.href])),['header','footer'].map(place=>
        [place,'Created by Dit-Lab,(Daiki ITO)','https://dit-lab.jp/profile/']));
    await p.waitForSelector('html[data-theme=dark]');
    const pageState=()=>p.evaluate(()=>[JSON.stringify(model),getComputedStyle(paper).backgroundColor,
        getComputedStyle(paper).colorScheme,historyIndex]);
    const before=await pageState();
    await theme.press('Space');
    assert.equal(await theme.getAttribute('aria-pressed'),'false');
    assert.deepEqual(await pageState(),before);
    await p.reload();
    assert.equal(await p.locator('html').getAttribute('data-theme'),'light');
    for (const width of [1280,1101,961,821,501,390,320]) {
        await p.setViewportSize({width,height:844});
        const [logo,toggle]=await Promise.all([p.locator('header [data-dit-logo]').boundingBox(),theme.boundingBox()]);
        assert.ok(logo.x<34 && width-toggle.x-toggle.width<34 && toggle.width===44 && toggle.height===44 &&
            Math.abs(logo.y-toggle.y)<2,String(width));
        assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),String(width));
    }
    await theme.press('Enter');
    assert.equal(await theme.getAttribute('aria-pressed'),'true');
    await p.emulateMedia({media:'print'});
    assert.equal(await p.locator('[data-dit-logo]:visible,[data-dit-credit]:visible,[data-dit-theme-toggle]:visible').count(),0);
});
