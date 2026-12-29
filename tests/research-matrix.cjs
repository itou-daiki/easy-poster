// Run separately from the pointer/keyboard and download regression tests.
// These scenarios drive the app's DOM controls in each browser engine.
'use strict';
const playwright=require('playwright');
const assert=require('node:assert/strict');
const {readFile}=require('node:fs/promises');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const scenarios=[
    {user:'校庭の温度を調べる中学生',size:[375,812],kind:'bar',data:'場所,温度（℃）\n芝生,21\n砂,26',labels:'気温の比較'},
    {user:'材料の強度を比較する高校生',size:[1366,768],kind:'bar',data:'素材,強度（N）,下,上\n紙,2.5,0.3,0.4\n布,5.2,0.4,0.8',test:true,labels:'平均と95%信頼区間'},
    {user:'植生を調査する大学生',size:[1024,768],kind:'box',data:'地点,高さ（cm）\n川辺,24,16,20,14,22\n林内,22,23,21,30,19',test:true,labels:'草丈の分布'},
    {user:'気温の変化を追う観測班',size:[820,1180],kind:'line',data:'月,気温（℃）\n1月,-3\n2月,-1.2\n3月,0\n4月,5',labels:'月ごとの平均気温'},
    {user:'光の減衰を調べる物理班',size:[1600,1000],kind:'scatter',data:'距離（m）,照度（lx）\n0.5,300\n1,95\n2,20\n3,9',labels:'距離と照度の関係'},
    {user:'質問紙の結果を確認する教員',size:[768,1024],kind:'dot',data:'学年,回答（点）\n1年,1,3,2,4,4\n2年,3,3,3,4,5',labels:'学年別の回答分布'},
    {user:'聞き取りを分類する地域調査班',size:[320,680],kind:'table',data:'分類,件数\n通学路,16\n防災,12',labels:'聞き取りの分類別件数'},
    {user:'実験の手順を図解する発表者',size:[900,720],kind:'shape',labels:'測定'}
];
async function scenario({task,template,key,i}) {
    const q=s=>document.querySelector(s);
    const click=s=>q(s).click();
    const fill=(s,v,event='input')=>{
        const input=q(s);
        input.value=v;
        input.dispatchEvent(new Event(event,{bubbles:true}));
    };
    const ok=(value,reason)=>{if(!value)throw Error(reason);};
    const checkScreen=()=>{
        for (const box of [document.documentElement,q('.inspector'),q('.library')]) {
            ok(box.scrollWidth<=box.clientWidth+2,(box.className||'画面')+'の横はみ出し '+(box.scrollWidth-box.clientWidth));
        }
        ok(q('#posterCanvas').getBoundingClientRect().width>60,'紙面の幅');
    };
    click('#newBtn');
    const dialog=q('#newDialog');
    ok(dialog.open && dialog.scrollWidth<=dialog.clientWidth+1,'ひな形選択の横はみ出し');
    const option=q('#newDialog [data-template="'+template+'"]');
    const samples=Array.from(option.querySelectorAll('.miniature'));
    ok(option.scrollWidth<=option.clientWidth+1 && samples.every(el=>el.getBoundingClientRect().height>30),'ひな形の見本');
    option.click();
    ok(model.settings.template===template && samples.length===sheets().length,'ひな形と用紙の枚数');
    ok(q('#templateName').textContent===option.getAttribute('aria-label'),'用紙に表示するひな形の名前');
    checkScreen();
    if (model.peer && i%2) click('#sheet2');
    if (task.kind==='shape') {
        click('#addShapeBtn');
        document.querySelectorAll('.shape-choices button')[i%5].click();
        fill('#rotation',(i*37)%360);fill('#shapeText',task.labels);
        ok(q('.shape-text').textContent===task.labels,'図形内の文字');
    } else if(task.kind==='table') {
        click('#addTableBtn');fill('#tableData',task.data);
        fill('#columnWidth',Math.floor(selected.width*.6),'change');
        fill('#rowHeight',105,'change');
        ok(selected.rowHeights?.length && selected.colWidths?.length,'行・列の調整');
    } else {
        click('#addChartBtn');fill('#chartType',task.kind);fill('#chartData',task.data);
        if(task.test) {
            click('.chart-annotations button');
            fill('.chart-annotations input','p = 0.024');
            ok(q('.chart .bracket'),'比較区間');
        }
        ok(q('.chart .axis-y') && q('.chart .axis-x'),'軸の欠落');
        if(task.kind==='bar' && task.test) ok(document.querySelectorAll('.chart .error-bar').length===2,'誤差幅');
    }
    if(task.kind!=='shape') {
        fill('#figureNumber',task.kind==='table'?'表1':'図1');fill('#caption',task.labels);
    }
    checkScreen();
    const id=selected.id, serialized=JSON.stringify(selected);
    const view=q('#posterCanvas');
    const coordinates=()=>JSON.stringify(model.layers.map(l=>[l.x,l.y,l.width,l.height,l.text,l.content,l.chartData,l.tableData]));
    const before=coordinates();
    click('[data-view=bulk]');click('#designChoices [data-design="'+key+'"]');
    checkScreen();
    ok(sheets().every(p=>p.settings.layout.design===key),'デザインの同期');
    ok(coordinates()===before,'配置が変化');
    ok(!q('.chart-error'),q('.chart-error')?.textContent);
    ok(!/\b(NaN|Infinity)\b/.test(view.innerHTML),'不正な描画座標');
    ok(document.querySelectorAll('#layersList .layer-item').length===model.layers.length,'一覧に過不足');
    for(const text of view.querySelectorAll('.chart svg text')) {
        const r=text.getBoundingClientRect(), box=text.closest('svg').getBoundingClientRect();
        ok(r.left>=box.left-1 && r.right<=box.right+1 && r.top>=box.top-1 && r.bottom<=box.bottom+1,'グラフの文字切れ '+text.textContent);
    }
    click('#undoBtn');
    ok(JSON.stringify(model.layers.find(l=>l.id===id))===serialized,'取り消し');
    click('#redoBtn');
    const copy=parsePoster(JSON.parse(JSON.stringify(model)));
    ok(copy.settings.layout.design===key && copy.layers.length===model.layers.length,'作品復元');
    const layer=copy.layers.find(l=>l.id===id);
    ok((layer.caption || layer.text)===task.labels,'復元後の文字');
    if(task.test)ok(layer.annotations[0].text==='p = 0.024','復元後の検定結果');
    const review=inspectPoster();
    ok(!review.issues.some(issue=>issue.blocking),'発表前チェックで描画エラー');
    const clips=review.issues.filter(issue=>issue.messages.some(m=>m.includes('はみ出し')));
    ok(!clips.length,'枠外 '+clips.map(issue=>issue.title).join(' / '));
    click('#previewBtn');
    ok(!q('.edit-handle') && view.inert,'プレビュー');
    click('#previewBtn');
    buildPrintedPages();
    const sheetsOut=document.querySelectorAll('#printSheets .canvas');
    ok(sheetsOut.length===sheets().length && !q('#printSheets .chart-error'),'印刷用紙');
    ok(q('#printSheets').textContent.includes(task.labels),'出力内容');
    q('#printSheets').replaceChildren();
}
// Check the same local file a classroom can open without a web server.
async function offlineOutput(browser) {
    const page=await browser.newPage();
    const errors=[],network=[];
    page.setDefaultTimeout(12000);
    page.on('pageerror',e=>errors.push(e.message));
    await page.route(/^https?:/,route=>{network.push(route.request().url());return route.abort();});
    await page.goto(pathToFileURL(resolve('index.html')).href);
    await page.setInputFiles('#projectImport','docs/example.eposter');
    await page.waitForSelector('.chart svg');
    await page.click('#jumpBulk');
    let count=0;
    for(const button of await page.locator('#designChoices button').all()) {
        await button.click();
        for (const format of ['pptx','canva']) {
            await page.click('#exportBtn');
            await page.selectOption('#exportFormat',format);
            const [download]=await Promise.all([page.waitForEvent('download'),page.click('#confirmExport')]);
            assert.ok(download.suggestedFilename().endsWith('.pptx'));
            assert.equal(await download.failure(),null);
            const bytes=await readFile(await download.path());
            const slide=await page.evaluate(async data=>{
                const zip=await JSZip.loadAsync(data,{base64:true});
                const xml=await zip.file('ppt/slides/slide1.xml').async('text');
                const doc=new DOMParser().parseFromString(xml,'application/xml');
                const text=doc.documentElement.textContent;
                return [!doc.querySelector('parsererror'),text.includes('日なた'),xml.includes('<a:tbl>'),
                    text.includes('図1'),text.includes('標準偏差')];
            },bytes.toString('base64'));
            assert.deepEqual(slide,[true,true,format==='pptx',true,true]);
            count++;
        }
    }
    assert.deepEqual(errors,[]);
    assert.deepEqual(network,[]);
    assert.equal(count,10);
    await page.close();
    return count;
}

