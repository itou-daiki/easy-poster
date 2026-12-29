'use strict';
const { test }=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'), fs=require('node:fs');
const {constrain,layerBounds,chartSeries,chartScale,chartAnnotations}=vm.runInNewContext(
    ['project.js','charts.js'].map(path=>fs.readFileSync(path,'utf8')).join('\n')+
    '\n;({constrain,layerBounds,chartSeries,chartScale,chartAnnotations})');

test('回転の境界・中心・周期性と再制約の安定性（360角度 × 6寸法 × 5位置）',()=>{
    const canvas={width:2384,height:3370};
    let count=0;
    for(let rotation=0;rotation<360;rotation++)
        for(const [width,height] of [[10,10],[21,301],[360,100],[501,500],[1037,142],[2250,428]])
            for(const [x,y] of [[-50,-50],[-1,3400],[2400,3380],[2420,-300],[155,155]]) {
                const item={x,y,width,height,rotation};
                constrain(item,canvas);
                const r=layerBounds(item), other=layerBounds({...item,rotation:rotation-360});
                assert.ok(r.x>=0 && r.y>=0 && r.x+r.width<=canvas.width && r.y+r.height<=canvas.height);
                for(const prop of ['x','y','width','height'])assert.ok(Math.abs(r[prop]-other[prop])<.00001);
                assert.ok(Math.abs(item.x+width/2-r.x-r.width/2)<.00001);
                assert.ok(Math.abs(item.y+height/2-r.y-r.height/2)<.00001);
                const copy={...item};
                constrain(copy,canvas);
                assert.deepEqual(item,copy);
                count++;
            }
    assert.equal(count,10800);
});

test('目盛りは有限で単調、データを包含し、棒グラフには必ずゼロを含む（10,000組）',()=>{
    assert.deepEqual([...chartScale(31,39,true).ticks],[0,10,20,30,40]);
    for(let i=0;i<10000;i++){
        const scale=10**(i%13-6);
        const a=(i*13%97-50)*scale;
        const b=a+(i*29%61)*scale;
        const bar=!!(i%2);
        const {minimum,maximum,ticks}=chartScale(a,b,bar);
        assert.ok(minimum<maximum && minimum<=a+scale*1e-8 && maximum>=b-scale*1e-8);
        assert.ok(ticks.length>=2 && ticks.length<=9);
        assert.ok(ticks.every((t,j)=>Number.isFinite(t) && (!j || t>ticks[j-1])));
        if(bar)assert.ok(ticks.includes(0));
    }
    for(const pair of [[-1e308,1e308],[0,Infinity],[0,Number.MIN_VALUE]])assert.throws(()=>chartScale(...pair));
});

test('上下別の誤差・群の並べ替え・比較対象の欠落・箱の上下反転（5,000組）',()=>{
    for(let i=0;i<5000;i++){
        const v=i%19-9, a=i%11, b=i%23;
        const layer={chartType:'bar',chartData:'群,値\nA,'+v+','+a+','+b+'\nB,2\nC,0',
            annotations:[{from:'C',to:'A',text:'p < 0.01'}]};
        const {points}=chartSeries(layer);
        assert.equal(points[0].low,v-a);
        assert.equal(points[0].high,v+b);
        const compare=rows=>chartAnnotations(layer,rows).brackets[0];
        assert.equal(compare(points).right,2);
        assert.equal(compare([points[1],points[2],points[0]]).left,1);
        assert.throws(()=>compare(points.slice(0,2)));
        const data=Array.from({length:2+i%27},(_,j)=>(i*(j+7)+j*j)%61-30);
        const box=arr=>chartSeries({chartType:'box',chartData:'群,値\nA,'+arr.join(',')}).points[0];
        const r=box(data),s=box(data.map(v=>-v));
        assert.ok(r.low===-s.high && r.q1===-s.q3 && r.value===-s.value && r.q3===-s.q1 && r.high===-s.low);
    }
});
