// Run independently of the workbench regression suite. No external services.
const {chromium,firefox,webkit}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');

async function matrix(engine) {
    const browser=await engine.launch();
    const errors=[];
    let n=0;
    try {
        for (const width of [320,390,1024,1440]) {
            const p=await browser.newPage({viewport:{width,height:width===320?640:850},hasTouch:width<500,
                colorScheme:width===320||width===1024?'dark':'light'});
            p.on('pageerror',e=>errors.push(e.message));
            await p.goto(process.env.TEST_URL||pathToFileURL(process.cwd()+'/index.html').href);
            await p.click('#slidesBtn');
            assert.ok(await p.locator('#slidesDialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
            await p.keyboard.press('Escape');
            const report=await p.evaluate(()=>{
                const results=[];
                for(const key of Object.keys(slideCourses))for(const design of Object.keys(posterDesigns)){
                    const groups=[
                        {section:'タイトル',parts:[{text:'地域の公園で木の本数と気温に関係が見られるか'}]},
                        {section:'結果',parts:[{text:'調査した公園で5回ずつ気温を記録した。記録の時刻と天気をそろえた。'.repeat(13)}]},
                        {section:'考察',parts:[{text:'風の強さも影響している可能性がある。'}]}
                    ];
                    replaceProject(makeDeck(key,design,groups),false);
                    changeSheet(3);
                    const restored=parsePoster(JSON.parse(JSON.stringify(model)));
                    const issues=inspectPoster().printIssues.map(i=>i.problem);
                    const overflow=['.workspace','.header-actions','#slideBar'].filter(q=>{
                        const el=document.querySelector(q);
                        return el.scrollWidth>el.clientWidth+1;
                    });
                    if(issues.length||overflow.length||restored.pageIndex!==3||restored.deck.length!==model.deck.length)
                        results.push({key,design,issues,overflow});
                }
                return results;
            });
            assert.deepEqual(report,[]);
            n+=25;
            await p.close();
        }
        assert.deepEqual(errors,[]);
        console.log(engine.name(),browser.version(),n,'checks passed');
    } finally { await browser.close(); }
}
Promise.all([chromium,webkit,firefox].map(matrix)).catch(e=>{console.error(e);process.exitCode=1});
