const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const timeoutMs = Number(process.env.TEST_TIMEOUT_MS) || 4000;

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
    page.setDefaultTimeout(timeoutMs);
    await page.goto(process.env.TEST_URL || 'http://127.0.0.1:19032/');
    return page;
}

const fs = require('node:fs/promises');
const size = p => p.locator('#posterCanvas').evaluate(el => [el.offsetWidth, el.offsetHeight]);
async function download(p, selector, timeout = 4000) {
    const [file] = await Promise.all([p.waitForEvent('download', { timeout: Math.max(timeout, timeoutMs) }), p.click(selector)]);
    return fs.readFile(await file.path());
}

test('単体版の共同編集案内は、Studioへ送信せず2枚の作品をファイルで受け渡す',async t=>{
    const p=await open(t);
    const calls=[];
    p.on('request',req=>{ if(req.method()==='POST')calls.push(req.url()); });
    await p.click('#newBtn');
    await p.click('[data-template=report]');
    await p.click('#studioGuideBtn');
    const data=JSON.parse(await download(p,'#downloadForStudio'));
    assert.equal(data.settings.template,'report');
    assert.equal(data.peer.layers[0].heading,'Ⅴ　結果');
    assert.deepEqual(calls,[]);
});

test('追加直後から文字を編集でき、Delete は入力中の文字だけを消す', async t => {
    const p = await open(t);
    await p.click('#addTextBtn');
    await p.fill('#textContent', '文字列「山」');
    await p.press('#textContent', 'Home');
    await p.press('#textContent', 'Delete');
    assert.equal(await p.locator('.poster-element.text').textContent(), '字列「山」');
});

test('横向きA3と段数・非表示・背景・文字列を保存し、再読込後に復元', async t => {
    const p = await open(t);
    await p.click('label[for=orientationLandscape]');
    await p.selectOption('#posterSize', 'a3');
    assert.deepEqual(await size(p), [1191, 842]);
    await p.click('summary');
    await p.click('label[for=columns1]');
    await p.click('label[for=columns2]');
    await p.fill('#bgColor', '#dbe4ef');
    await p.click('#addTextBtn');
    await p.fill('#textContent', '調査 "A" <水質>');
    await p.locator('.layer-item').filter({hasText:'調査 "A" <水質>'}).locator('.visibility-btn').click();
    const buffer = await download(p, '#saveProjectBtn');
    const fresh = await open(t);
    await fresh.setInputFiles('#projectImport', { name: 'test.eposter', mimeType: 'application/json', buffer });
    await fresh.waitForSelector('.layer-item');
    assert.equal(await fresh.isChecked('#columns2'), true);
    assert.equal(await fresh.isChecked('#orientationLandscape'), true);
    assert.equal(await fresh.inputValue('#posterSize'), 'a3');
    assert.equal(await fresh.inputValue('#bgColor'), '#dbe4ef');
    assert.equal(await fresh.isVisible('.poster-element.text'), false);
    const row = fresh.locator('.layer-item').filter({hasText:'調査 "A" <水質>'});
    await row.locator('.visibility-btn').click();
    await row.locator('.layer-name').click();
    assert.equal(await fresh.inputValue('#textContent'), '調査 "A" <水質>');
});

test('不正ファイルを読み込んでも編集内容は残る', async t => {
    const p = await open(t);
    await p.click('#addTextBtn');
    await p.setInputFiles('#projectImport', {
        name: 'broken.eposter', mimeType: 'application/json',
        buffer: Buffer.from('{"version":"1.0.0","layers":{}}')
    });
    await p.getByText(/読み込みに失敗/).waitFor();
    assert.equal(await p.locator('.poster-element.text').count(), 1);
});

test('用紙変更の取り消し・やり直しとカスタム範囲外の拒否', async t => {
    const p = await open(t, 390);
    await p.click('#newBlank');
    await p.selectOption('#posterSize', 'square');
    await p.click('#undoBtn');
    assert.deepEqual(await size(p), [2384, 3370]);
    await p.click('#redoBtn');
    assert.equal(await p.inputValue('#posterSize'), 'square');
    await p.selectOption('#posterSize', 'custom');
    await p.fill('#customWidth', '9999');
    assert.deepEqual(await size(p), [400, 400]);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390);
});

