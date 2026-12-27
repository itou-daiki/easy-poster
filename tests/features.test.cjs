const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => browser?.close());

async function open(t, width = 1280, options = {}) {
    const page = await browser.newPage({ viewport: { width, height: 850 }, ...options });
    const errors = [];
    page.on('pageerror', error => errors.push(error.stack));
    t.after(async () => {
        await page.close();
        assert.deepEqual(errors, []);
    });
    page.setDefaultTimeout(4000);
    await page.goto(process.env.TEST_URL || 'http://127.0.0.1:19032/');
    return page;
}

const fs = require('node:fs/promises');
const size = p => p.locator('#posterCanvas').evaluate(el => [el.offsetWidth, el.offsetHeight]);
async function download(p, selector) {
    const [file] = await Promise.all([p.waitForEvent('download'), p.click(selector)]);
    return fs.readFile(await file.path());
}


async function format(p,field,from,to) {
    await p.focus(field);
    await p.locator(field).evaluate((el,r)=>el.setSelectionRange(...r),[from,to]);
    await p.click('#rangeBold');
    await p.click('#rangeUnderline');
    await p.fill('#rangeColor','#b41423');
    await p.fill('#rangeSize','47');
    await p.press('#rangeSize','Tab');
}
async function restore(p) {
    const buffer=await download(p,'#saveProjectBtn');
    await p.click('#newBtn');await p.click('#newDialog [data-template=blank]');
    p.once('dialog',d=>d.accept());
    await p.setInputFiles('#projectImport',{name:'作品.eposter',mimeType:'application/json',buffer});
    await p.waitForSelector('.poster-element');
}
async function svg(p) {
    await p.click('#exportBtn');await p.selectOption('#exportFormat','svg');
    return (await download(p,'#confirmExport')).toString();
}
test('本文の一部だけを装飾して保存、再編集、SVG出力',async t=>{
    const p=await open(t);
    await p.locator('.layer-name').filter({hasText:'問題提起'}).click();
    await p.fill('#sectionContent','校庭の木陰と日なたの温度差');
    await format(p,'#sectionContent',3,5);
    const check=async()=>{
        const span=p.locator('.section-content span');
        assert.equal(await span.textContent(),'木陰');
        assert.deepEqual(await span.evaluate(n=>[n.style.color,n.style.fontSize,n.style.fontWeight,n.style.textDecoration]),['rgb(180, 20, 35)','47px','bold','underline']);
    };
    await check();
    await restore(p);await check();
    const out=await svg(p);
    assert.match(out,/text-decoration="underline"[^>]*>木陰<\/text>/);
});
test('表内の値とキャプションの部分書式を保存する',async t=>{
    const p=await open(t);
    await p.click('#addTableBtn');await p.fill('#tableData','条件,気温\n木陰,29');
    await format(p,'#tableData',9,11);
    await p.fill('#caption','平均気温');
    await format(p,'#caption',0,2);
    await restore(p);
    assert.equal(await p.locator('td span').innerText(),'29');
    assert.equal(await p.locator('.graphic-caption span span').innerText(),'平均');
});
test('表の縦線・横線をダブルクリックして列幅と行高を調整',async t=>{
    const p=await open(t);
    await p.click('#addTableBtn');
    await p.fill('#tableData','日,正午の校庭の気温（℃）\n1,28.6\n2,28.9');
    const first=p.locator('th').first();
    let b=await first.boundingBox();
    await p.mouse.dblclick(b.x+b.width-1,b.y+b.height/2);
    assert.ok((await first.boundingBox()).width<b.width*.7);
    const row=p.locator('td').nth(1);
    b=await row.boundingBox();
    await p.mouse.dblclick(b.x+b.width/2,b.y+b.height-1);
    assert.equal(await p.evaluate(()=>selected.rowHeights?.length),3);
    await restore(p);
    assert.ok((await first.boundingBox()).width<(await row.boundingBox()).width);
});
test('高さの変更がその下に伝わり、１列化・謝辞の挿入・取り消しができる',async t=>{
    const p=await open(t);
    const first=p.locator('.layer-name').filter({hasText:'問題提起'});
    await first.click();
    assert.ok(await p.isDisabled('#width'));
    assert.equal(await p.locator('.resize-handle').count(),8);
    const next=()=>p.evaluate(()=>sections(model).filter(l=>l.y>selected.y&&sameColumn(selected,l)).sort(byTop)[0].y);
    const before=await next();
    await p.fill('#height',String(+await p.inputValue('#height')+25));
    await p.press('#height','Tab');
    assert.equal(await next(),before+25);
    await p.getByText('1列にする',{exact:true}).click();
    assert.ok(await p.evaluate(()=>sections(model).find(l=>l.heading.includes('問題提起')).width>model.canvas.width*.9));
    await first.click(); await p.getByText('この下に挿入',{exact:true}).click();
    await p.click('[data-element=acknowledgments]');
    assert.equal(await p.locator('.section-heading').filter({hasText:'謝辞'}).count(),1);
    await p.click('#undoBtn');
    assert.equal(await p.locator('.section-heading').filter({hasText:'謝辞'}).count(),0);
});
test('独立したA0用紙2枚の共通書式、図形、グラフ、相談文、復元',async t=>{
    const p=await open(t);
    await p.click('#newBtn');await p.click('[data-template=final2]');
    await p.click('[data-view=bulk]');
    await p.fill('#paperMargin','24');await p.press('#paperMargin','Tab');
    await p.selectOption('#stylePreset','apa');
    await p.click('label[for=square]');
    await p.fill('#allBackground','#002244');
    await p.click('#addChartBtn');await p.fill('#chartData','木陰,28\n日なた,32');
    await p.click('#sheet2');await p.click('#addShapeBtn');
    await p.click('#addTextBtn');await p.fill('#textContent','2枚目の考察 abc@example.org');
    await restore(p);
    assert.ok(await p.evaluate(()=>sheets().every(page=>page.settings.layout.margin===24&&page.settings.layout.apa&&page.settings.size==='a0'&&page.settings.layout.rounded===false&&sections(page).every(l=>l.headingBackgroundColor==='#002244'))));
    await p.click('#sheet1');
    assert.equal(await p.locator('.chart svg').count(),1);
    assert.equal(await p.locator('.shape').count(),0);
    await p.click('#consultBtn');
    const text=await p.inputValue('#reviewText');
    assert.match(text,/木陰,28/);assert.match(text,/2枚目の考察/);assert.doesNotMatch(text,/example.org/);
    await p.click('#closeReview');await p.click('#sheet2');
    assert.equal(await p.locator('.shape svg').count(),1);
    const out=await svg(p);
    assert.doesNotMatch(out,/foreignObject|data:image\/png/);
    assert.match(out,/2枚目の考察/);
});

