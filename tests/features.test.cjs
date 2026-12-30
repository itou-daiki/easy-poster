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
    await p.click('#newBtn');await p.click('#startBlank');
    p.once('dialog',d=>d.accept());
    await p.setInputFiles('#projectImport',{name:'作品.eposter',mimeType:'application/json',buffer});
    await p.waitForSelector('.poster-element');
}
async function svg(p) {
    await p.click('#exportBtn');await p.selectOption('#exportFormat','svg');
    return (await download(p,'#confirmExport')).toString();
}

test('矢印を中心のまわりに回転し、作品と全体・単体のSVGに向きを残す', async t => {
    const p = await open(t);
    await p.click('#addShapeBtn');
    await p.getByRole('button', {name:'矢印',exact:true}).click();
    await p.fill('#width', '320');
    await p.fill('#height', '100');
    const arrow = p.locator('.poster-element.shape');
    const before = await arrow.boundingBox();
    await p.fill('#rotation', '90');
    const rotated = await arrow.boundingBox();
    assert.ok(Math.abs(rotated.width - before.height) < 1 && Math.abs(rotated.height - before.width) < 1);
    assert.ok(Math.abs(rotated.x + rotated.width / 2 - before.x - before.width / 2) < 1);
    assert.ok(Math.abs(rotated.y + rotated.height / 2 - before.y - before.height / 2) < 1);
    await restore(p);
    await arrow.click();
    assert.equal(await p.inputValue('#rotation'), '90');
    const single = (await download(p, 'button:text("この要素をSVGで保存")')).toString();
    assert.match(single, /viewBox="0 0 100 320"/);
    for (const out of [single, await svg(p)]) {
        assert.match(out, /rotate\(90[ ,]/);
        assert.doesNotMatch(out, /handle|↻/);
    }
});
test('拡大後の回転ハンドル・取り消し・回転後の辺の操作と位置固定', async t => {
    const p = await open(t);
    await p.click('#addShapeBtn');
    await p.fill('#width', '380');
    await p.fill('#height', '160');
    await p.click('#zoomInBtn');
    const shape = p.locator('.poster-element.shape');
    const box = await shape.boundingBox();
    const drag = async (selector, x, y) => {
        const handle = await p.locator(selector).boundingBox();
        await p.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
        await p.keyboard.down('Shift');
        await p.mouse.down();
        await p.mouse.move(x, y, {steps: 5});
        await p.mouse.up();
        await p.keyboard.up('Shift');
    };
    assert.equal(await p.locator('.rotate-handle').count(), 1);
    await drag('.rotate-handle', box.x + box.width, box.y + box.height / 2);
    assert.equal(await p.inputValue('#rotation'), '90');
    await p.click('#undoBtn');
    assert.equal(await p.inputValue('#rotation'), '0');
    await p.click('#redoBtn');
    const vertical = await shape.boundingBox();
    await drag('.resize-handle.e', vertical.x + vertical.width / 2, vertical.y + vertical.height + 30);
    const taller = await shape.boundingBox();
    assert.ok(taller.height > vertical.height + 25 && Math.abs(taller.y - vertical.y) < 1);
    await p.getByRole('button',{name:'位置を固定'}).click();
    assert.equal(await p.locator('.rotate-handle').count(), 0);
    assert.ok(await p.isDisabled('#rotation'));
});

test('図形内の文字を直接編集し、回転した図形と同じSVGグループに出力する', async t => {
    const p = await open(t);
    await p.click('#addShapeBtn');
    assert.equal(await p.getByLabel('図形内の文字', {exact:true}).count(), 1);
    await p.fill('#shapeText', '測定前');
    const content = p.locator('.shape [data-field=text]');
    await content.dblclick();
    await content.fill('日なた\n木陰');
    await p.fill('#rotation', '30');
    await restore(p);
    assert.equal(await content.innerText(), '日なた\n木陰');
    const exported = await svg(p);
    const group = exported.match(/<g transform="rotate\(30 [^]*?<\/g>/)?.[0] || '';
    assert.match(group, /<rect/);
    assert.match(group, />日なた<\/text>/);
    assert.match(group, />木陰<\/text>/);
});

test('配置した要素を項目ごとに表示し、移動と復元に追従する', async t => {
    const p = await open(t);
    const list = p.locator('#layersList');
    const fieldwork = list.getByRole('group', {name:/先行研究/});
    const result = list.getByRole('group', {name:/結果/});
    await list.getByText(/先行研究/).click();
    await p.click('#addShapeBtn');
    await p.getByRole('button', {name:'矢印',exact:true}).click();
    await p.fill('#width', '260');
    await p.fill('#height', '120');
    assert.equal(await fieldwork.getByText('矢印').count(), 1);
    await p.click('#addChartBtn');
    assert.equal(await result.getByText(/棒グラフ.*地表面温度/).count(), 1);
    await fieldwork.getByText('矢印').click();
    await p.fill('#posX','1440');
    assert.equal(await fieldwork.getByText('矢印').count(), 0);
    assert.equal(await result.getByText('矢印').count(), 1);
    await p.fill('#posX','1110');
    assert.equal(await list.getByRole('group',{name:'項目外'}).getByText('矢印').count(), 1);
    await p.click('#undoBtn');
    await restore(p);
    assert.equal(await fieldwork.getByText('矢印').count(), 1);
    assert.equal(await list.getByText('矢印').count(), 1);
    assert.equal(await p.locator('.poster-element').last().getAttribute('class'), 'poster-element chart');
});

test('棒グラフの上下別の誤差幅と対称な幅が軸に収まり、負の幅は拒否される', async t => {
    const p = await open(t);
    await p.click('#addChartBtn');
    await p.fill('#chartData','区分,値,下,上\nA,10,1,3\nB,-2,2,1');
    const bars = p.locator('.chart svg .error-bar');
    assert.equal(await bars.count(), 2);
    const bounds = el => ({y:el.getBBox().y,height:el.getBBox().height});
    const error = await bars.first().evaluate(bounds);
    const bar = await p.locator('.chart svg .bar').first().evaluate(bounds);
    assert.ok(error.y > 0 && Math.abs((bar.y - error.y) / error.height - .75) < .001);
    await p.fill('#chartData','区分,値,誤差\nA,10,-1\nB,4,2');
    assert.match(await p.innerText('.chart-error'), /誤差/);
    await p.fill('#chartData','区分,値,誤差\nA,10,2\nB,4,2');
    await restore(p);
    const both = await bars.all();
    assert.equal(both.length, 2);
    assert.ok(Math.abs((await both[0].boundingBox()).height - (await both[1].boundingBox()).height) < 1);
});

test('箱ひげ図は測定値と五数要約で同じ箱・ひげ・中央値を描き、形式を保存する', async t => {
    const p = await open(t);
    await p.click('#addChartBtn');
    assert.equal(await p.locator('#chartType option[value=box]').count(), 1);
    await p.selectOption('#chartType','box');
    const boxes = p.locator('.chart .box');
    assert.equal(await boxes.count(), 2);
    await p.fill('#chartData','組,得点\nA,9,1,3,5,7\nB,8,2,4,6');
    const geometry = () => p.locator('.chart :is(.box,.whisker,.median)').evaluateAll(els => els.map(el => {
        const {x,y,width,height} = el.getBBox();
        return [x,y,width,height];
    }));
    const expected = await geometry();
    assert.equal(expected.length,6);
    await p.selectOption('#boxMode','summary');
    await p.fill('#chartData','組,得点\nA,1,2,5,8,9\nB,2,3,5,7,8');
    assert.deepEqual(await geometry(),expected);
    await restore(p);
    assert.deepEqual(await geometry(),expected);
    await p.locator('.chart').click();
    assert.equal(await p.inputValue('#boxMode'),'summary');
});

test('図形の見本を選ぶと文字と角度を引き継ぐ', async t => {
    const p = await open(t);
    await p.click('#addShapeBtn');
    const choices = p.getByRole('group',{name:'図形の種類'});
    assert.equal(await choices.locator('button svg').count(), 5);
    await p.fill('#shapeText', '予想');
    await p.fill('#rotation', '45');
    await choices.getByRole('button',{name:'楕円'}).click();
    assert.equal(await choices.getByRole('button',{pressed:true}).innerText(),'楕円');
    assert.ok(await p.locator('.shape ellipse').isVisible());
    assert.equal(await p.inputValue('#rotation'),'45');
    assert.equal(await p.locator('.shape-text').innerText(),'予想');
});

for (const type of ['bar','box']) test(type + ' の比較ブラケットと個別の注記が区分名に追従し、作品とSVGに残る', async t => {
    const p = await open(t);
    await p.click('#addChartBtn');
    await p.selectOption('#chartType',type);
    const data = type === 'bar' ? ['A,12,1','B,15,2','C,9,1'] : ['A,9,12,14','B,12,15,21','C,7,9,10'];
    await p.fill('#chartData', ['区分,得点',...data].join('\n'));
    const compare = p.getByRole('button',{name:/ブラケット/});
    assert.equal(await compare.count(),1);
    await compare.click();
    await p.getByLabel('比較先').selectOption('C');
    await p.getByLabel('ブラケットの注記').fill('差は3点');
    await p.getByRole('button',{name:/注記を追加/}).click();
    await p.getByLabel('注記の区分').selectOption('B');
    await p.getByLabel('注記の内容').fill('最高点');
    const graph = p.locator('.poster-element.chart svg');
    assert.equal(await graph.getByText('最高点').count(),1);
    const span = await graph.locator('.bracket').boundingBox();
    await p.fill('#chartData',['区分,得点',data[0],data[2],data[1]].join('\n'));
    const moved = await graph.locator('.bracket').boundingBox();
    assert.ok(Math.abs(moved.width / span.width - .5) < .05);
    await restore(p);
    assert.equal(await graph.getByText('差は3点').count(),1);
    const out = await svg(p);
    assert.match(out,/最高点/);
    assert.match(out,/差は3点/);
    assert.match(out,/class="bracket"/);
});

test('散布図の横軸は数値間隔を保ち、ドットプロットは同じ値を横に並べる', async t => {
    const p = await open(t);
    await p.click('#addChartBtn');
    assert.equal(await p.locator('#chartType option[value=scatter]').count(),1);
    await p.selectOption('#chartType','scatter');
    await p.fill('#chartData','時間,温度\n0,10\n1,12\n4,15');
    const xs = () => p.locator('.chart circle').evaluateAll(nodes => nodes.map(n=>+n.getAttribute('cx')));
    const [a,b,c] = await xs();
    assert.ok(Math.abs((b-a)/(c-a)-.25)<.001);
    await p.selectOption('#chartType','dot');
    await p.fill('#chartData','組,点数\nA,3,3,4\nB,5,7');
    await restore(p);
    const dots = await xs();
    assert.equal(dots.length,5);
    assert.ok(dots[0] < dots[1]);
});

for (const format of ['pptx','canva']) test(format + ' は2枚を順に出力し、図形・文字・表・グラフを編集できる', async t => {
    const p = await open(t);
    await p.click('#newBtn');
    await p.click('[data-template=report]');
    await p.click('#addShapeBtn');
    await p.getByRole('button',{name:'楕円',exact:true}).click();
    await p.fill('#width','430');
    await p.fill('#shapeText','図形 & 文字');
    await p.fill('#rotation','25');
    await p.click('#addTableBtn');
    await p.fill('#tableData','組,得点\nA,15\nB,13');
    await p.click('#sheet2');
    await p.click('#addChartBtn');
    await p.fill('#chartTitle','気温の変化');
    await p.click('#addChartBtn');
    await p.selectOption('#chartType','box');
    await p.getByRole('button',{name:/ブラケット/}).click();
    await p.getByLabel('ブラケットの注記').fill('比較対象');
    await p.click('#exportBtn');
    assert.equal(await p.locator('#exportFormat option[value='+format+']').count(),1);
    await p.selectOption('#exportFormat',format);
    assert.ok(await p.isDisabled('#exportQuality'));
    const bytes = await download(p,'#confirmExport');
    if (process.env.CAPTURE_DIR) await fs.writeFile(process.env.CAPTURE_DIR+'/'+format+'.pptx',bytes);
    const [first,second,chart] = await p.evaluate(async base64 => {
        const zip = await JSZip.loadAsync(base64,{base64:true});
        return Promise.all(['slides/slide1','slides/slide2','charts/chart1'].map(async path=>{
            const xml = await zip.file('ppt/'+path+'.xml')?.async('text');
            if (xml && new DOMParser().parseFromString(xml,'application/xml').querySelector('parsererror')) throw Error(path+' XML');
            return xml || '';
        }));
    },bytes.toString('base64'));
    assert.match(first,/prst="ellipse"/);
    assert.match(first,/研究タイトル/);
    assert.match(first,/発表者名・所属/);
    assert.doesNotMatch(second,/研究タイトル|発表者名・所属/);
    for (const slide of [first,second]) {
        assert.doesNotMatch(slide,/<a:prstGeom prst="round2DiagRect"><a:avLst><a:gd name="adj"/);
    }
    assert.match(first,/rot="1500000"/);
    assert.match(first,/<a:t>図形 &amp; 文字<\/a:t>/);
    assert.match(first,/<a:t>得点<\/a:t>/);
    assert.doesNotMatch(first,/比較対象|<p:pic>/);
    assert.match(second,/<a:t>比較対象<\/a:t>/);
    assert.match(second+chart,/気温の変化/);
    if (format === 'pptx') {
        assert.match(first,/<a:tbl>/);
        assert.match(chart,/<c:barChart>/);
        assert.match(chart,/<c:dLbls><c:numFmt formatCode="General"/);
        assert.match(chart,/<c:valAx>[\s\S]*?<c:max val="[\d.]+".*?<c:min val="0"/s);
    } else {
        assert.doesNotMatch(second,/<c:chart|<p:pic>/);
        assert.match(second,/<a:t>日なた<\/a:t>/);
    }
    assert.ok(await p.isVisible('.chart .bracket'));
});

test('軸名は左と下、任意の題名だけが上に表示される。検定記号を選びSVGにも保存できる', async t => {
    const p = await open(t);
    await p.click('#addChartBtn');
    const graph = p.locator('.chart svg');
    assert.equal(await graph.getByText('場所',{exact:true}).count(),1);
    // Compare all four rectangles in the same frame, including the rotated
    // y label. Zooming the page can change viewport coordinates between reads.
    const [plot,vertical,horizontal,category]=await graph.evaluate(svg=>{
        const label=value=>[...svg.querySelectorAll('text')].find(n=>n.textContent===value);
        return [svg,label('地表面温度（℃）'),label('場所'),label('日なた')]
            .map(n=>n.getBoundingClientRect().toJSON());
    });
    const x=vertical.x+vertical.width/2, y=vertical.y+vertical.height/2;
    assert.ok(x < plot.x+plot.width*.1 && y > plot.y+plot.height*.25);
    assert.ok(horizontal.y+horizontal.height/2 > plot.y+plot.height*.85);
    assert.ok(horizontal.bottom<=plot.bottom && category.bottom<horizontal.top);
    await p.fill('#chartTitle','測定結果');
    await p.fill('#xAxisLabel','測定地点');
    await p.fill('#yAxisLabel','気温（℃）');
    await p.getByRole('button',{name:/ブラケット/}).click();
    await p.getByRole('button',{name:'**',exact:true}).click();
    assert.equal(await graph.getByText('**',{exact:true}).count(),1);
    await p.getByLabel('ブラケットの注記').fill('p < 0.01');
    await restore(p);
    const out = await svg(p);
    for (const part of ['測定結果','測定地点','気温（℃）','rotate(-90','p &lt; 0.01']) assert.ok(out.includes(part));
});

test('本文の一部だけを装飾して保存、再編集、SVG出力',async t=>{
    const p=await open(t);
    await p.locator('.layer-name').filter({hasText:'背景と目的'}).click();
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
    await p.locator('.layer-name').filter({hasText:'背景と目的'}).click();
    await p.fill('#sectionContent','観察開始\n測定終了');
    const out = await svg(p);
    assert.ok(out.includes('>観察開始</text>'));
    assert.ok(out.includes('>測定終了</text>'));
});

test('表はカンマ区切りだけで入力し、以前の作品のタブ区切りは読み込み時に変換する', async t => {
    const p = await open(t);
    await p.click('#addTableBtn');
    assert.equal(await p.inputValue('#tableData'), '項目,値\nA,12\nB,18');
    await p.fill('#tableData', '場所\t気温\n校庭\t32');
    assert.equal(await p.inputValue('#tableData'), '項目,値\nA,12\nB,18');
    const old = JSON.parse(await download(p, '#saveProjectBtn'));
    old.layers.find(l => l.type === 'table').tableData = '場所\t気温\n校庭\t32';
    const fresh = await open(t);
    await fresh.setInputFiles('#projectImport', {name:'表.eposter',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(old))});
    await fresh.locator('.layer-name').filter({hasText:/^表/}).click();
    assert.equal(await fresh.inputValue('#tableData'), '場所,気温\n校庭,32');
    assert.deepEqual(await fresh.locator('td').allTextContents(), ['校庭','32']);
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
test('表の罫線をドラッグして各列・各行を調整し、取り消しと再読込後も寸法が合う', async t => {
    const p = await open(t);
    await p.click('#addTableBtn');
    await p.fill('#tableData','条件,朝,夕\nA,21,25\nB,20,23');
    await p.click('#zoomInBtn');
    const drag = async (x, y, dx, dy) => {
        await p.mouse.move(x, y);
        await p.mouse.down();
        await p.mouse.move(x + dx, y + dy, {steps: 5});
        await p.mouse.up();
    };
    const cell = p.locator('th').first(), last = p.locator('th').last();
    const a = await cell.boundingBox(), c = await last.boundingBox();
    await drag(a.x + a.width - 1, a.y + a.height / 2, 20, 0);
    assert.ok(Math.abs((await cell.boundingBox()).width - a.width - 20) < 1);
    assert.ok(Math.abs((await last.boundingBox()).width - c.width) < 1);
    const row = p.locator('td').first();
    const b = await row.boundingBox();
    await drag(b.x + b.width / 2, b.y + b.height - 1, 0, 14);
    assert.ok(Math.abs((await row.boundingBox()).height - b.height - 14) < 1);
    await p.click('#undoBtn');
    assert.ok(Math.abs((await row.boundingBox()).height - b.height) < 1);
    await p.click('#redoBtn');
    const dimensions = () => p.locator('tr, th').evaluateAll(els => els.map(el => [el.offsetWidth, el.offsetHeight]));
    const expected = await dimensions();
    await restore(p);
    assert.deepEqual(await dimensions(), expected);
});

test('編集欄で末尾の列幅と指定した行の高さを数値で変更できる', async t => {
    const p = await open(t,390,{isMobile:true,hasTouch:true});
    await p.tap('#addTableBtn');
    assert.equal(await p.getByLabel('調整する列').count(), 1);
    await p.selectOption('#tableColumn', '1');
    await p.fill('#columnWidth','380');
    await p.press('#columnWidth','Tab');
    assert.ok(Math.abs(await p.locator('th').last().evaluate(e=>e.offsetWidth) - 380) <= 1);
    await p.selectOption('#tableRow', '2');
    await p.fill('#rowHeight','150');
    await p.press('#rowHeight','Tab');
    assert.equal(await p.locator('tr').last().evaluate(e=>e.offsetHeight), 150);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390);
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
    const first=p.locator('.layer-name').filter({hasText:'背景と目的'});
    await first.click();
    assert.ok(await p.isDisabled('#width'));
    assert.equal(await p.locator('.resize-handle').count(),8);
    const next=()=>p.evaluate(()=>sections(model).filter(l=>l.y>selected.y&&sameColumn(selected,l)).sort(byTop)[0].y);
    const before=await next();
    await p.fill('#height',String(+await p.inputValue('#height')+25));
    await p.press('#height','Tab');
    assert.equal(await next(),before+25);
    await p.getByText('1列にする',{exact:true}).click();
    assert.ok(await p.evaluate(()=>sections(model).find(l=>l.heading.includes('背景と目的')).width>model.canvas.width*.9));
    await first.click(); await p.getByText('この下に挿入',{exact:true}).click();
    await p.click('[data-element=acknowledgments]');
    assert.equal(await p.locator('.section-heading').filter({hasText:'謝辞'}).count(),1);
    await p.click('#undoBtn');
    assert.equal(await p.locator('.section-heading').filter({hasText:'謝辞'}).count(),0);
});
test('独立したA0用紙2枚の共通書式、図形、グラフ、相談文、復元',async t=>{
    const p=await open(t);
    await p.click('#newBtn');await p.click('[data-template=report]');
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
    await p.locator('.layer-name').filter({hasText:'背景と目的'}).click();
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
test('詳細な研究報告の題名・所属・ロゴは1枚目だけに配置し、2枚目は上余白の直下から結果を始める',async t=>{
    const p=await open(t);
    await p.click('#newBtn');await p.click('[data-template=report]');
    const banner=p.locator('#posterCanvas :is(.title,.affiliation,.empty-badge)');
    assert.equal(await banner.count(),3);
    await p.click('#sheet2');
    assert.equal(await banner.count(),0);
    assert.equal(await p.locator('.section-heading').first().innerText(),'Ⅴ　結果');
    assert.equal(await p.locator('.section-element').first().evaluate(el=>el.offsetTop),57);
    await restore(p);
    assert.equal(await banner.count(),0);
    assert.deepEqual(await p.evaluate(()=>{
        buildPrintedPages();
        return [...document.querySelectorAll('#printSheets .canvas')].map(page=>
            [page.querySelectorAll('.title,.affiliation').length,parseFloat(page.querySelector('.section-element').style.top)]);
    }),[[2,377],[0,57]]);
});

test('詳細な研究報告の１枚目で項目を挿入し、２枚目の番号も変更、取り消しで復帰',async t=>{
    const p=await open(t);
    await p.click('#newBtn');await p.click('[data-template=report]');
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
    await p.locator('.layer-name').filter({hasText:'背景と目的'}).click();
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
    await p.click('[data-template=report]');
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
        const sample = newPoster('report');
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
    await p.click('[data-template=report]');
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
    await p.click('[data-template=report]');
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
    await p.locator('.layer-name').filter({hasText:'背景と目的'}).click();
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

test('用紙から2枚組の見本を確認してキーボードで選べる', async t => {
    const p = await open(t, 390);
    await p.click('#paperPanel #browseTemplates');
    const report=p.locator('#newDialog [data-template=report]');
    assert.equal(await report.locator('.miniature').count(), 2);
    await report.focus();
    await p.keyboard.press('Enter');
    assert.equal(await p.locator('.section-heading').count(), 4);
    await p.click('#sheet2');
    assert.match(await p.innerText('#posterCanvas'), /Ⅴ　結果/);
    await p.click('#undoBtn');
    assert.equal(await p.locator('.section-heading').first().textContent(), 'Ⅰ　背景と目的');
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
    await p.locator('.layer-name').filter({hasText:'研究方法'}).click();
    const plan = Array(11).fill('日射量と温度を測る').join('\n');
    await p.fill('#sectionContent', plan);
    assert.ok(await p.isHidden('#overflowWarning'));
    await p.locator('.layer-name').filter({hasText:'背景と目的'}).click();
    await p.fill('#sectionContent', Array(6).fill('校庭の気温の差').join('\n'));
    const before = await download(p,'#saveProjectBtn');
    await p.click('#fitContent');
    assert.match(await p.innerText('#notification'), /研究方法.*収まりません/);
    assert.deepEqual(await download(p,'#saveProjectBtn'), before);
    await p.click('#undoBtn');
    assert.equal(await p.locator('.section-content').first().textContent(), '');
    assert.equal(await p.locator('.section-content').nth(3).textContent(), plan);
});

async function resultsSheet(p) {
    await p.click('#browseTemplates');
    await p.click('[data-template=report]');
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
    const initial = growthTable(8,false);
    await p.fill('#tableData', initial);
    const i = initial.indexOf('34');
    await format(p, '#tableData', i, i+2);
    await p.fill('#tableData', growthTable(12,true));
    assert.deepEqual(await p.locator('table span').allTextContents(), ['34']);
    assert.equal(await p.locator('tr').nth(5).locator('td').nth(2).locator('span').count(), 1);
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
    // The last panel in the new two-sheet layout is the acknowledgements.
    assert.equal(fitted[2]-before[2],fitted[0]-before[0]);
    assert.equal(fitted[2]+fitted[3],before[2]+before[3]);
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

test('長い表に合わせると謝辞の末尾が欠ける場合は配置を保つ', async t => {
    const p = await open(t);
    await resultsSheet(p);
    await p.locator('.layer-name').filter({hasText:'謝辞'}).click();
    await p.fill('#sectionContent','調査に協力してくださった\n'.repeat(3)+'皆さまに感謝します。');
    assert.ok(await p.isHidden('#overflowWarning'));
    await p.locator('.layer-name').filter({hasText:'結果'}).click();
    await p.click('#addTableBtn');
    await p.fill('#tableData',growthTable(18,true));
    const before = await p.evaluate(()=>[historyIndex,model.layers]);
    await fitTableButton(p).click();
    assert.match(await p.innerText('#notification'),/謝辞.*本文が収まりません/);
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

test('5種類のデザインは配置と本文を保ち、2枚の用紙・履歴・再読込・SVGに反映される',async t=>{
    const p=await open(t);
    await p.click('#newBtn');await p.click('[data-template=report]');
    await p.click('#layersList .layer-item:has-text("背景") button');
    await p.fill('#sectionContent','先行研究との比較');
    await p.click('[data-view=bulk]');
    assert.equal(await p.locator('#designChoices button').count(),5);
    const data=()=>p.evaluate(()=>sheets().map(p=>p.layers.map(({x,y,width,height,content})=>[x,y,width,height,content])));
    const original=await data(), colors=new Set();
    for (const key of ['classic','ink','ocean','clay','leaf']) {
        await p.click('#designChoices [data-design='+key+']');
        assert.equal(await p.getAttribute('#designChoices [aria-pressed=true]','data-design'),key);
        assert.deepEqual(await data(),original);
        assert.ok(await p.evaluate(k=>sheets().every(s=>s.settings.layout.design===k),key));
        colors.add(await p.locator('.section-heading').first().evaluate(el=>el.style.backgroundColor));
    }
    assert.equal(colors.size,5);
    await p.click('#undoBtn');assert.equal(await p.evaluate(()=>model.settings.layout.design),'clay');
    await p.click('#redoBtn');
    await restore(p);
    assert.deepEqual(await data(),original);
    await p.click('#sheet2');
    assert.ok(await p.locator('.section-element .design-accent').count()>0);
    assert.match(await svg(p),/rgb\(19, 121, 94\)/);
    await p.click('#sheet1');
    await p.click('[data-view=bulk]');
    for (const key of ['ink','ocean']) {
        await p.click('#designChoices [data-design='+key+']');
        const title=await p.locator('.title').boundingBox();
        const line=await p.locator('.title .design-accent').boundingBox();
        assert.ok(Math.abs(line.y+line.height-title.y-title.height)<1);
        assert.ok(Math.abs(line.width-title.width)<1);
    }
});

test('白紙の上端でも回転ハンドルをつかめる',async t=>{
    const p=await open(t,390);
    await p.click('#newBtn');await p.click('#startBlank');
    await p.click('#addShapeBtn');
    await p.fill('#posY','0');
    for(const angle of [0,180,90,270,35]){
        await p.fill('#rotation',String(angle));
        const where=await p.locator('.rotate-handle').evaluate(el=>{
            const r=el.getBoundingClientRect();
            return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===el;
        });
        assert.equal(where,true,String(angle));
    }
});

test('発表前チェックから2枚目の入力ミスを直し、隠した要素を除いて出力できる',async t=>{
    const p=await open(t);
    await p.click('#newBtn');await p.click('[data-template=report]');
    await p.click('#sheet2');await p.click('#addChartBtn');
    await p.fill('#chartData','区分,差\nA,12,-5\nB,17,3');
    await p.click('#sheet1');await p.click('#exportBtn');
    await p.selectOption('#exportFormat','pdf');
    assert.ok(await p.isDisabled('#confirmExport'));
    assert.ok(await p.isDisabled('#printBtn'));
    await p.selectOption('#exportFormat','svg');
    assert.ok(await p.isEnabled('#confirmExport'));
    await p.click('#reviewExport');
    const problem=p.locator('#preflightDialog button').filter({hasText:/2枚目.*誤差/});
    assert.equal(await problem.count(),1);
    await problem.click();
    assert.equal(await p.inputValue('#chartType'),'bar');
    await p.fill('#chartData','区分,差\nA,12,5\nB,17,3');
    await p.click('[data-view=paper]');await p.click('#preflightBtn');
    assert.equal(await problem.count(),0);
    assert.match(await p.innerText('#preflightDialog'),/キャプション/);
    await p.press('#preflightDialog button','Escape');
    await p.click('.layer-item.active .visibility-btn');
    await p.click('#exportBtn');
    await p.selectOption('#exportFormat','pdf');
    assert.ok(await p.isEnabled('#confirmExport'));
    assert.ok(await p.isEnabled('#printBtn'));
});

test('p値の入力途中・範囲外と注記の区分がない場合は、誤った値の出力を防ぐ',async t=>{
    const p=await open(t);
    await p.click('#addChartBtn');
    await p.click('.chart-annotations button');
    await p.click('.significance-options button');
    const note=p.getByLabel('ブラケットの注記');
    for(const text of ['p = ', 'p = 1.2','P < -0.03']){
        await note.fill(text);
        assert.match(await p.innerText('#chartFeedback'),/p値/);
    }
    await note.fill('p < 0.001');
    assert.equal(await p.innerText('#chartFeedback'),'');
    await p.fill('#chartData','組,得点\nA,17\nB,15');
    assert.match(await p.innerText('#chartFeedback'),/区分/);
    await p.click('#exportBtn');
    assert.ok(await p.isDisabled('#confirmExport'));
});

test('項目を矢印キー・数値・ドラッグで移動すると中の図形も動き、位置固定を尊重する',async t=>{
    const p=await open(t);
    const heading=p.locator('#layersList .layer-name').filter({hasText:'先行研究'});
    await heading.click();await p.click('#addShapeBtn');
    const pos=()=>p.evaluate(()=>[model.layers.find(l=>l.heading?.includes('先行研究')).y,model.layers.find(l=>l.type==='shape').y]);
    const [y,sy]=await pos();
    await heading.click();await p.keyboard.press('Shift+ArrowDown');
    assert.deepEqual(await pos(),[y+10,sy+10]);
    await p.fill('#posY',String(y-8));
    assert.deepEqual(await pos(),[y-8,sy-8]);
    const r=await p.locator('.section-heading').filter({hasText:'先行研究'}).boundingBox();
    await p.mouse.move(r.x+10,r.y+r.height/2);
    await p.keyboard.down('Shift');await p.mouse.down();await p.mouse.move(r.x+10,r.y+r.height/2+10);await p.mouse.up();await p.keyboard.up('Shift');
    const [after,child]=await pos();
    assert.ok(after>y && child-after===sy-y);
    await p.click('#undoBtn');
    assert.deepEqual(await pos(),[y-8,sy-8]);
    await p.locator('#layersList .layer-name').filter({hasText:'四角形'}).click();
    await p.getByRole('button',{name:'位置を固定'}).click();
    await heading.click();await p.keyboard.press('ArrowDown');
    assert.deepEqual(await pos(),[y-8,sy-8]);
    assert.match(await p.innerText('#notification'),/固定/);
});

test('カンマ区切りの表を行ごとに調整したあとに図表番号を足しても最終行が出力枠内に残る',async t=>{
    const p=await open(t,375);
    await p.click('#addTableBtn');
    await p.fill('#rowHeight','105');await p.press('#rowHeight','Tab');
    await p.fill('#figureNumber','表1');await p.fill('#caption','測定の集計');
    assert.ok(await p.locator('.table .graphic-body').evaluate(el=>el.scrollHeight<=el.clientHeight+1));
    await restore(p);
    assert.ok(await p.locator('.table .graphic-body').evaluate(el=>el.scrollHeight<=el.clientHeight+1));
});

test('配布用の架空事例を読み込み、全デザインで表・図・本文を項目内に表示する',async t=>{
    const p=await open(t);
    await p.setInputFiles('#projectImport','docs/example.eposter');
    await p.waitForSelector('.chart svg');
    await p.click('#jumpBulk');
    for(const btn of await p.locator('#designChoices button').all()) {
        await btn.click();
        assert.equal(await p.locator('.layer-group[aria-label*="結果"] .layer-children .layer-item').count(),3);
        assert.equal(await p.locator('.chart .error-bar').count(),2);
        assert.deepEqual(await p.evaluate(()=>inspectPoster().issues),[]);
        assert.ok(await p.locator('.title .text-content').isVisible());
    }
});

test('PowerPointとCanva向けの全XMLで記号を保持し、編集用の埋め込みデータにも読み取りエラーがない',async t=>{
    const p=await open(t);
    await p.fill('#projectTitle','A&B <比較>');
    await p.click('#addChartBtn');
    await p.fill('#chartData','条件&日,成果 <点>\nA&B,24\nC<2,21');
    await p.fill('#chartTitle','A & B <比較>');
    await p.fill('#caption','テスト & <実験>');
    await p.fill('#figureNumber','図1');
    const {issues,workbooks,titles}=await p.evaluate(async()=>{
        const issues=[],titles=[];
        let workbooks=0;
        async function validate(folder,zip){
            for(const [path,file] of Object.entries(zip.files)){
                if(path.endsWith('.xlsx')){
                    workbooks++;
                    await validate(folder+'/'+path,await JSZip.loadAsync(await file.async('uint8array')));
                }
                if(!/\.(xml|rels)$/.test(path))continue;
                const text=await file.async('text');
                const doc=new DOMParser().parseFromString(text,'application/xml');
                if(doc.querySelector('parsererror') || /="(NaN|Infinity|undefined)"/.test(text))issues.push(folder+'/'+path);
                if(doc.documentElement.textContent.includes('A & B <比較>'))titles.push(folder);
            }
        }
        for(const format of ['pptx','canva'])await validate(format,await JSZip.loadAsync(await editablePresentation(format)));
        return {issues,workbooks,titles};
    });
    assert.deepEqual(issues,[]);
    assert.equal(workbooks,1);
    assert.ok(titles.includes('pptx') && titles.includes('canva'));
});

test('複製のキー操作が表の個別書式を保ち、複製先の行高や文字だけを変更できる',async t=>{
    const p=await open(t);
    await p.click('#addTableBtn');
    await p.fill('#fontSize','27');
    await p.fill('#rowHeight','102');await p.press('#rowHeight','Tab');
    await p.locator('.layer-item.active .layer-name').click();
    await p.keyboard.press('Control+d');
    assert.equal(await p.locator('.poster-element.table').count(),2);
    assert.equal(await p.inputValue('#fontSize'),'27');
    assert.equal(await p.inputValue('#rowHeight'),'102');
    await p.fill('#rowHeight','164');await p.press('#rowHeight','Tab');
    await p.fill('#tableData','試料,質量\n木片,55\n粘土,33');
    assert.deepEqual(await p.evaluate(()=>model.layers.filter(l=>l.type==='table').map(l=>[l.rowHeights[0],l.tableData.split(',')[0]])),[[102,'項目'],[164,'試料']]);
});

async function openReport(p) {
    await p.click('#newBtn');
    await p.press('[data-template=report]', 'Enter');
}
const pickLayer = (p, text) => p.locator('.layer-name').filter({hasText:text}).first().click();

test('長い題名と複数行の見出しを枠内に収め、部分書式・所属・他の用紙を保って元に戻せる',async t=>{
    const p=await open(t);
    await openReport(p);
    const title='風向と羽根の形状が小型発電機の回転の安定性に及ぼす影響の比較と測定装置の改良';
    await pickLayer(p,'題名');
    await p.fill('#textContent',title);
    const before=await p.evaluate(()=>[model.layers.slice(1),model.peer]);
    assert.ok(await p.isVisible('#fitText'));
    const previous=await p.inputValue('#fontSize');
    await p.click('#fitText');
    assert.ok(await p.isHidden('#overflowWarning'));
    assert.equal(await p.inputValue('#textContent'),title);
    assert.deepEqual(await p.evaluate(()=>[model.layers.slice(1),model.peer]),before);
    await p.click('#undoBtn');
    assert.equal(await p.inputValue('#fontSize'),previous);
    await p.click('#redoBtn');
    await pickLayer(p,'目的');
    await p.fill('#sectionHeading','Ⅱ　仮説\n回転の安定性');
    await p.fill('#headingSize','70');
    await format(p,'#sectionHeading',5,7);
    assert.ok(await p.isVisible('#fitText'));
    await p.click('#fitText');
    await restore(p);
    assert.ok(await p.isHidden('#overflowWarning'));
    assert.equal(await p.textContent('.title .text-content'),title);
    assert.equal(await p.textContent('.section-heading span'),'回転');
});

test('題名を収めてから余白を広げても末尾が折り返して所属に重ならない',async t=>{
    const p=await open(t);
    await openReport(p);
    await pickLayer(p,'題名');
    const title='紙製の風車の羽根の枚数と角度が弱い風での回転の安定性に及ぼす影響の比較';
    await p.fill('#textContent',title);
    await p.click('#fitText');
    await p.click('[data-view=bulk]');
    await p.fill('#paperMargin','26');
    await p.press('#paperMargin','Tab');
    assert.ok(await p.isHidden('#overflowWarning'));
    await p.click('#sheet2');
    await restore(p);
    await p.click('#exportBtn');
    assert.equal(await p.locator('#exportIssues button').count(),0);
    await p.click('#cancelExport');
    await p.click('#sheet1');
    assert.equal(await p.textContent('.title .text-content'),title);
});

test('段をまたぐ1列への変更で最下段の本文を保ち、全幅の挿入と削除で空白を残さない',async t=>{
    const p=await open(t);
    await openReport(p);
    await pickLayer(p,'分析方法');
    await p.fill('#sectionContent','日ごとの測定値と平均を比較する。\n記録は表1に示す。');
    await pickLayer(p,'目的');
    await p.fill('#sectionHeading','Ⅱ　目的と仮説\n比較条件');
    const layout=()=>p.evaluate(()=>sections(model).map(l=>[l.y,l.height,l.width,l.heading]));
    await p.getByText('1列にする',{exact:true}).click();
    const full=await layout();
    assert.ok(full[1][2]>2200);
    assert.ok(await p.isHidden('#overflowWarning'));
    await p.getByText('この下に挿入',{exact:true}).click();
    await p.click('[data-element=custom]');
    await p.fill('#sectionContent','条件を交互に入れ替えて測定した。');
    assert.ok(await p.isHidden('#overflowWarning'));
    assert.equal(await p.evaluate(()=>sections(model.peer)[0].heading),'Ⅵ　結果');
    const inserted=await layout();
    await p.press('#sectionContent','Escape');
    await pickLayer(p,'見出し');
    p.once('dialog',d=>d.accept());
    await p.keyboard.press('Delete');
    assert.deepEqual(await layout(),full);
    await p.keyboard.press('Control+z');
    assert.deepEqual(await layout(),inserted);
    await p.keyboard.press('Control+Shift+z');
    assert.deepEqual(await layout(),full);
    assert.equal(await p.evaluate(()=>sections(model.peer)[0].heading),'Ⅴ　結果');
});

test('出力と発表前チェックの両方から別の用紙の重なりを特定し、本文の下へ表とグラフをまとめて戻せる',async t=>{
    const p=await open(t);
    await openReport(p);
    await p.click('#sheet2');
    await pickLayer(p,'結果');
    await p.fill('#sectionContent','速度の変化を示す。');
    await p.click('#addTableBtn');
    await p.fill('#tableData','区,変化\nA,12\nB,15');
    await p.fill('#figureNumber','表1');
    await p.fill('#caption','変化量');
    await p.click('#addChartBtn');
    await p.fill('#chartData','区,変化\nA,12\nB,15');
    await p.fill('#figureNumber','図1');
    await p.fill('#caption','平均');
    await pickLayer(p,'結果');
    await p.fill('#sectionContent','速度を測定した。\n表1に変化を示す。\n3回の平均を比較した。');
    const positions=()=>p.evaluate(()=>model.layers.filter(l=>l.number).map(l=>l.y));
    const before=await positions();
    await p.click('#sheet1');
    await p.click('#exportBtn');
    assert.match(await p.innerText('#exportIssues'),/2枚目.*表1.*本文.*重な/);
    await p.click('#reviewExport');
    const issue=p.locator('#reviewIssues button').filter({hasText:/2枚目.*表1.*本文.*重な/});
    assert.equal(await issue.count(),1);
    await issue.click();
    assert.ok(await p.isVisible('#fitMedia'));
    await p.click('#fitMedia');
    const after=await positions();
    assert.ok(after[0]>before[0]);
    assert.equal(after[1]-before[1],after[0]-before[0]);
    assert.ok(await p.isHidden('#overflowWarning'));
    await p.click('#undoBtn');
    assert.deepEqual(await positions(),before);
    await p.click('#redoBtn');
    await restore(p);
    assert.deepEqual(await positions(),after);
    await p.click('#exportBtn');
    assert.equal(await p.locator('#exportIssues button').count(),0);
});

test('追記でグラフに重なる場合に固定を尊重し、表示しない図は検査と移動から外す',async t=>{
    const p=await open(t);
    await openReport(p);
    await p.click('#sheet2');
    await p.click('#addChartBtn');
    await p.fill('#figureNumber','図2');
    await p.getByText('位置を固定',{exact:true}).click();
    await pickLayer(p,'結果');
    await p.fill('#sectionContent','追加した測定値\n'.repeat(4));
    assert.match(await p.innerText('#overflowWarning'),/本文.*重な/);
    const before=await p.evaluate(()=>[historyIndex,model.layers]);
    await p.click('#fitMedia');
    assert.match(await p.innerText('#notification'),/固定/);
    assert.deepEqual(await p.evaluate(()=>[historyIndex,model.layers]),before);
    await p.locator('.layer-item').filter({has:p.locator('.layer-name:text("図2")')}).locator('.visibility-btn').last().click();
    assert.ok(await p.isHidden('#overflowWarning'));
});

test('狭い出力画面で再編集の案内を重複させず、印刷と画像PDFの違いを示す',async t=>{
    const p=await open(t,390);
    await openReport(p);
    await p.click('#exportBtn');
    await p.selectOption('#exportFormat','pdf');
    const text=await p.innerText('#exportModal');
    assert.equal(text.match(/\.eposter/g)?.length,1);
    assert.match(text,/文字.*(選択|検索)/);
    assert.ok(await p.locator('#exportModal').evaluate(el=>el.scrollWidth<=el.clientWidth && el.scrollHeight<=el.clientHeight+1));
});

test('図の追加後に縦長から横長に差し替え、2枚目からPDFを作っても図とキャプションの寸法を保つ', async t=>{
    const p=await open(t);
    await openReport(p);
    await pickLayer(p,'研究方法');
    const upload=async (trigger,w,h)=>{
        const data=await p.evaluate(([w,h])=>{
            const c=document.createElement('canvas');
            c.width=w;c.height=h;
            c.getContext('2d').fillRect(0,0,w,h);
            return c.toDataURL();
        },[w,h]);
        const [chooser]=await Promise.all([p.waitForEvent('filechooser'),trigger.click()]);
        await chooser.setFiles({name:'diagram.png',mimeType:'image/png',buffer:Buffer.from(data.split(',')[1],'base64')});
        await p.waitForFunction(src=>selected?.src===src,data);
    };
    await upload(p.locator('#addImageBtn'),160,360);
    await p.fill('#figureNumber','図1');
    await p.fill('#caption','装置の比較');
    await upload(p.getByText('画像を差し替える',{exact:true}),640,240);
    await p.click('#sheet2');
    await restore(p);
    const result=await p.evaluate(async()=>{
        // Decoding may complete before the print clone receives its load event.
        Object.defineProperty(HTMLImageElement.prototype,'onload',{set(){}});
        let measured;
        window.html2canvas=async canvas=>{
            const img=canvas.querySelector('img');
            if(img){
                const rect=img.getBoundingClientRect();
                measured=[rect.width/rect.height,rect.bottom<=canvas.querySelector('.graphic-caption').getBoundingClientRect().top+1];
            }
            const out=document.createElement('canvas');out.width=out.height=2;return out;
        };
        await saveTwoPagePDF(1);
        return measured;
    });
    assert.ok(Math.abs(result[0]-640/240)<.002 && result[1],JSON.stringify(result));
});

test('紙面の拡大で現在地を保ち、プレビューから選択と倍率を復帰する',async t=>{
    const p=await open(t);
    await p.click('#zoomInBtn');
    await p.click('#zoomInBtn');
    await p.locator('.canvas-wrapper').evaluate(el=>el.scrollTop=0);
    await p.click('#zoomInBtn');
    assert.equal(await p.locator('.canvas-wrapper').evaluate(el=>el.scrollTop),0);
    await pickLayer(p,'背景と目的');
    const state=()=>p.evaluate(()=>[selected?.id,zoom,viewport.scrollTop,viewport.scrollLeft,historyIndex]);
    const before=await state();
    await p.click('#previewBtn');
    assert.equal(await p.locator('.edit-handle').count(),0);
    await p.keyboard.press('Escape');
    assert.deepEqual(await state(),before);
    assert.ok(await p.isVisible('#sectionContent'));
});

test('別紙のグラフ入力エラーを用紙切替後も示し、修正で消す',async t=>{
    const p=await open(t);
    await openReport(p);
    await p.click('#sheet2');await p.click('#addChartBtn');
    await p.fill('#chartData','長さ,重さ\n短,未測定\n長,16');
    await p.click('#sheet1');
    assert.match(await p.innerText('#overflowWarning'),/2枚目/);
    await p.click('#exportBtn');
    await p.selectOption('#exportFormat','png');
    assert.match(await p.innerText('#exportWarning'),/2枚目.*1枚目はダウンロードできます/);
    assert.ok(await p.isEnabled('#confirmExport'));
    assert.ok(await p.isDisabled('#printBtn'));
    await p.selectOption('#exportFormat','pdf');
    assert.match(await p.innerText('#confirmExport'),/2枚とも/);
    assert.match(await p.innerText('#exportWarning'),/2枚目.*修正/);
    assert.doesNotMatch(await p.innerText('#exportWarning'),/ダウンロードできます/);
    assert.ok(await p.isDisabled('#confirmExport'));
    await p.click('#cancelExport');
    await p.click('#overflowWarning');
    assert.ok(await p.isVisible('#chartData'));
    await p.fill('#chartData','長さ,重さ\n短,12\n長,16');
    await p.keyboard.press('Alt+PageUp');
    assert.equal(await p.getAttribute('#sheet1','aria-pressed'),'true');
    assert.ok(await p.isHidden('#overflowWarning'));
    await p.keyboard.press('Alt+PageDown');
    assert.equal(await p.getAttribute('#sheet2','aria-pressed'),'true');
});

test('作例の図と表を選べて、保存と復元で2枚の数値を保ち作例に切り替える前にも戻れる',async t=>{
    const p=await open(t);
    await p.click('#sampleBtn');
    assert.equal(await p.locator('#pageNav button').count(),2);
    assert.deepEqual(await p.evaluate(()=>inspectPoster().issues),[]);
    const data=()=>p.evaluate(()=>sheets().map(page=>page.layers.map(l=>[l.x,l.y,l.width,l.height,l.tableData,l.chartData,l.heading])));
    const before=await data();
    await p.click('#undoBtn');assert.ok(await p.isHidden('#pageNav'));
    await p.click('#redoBtn');await restore(p);
    assert.deepEqual(await data(),before);
    assert.deepEqual(await p.evaluate(()=>inspectPoster().issues),[]);
    await pickLayer(p,'表1');
    assert.match(await p.inputValue('#tableData'),/翼幅/);
    await pickLayer(p,'図2');
    assert.ok(await p.isVisible('#chartData'));
});

test('欄内で図を左右と中央にそろえ、取り消しと位置固定を守る',async t=>{
    const p=await open(t);
    await p.click('#addShapeBtn');
    await p.fill('#width','220');
    const edge=()=>p.evaluate(()=>{
        const box=sectionBody(sections(model).find(l=>contains(sectionBody(l),layerBounds(selected))));
        return [selected.x,box.x,box.width,historyIndex];
    });
    const before=await edge();
    await p.click('[data-align=center]');
    const [x,left,w]=await edge();
    assert.ok(Math.abs(x-left-(w-220)/2)<=.5);
    await p.click('#undoBtn');
    assert.deepEqual(await edge(),before);
    await p.click('[data-align=right]');
    assert.equal((await edge())[0],left+w-220);
    await p.getByText('位置を固定',{exact:true}).click();
    assert.ok(await p.isDisabled('[data-align=left]'));
});

for(const width of [1280,390,320]) test('作業台の紙面幅と操作欄を保ち、表示切替で印刷に混ぜない '+width,async t=>{
    const p=await open(t,width,{hasTouch:width<821});
    const bounds=async()=>p.evaluate(()=>[paper.getBoundingClientRect().width,viewport.clientWidth,
        ...[document.documentElement,document.querySelector('.inspector'),document.querySelector('.library')]
            .map(el=>el.scrollWidth-el.clientWidth)]);
    const [printed,space,...excess]=await bounds();
    assert.ok(printed>space*.89 && printed<=space && Math.max(...excess)<2);
    await p.click('#sampleBtn');
    await p.click('#fitToScreenBtn');
    assert.ok(await p.evaluate(()=>viewport.scrollHeight<=viewport.clientHeight+1));
    await p.click('#fitWidthBtn');
    await p.click('#sheet2');
    assert.ok(Math.max(...(await bounds()).slice(2))<2);
    assert.ok(await p.evaluate(()=>{
        buildPrintedPages();
        const host=document.querySelector('#printSheets');
        return host.querySelectorAll('.canvas').length===2 && !host.querySelector('.ui-icon, .edit-handle, button');
    }));
});

test('部分書式の表示が選択した見出しの混在・解除に追従し、整列は移動先の項目を基準にする',async t=>{
    const p=await open(t);
    await pickLayer(p,'背景と目的');
    await p.fill('#sectionHeading','Ⅰ　背景と目的');
    const range=async end=>{
        await p.focus('#sectionHeading');
        await p.locator('#sectionHeading').evaluate((el,e)=>el.setSelectionRange(2,e),end);
        await p.waitForSelector('#selectionTools');
    };
    await range(4);
    await p.click('#rangeBold');
    assert.equal(await p.getAttribute('#rangeBold','aria-pressed'),'true');
    await range(7);
    await p.waitForSelector('#rangeBold[aria-pressed=mixed]');
    assert.match(await p.innerText('#selectionKind'),/見出し/);
    await p.click('#rangeClear');
    assert.equal(await p.getAttribute('#rangeBold','aria-pressed'),'false');
    await p.click('#addShapeBtn');
    await p.fill('#width','180');
    await p.fill('#posX','1400');
    await p.click('[data-align=left]');
    assert.equal(await p.inputValue('#posX'),String(await p.evaluate(()=>sections(model).find(l=>l.heading.includes('結果')).x)));
});

test('紙面の表示位置は別々に保ち、クリックで選んだタイトルに入力し、元に戻せる',async t=>{
    const p=await open(t);
    await p.click('#startTitle');
    await p.keyboard.insertText('養液の濃度と葉の色');
    assert.equal(await p.textContent('.title .text-content'),'養液の濃度と葉の色');
    assert.equal(await p.locator('.entry-guides').count(),0);
    p.once('dialog',d=>d.accept());
    await openReport(p);
    await p.click('#zoomInBtn');
    await p.locator('.canvas-wrapper').evaluate(v=>v.scrollTop=200);
    const view=()=>p.evaluate(()=>[zoom,viewport.scrollTop,historyIndex]);
    const first=await view();
    await p.click('#sheet2');
    await p.click('#fitToScreenBtn');
    const second=await view();
    assert.notEqual(first[0],second[0]);
    await p.click('#sheet1');
    assert.deepEqual(await view(),first);
    await p.click('#previewBtn');
    await p.click('#sheet2');
    await p.keyboard.press('Escape');
    assert.deepEqual(await view(),second);
    await p.click('#sheet1');
    assert.deepEqual(await view(),first);
    await p.click('#undoBtn');
    assert.equal(await p.textContent('.title .text-content'),'養液の濃度と葉の色');
});

test('発表前チェックで表と別紙の図の値を比べ、選んだ区分だけ反映して元に戻せる',async t=>{
    const p=await open(t);
    await p.click('#sampleBtn');
    await pickLayer(p,'表1');
    await p.fill('#tableData',(await p.inputValue('#tableData')).replace('5.4,5.1,5.7,5.4','7.8,7.5,7.2,7.5'));
    await restore(p);
    await p.click('#exportBtn');
    await p.selectOption('#exportFormat','pdf');
    assert.ok(await p.isEnabled('#confirmExport'));
    assert.ok(await p.isEnabled('#printBtn'));
    assert.match(await p.innerText('#exportIssues'),/図2.*20 cm.*表1.*7\.5.*5\.4/);
    await p.click('#reviewExport');
    const issue=p.locator('#reviewIssues button').filter({hasText:/2枚目.*図3.*20 cm/});
    assert.equal(await issue.count(),1);
    await issue.press('Enter');
    assert.equal(await p.getAttribute('#sheet2','aria-pressed'),'true');
    const old=await p.inputValue('#chartData');
    assert.match(old,/20,5\.4,5\.1,5\.7/);
    await p.click('#useTableRow');
    assert.equal(await p.inputValue('#chartData'),old.replace('20,5.4,5.1,5.7','20,7.8,7.5,7.2'));
    await p.click('#sheet1');await p.click('#undoBtn');
    assert.equal(await p.evaluate(()=>model.layers.find(l=>l.type==='chart').chartData),old);
    await p.click('#redoBtn');
    await p.click('#exportBtn');
    assert.equal(await p.locator('#exportIssues button').count(),1);
    await p.click('#exportIssues button');await p.click('#useTableRow');
    assert.match(await p.inputValue('#chartData'),/20,7\.5/);
    await restore(p);
    assert.deepEqual(await p.evaluate(()=>inspectPoster().issues),[]);
});

test('参照した図の誤削除と非表示を両面で確認し、全角の参照に戻って直せる',async t=>{
    const p=await open(t,390,{hasTouch:true});
    await p.tap('#sampleBtn');
    await p.tap('[data-view=layers]');await pickLayer(p,'結果の読み取り');
    await p.fill('#sectionContent','表 １と図2を比較した。ばらつきは図３を参照。');
    await p.tap('#sheet2');await p.tap('[data-view=layers]');await pickLayer(p,'図3');
    await p.keyboard.press('Delete');await p.tap('#sheet1');await p.tap('#exportBtn');
    assert.match(await p.innerText('#exportIssues'),/1枚目.*図３/);
    await p.tap('#exportIssues button');
    assert.equal(await p.locator('#sectionContent').evaluate(e=>e.value.slice(e.selectionStart,e.selectionEnd)),'図３');
    await p.tap('#undoBtn');
    assert.equal(await p.locator('.chart circle').count(),9);
    assert.deepEqual(await p.evaluate(()=>inspectPoster().issues),[]);
    await p.tap('[data-view=layers]');await p.locator('.layer-item').filter({hasText:'図3'}).locator('.visibility-btn').tap();
    await p.tap('#exportBtn');await p.tap('#reviewExport');
    assert.match(await p.innerText('#reviewIssues'),/図３/);
    await p.tap('#reviewIssues button');
    await p.fill('#sectionContent','表１と図２を確認。発表1回目。');
    assert.deepEqual(await p.evaluate(()=>inspectPoster().issues),[]);
    assert.equal(await p.evaluate(()=>inspectPoster().printIssues.length),0);
});

test('スマホで選択したグラフを拡大し、表示だけを元に戻せる', async t => {
    const p=await open(t,390,{hasTouch:true});
    await p.tap('#addChartBtn');
    const chart=p.locator('.poster-element.selected');
    const initial=await chart.boundingBox();
    const oldScale=await p.textContent('#zoomValue');
    await p.getByRole('button',{name:'選択を拡大'}).tap();
    const enlarged=await chart.boundingBox(), view=await p.locator('.canvas-wrapper').boundingBox();
    assert.ok(enlarged.width>initial.width*1.7);
    assert.ok(enlarged.x>=view.x && enlarged.x+enlarged.width<=view.x+view.width);
    assert.ok(enlarged.y>=view.y && enlarged.y+enlarged.height<=view.y+view.height);
    await p.tap('#previewBtn');
    assert.ok(await p.getByRole('button',{name:'表示を戻す'}).isHidden());
    await p.tap('#previewBtn');
    await p.getByRole('button',{name:'表示を戻す'}).tap();
    assert.equal(await p.textContent('#zoomValue'),oldScale);
    const back=await chart.boundingBox();
    assert.ok(Math.abs(back.y-initial.y)<2 && Math.abs(back.x-initial.x)<2);
    await p.tap('#undoBtn');
    assert.equal(await p.locator('#posterCanvas .poster-element.chart').count(),0);
    assert.ok(await p.isDisabled('#undoBtn'));
});

test('配置した要素を本文と図番号から両方の用紙で検索し、該当箇所へ移動できる',async t=>{
    const p=await open(t);
    await p.click('#sampleBtn');
    const find=p.getByRole('searchbox',{name:'要素を検索'});
    await find.fill('発射台');
    const result=p.getByRole('button',{name:/2枚目.*発射台/});
    assert.ok(await result.isVisible());
    await result.click();
    assert.equal(await p.getAttribute('#sheet2','aria-pressed'),'true');
    assert.match(await p.inputValue('#sectionContent'),/発射台/);
    assert.equal(await find.inputValue(),'');
    await find.fill('図２');
    await find.press('Enter');
    assert.equal(await p.getAttribute('#sheet1','aria-pressed'),'true');
    assert.ok(await p.locator('.poster-element.chart.selected').isVisible());
    assert.ok(await p.isVisible('#chartData'));
    await find.fill('見つからない語');
    assert.ok(await p.getByText('一致する要素がありません').isVisible());
    await p.getByRole('button',{name:'検索をクリア'}).click();
    assert.ok(await p.locator('#layersList .active').isVisible());
    await p.click('#undoBtn');
    assert.ok(await p.isHidden('#sheet2'));
});

test('広く入力でグラフの描画を確認してから反映し、表のカンマ区切りを守る',async t=>{
    const p=await open(t,375,{hasTouch:true});
    await p.tap('#addChartBtn');
    const original=await p.inputValue('#chartData');
    const popup=p.getByRole('dialog');
    const openWide=()=>p.getByRole('button',{name:'広く入力'}).tap();
    const change=value=>popup.getByRole('textbox').fill(value);
    const apply=popup.getByRole('button',{name:'反映する'});
    await openWide();
    await change('地点,照度\n教室,未測定');
    assert.ok(await apply.isDisabled());
    assert.match(await popup.textContent(),/数値/);
    const data='地点,照度\n教室,450\n廊下,315';
    await change(data);
    assert.match(await popup.locator('svg').last().textContent(),/廊下/);
    assert.equal(await p.inputValue('#chartData'),original);
    await popup.getByRole('button',{name:'キャンセル'}).tap();
    assert.equal(await p.inputValue('#chartData'),original);
    await openWide();
    await change(data);
    await apply.tap();
    assert.equal(await p.inputValue('#chartData'),data);
    await p.tap('#undoBtn');
    assert.equal(await p.inputValue('#chartData'),original);
    await p.tap('#addTableBtn');
    await openWide();
    await change('地点\t照度\n教室\t450');
    assert.ok(await apply.isDisabled());
    assert.match(await popup.textContent(),/半角カンマ/);
    await change(data);
    assert.equal(await popup.locator('tr').count(),3);
    await apply.tap();
    assert.equal(await p.inputValue('#tableData'),data);
});

test('スマホで隠した図表を検索し、内容を確認してから再表示する',async t=>{
    const p=await open(t,360,{hasTouch:true});
    await p.tap('#addTableBtn');
    await p.fill('#tableData','分類,件数\n通学路,16\n防災,12');
    await p.tap('[data-view=layers]');
    await p.tap('#layersList .active .visibility-btn');
    const find=p.getByRole('searchbox',{name:'要素を検索'});
    await find.fill('通学路');
    await p.getByRole('button',{name:/非表示.*通学路/}).tap();
    assert.ok(await p.locator('#posterCanvas .table').isHidden());
    await p.getByRole('button',{name:'紙面に再表示'}).tap();
    assert.ok(await p.locator('#posterCanvas .table').isVisible());
    assert.ok(await p.getByRole('button',{name:'紙面に再表示'}).isHidden());
    await p.tap('#undoBtn');
    assert.ok(await p.locator('#posterCanvas .table').isHidden());
});

test('学校へ持ち出すPDFと編集用の2形式を出力画面から選べ、出力範囲と確認内容が連動する',async t=>{
    const p=await open(t,390,{hasTouch:true});
    await p.tap('#sampleBtn');
    await p.tap('#sheet2');
    await p.tap('#exportBtn');
    const choices=p.getByRole('group',{name:'印刷・編集の目的で選ぶ'});
    for (const [name,value] of [['印刷用PDF','pdf'],['PowerPoint','pptx'],['Canva','canva']]) {
        const button=choices.getByRole('button',{name});
        await button.tap();
        assert.equal(await button.getAttribute('aria-pressed'),'true');
        assert.equal(await p.inputValue('#exportFormat'),value);
        assert.match(await p.innerText('#confirmExport'),/2枚とも/);
        assert.equal(await p.isVisible('#qualityLabel'),value==='pdf');
        if(value==='pdf') assert.match(await p.innerText('#exportSize'),/100%/);
    }
    await p.selectOption('#exportFormat','png');
    assert.equal(await choices.locator('[aria-pressed=true]').count(),0);
    assert.match(await p.innerText('#confirmExport'),/2枚目/);
});

test('小型スマホで保存形式を切り替えてもダウンロードボタンが画面に残る',async t=>{
    const p=await open(t,320,{hasTouch:true,viewport:{width:320,height:640}});
    await p.tap('#sampleBtn');
    await p.tap('#exportBtn');
    for (const format of ['canva','pdf','pptx']) {
        await p.tap('[data-export='+format+']');
        const btn=await p.locator('#confirmExport').boundingBox();
        const dialog=await p.locator('#exportModal').boundingBox();
        assert.ok(btn.y+btn.height<=Math.min(640,dialog.y+dialog.height)+1);
        assert.equal(await p.locator('#exportModal').evaluate(el=>el.scrollWidth-el.clientWidth),0);
    }
});
