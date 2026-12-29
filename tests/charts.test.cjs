const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {chartSeries} = vm.runInNewContext(['project.js','charts.js'].map(file => fs.readFileSync(file,'utf8')).join('\n') + '\n;({chartSeries})');

const boxes = (data, boxMode='raw') => chartSeries({chartType:'box', boxMode, chartData:'組,得点\n'+data}).points;

test('箱ひげ図では中央の観測値を除いて上下の中央値を取り、並べ替えても五数要約は同じ', () => {
    assert.deepEqual({...boxes('A,9,7,3,1,5')[0]}, {name:'A',low:1,q1:2,value:5,q3:8,high:9});
    assert.deepEqual({...boxes('A,7,3\nA,1,5')[0]}, {name:'A',low:1,q1:2,value:4,q3:6,high:7});
    for (let n=2; n<=60; n++) {
        const values = Array.from({length:n}, (_,i) => i*i % 37 - 18);
        const series = a => boxes('A,'+a.join(','))[0];
        const result = series(values);
        assert.deepEqual(series(values.reverse()), result);
        const {low,q1,value,q3,high} = result;
        assert.equal(low, Math.min(...values));
        assert.equal(high, Math.max(...values));
        assert.ok(low <= q1 && q1 <= value && value <= q3 && q3 <= high);
        assert.deepEqual(boxes('A,'+[low,q1,value,q3,high].join(','),'summary')[0], result);
    }
    for (const data of ['A,1,4,3,5,6','A,2,3,4','A,1,,3,4,5','A,1,2,3,4,1e500']) {
        assert.throws(()=>boxes(data,'summary'));
    }
});