test('用紙を変えても実寸の余白を保ち、部分書式と図表のサイズを縮小',async t=>{
    const p=await open(t);
    await p.locator('.layer-name').filter({hasText:'問題提起'}).click();
    await p.fill('#sectionContent','気温の変化');
    await format(p,'#sectionContent',0,2);
    await p.click('[data-view=paper]');
    await p.selectOption('#posterSize','a2');
    const box=await p.evaluate(()=>{
        const {x,y,width,height}=blockBounds(model.layers.filter(l=>l.type==='section'||l.type==='title'));
        return [x,y,model.canvas.width-x-width,model.canvas.height-y-height];
    });
    assert.deepEqual(box,[57,57,57,57]);
    assert.equal(await p.locator('.section-content span').evaluate(el=>el.style.fontSize),'23px');
});
test('課題研究の１枚目で項目を挿入し、２枚目の番号も変更、取り消しで復帰',async t=>{
    const p=await open(t);
    await p.click('#newBtn');await p.click('[data-template=final2]');
    await p.locator('.layer-name').filter({hasText:'背景'}).click();
    await p.getByText('この下に挿入',{exact:true}).click();
    await p.click('[data-element=purpose]');
    assert.equal(await p.evaluate(()=>sections(model.peer)[0].heading),'Ⅵ　結果');
    await p.click('#undoBtn');
    assert.equal(await p.evaluate(()=>sections(model.peer)[0].heading),'Ⅴ　結果');
});
test('再配置後も上下の間隔を一括指定し、編集のたびに自動調整できる',async t=>{
    const p=await open(t);
    await p.click('[data-view=bulk]');
    await p.fill('#verticalGap','6');
    await p.fill('#horizontalGap','8');
    await p.click('#applySpacing');
    await p.check('#autoGap');
    await p.click('#autoSpace');
    const gaps=await p.evaluate(()=>columnsOf(sections(model)).flatMap(c=>c.slice(1).map((l,i)=>gapBetween(c[i],l))));
    assert.ok(gaps.length>2&&gaps.every(v=>v===17),gaps.join(','));
    assert.equal(await p.evaluate(()=>model.settings.layout.autoGap),true);
});
