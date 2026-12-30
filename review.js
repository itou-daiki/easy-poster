'use strict';

function contrastRatio(a,b) {
    const luminance = hex => [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)
        .map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
        .reduce((acc,v,i)=>acc+v*[.2126,.7152,.0722][i],0);
    const light=[luminance(a),luminance(b)];
    return (Math.max(...light)+.05)/(Math.min(...light)+.05);
}

// Measure both sheets at their actual print size. Suggestions never prevent a
// download. Only a graph that cannot be drawn blocks an affected output.
function inspectPoster() {
    const host=$('printSheets');
    const issues=[], printWarnings=[], questions=new Set(), empty=[];
    const seenNumbers=new Set();
    try {
        buildPrintedPages();
        host.classList.add('render-export');
        const canvases=host.querySelectorAll('.canvas');
        sheets().forEach((page,index)=>{
            const canvas=canvases[index];
            const warnings=printIssues(canvas,page,index);
            printWarnings.push(...warnings);
            if(!canvas.children.length)empty.push(index);
            for(const l of page.layers) {
                if(!l.visible || l.badge)continue;
                const problems=warnings.filter(w=>w.id===l.id);
                const messages=problems.map(w=>w.problem);
                const node=canvas.querySelector('[data-layer-id="'+l.id+'"]');
                const error=node.querySelector('.chart-error');
                const r=layerBounds(l);
                if(r.x<-.01 || r.y<-.01 || r.x+r.width>page.canvas.width+.01 || r.y+r.height>page.canvas.height+.01)
                    messages.push('用紙からはみ出しています。');
                if(l.type==='title' && (!l.text.trim() || l.text==='研究タイトル'))messages.push('研究の題名を入力してください。');
                if(l.type==='affiliation' && (!l.text.trim() || /学校名.*発表者名|^発表者名・所属$/.test(l.text)))
                    messages.push('所属や発表者の表記を確認してください。');
                if(l.type==='text' && l.text==='テキストを入力')messages.push('仮の文字が残っています。');
                if(l.type==='section') {
                    if(contrastRatio(l.headingColor,l.headingBackgroundColor)<4.5 || contrastRatio(l.contentColor,'#ffffff')<4.5)
                        messages.push('背景と文字の明るさが近い箇所があります。');
                    if(!l.content.trim() && !page.layers.some(child=>child.visible && isFigure(child) && contains(l,layerBounds(child))))
                        messages.push('本文や図表が入っていません。');
                }
                if(['table','chart','image'].includes(l.type)) {
                    if(!l.number?.trim() || !l.caption?.trim())messages.push('図表番号とキャプションを確認してください。');
                    if(l.number?.trim()){
                        const number=l.number.replace(/\s/g,'');
                        if(seenNumbers.has(number))messages.push('同じ図表番号が使われています。');
                        seenNumbers.add(number);
                    }
                }
                if(l.type==='table'){
                    const rows=tableRows(l.tableData);
                    if(rows.some(row=>row.length!==rows[0].length))messages.push('行により列数が異なります。');
                    if(['項目,値\nA,12\nB,18','調査項目,測定結果\n項目A,—\n項目B,—'].includes(l.tableData))
                        messages.push('見本の表が残っています。');
                }
                if(l.type==='chart') {
                    if(l.chartData===chartSample(l))messages.push('見本のデータが残っています。');
                    questions.add('軸名と単位を確認し、対象数や測定回数を示しましたか。');
                    if(l.chartType==='bar' && node.querySelector('.error-bar'))
                        questions.add('エラーバーが標準偏差、標準誤差、信頼区間などのどれを表すか明記しましたか。');
                    if(l.chartType==='box')questions.add('箱ひげ図の四分位数とひげの定義は、分析に使ったものと一致しますか。');
                    if(['bar','box'].includes(l.chartType) && l.annotations?.length) {
                        if(l.annotations.some(a=>!a.text.trim()))messages.push('検定結果の注記が空欄です。');
                        questions.add('比較した群、検定方法、p値や記号の意味を示し、差の大きさも説明しましたか。');
                    }
                }
                if(messages.length)issues.push({index,id:l.id,title:l.number?.trim()||l.heading||l.name||labels[l.type],
                    messages,blocking:!!error,problem:problems[0]});
            }
        });
    } finally {
        host.classList.remove('render-export');
        host.replaceChildren();
    }
    questions.add('研究の問いに答えていますか。観察した結果と、そこから考えたことを分けましたか。');
    questions.add('引用した資料や画像の出典を記し、公開できない個人情報を除きましたか。');
    questions.add('離れて見ても読めますか。色だけに頼らず区別でき、図表と文字が重なっていませんか。');
    const priority=issue=>issue.blocking?2:issue.problem?1:0;
    return {printIssues:printWarnings,issues:issues.sort((a,b)=>priority(b)-priority(a)),questions,empty};
}

function showPreflight() {
    $('notification').hidden=true;
    const {issues,questions,empty}=inspectPoster();
    const dialog=$('preflightDialog');
    const blank=empty.map(i=>(i+1)+'枚目は空白です。').join('');
    $('reviewSummary').textContent=blank+(issues.length?
        '確認箇所が'+issues.length+'件あります。選ぶと該当箇所を編集できます。':'自動チェックで指摘はありません。');
    $('reviewIssues').replaceChildren(...issues.map(issue=>{
        const button=document.createElement('button');
        button.textContent=(issue.index+1)+'枚目　'+issue.title+'　'+issue.messages.join(' ');
        button.classList.toggle('blocking',issue.blocking);
        button.onclick=()=>{
            dialog.close();
            if(issue.problem)return editIssue(issue.problem);
            if(preview)togglePreview();
            if(document.body.classList.contains('focus'))toggleFocus();
            changeSheet(issue.index);
            select(model.layers.find(l=>l.id===issue.id));
            layerElement(selected).scrollIntoView({block:'nearest',inline:'nearest'});
        };
        return button;
    }));
    $('reviewQuestions').replaceChildren(...Array.from(questions,text=>{
        const item=document.createElement('li');
        item.textContent=text;
        return item;
    }));
    dialog.showModal();
    dialog.scrollTop=0;
}

function updateExportReview({issues,empty}) {
    const both=['pdf','pptx','canva'].includes($('exportFormat').value);
    const included=i=>both || i===(model.pageIndex||0);
    const failed=issues.filter(issue=>issue.blocking);
    const warnings=[];
    const blocked=failed.some(issue=>included(issue.index));
    $('confirmExport').disabled=blocked;
    $('printBtn').disabled=failed.length>0;
    if(failed.length) {
        const pages=[...new Set(failed.map(issue=>(issue.index+1)+'枚目'))];
        warnings.push(pages.join('・')+'のグラフを修正してください。');
        if(!blocked)warnings.push((model.pageIndex+1)+'枚目はダウンロードできます。');
    } else if($('exportIssues').childElementCount) {
        warnings.push('印刷前に確認してください。指摘を選ぶと編集に戻れます。');
    }
    if(empty.some(included))warnings.push('空白の用紙を出力します。');
    if(!$('sizeError').hidden)warnings.push('用紙サイズは変更前の寸法です。');
    $('exportWarning').textContent=warnings.join(' ');
    $('reviewExport').textContent=issues.length?'発表前チェック（'+issues.length+'件）':'発表前チェック';
}