test('ズームに依存しない実寸のPNGとJPEGを保存', async t => {
    const p = await open(t);
    await p.click('#newBlank');
    await p.selectOption('#posterSize', 'square');
    await p.click('#zoomOutBtn');
    for (const format of ['jpg', 'png']) {
        await p.click('#exportBtn');
        await p.selectOption('#exportFormat', format);
        await p.selectOption('#exportQuality', 'low');
        const data = await download(p, '#confirmExport');
        if (format === 'jpg') assert.equal(data.readUInt16BE(), 0xffd8);
        else {
            assert.equal(data.readUInt32BE(16), 400);
            assert.equal(data.readUInt32BE(20), 400);
            const pixel = await p.evaluate(async base64 => {
                const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + base64)).blob());
                const ctx = document.createElement('canvas').getContext('2d');
                ctx.drawImage(bitmap, 0, 0);
                return [...ctx.getImageData(20, 20, 1, 1).data];
            }, data.toString('base64'));
            assert.deepEqual(pixel, [255, 255, 255, 255]);
        }
    }
});

test('学術ポスターを横向きで3段から1段に戻しても項目が重ならない', async t => {
    const p = await open(t);
    await p.click('#browseTemplates');
    await p.click('#newChoices [data-template=development]');
    await p.click('label[for=orientationLandscape]');
    await p.click('summary');
    await p.click('label[for=columns3]');
    await p.click('label[for=columns1]');
    const rows = await p.locator('.section-element').evaluateAll(nodes =>
        nodes.map(el => [el.offsetTop, el.offsetTop + el.offsetHeight]));
    assert.equal(rows.length, 6);
    assert.ok(rows.every(([top, bottom], i) => top >= (rows[i-1]?.[1] || 0) && bottom <= 2384));
});

test('空白での出力を案内し、選択枠・グリッドを除いたプレビューから編集に戻れる', async t => {
    const p = await open(t, 390);
    await p.click('#newBlank');
    await p.click('#exportBtn');
    assert.match(await p.innerText('#exportModal'), /空白/);
    await p.click('#cancelExport');
    await p.click('#addTextBtn');
    await p.fill('#textContent', '見出しテスト');
    await p.click('[data-view=paper]');
    await p.click('label[for=orientationLandscape]');
    await p.click('#previewBtn');
    assert.equal(await p.isVisible('.grid-guide'), false);
    assert.equal(await p.locator('.selected').count(), 0);
    assert.equal(await p.innerText('.text'), '見出しテスト');
    await p.keyboard.press('Escape');
    assert.equal(await p.isVisible('#addTextBtn'), true);
});

test('画像追加とPDF出力、入力ラベル', async t => {
    const p = await open(t);
    await p.setInputFiles('#imageUpload', 'dit-lab.png');
    await p.waitForSelector('.poster-element.image img');
    const unnamed = await p.evaluate(() => [...document.querySelectorAll('input,select,textarea')]
        .filter(el => !el.labels.length && !el.getAttribute('aria-label')).map(el => el.id));
    assert.deepEqual(unnamed, []);
    await p.click('#exportBtn');
    await p.selectOption('#exportFormat', 'pdf');
    const data = await download(p, '#confirmExport',20000);
    assert.equal(data.subarray(0, 5).toString(), '%PDF-');
});

test('表への貼り付けとプレビュー、作品の復旧と再編集', async t => {
    const p = await open(t);
    await p.click('#newBlank');
    await p.click('#addTableBtn');
    await p.fill('#tableData', '調査地点,水温（℃）\n上流,18\n下流,21');
    assert.equal(await p.locator('.poster-element table tr').count(), 3);
    await p.waitForSelector('#saveStatus:text("このタブに一時保存")');
    await p.reload();
    await p.click('#restoreDraft');
    await p.click('.layer-name');
    await p.fill('#tableData', '書名,件数\n記録,5');
    assert.equal(await p.locator('.poster-element td').last().innerText(), '5');
});

