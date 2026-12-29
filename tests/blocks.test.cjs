const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const project = fs.readFileSync('project.js','utf8');
const {newPoster, spaceSections, resizePaper} = vm.runInNewContext(project + '\n;({newPoster, spaceSections, resizePaper})');
const panels = p => p.layers.filter(l => l.type === 'section');
const distance = (a,b,axis) => b[axis] - a[axis] - a[axis === 'x' ? 'width' : 'height'];
const overlaps = (a,b,axis) => Math.max(distance(a,b,axis),distance(b,a,axis)) < 0;
for (const name of ['study','comparison','survey','development','report']) {
    test(name + ' の段組と全幅の項目を保ったまま上下・左右の間隔を変更', () => {
        for (const scale of [1, .71]) {
            const first = newPoster(name);
            for(const paper of [first,first.peer].filter(Boolean)) {
                if (scale < 1) resizePaper(paper,Math.round(paper.canvas.width*scale),Math.round(paper.canvas.height*scale));
                const s = panels(paper);
                const h = s.map(l=>[l.x,l.width]);
                const minY = Math.min(...s.map(l=>l.y)), maxY = Math.max(...s.map(l=>l.y+l.height));
                for (const gap of [0, 9, 24, 12]) {
                    spaceSections(paper,{y:gap});
                    assert.deepEqual(s.map(l=>[l.x,l.width]), h);
                    assert.equal(Math.min(...s.map(l=>l.y)),minY);
                    assert.equal(Math.max(...s.map(l=>l.y+l.height)),maxY);
                    for(const a of s) {
                        const below = s.filter(b => b.y>a.y && overlaps(a,b,'x'));
                        if(below.length) assert.equal(Math.min(...below.map(b=>distance(a,b,'y'))), gap, a.heading);
                        assert.ok(a.height>a.headingHeight);
                    }
                }
                spaceSections(paper,{x:20});
                for(const a of s) {
                    const right = s.filter(b => b.x>a.x && overlaps(a,b,'y'));
                    if(right.length) assert.equal(Math.min(...right.map(b=>distance(a,b,'x'))),20,a.heading);
                }
            }
        }
    });
}
test('同じ位置に重なる項目、固定中の項目、収まらない値は作品を変更しない', () => {
    for(const scenario of ['overlap','locked','large']) {
        const paper = newPoster();
        const s = panels(paper);
        if(scenario === 'overlap') s[1].y=s[0].y;
        if(scenario === 'locked') s[0].locked=true;
        const before = JSON.stringify(paper);
        assert.throws(()=>spaceSections(paper,{y:scenario === 'large'?paper.canvas.height:25}));
        assert.equal(JSON.stringify(paper),before);
    }
});

test('5種類のひな形はそれぞれ配置が異なり、すべての紙面で題名と項目は余白内に収まり、互いに重ならない', () => {
    const layouts = new Set();
    for (const [key, design] of Object.entries({study:'classic', comparison:'ocean', survey:'leaf', development:'clay', report:'ink'})) {
        const first = newPoster(key);
        const pages = [first, first.peer].filter(Boolean);
        assert.equal(pages.length, key === 'report' ? 2 : 1);
        layouts.add(JSON.stringify(panels(first).map(s=>[s.x,s.y,s.width,s.height])));
        for (const page of pages) {
            assert.equal(page.settings.layout.design, design);
            assert.equal(page.settings.template, key);
            const blocks = page.layers.filter(b=>b.type==='title' || b.type==='section');
            for (const [i, a] of blocks.entries()) {
                assert.ok(a.x>=57 && a.y>=57 && a.x+a.width<=page.canvas.width-57 && a.y+a.height<=page.canvas.height-57);
                for (const b of blocks.slice(i+1)) {
                    assert.ok(!overlaps(a,b,'x') || !overlaps(a,b,'y'), key + ' ' + a.name + ' / ' + b.name);
                }
            }
        }
    }
    assert.equal(layouts.size,5);
});
