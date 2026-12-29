'use strict';

function chartSample(layer) {
    if (layer.chartType === 'scatter') return '時刻（時）,気温（℃）\n8,23\n10,26\n11,28\n14,31\n15,30';
    if (layer.chartType === 'box' || layer.chartType === 'dot') {
        return layer.chartType === 'box' && layer.boxMode === 'summary'
            ? '場所,地表面温度（℃）\n日なた,34,37,39,41,43\n木陰,27,29,31,33,34'
            : '場所,地表面温度（℃）\n日なた,34,37,38,39,40,41,43\n木陰,27,29,30,31,32,33,34';
    }
    return '場所,地表面温度（℃）\n日なた,39\n木陰,31';
}

function chartHelp(layer) {
    if (layer.chartType === 'scatter') return '1行目に横軸と縦軸の名前、2行目から各点のX値とY値をカンマ区切りで入力します。';
    if (layer.chartType === 'dot') return '区分ごとに測定値をカンマで並べます。同じ値の点は横に並びます。';
    if (layer.chartType === 'box') {
        return layer.boxMode === 'summary'
            ? '区分の後に、最小値、第1四分位数、中央値、第3四分位数、最大値を順に入力します。'
            : '区分ごとに測定値をカンマで並べます。個数が奇数のときは中央値を除いて上下に分け、ひげを最小値・最大値まで引きます。';
    }
    if (layer.chartType === 'bar') return 'エラーバーは3列目に±の幅を入力します（例　日なた,39,2）。上下別なら3列目が下、4列目が上の幅です。幅の意味（標準偏差など）はキャプションに書きます。';
    return '区分と数値をカンマで区切ります。入力した順に点を結びます。';
}

function chartRows(text) {
    return tableRows(text, text.includes('\t') ? '\t' : ',').map(row => row.map(s => s.trim()));
}

function chartAxes(layer, header) {
    return {
        x:layer.xAxisLabel?.trim() || header[0],
        y:layer.yAxisLabel?.trim() || (layer.boxMode === 'summary' && layer.chartType === 'box' && header.length === 6 ? '測定値' : header[1])
    };
}

function chartNumber(value) {
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value) || !Number.isFinite(Number(value)))
        throw Error('数値の空欄や文字を確認してください。');
    return Number(value);
}

// Choose a short, readable sequence of ticks on the original measurement scale.
function chartScale(low, high, includeZero=false) {
    if (includeZero) {
        low=Math.min(low,0);
        high=Math.max(high,0);
    }
    if (low===high) {
        const pad=Math.max(1,Math.abs(high)*.1);
        if (!includeZero) low-=pad;
        high+=pad;
    }
    const ideal=(high-low)/4;
    const unit=10**Math.floor(Math.log10(ideal));
    const step=unit*[1,2,2.5,5,10].find(n=>n*unit>=ideal);
    const start=Math.floor(low/step), end=Math.ceil(high/step);
    const invalid=()=>{throw Error('数値の範囲が大きすぎるか、差が小さすぎます。単位を調整してください。');};
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end<=start || end-start>8)invalid();
    const ticks=Array.from({length:end-start+1},(_,i)=>Number(((start+i)*step).toPrecision(14)));
    const minimum=ticks[0],maximum=ticks.at(-1);
    if (!Number.isFinite(maximum-minimum) || ticks.some((n,i)=>i && n<=ticks[i-1])) invalid();
    return {minimum, maximum, ticks};
}

function groupedSamples(rows) {
    const groups = new Map();
    for (const [name,...values] of rows) {
        if (!values.length) throw Error('各区分に測定値を入力してください。');
        if (!groups.has(name)) groups.set(name, []);
        const group = groups.get(name);
        for (const value of values) group.push(chartNumber(value));
    }
    return Array.from(groups, ([name,values]) => ({name, values:values.sort((a,b)=>a-b)}));
}

function boxPoints(rows, mode) {
    if (mode === 'summary') return rows.map(([name,...numbers]) => {
        const values = numbers.map(chartNumber);
        if (values.length !== 5 || values.some((v,i) => i && values[i-1] > v))
            throw Error('最小値、第1四分位数、中央値、第3四分位数、最大値を小さい順に入力してください。');
        const [low,q1,value,q3,high] = values;
        return {name,low,q1,value,q3,high};
    });
    const median = a => {
        const mid = Math.floor(a.length/2);
        return a.length % 2 ? a[mid] : a[mid-1]/2 + a[mid]/2;
    };
    return groupedSamples(rows).map(({name,values}) => {
        if (values.length < 2) throw Error('箱ひげ図には各区分の測定値が2個以上必要です。');
        const half = Math.floor(values.length/2);
        return {name, low:values[0], q1:median(values.slice(0,half)), value:median(values),
            q3:median(values.slice(-half)), high:values.at(-1)};
    });
}