test('画面倍率を変えて画像を移動・リサイズし、取り消し・やり直し・削除・復元', async t => {
    const p = await open(t);
    await p.click('#newBlank');
    await p.click('#zoomOutBtn');
    await p.setInputFiles('#imageUpload', 'dit-lab.png');
    const image = p.locator('.poster-element.image');
    const before = await image.boundingBox();
    const drag = async (from, dx, dy) => {
        await p.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
        await p.keyboard.down('Shift');
        await p.mouse.down();
        await p.mouse.move(from.x + from.width / 2 + dx, from.y + from.height / 2 + dy, { steps: 4 });
        await p.mouse.up();
        await p.keyboard.up('Shift');
    };
    await drag(before, 32, 44);
    const moved = await image.boundingBox();
    assert.ok(Math.abs(moved.x - before.x - 32) < 2);
    assert.ok(Math.abs(moved.y - before.y - 44) < 2);
    await drag(await p.locator('.resize-handle.se').boundingBox(), 22, 22);
    assert.ok((await image.boundingBox()).width > moved.width + 10);
    await p.click('#undoBtn');
    assert.equal((await image.boundingBox()).width, moved.width);
    await p.click('#redoBtn');
    assert.ok((await image.boundingBox()).width > moved.width + 10);
    await p.click('.layer-name');
    await p.keyboard.press('Escape');
    assert.equal(await p.locator('.selected').count(), 0);
    await p.click('.delete-btn');
    assert.equal(await image.count(), 0);
    await p.click('#undoBtn');
    assert.equal(await image.count(), 1);
});

test('研究用の雛形から本文を直接編集し、用紙に収まった図表付きの作品を保存', async t => {
    const p = await open(t);
    await p.click('#browseTemplates');
    await p.click('#newChoices [data-template=survey]');
    for (const name of ['Ⅰ　調査の問い', 'Ⅱ　対象と期間', 'Ⅲ　調査方法', 'Ⅳ　調査結果', 'Ⅴ　考察', 'Ⅵ　結論と課題', '引用参考文献']) {
        assert.ok((await p.locator('.section-heading').allTextContents()).includes(name));
    }
    const body = p.locator('.section-content').first();
    await body.dblclick();
    await body.fill('校庭と図書室の温度を比べる。');
    await p.click('#addTableBtn');
    await p.fill('#tableData','場所,気温（℃）\n校庭,32\n図書室,25');
    await p.click('#previewBtn');
    assert.equal(await body.innerText(), '校庭と図書室の温度を比べる。');
    const project = JSON.parse(await download(p, '#saveProjectBtn'));
    assert.ok(project.layers.every(el => el.x >= 0 && el.y >= 0 && el.x + el.width <= 2384 && el.y + el.height <= 3370));
    assert.ok(project.layers.some(el => el.type === 'table'));
});

test('旧版の保存ファイルの寸法・非表示・記号を含む文字を維持し、追加後に再編集できる', async t => {
    const p = await open(t);
    const legacy = {
        version: '1.0.0', canvas: { width: 842, height: 595, background: 'rgb(236, 238, 241)' },
        layers: [
            { type: 'text', id: 'layer_7', text: '図 "河川" <A>', name: '図', visible: true,
                x: 30, y: 20, width: 270, height: 80, fontSize: 22, color: '#222222' },
            { type: 'section', id: 'layer_9', heading: '材料', name: '材料', content: '水', visible: false,
                x: 30, y: 190, width: 400, height: 200 }
        ]
    };
    await p.setInputFiles('#projectImport', {
        name: 'legacy.eposter', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(legacy))
    });
    await p.waitForSelector('.poster-element.text');
    assert.equal(await p.inputValue('#posterSize'), 'a4');
    assert.equal(await p.isChecked('#orientationLandscape'), true);
    assert.equal(await p.isVisible('.section-element'), false);
    await p.click('.layer-name');
    assert.equal(await p.inputValue('#textContent'), '図 "河川" <A>');
    await p.fill('#textContent', '再編集');
    await p.click('#addTextBtn');
    assert.equal(await p.locator('.text').count(), 2);
    assert.equal((await p.locator('.text').first().innerText()), '再編集');
});

