const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium, webkit } = require('playwright');
const browserType = process.env.TEST_BROWSER === 'webkit' ? webkit : chromium;

let browser;
before(async () => { browser = await browserType.launch(); });
after(async () => browser?.close());

async function open(t, width = 1280, options = {}) {
    const page = await browser.newPage({ viewport: { width, height: 850 }, ...options });
    const errors = [];
    page.on('pageerror', error => errors.push(error.stack));
    t.after(async () => {
        await page.close();
        assert.deepEqual(errors, []);
    });
    page.setDefaultTimeout(Number(process.env.TEST_TIMEOUT_MS) || 4000);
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
test('SVGで改行直後の1文字が前後の行の中間にずれない', async t => {
    const p = await open(t, 390);
    await p.click('[data-view=layers]');
    await p.locator('.layer-name').filter({hasText:'問題提起'}).click();
    await p.fill('#sectionContent','観察開始\n測定終了');
    const out = await svg(p);
    assert.ok(out.includes('>観察開始</text>'));
    assert.ok(out.includes('>測定終了</text>'));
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

test('別々に装飾した語をまとめて書き換え、取り消し・再保存・復元しても本文を重複させない', async t => {
    const p = await open(t);
    await p.locator('.layer-name').filter({hasText:'問題提起'}).click();
    await p.fill('#sectionContent', '木陰と日なた');
    for (const [from, to, tool] of [[0, 2, '#rangeBold'], [3, 6, '#rangeUnderline']]) {
        await p.focus('#sectionContent');
        await p.locator('#sectionContent').evaluate((el, range) => el.setSelectionRange(...range), [from, to]);
        await p.click(tool);
    }
    await p.fill('#sectionContent', '測定結果');
    const body = p.locator('.section-content').first();
    assert.equal(await body.textContent(), '測定結果');
    await p.click('#undoBtn');
    assert.deepEqual(await body.locator('span').allTextContents(), ['木陰', '日なた']);
    await p.click('#redoBtn');
    await restore(p);
    assert.equal(await body.textContent(), '測定結果');
});

test('旧版で書式が重なった作品も、競合部分の装飾だけを外して開ける', async t => {
    const p = await open(t);
    const data = JSON.parse(await download(p, '#saveProjectBtn'));
    const section = data.layers.find(l => l.type === 'section');
    section.content = '測定結果です';
    section.rich = {content:[{from:0,to:4,bold:true}, {from:0,to:4,underline:true}, {from:4,to:6,bold:true}]};
    await p.setInputFiles('#projectImport', {name:'旧版.eposter',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
    await p.waitForSelector('#notification:text("書式")');
    const body = p.locator('.section-content').first();
    assert.equal(await body.textContent(), '測定結果です');
    assert.deepEqual(await body.locator('span').allTextContents(), ['です']);
    await restore(p);
    assert.equal(await body.textContent(), '測定結果です');
});

test('A0の1列に広げた見出しが保存・再読込後も左右の余白まで届く', async t => {
    const p = await open(t);
    await p.click('#newBtn');
    await p.click('[data-template=final2]');
    await p.locator('.layer-name').filter({hasText:'背景'}).click();
    await p.getByText('1列にする',{exact:true}).click();
    const width = () => p.locator('.section-heading').first().evaluate(el => el.offsetWidth);
    assert.equal(await width(), 2270);
    await restore(p);
    assert.equal(await width(), 2270);
});

test('複数の書式がある本文を任意の位置で置換しても、保存前と復元後の文字・装飾が一致する', async t => {
    const p = await open(t);
    const count = await p.evaluate(() => {
        const sample = newPoster('final3');
        const original = '木陰と日なた';
        const section = sample.peer.layers.find(l => l.type === 'section');
        let checked = 0;
        for (let start=0; start<=original.length; start++) {
            for (let end=start; end<=original.length; end++) {
                for (const insert of ['', '雨', '曇りと晴れ', '🌱\n']) {
                    section.content = original;
                    section.rich = {content:[{from:0,to:2,bold:true}, {from:3,to:6,underline:true}]};
                    const expected = original.slice(0,start) + insert + original.slice(end);
                    editText(section, 'content', expected);
                    const parsed = parsePoster(JSON.parse(JSON.stringify(sample))).peer.layers.find(l => l.type === 'section');
                    const formatted = layer => {
                        const el = document.createElement('div');
                        richField(el, layer, 'content');
                        if (el.textContent !== expected) throw Error('本文の変化 ' + [start,end,insert]);
                        return el.innerHTML;
                    };
                    if (formatted(parsed) !== formatted(section)) throw Error('書式の変化 ' + [start,end,insert]);
                    checked++;
                }
            }
        }
        return checked;
    });
    assert.equal(count, 112);
});

test('確認のために用紙を切り替えても、戻す・やり直すで変更した紙面を表示する', async t => {
    const p = await open(t);
    await p.click('#newBtn');
    await p.click('[data-template=final2]');
    await p.locator('.layer-name').filter({hasText:'背景'}).click();
    await p.fill('#sectionContent', '測定の背景');
    await p.click('#sheet2');
    await p.locator('.layer-name').filter({hasText:'結果'}).click();
    await p.fill('#sectionContent', '測定の結果');
    await p.click('#sheet1');
    for (const [button, number, text] of [
        ['undo', 2, ''], ['undo', 1, ''], ['redo', 1, '測定の背景'], ['redo', 2, '測定の結果']
    ]) {
        await p.click('#' + button + 'Btn');
        assert.equal(await p.getAttribute('#sheet' + number, 'aria-pressed'), 'true', button + number);
        assert.equal(await p.locator('.section-content').first().textContent(), text);
    }
    await p.click('#undoBtn');
    await p.click('#sheet1');
    await p.locator('.layer-name').filter({hasText:'背景'}).click();
    await p.fill('#sectionContent', '背景を修正');
    assert.ok(await p.isDisabled('#redoBtn'));
    await p.click('#undoBtn');
    assert.equal(await p.locator('.section-content').first().textContent(), '測定の背景');
});

test('印刷前に別の用紙の見切れを検出し、プレビューから該当する本文を直して再確認できる', async t => {
    const p = await open(t, 390);
    await p.click('#newBtn');
    await p.click('[data-template=final2]');
    await p.click('#sheet2');
    await p.click('[data-view=layers]');
    await p.locator('.layer-name').filter({hasText:'結果'}).click();
    await p.fill('#sectionContent', '正午の記録\n'.repeat(30) + '測定終了');
    await p.click('#sheet1');
    await p.click('#previewBtn');
    await p.click('#exportBtn');
    assert.match(await p.innerText('#exportModal'), /2枚目.*結果.*本文/);
    assert.match(await p.innerText('#printBtn'), /2枚/);
    for (const format of ['svg','png','jpg','pdf']) {
        await p.selectOption('#exportFormat', format);
        assert.match(await p.innerText('#confirmExport'), format === 'pdf' ? /2枚/ : /1枚目/);
    }
    assert.equal(await p.locator('#printSheets .canvas').count(), 0);
    assert.equal(await p.getAttribute('#sheet1','aria-pressed'), 'true');
    await p.locator('#exportIssues button').first().press('Enter');
    assert.equal(await p.getAttribute('#sheet2','aria-pressed'), 'true');
    assert.ok(await p.locator('#sectionContent:focus').count());
    assert.match(await p.inputValue('#sectionContent'), /測定終了/);
    await p.fill('#sectionContent', '木陰の気温は29℃だった。');
    await p.click('#exportBtn');
    assert.equal(await p.locator('#exportIssues button').count(), 0);
    await p.click('#cancelExport');
    await p.click('#undoBtn');
    assert.ok(await p.isVisible('#overflowWarning'));
    await p.click('#redoBtn');
    assert.ok(await p.isHidden('#overflowWarning'));
});

test('本文の見切れを高さで解消し、下の欄を動かす。収まらないときは配置を保つ', async t => {
    const p = await open(t);
    await p.locator('.layer-name').filter({hasText:'問題提起'}).click();
    const layout = () => p.locator('.section-element').evaluateAll(nodes =>
        nodes.map(n => [n.offsetLeft, n.offsetTop, n.offsetWidth, n.offsetHeight]));
    const start = await layout();
    const body = '気温と日射の関係\n登校時の気温\n正午の気温\n下校時の気温\n日陰の面積';
    await p.fill('#sectionContent', body);
    assert.ok(await p.isVisible('#fitContent'));
    await p.click('#fitContent');
    assert.ok(await p.isHidden('#overflowWarning'));
    assert.equal(await p.inputValue('#sectionContent'), body);
    const next = await layout();
    const delta = next[0][3] - start[0][3];
    assert.ok(delta > 0);
    assert.equal(next[1][1], start[1][1] + delta);
    assert.deepEqual(next.slice(4), start.slice(4));
    assert.deepEqual(next[0].slice(0,3), start[0].slice(0,3));
    await p.click('#undoBtn');
    assert.deepEqual(await layout(), start);
    assert.ok(await p.isVisible('#fitContent'));
    await p.fill('#sectionContent', body.repeat(40));
    await p.click('#fitContent');
    assert.match(await p.innerText('#notification'), /収まりません/);
    assert.deepEqual(await layout(), start);
    await p.fill('#sectionContent', '木陰の気温を測る。');
    assert.ok(await p.isHidden('#fitContent'));
});

test('用紙から課題研究の最終発表を選び、両方の紙面の見本を見て2段・3段を選べる', async t => {
    const p = await open(t, 390);
    await p.click('#paperPanel #finalTemplates');
    assert.equal(await p.locator('#newDialog [data-template=final2]:focus').count(), 1);
    assert.equal(await p.locator('#newDialog [data-template=final3] .miniature').count(), 2);
    await p.keyboard.press('Tab');
    await p.keyboard.press('Enter');
    assert.equal(await p.locator('.section-heading').count(), 6);
    await p.click('#sheet2');
    assert.match(await p.innerText('#posterCanvas'), /結果②/);
    await p.click('#undoBtn');
    assert.equal(await p.locator('.section-heading').first().textContent(), 'Ⅰ　問題提起');
});

test('表、表示できないグラフ、長いグラフ見出しを区別し、非表示なら印刷の指摘から外す', async t => {
    const p = await open(t);
    await p.click('#addTableBtn');
    await p.fill('#tableData', '日,気温\n' + '1,29\n'.repeat(24));
    await p.click('#addChartBtn');
    await p.fill('#chartData', '条件,気温\n木陰,未測定');
    await p.click('#exportBtn');
    const issues = p.locator('#exportIssues button');
    assert.equal(await issues.count(), 2);
    assert.match(await issues.first().innerText(), /表が枠外/);
    await issues.last().click();
    assert.ok(await p.isVisible('#chartData:focus'));
    await p.fill('#chartData', '条件,気温（℃）\n木陰,29\n日なた,32');
    await p.fill('#chartTitle', '校庭の地表面温度の測定結果'.repeat(6));
    await p.click('#exportBtn');
    assert.equal(await issues.count(), 2);
    await issues.last().click();
    assert.ok(await p.isVisible('#chartTitle:focus'));
    await p.fill('#chartTitle', '地表面温度（℃）');
    await p.locator('.layer-item').filter({hasText:'表'}).filter({has:p.locator('.layer-name:text-is("表")')}).locator('.visibility-btn').click();
    await p.click('#exportBtn');
    assert.equal(await issues.count(), 0);
});

test('高さの自動調整で最下段の本文が新たに欠ける場合は、変更も履歴追加もしない', async t => {
    const p = await open(t);
    await p.locator('.layer-name').filter({hasText:'探究計画'}).click();
    const plan = Array(11).fill('日射量と温度を測る').join('\n');
    await p.fill('#sectionContent', plan);
    assert.ok(await p.isHidden('#overflowWarning'));
    await p.locator('.layer-name').filter({hasText:'問題提起'}).click();
    await p.fill('#sectionContent', Array(6).fill('校庭の気温の差').join('\n'));
    const before = await download(p,'#saveProjectBtn');
    await p.click('#fitContent');
    assert.match(await p.innerText('#notification'), /探究計画.*収まりません/);
    assert.deepEqual(await download(p,'#saveProjectBtn'), before);
    await p.click('#undoBtn');
    assert.equal(await p.locator('.section-content').first().textContent(), '');
    assert.equal(await p.locator('.section-content').nth(3).textContent(), plan);
});

async function resultsSheet(p) {
    await p.click('#finalTemplates');
    await p.click('[data-template=final2]');
    await p.locator('.layer-name').filter({hasText:'研究方法'}).click();
    await p.fill('#sectionContent', '測定値は2枚目の表2に示す。');
    await p.click('#sheet2');
    await p.locator('.layer-name').filter({hasText:'考察'}).click();
    await p.fill('#sectionContent', '表2の最終日は東側の方が高い。');
    await p.locator('.layer-name').filter({hasText:'結果'}).click();
    await p.fill('#sectionContent', '東西の苗の高さを比べた。');
}

const growthTable = (days, extra) => ['日数,西,南' + (extra ? ',東' : ''),
    ...Array.from({length:days}, (_,i) => [i+1, 20+i, 30+i, 60+i].slice(0,extra?4:3).join(','))
].join('\n');
const fitTableButton = p => p.getByText('表全体を内容に合わせる', {exact:true});

test('2枚目の見出しで改行後に部分書式を設定し、復元後も2行目を編集できる', async t => {
    const p = await open(t);
    await resultsSheet(p);
    const heading = 'Ⅴ　結果\n苗の高さ';
    await p.fill('#sectionHeading', heading);
    assert.equal(await p.inputValue('#sectionHeading'), heading);
    await format(p, '#sectionHeading', heading.length-2, heading.length);
    await p.click('#sheet1');
    await restore(p);
    await p.click('#sheet2');
    await p.locator('.layer-name').filter({hasText:'苗の高さ'}).click();
    assert.equal(await p.inputValue('#sectionHeading'), heading);
    await p.fill('#sectionHeading', 'Ⅴ　結果\n東西の苗の高さ');
    assert.equal(await p.locator('.section-heading span').innerText(), '高さ');
    assert.ok(await p.isHidden('#overflowWarning'));
});

test('表に行と列を貼り足しても既存のセルの強調は移らず、追加列には付かない', async t => {
    const p = await open(t);
    await p.click('#addTableBtn');
    for (const separator of [',','\t']) {
        const initial = growthTable(8,false).replaceAll(',',separator);
        await p.fill('#tableData', initial);
        const i = initial.indexOf('34');
        await format(p, '#tableData', i, i+2);
        await p.fill('#tableData', growthTable(12,true).replaceAll(',',separator));
        assert.deepEqual(await p.locator('table span').allTextContents(), ['34']);
        assert.equal(await p.locator('tr').nth(5).locator('td').nth(2).locator('span').count(), 1);
        await p.fill('#tableData', '');
    }
});

test('長い表に合わせて結果欄と考察が一緒に動き、間隔調整・復元後の印刷でも重ならない', async t => {
    const p = await open(t);
    await resultsSheet(p);
    await p.click('#addTableBtn');
    await p.fill('#figureNumber','表2');
    await p.fill('#caption','苗の高さ（mm）');
    await p.fill('#tableData',growthTable(18,true));
    const layout = () => p.evaluate(() => {
        const [a,b,c] = sections(model);
        const table = model.layers.find(l=>l.type==='table');
        return [a.y+a.height,b.y,c.y,c.height,table.y+table.height];
    });
    const before = await layout();
    await fitTableButton(p).click();
    const fitted = await layout();
    assert.ok(fitted[4] <= fitted[0] && fitted[0] > before[0]);
    assert.equal(fitted[1]-before[1],fitted[0]-before[0]);
    assert.deepEqual(fitted.slice(2,4),before.slice(2,4));
    await p.click('#undoBtn');
    assert.deepEqual(await layout(),before);
    await p.click('#redoBtn');
    assert.deepEqual(await layout(),fitted);
    await p.click('[data-view=bulk]');
    await p.fill('#verticalGap','8');
    await p.fill('#horizontalGap','10');
    await p.click('#applySpacing');
    const spaced = await layout();
    assert.equal(spaced[1]-spaced[0],23);
    const undoStep = await p.evaluate(()=>historyIndex);
    await p.fill('#verticalGap','40');
    await p.click('#applySpacing');
    assert.match(await p.innerText('#spacingNote'),/表2.*本文.*重な.*間隔/);
    assert.deepEqual(await layout(), spaced);
    assert.equal(await p.evaluate(()=>historyIndex), undoStep);
    await p.click('#sheet1');
    await restore(p);
    await p.click('#exportBtn');
    assert.equal(await p.locator('#exportIssues button').count(),0);
    await p.keyboard.press('Escape');
    await p.emulateMedia({media:'print'});
    await p.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));
    const sheets = p.locator('#printSheets .canvas');
    assert.equal(await sheets.count(),2);
    assert.match(await sheets.first().innerText(),/2枚目の表2/);
    const second = sheets.last();
    assert.match(await second.innerText(),/表2の最終日/);
    assert.deepEqual(await second.locator('tr').last().locator('td').allTextContents(),['18','37','47','77']);
    const last = await second.locator('tr').last().boundingBox();
    const next = await second.locator('.section-heading').filter({hasText:'考察'}).boundingBox();
    assert.ok(last.y+last.height < next.y);
});

test('長い表に合わせると考察の末尾が欠ける場合は配置を保つ', async t => {
    const p = await open(t);
    await resultsSheet(p);
    await p.locator('.layer-name').filter({hasText:'考察'}).click();
    await p.fill('#sectionContent','東西の苗を測った。\n'.repeat(18)+'測定の限界');
    assert.ok(await p.isHidden('#overflowWarning'));
    await p.locator('.layer-name').filter({hasText:'結果'}).click();
    await p.click('#addTableBtn');
    await p.fill('#tableData',growthTable(21,true));
    const before = await p.evaluate(()=>[historyIndex,model.layers]);
    await fitTableButton(p).click();
    assert.match(await p.innerText('#notification'),/考察.*本文が収まりません/);
    assert.deepEqual(await p.evaluate(()=>[historyIndex,model.layers]),before);
});

test('表が用紙下端を超える場合は高さ・列幅・履歴を維持し、データを直して再調整できる', async t => {
    const p = await open(t);
    await resultsSheet(p);
    await p.click('#addTableBtn');
    await p.fill('#tableData',growthTable(45,true));
    const state = () => p.evaluate(()=>[historyIndex,model.layers]);
    const before = await state();
    await fitTableButton(p).click();
    assert.match(await p.innerText('#notification'),/収まりません/);
    assert.deepEqual(await state(),before);
    await p.fill('#tableData',growthTable(8,true));
    await fitTableButton(p).click();
    assert.ok(await p.isHidden('#overflowWarning'));
});

test('保存済みの表が別の見出しを覆う場合は1枚目の出力画面から2枚目の表に戻って直せる', async t => {
    const p = await open(t);
    await resultsSheet(p);
    await p.click('#addTableBtn');
    await p.fill('#tableData',growthTable(18,true));
    await p.fill('#figureNumber','表2');
    await p.fill('#height','1640');
    await p.click('#sheet1');
    await restore(p);
    await p.click('#exportBtn');
    const warnings = p.locator('#exportIssues button');
    assert.equal(await warnings.count(),1);
    assert.match(await warnings.innerText(), /2枚目.*表2.*考察.*重な/);
    await warnings.click();
    assert.equal(await p.evaluate(()=>document.activeElement.id),'tableData');
    await fitTableButton(p).click();
    assert.ok(await p.isHidden('#overflowWarning'));
});