async function run(engine) {
    const browser=await playwright[engine].launch();
    let count=0,failures=0;
    const examples=new Map();
    try {
        for(const [index,task] of scenarios.entries()) {
            const [width,height]=task.size;
            const page=await browser.newPage({viewport:{width,height},hasTouch:width<=820,colorScheme:index%2?'dark':'light'});
            await page.addInitScript(()=>{window.confirm=()=>true;});
            await page.goto(process.env.TEST_URL || 'http://127.0.0.1:19032/');
            const templates=await page.locator('#newDialog [data-template]').evaluateAll(els=>els.map(el=>el.dataset.template));
            const designs=await page.locator('#designChoices button').evaluateAll(els=>els.map(el=>el.dataset.design));
            assert.equal(templates.length,5);assert.equal(designs.length,5);
            const errors=[];
            page.on('pageerror',e=>errors.push(e.message));
            for(const template of templates)for(const key of designs) {
                try {
                    await page.evaluate(scenario,{task,template,key,i:count});
                    if(errors.length) throw Error(errors.join(', '));
                } catch(e) {
                    failures++;
                    const message=e.message.split('\n')[0];
                    const entry=examples.get(message)||{first:[task.user,template,key],count:0};
                    entry.count++; examples.set(message,entry);
                } finally {count++;errors.length=0;}
            }
            await page.close();
        }
        console.log(engine,browser.version(),count-failures+'/'+count,JSON.stringify(Object.fromEntries(examples)));
        console.log(engine,'オフライン出力',await offlineOutput(browser),'/ 10');
        if(failures)process.exitCode=1;
    } finally {await browser.close();}
}
Promise.all(process.argv.slice(2).length?process.argv.slice(2).map(run):['chromium','webkit','firefox'].map(run))
    .catch(e=>{console.error(e);process.exitCode=1;});