test('タッチ操作で題名と本文を直接編集し、表を配置してプレビュー', async t => {
    const p = await open(t, 390, { isMobile: true, hasTouch: true, colorScheme: 'dark' });
    const title = p.locator('.title .text-content');
    await title.tap();
    await title.tap();
    await title.fill('水辺の日陰を調べる');
    await p.tap('[data-view=layers]');
    await p.locator('.layer-name').filter({ hasText: '背景と目的' }).tap();
    await p.fill('#sectionContent', '日陰は何度涼しいのか。');
    await p.tap('#addTableBtn');
    await p.fill('#tableData', '場所,温度\n川辺,22');
    await p.tap('#previewBtn');
    assert.equal(await p.locator('td').last().innerText(), '22');
    assert.equal(await p.isVisible('#overflowWarning'), false);
    const tableBox = await p.locator('table').boundingBox();
    const question = await p.locator('.section-content').first().boundingBox();
    assert.ok(tableBox.x > question.x + question.width || tableBox.y >= question.y + question.height);
    assert.equal(await title.innerText(), '水辺の日陰を調べる');
    assert.equal(await p.locator('.section-content').first().innerText(), '日陰は何度涼しいのか。');
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390);
    await p.tap('#previewBtn');
    if (process.env.CAPTURE_DIR) await p.screenshot({ path: process.env.CAPTURE_DIR + '/learn-easy-poster-390.png' });
});