function chartSeries(layer) {
    const rows = chartRows(layer.chartData);
    const header = rows.shift();
    if (!header[0] || !header[1] || !rows.length || rows.some(row => !row[0]))
        throw Error('1行目に列名、2行目以降に区分と数値を入力してください。');
    if (layer.chartType === 'scatter') {
        const points = rows.map(row => {
            if (row.length !== 2) throw Error('横軸と縦軸の2列を入力してください。');
            const [x,value] = row.map(chartNumber);
            return {x,value,low:value,high:value};
        });
        return {header,points};
    }
    if (layer.chartType === 'box' || layer.chartType === 'dot') {
        const points = layer.chartType === 'box' ? boxPoints(rows, layer.boxMode) :
            groupedSamples(rows).map(({name,values}) => ({name,values,low:values[0],high:values.at(-1)}));
        if (points.length > 30) throw Error('区分は30個までです。');
        return {header,points};
    }
    if (rows.length > 30) throw Error('区分は30個までです。');
    const points = rows.map(([name, ...values]) => {
        if (values.length < 1 || values.length > (layer.chartType === 'bar' ? 3 : 1))
            throw Error('列数を確認してください。');
        const [value, lower = 0, upper = lower] = values.map(chartNumber);
        if (lower < 0 || upper < 0) throw Error('誤差の幅には0以上の数値を入力してください。');
        return {name, value, low:value-lower, high:value+upper};
    });
    return {header, points};
}

// Use category names so reordering the data never changes a comparison.
function chartAnnotations(layer, points) {
    const brackets = [], notes = points.map(() => []);
    if (['bar','box'].includes(layer.chartType)) {
        const names = points.map(p=>p.name);
        const lookup = name => {
            const index = names.indexOf(name);
            if (index < 0 || index !== names.lastIndexOf(name))
                throw Error('注記の区分名がないか、重複しています。区分名と選択を確認してください。');
            return index;
        };
        for (const {from,to,text} of layer.annotations || []) {
            const a = lookup(from);
            const p=text.trim().match(/^p\s*(?:<=|>=|[<>=≤≥])\s*(.*)$/i);
            if (p && (!/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(p[1]) || Number(p[1])>1))
                throw Error('p値は0以上1以下の数値で入力してください。');
            if (!to) {
                if (text) notes[a].push(text);
                continue;
            }
            const b = lookup(to);
            if (a === b) throw Error('ブラケットの両端には異なる区分を選んでください。');
            brackets.push({left:Math.min(a,b), right:Math.max(a,b), text});
        }
        brackets.sort((a,b) => (b.right-b.left) - (a.right-a.left));
    }
    return {brackets,notes};
}

function annotationControls(host, layer, data) {
    const title = document.createElement('h3'), help = document.createElement('p');
    title.textContent = '仮説検定の結果';
    help.className = 'howto';
    help.textContent = '検定済みの結果を入力します。2群の比較はブラケット、各群の上は注記を使います。検定方法や記号の意味はキャプションに記載してください。';
    host.append(title,help);
    const controls = document.createElement('div');
    controls.className = 'chart-annotations';
    host.append(controls);
    function save(items, key) {
        layer.annotations = items;
        renderLayer(layer);
        commit(key);
    }
    function refresh() {
        const names = [...new Set(chartRows(layer.chartData).slice(1).map(row=>row[0]).filter(Boolean))];
        const buttons = document.createElement('div');
        buttons.className = 'pair';
        controls.replaceChildren(buttons);
        for (const compare of [true,false]) {
            const button = document.createElement('button');
            button.textContent = compare ? '＋ ブラケット' : '注記を追加';
            button.disabled = names.length < (compare ? 2 : 1);
            button.onclick = () => {
                save([...(layer.annotations || []), {from:names[0], to:compare ? names[1] : '', text:''}]);
                refresh();
                controls.lastElementChild.querySelector('input').focus();
            };
            buttons.append(button);
        }
        (layer.annotations || []).forEach((item,index) => {
            const row = document.createElement('fieldset');
            const pair = document.createElement('div');
            pair.className = 'pair';
            row.append(pair);
            function field(key, label, input) {
                const wrapper = document.createElement('label');
                wrapper.append(label,input);
                (key === 'text' ? row : pair).append(wrapper);
                input.value = item[key];
                input.oninput = () => {
                    const items = layer.annotations.slice();
                    items[index] = {...items[index], [key]:input.value};
                    save(items,layer.id+'note'+index+key);
                };
            }
            for (const key of item.to ? ['from','to'] : ['from']) {
                const choice = document.createElement('select');
                if (!names.includes(item[key])) choice.add(new Option('選び直す',item[key]));
                names.forEach(name => choice.add(new Option(name,name)));
                field(key, !item.to ? '注記の区分' : key==='from' ? '比較元' : '比較先', choice);
            }
            const input = document.createElement('input');
            input.type = 'text';
            input.placeholder = item.to ? '例　p = 0.032' : '例　a、b、n.s.';
            field('text',item.to ? 'ブラケットの注記' : '注記の内容', input);
            const shortcuts = document.createElement('div');
            shortcuts.className = 'significance-options';
            for (const value of ['p =','p <','*','**','***','n.s.']) {
                const pick = document.createElement('button');
                pick.textContent = value;
                pick.onclick = () => {
                    input.value = value.startsWith('p') ? value+' ' : value;
                    input.dispatchEvent(new Event('input'));
                    input.focus();
                };
                shortcuts.append(pick);
            }
            row.append(shortcuts);
            const remove = document.createElement('button');
            remove.textContent = item.to ? 'ブラケットを削除' : '注記を削除';
            remove.onclick = () => {
                save(layer.annotations.filter((_,i)=>i!==index));
                refresh();
            };
            row.append(remove);
            controls.append(row);
        });
    }
    data.addEventListener('input',refresh);
    refresh();
}
