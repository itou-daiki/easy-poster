const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {chartDifference,missingReference,figureKey} = vm.runInNewContext(
    ['project.js','charts.js','review.js'].map(file=>fs.readFileSync(file,'utf8')).join('\n')+
    '\n;({chartDifference,missingReference,figureKey})'
);

const chart={visible:true,chartType:'line',chartData:'時刻\t照度（lx）\n午後\t70.0\n朝\t54\n夕方\t11'};
const table={number:'表2',tableData:'時刻,気温,照度（lx）\n夕方,15,21\n午後,20,70\n朝,13,49'};

test('同名の列と区分で照合し、順序、区切り文字、他の数値の表記を保って1行ずつ反映する',()=>{
    const next=chartDifference(chart,[table]);
    assert.equal(next.label,'朝');
    assert.equal(next.data,chart.chartData.replace('54','49'));
    const last=chartDifference({...chart,chartData:next.data},[table]);
    assert.equal(last.label,'夕方');
    assert.equal(last.data,next.data.replace('11','21'));
    assert.equal(chartDifference({...chart,chartData:last.data},[table]),undefined);
});

test('複数候補、区分や単位の不一致、入力エラー、別に指定した軸名や誤差幅では転記を提案しない',()=>{
    assert.equal(chartDifference(chart,[table,table]),undefined);
    for(const props of [
        {visible:false},{chartType:'scatter'},{yAxisLabel:'晴天の照度（lx）'},
        {chartData:chart.chartData.replace('54','未測定')},
        {chartData:chart.chartData.replace('午後','夕方')},
        {chartType:'bar',chartData:chart.chartData.replace('54','54\t2')}
    ])assert.equal(chartDifference({...chart,...props},[table]),undefined,JSON.stringify(props));
    for(const [from,to] of [['朝','昼'],['朝','午後'],['照度（lx）','照度（klx）'],['気温','照度（lx）'],['49',''],['49','1e999']]){
        assert.equal(chartDifference(chart,[{...table,tableData:table.tableData.replace(from,to)}]),undefined);
    }
});

test('ドットプロットは順序に依存せず、同じ値の出現回数と単位を比較する',()=>{
    const dot={visible:true,chartType:'dot',chartData:'距離（m）,時間（秒）\n5,3,3,4\n10,6,5,5'};
    const source={caption:'所要時間（秒）',tableData:'距離,1回目,2回目,3回目\n10 m,5,6,5\n5 m,3,4,3'};
    assert.equal(chartDifference(dot,[source]),undefined);
    assert.equal(chartDifference({...dot,chartData:dot.chartData.replace('3,3,4','3,4,4')},[source]).label,'5 m');
    assert.equal(chartDifference(dot,[{...source,tableData:source.tableData.replace('5 m,3','5 cm,7')}]),undefined);
});

test('図表の全角数字と空白を照合し、発表回数や枝番号は単純な参照として扱わない',()=>{
    const numbers=new Set([figureKey('図　１２'),figureKey('表1')]);
    const text='発表1回目。図1-Aと図3.1。図12と表 １を参照。';
    assert.equal(missingReference({type:'text',text},numbers),undefined);
    const content=text+'次は図　１３を参照。';
    const ref=missingReference({type:'section',content},numbers);
    assert.equal(content.slice(ref.start,ref.end),'図　１３');
});