test('基本の研究ポスターを完成し、端の欠け・グリッド・高解像度画像・PDF・復元後の編集を確認', async t => {
    const p = await open(t);
    await p.selectOption('#posterSize','a2');
    await p.fill('#projectTitle', '日陰の温度調査');
    const edit = async (index, id, text) => {
        await p.locator('.layer-name').nth(index).click();
        await p.fill('#' + id, text);
    };
    await edit(0, 'textContent', '日陰では地面の温度がどのくらい下がるか');
    await edit(1, 'textContent', '科学部　環境調査班　　模擬研究');
    const paragraphs = [
        '木陰を歩くと涼しく感じる。日なたと木陰で、地面の温度は何度違うのだろう。',
        '昼休みの校庭で、同じ舗装の道に日なたと木陰が隣り合う場所を選んだ。\n\n二つの測定地点は約3 m離れている。同じ種類の舗装にそろえ、気温や風の影響を小さくするため、短い時間で交互に測ることにした。',
        '測定時には、機器の高さと角度をそろえるよう助言を受けたと想定した。\n\n気温と地表面温度は異なる。今回は赤外線温度計が示す地面の温度を記録する。',
        '問い　正午の日なたと木陰の地表面温度にはどのくらいの差があるか。\n\n仮説　木陰のほうが5 ℃以上低い。\n\n手順　晴れた日の正午に、同じ高さから日なたと木陰を交互に3回ずつ測る。地点ごとに3回の平均を求めて比べる。',
        '表1　地表面温度の測定値（単位 ℃）',
        'この条件では木陰が平均8 ℃低かった。日射が遮られた影響と考えられる。\n\n今回は同じ日の2地点しか比較していない。測定する日と場所を増やし、天気や地面の素材による違いも比べたい。',
        '環境調査班「地表面温度の測定記録」\n表1と図1は同じ架空データを用いた作成例。'
    ];
    for (let i = 0; i < paragraphs.length; i++) await edit(i + 3, 'sectionContent', paragraphs[i]);
    await p.click('#addTableBtn');
    await p.fill('#tableData', '地点,1回目,2回目,3回目,平均\n日なた,38,40,39,39\n木陰,31,30,32,31');
    async function position(x, y, w, h) {
        for (const [name, value] of Object.entries({ width: w, height: h, posX: x, posY: y })) {
            await p.fill('#' + name, String(value));
        }
    }
    await position(630, 335, 508, 155);
    const chart = await p.evaluate(() => {
        const canvas = document.createElement('canvas');
        canvas.width = 1440;
        canvas.height = 780;
        const ctx = canvas.getContext('2d');
        ctx.scale(3, 3);
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, 480, 260);
        ctx.font = '18px sans-serif';
        ctx.textAlign = 'center';
        for (let i = 0; i <= 4; i++) {
            ctx.fillStyle = '#dbe4ef';
            ctx.fillRect(56, 202 - 42 * i, 400, 1);
            ctx.fillStyle = '#17202c';
            ctx.fillText(String(i * 10), 31, 209 - 42 * i);
        }
        for (const [x, name, value, color] of [[158, '日なた', 39, '#b1431e'], [348, '木陰', 31, '#106cc6']]) {
            ctx.fillStyle = color;
            ctx.fillRect(x - 50, 202 - value * 4.2, 100, value * 4.2);
            ctx.fillStyle = '#17202c';
            ctx.fillText(value + ' ℃', x, 192 - value * 4.2);
            ctx.fillText(name, x, 230);
        }
        return canvas.toDataURL().split(',')[1];
    });
    const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.click('#addImageBtn')]);
    await chooser.setFiles({ name: 'graph.png', mimeType: 'image/png', buffer: Buffer.from(chart, 'base64') });
    await p.waitForSelector('.image img');
    await position(630, 508, 508, 274);
    await p.click('#addTextBtn');
    await p.fill('#textContent', '図1　地点別の平均地表面温度\n\n日なたは平均39 ℃、木陰は平均31 ℃だった。3回とも木陰のほうが低かった。');
    await p.fill('#fontSize', '21');
    await position(624, 784, 520, 201);
    await p.keyboard.press('Escape');
    assert.equal(await p.isVisible('#overflowWarning'), false);
    const buffer = await download(p, '#saveProjectBtn');
    const q = await open(t);
    await q.setInputFiles('#projectImport', { name: 'temp.eposter', mimeType: 'application/json', buffer });
    await q.waitForSelector('.image img');
    await q.locator('.layer-name').first().click();
    await q.fill('#textContent', '木陰と日なたで地表面温度は何度違うか');
    await q.keyboard.press('Escape');
    assert.equal(await q.isVisible('#overflowWarning'), false);
    if (process.env.CAPTURE_DIR) {
        const edited = await download(q, '#saveProjectBtn');
        await fs.writeFile(process.env.CAPTURE_DIR + '/learn-poster.eposter', edited);
        await q.waitForTimeout(4000);
        await q.screenshot({ path: process.env.CAPTURE_DIR + '/learn-easy-poster.png' });
    }
    await q.click('#previewBtn');
    await q.click('#exportBtn');
    await q.selectOption('#exportQuality', 'high');
    q.setDefaultTimeout(Math.max(20000, timeoutMs));
    const png = await download(q, '#confirmExport');
    assert.equal(png.readUInt32BE(16), 4764);
    assert.equal(png.readUInt32BE(20), 6736);
    await q.click('#exportBtn');
    await q.selectOption('#exportQuality', 'medium');
    await q.selectOption('#exportFormat', 'pdf');
    const pdf = await download(q, '#confirmExport');
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
    if (process.env.CAPTURE_DIR) {
        const folder = process.env.CAPTURE_DIR;
        await fs.writeFile(folder + '/learn-poster-output.png', png);
        await fs.writeFile(folder + '/learn-poster-output.pdf', pdf);
        await q.pdf({ path: folder + '/learn-poster-print.pdf', printBackground: true, preferCSSPageSize: true });
    }
});

for (const [key, count] of [
    ['study',7], ['comparison',7], ['survey',7], ['development',6], ['report',4]
]) {
    test(key + ' の全項目と紙面方向を検査し、保存・復元後に再編集して画像出力', async t => {
        const p = await open(t);
        await p.click('#newBtn');
        await p.click('#newChoices [data-template=' + key + ']');
        const dims = [2384,3370];
        assert.deepEqual(await size(p), dims);
        assert.equal(await p.locator('.section-element').count(), count);
        assert.equal(await p.isVisible('#overflowWarning'), false);
        const body = p.locator('.section-content').first();
        await body.dblclick();
        await body.fill('調査内容');
        const data = await download(p, '#saveProjectBtn');
        await p.setInputFiles('#projectImport', { name: 'poster.eposter', mimeType: 'application/json', buffer: data });
        await p.getByText('作品を開きました').waitFor();
        assert.deepEqual(await size(p), dims);
        assert.equal(await body.innerText(), '調査内容');
        await p.locator('.section-element').first().click();
        await p.fill('#sectionContent', '記録を更新');
        assert.equal(await body.innerText(), '記録を更新');
        await p.click('#exportBtn');
        await p.selectOption('#exportQuality', 'low');
        const image = await download(p, '#confirmExport');
        assert.deepEqual([image.readUInt32BE(16), image.readUInt32BE(20)], dims);
        if (process.env.CAPTURE_DIR) await fs.writeFile(process.env.CAPTURE_DIR + '/learn-tpl-' + key + '.png', image);
    });
}

test('用紙の向きの往復で本文の文字が小さくならない', async t => {
    const p = await open(t);
    const fontSize = () => p.locator('.section-content').first().evaluate(el => getComputedStyle(el).fontSize);
    const original = await fontSize();
    await p.click('[for=orientationLandscape]');
    await p.click('[for=orientationPortrait]');
    assert.equal(await fontSize(), original);
});

test('連続追加した表と文字の位置が重ならない', async t => {
    const p = await open(t);
    await p.click('#addTableBtn');
    await p.click('#addTextBtn');
    const textBox = await p.locator('.text-content').last().boundingBox();
    const table = await p.locator('table').boundingBox();
    assert.ok(textBox.y >= table.y + table.height || textBox.y + textBox.height <= table.y);
});

test('編集内容が枠からあふれたときに該当要素を選択して修正できる', async t => {
    const p = await open(t);
    await p.locator('.layer-name').nth(3).click();
    await p.fill('#sectionContent', '長い文章'.repeat(90));
    await p.click('#overflowWarning');
    await p.fill('#sectionContent', '短く要約しました。');
    assert.equal(await p.isVisible('#overflowWarning'), false);
});

test('タッチで画像をドラッグし、拡大時は紙面をスクロールできる', async t => {
    const p = await open(t, 390, { isMobile: true, hasTouch: true });
    await p.tap('#newBlank');
    await p.setInputFiles('#imageUpload', 'dit-lab.png');
    const image = p.locator('.poster-element.image');
    await image.waitFor();
    const session = await p.context().newCDPSession(p);
    async function swipe(x, y, dx, dy) {
        const touch = (type, points) => session.send('Input.dispatchTouchEvent', { type, touchPoints: points });
        await touch('touchStart', [{ x, y }]);
        for (let i = 1; i <= 6; i++) await touch('touchMove', [{ x: x + dx * i / 6, y: y + dy * i / 6 }]);
        await touch('touchEnd', []);
    }
    const first = await image.boundingBox();
    await swipe(first.x + first.width / 2, first.y + first.height / 2, 41, 36);
    const second = await image.boundingBox();
    assert.ok(Math.abs(second.x - first.x - 41) < 2);
    assert.ok(Math.abs(second.y - first.y - 36) < 2);
    await p.tap('#zoomInBtn');
    await p.tap('#zoomInBtn');
    await p.tap('#panBtn');
    await swipe(180, 490, 0, -100);
    await p.waitForFunction(() => document.querySelector('.canvas-wrapper').scrollTop > 0);
    await p.tap('#panBtn');
    assert.equal(await p.getAttribute('#panBtn', 'aria-pressed'), 'false');
});

test('更新中の新規作成を取り消せる。作品保存が失敗しても編集を続けられる', async t => {
    const p = await open(t);
    await p.click('#addTextBtn');
    await p.fill('#textContent', '残す内容');
    p.once('dialog', dialog => dialog.dismiss());
    await p.click('[data-view=paper]');
    await p.click('#newBlank');
    assert.equal(await p.locator('.poster-element.text').innerText(), '残す内容');
    await p.evaluate(() => { URL.createObjectURL = () => { throw Error('設定による制限'); }; });
    await p.click('#saveProjectBtn');
    assert.match(await p.innerText('#notification'), /保存できません/);
    await p.locator('.layer-name').filter({hasText:'残す内容'}).click();
    await p.fill('#textContent', '追加の編集');
    assert.equal(await p.locator('.poster-element.text').innerText(), '追加の編集');
});

test('白紙に題名・所属・項目を追加でき、題名は独立して編集できる', async t => {
    const p = await open(t);
    await p.click('#newBlank');
    for (const type of ['title', 'affiliation', 'background']) {
        await p.click('#addSectionBtn');
        await p.click('[data-element=' + type + ']');
    }
    assert.equal(await p.locator('.section-heading').innerText(), '背景');
    await p.locator('.layer-name').first().click();
    await p.fill('#textContent', '地域の自然を学ぶ');
    assert.equal(await p.locator('.title').innerText(), '地域の自然を学ぶ');
    const boxes = await p.locator('.poster-element').evaluateAll(els =>
        els.map(el => [el.offsetTop, el.offsetTop + el.offsetHeight]));
    assert.ok(boxes[0][1] <= boxes[1][0] && boxes[1][1] <= boxes[2][0]);
});

test('タブの一時保存が許可されなくてもファイルに保存できる', async t => {
    const p = await open(t);
    await p.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('quota'); }; });
    await p.click('#addTextBtn');
    await p.fill('#textContent', '一時保存不可');
    await p.waitForSelector('#saveStatus:text("一時保存できません")');
    const project = JSON.parse(await download(p, '#saveProjectBtn'));
    assert.equal(project.layers.at(-1).text, '一時保存不可');
});

test('新規作成は用途別の5種類を提示し、白紙は独立して作成できる', async t => {
    for (const width of [320, 390, 1280]) {
        const p = await open(t, width);
        assert.match(await p.locator('.howto:visible').innerText(), /研究タイトル/);
        const trigger = p.locator('#newBtn');
        assert.match(await trigger.innerText(), /ポスター/);
        await trigger.click();
        const buttons=p.locator('#newChoices button[data-template]');
        assert.equal(await buttons.count(),5);
        assert.deepEqual(await buttons.locator('strong').allTextContents(),['研究の基本','比較実験','調査・観察','制作・開発','詳細な研究報告']);
        assert.equal(await buttons.locator('.miniature').count(),6);
        assert.equal(await p.locator('#newChoices [data-template=report] .miniature').count(),2);
        assert.ok(await p.isVisible('#startBlank'));
        assert.doesNotMatch(await p.locator('#newDialog').innerText()+await p.locator('#paperPanel').textContent(), /11種類|ひた学|プレ探究|構想発表|中間発表|最終発表|N型|Z型/);
        assert.ok(await p.locator('#newDialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
        assert.ok(await buttons.evaluateAll(els=>els.every(el=>el.getBoundingClientRect().width>100 && el.scrollWidth<=el.clientWidth+1)));
        if (width === 1280 && process.env.CAPTURE_DIR) await p.screenshot({ path: process.env.CAPTURE_DIR + '/learn-poster-choices.png' });
        await p.keyboard.press('Escape');
        assert.equal(await p.isVisible('#newDialog'), false);
        await p.click('#newBlank');
        assert.match(await p.locator('.howto:visible').innerText(), /項目/);
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    }
});

test('配信元以外を遮断した教室でもPDFを作れる', async t => {
    const p = await open(t);
    const origin = new URL(p.url()).origin;
    await p.route('**/*', r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
    await p.reload();
    assert.equal(await p.evaluate(() => Boolean(window.html2canvas && window.jspdf)), true);
    await p.click('#exportBtn');
    await p.selectOption('#exportFormat', 'pdf');
    const pdf = await download(p, '#confirmExport',20000);
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
});

test('ひな形の選択をキーボードで取り消し、比較実験へ切り替えた後も元の本文に戻れる', async t => {
    const p = await open(t);
    const body = p.locator('.section-content').first();
    await body.dblclick();
    await body.fill('班で決めた研究の目的');
    await p.click('#newBtn');
    const choice = p.getByRole('button', {name:'比較実験', exact:true});
    p.once('dialog', dialog=>dialog.dismiss());
    await choice.press('Enter');
    assert.equal(await p.isVisible('#newDialog'),true);
    await p.keyboard.press('Escape');
    assert.equal(await body.innerText(),'班で決めた研究の目的');
    await p.click('#newBtn');
    p.once('dialog', dialog=>dialog.accept());
    await choice.press('Enter');
    assert.equal(await p.innerText('#templateName'),'比較実験');
    await p.click('#addChartBtn');
    await p.click('#addChartBtn');
    for (const condition of ['条件A','条件B']) {
        const group = p.locator('#layersList').getByRole('group',{name:new RegExp(condition+'の結果')});
        assert.equal(await group.getByText(/棒グラフ/).count(),1);
    }
    for (let i=0; i<3; i++) await p.click('#undoBtn');
    assert.equal(await p.innerText('#templateName'),'研究の基本');
    assert.equal(await body.innerText(),'班で決めた研究の目的');
});

test('一覧から外した過去のひな形の保存ファイルも、独自の見出し・本文・座標を維持する', async t => {
    const p = await open(t);
    for (const key of ['main','pre','plan','academic','z','n','n2','n2summary','wide2','wide3','final2','final3']) {
        const page = {
            version:'2.0.0', canvas:{width:2384,height:3370}, settings:{template:key,layout:{columns:2}},
            layers:[{id:'layer_5',type:'section',heading:'調査地点',content:'川の上流',x:230,y:540,width:800,height:550}]
        };
        if (key.startsWith('final')) {
            page.peer = structuredClone(page);
            page.pageIndex = 0;
            page.peer.layers[0].content = '川の下流';
        }
        await p.setInputFiles('#projectImport', {name:'old.eposter',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(page))});
        await p.waitForFunction(k=>model.settings.template===k,key);
        assert.equal(await p.innerText('#templateName'),'保存したレイアウト');
        assert.equal(await p.locator('.section-heading').innerText(),'調査地点');
        assert.equal(await p.locator('.section-content').innerText(),'川の上流');
        assert.deepEqual(await p.evaluate(()=>sheets().map(s=>s.layers.map(l=>[l.x,l.y,l.width,l.height,l.content]))),
            [page,page.peer].filter(Boolean).map(s=>s.layers.map(l=>[l.x,l.y,l.width,l.height,l.content])));
    }
});

test('復元の確認中にCtrl+Sを押しても初期ひな形ではなく用紙2枚の一時保存を取り出す', async t => {
    const p = await open(t, 390);
    await p.click('#newBtn');
    await p.click('#newChoices [data-template="report"]');
    await p.fill('#projectTitle', '観察記録');
    await p.click('#sheet2');
    await p.waitForSelector('#saveStatus:text("このタブに一時保存")');
    await p.reload();
    const [file] = await Promise.all([p.waitForEvent('download'), p.keyboard.press('Control+s')]);
    const saved = JSON.parse(await fs.readFile(await file.path(), 'utf8'));
    assert.equal(saved.metadata.title, '観察記録');
    assert.equal(saved.pageIndex, 1);
    assert.ok(saved.peer.layers.length);
    assert.match(await p.innerText('#draft'), /観察記録/);
    assert.match(await p.innerText('#draft'), /2枚目/);
    assert.ok(await p.isVisible('#draft'));
    await p.press('#restoreDraft', 'Enter');
    assert.equal(await p.inputValue('#projectTitle'), '観察記録');
});

test('読み取れない一時保存も元データを退避でき、破棄を取り消せる', async t => {
    const p = await open(t);
    const damaged = '{"metadata":{"title":"調査記録"';
    await p.evaluate(raw => sessionStorage.setItem('easyPoster.work.v2', raw), damaged);
    await p.reload();
    await p.click('#restoreDraft');
    assert.ok(await p.isVisible('#draft'));
    p.once('dialog', dialog => dialog.dismiss());
    await p.click('#discardDraft');
    assert.equal((await download(p, '#backupDraft')).toString(), damaged);
    assert.ok(await p.isVisible('#draft'));
});
