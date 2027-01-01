const DB='casa-finance',VER=1,stores=['movements','categories','plans','loans','meta'];let db,page='saldo',sort={},renderVersion=0,planningMonths=new Set(Array.from({length:12},(_,i)=>i+1)),expandedPlanningMovements=new Set(['ENTRATE','USCITE']),expandedPlanningGroups=new Set();const $=s=>document.querySelector(s),fmt=n=>new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR',maximumFractionDigits:0}).format(Math.abs(Math.round(+n||0))),money=n=>(+n<0?'-':'')+fmt(n),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtCents=n=>new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR',minimumFractionDigits:2,maximumFractionDigits:2}).format(Math.abs(+n||0)),moneyCents=n=>(+n<0?'-':'')+fmtCents(n),amountCents=n=>`<span class="${+n<0?'bad':+n?'good':''}">${moneyCents(n)}</span>`;
const navs={DATABASE:[['backup','Importazione e Backup'],['movimenti','Movimenti']],ANALISI:[['saldo','Overview'],['planning','Actual vs FRCST'],['finanziamenti','Dettaglio Finanziamenti']],GESTIONE:[['categorie','Regole e Categorie'],['budget','Budget & Forecast']]};
const logicNav=['logiche','Logiche'];
function openDB(){return new Promise((ok,no)=>{let r=indexedDB.open(DB,VER);r.onupgradeneeded=()=>stores.forEach(s=>{if(!r.result.objectStoreNames.contains(s))r.result.createObjectStore(s,{keyPath:'id',autoIncrement:true})});r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}function all(s){return new Promise((ok,no)=>{let r=db.transaction(s).objectStore(s).getAll();r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
let driveSync;

function changeRecord(store, action, value){
  return new Promise((resolve,reject)=>{
    const transaction=db.transaction(store,'readwrite');
    const request=transaction.objectStore(store)[action](value);
    transaction.oncomplete=()=>{
      driveSync?.schedule();
      resolve(request.result);
    };
    transaction.onabort=()=>reject(transaction.error||Error('Scrittura interrotta'));
  });
}
function put(store,value){return changeRecord(store,'put',value)}
function del(store,id){return changeRecord(store,'delete',id)}
function amount(n,type='',movement=''){n=+n||0;let bad=n<0;if(type==='variance')bad=movement==='USCITE'?n<0:n>0;return `<span class="${bad?'bad':n?'good':''}">${type==='variance'&&n>0?'+':''}${money(n)}</span>`}function toast(s){$('#toast').textContent=s;$('#toast').classList.add('show');setTimeout(()=>$('#toast').classList.remove('show'),2500)}function years(rows){let ys=new Set([new Date().getFullYear(),2026,2025,2024]);rows.forEach(x=>x.year&&ys.add(+x.year));return [...ys].sort((a,b)=>b-a)}
function frameDebounce(fn){let frame;return(...args)=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>fn(...args))}}
function fullText(value){const text=String(value??'');return`<span data-full-text="${esc(text)}">${esc(text||'–')}</span>`}
let smartSelectCounter=0;
function closeSmartSelects(except){document.querySelectorAll('.smart-select.open').forEach(wrapper=>{if(wrapper!==except)wrapper._smartClose?.()})}
function enhanceSelects(root=document){
  document.querySelectorAll('.smart-select-menu').forEach(menu=>{if(!menu._smartWrapper?.isConnected)menu.remove()});
  if(!document._smartSelectCloseBound){document.addEventListener('pointerdown',event=>{if(!event.target.closest('.smart-select')&&!event.target.closest('.smart-select-menu'))closeSmartSelects()});window.addEventListener('resize',()=>closeSmartSelects());document._smartSelectCloseBound=true}
  root.querySelectorAll('select').forEach(select=>{
    if(select.dataset.trend)return;
    if(select.id==='year'&&mobileLayout.matches){
      select.classList.remove('smart-select-source');
      select._smartMenu?.remove();
      select._smartWrapper?.remove();
      if(select._smartSyncHandler)select.removeEventListener('change',select._smartSyncHandler);
      return;
    }
    const selected=select.value,seen=new Set;
    [...select.options].forEach(option=>{const key=normalizedText(option.value||option.textContent);if(seen.has(key))option.remove();else seen.add(key)});
    if([...select.options].some(option=>option.value===selected))select.value=selected;
    select._smartMenu?.remove();select._smartWrapper?.remove();
    if(select._smartSyncHandler)select.removeEventListener('change',select._smartSyncHandler);
    const options=[...select.options].map(option=>({value:option.value,text:option.textContent.trim()})),wrapper=document.createElement('div'),trigger=document.createElement('button'),label=document.createElement('span'),menu=document.createElement('div'),search=document.createElement('input'),results=document.createElement('div'),menuId=`smart-select-${++smartSelectCounter}`;
    wrapper.className='smart-select';trigger.type='button';trigger.className='smart-select-trigger';trigger.setAttribute('role','combobox');trigger.setAttribute('aria-controls',menuId);trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-label',select.getAttribute('aria-label')||select.name||'Apri menu');label.className='smart-select-value';trigger.append(label,document.createTextNode('⌄'));menu.id=menuId;menu.className='smart-select-menu';menu.setAttribute('role','listbox');menu._smartWrapper=wrapper;search.type='search';search.className='smart-select-search';search.autocomplete='off';search.spellcheck=false;search.placeholder='Digita per cercare…';search.setAttribute('aria-label','Cerca nelle opzioni');results.className='smart-select-results';menu.append(search,results);wrapper.append(trigger);document.body.append(menu);select.before(wrapper);select.classList.add('smart-select-source');select._smartWrapper=wrapper;select._smartMenu=menu;
    let visible=[],active=-1;
    const sync=()=>{const option=select.options[select.selectedIndex];label.textContent=option?.textContent.trim()||'Seleziona…';trigger.title=label.textContent};
    const close=()=>{wrapper.classList.remove('open');menu.classList.remove('open');trigger.setAttribute('aria-expanded','false');search.value='';active=-1;sync()};wrapper._smartClose=close;
    const choose=option=>{if(!option)return;const changed=select.value!==option.value;select.value=option.value;close();if(changed)select.dispatchEvent(new Event('change',{bubbles:true}))};
    const highlight=()=>results.querySelectorAll('.smart-select-option').forEach((item,index)=>item.classList.toggle('active',index===active));
    const draw=query=>{const needle=normalizedText(query),matches=options.filter(option=>!needle||normalizedText(option.text).includes(needle)||normalizedText(option.value).includes(needle));visible=matches.slice(0,100);results.innerHTML='';for(const option of visible){const item=document.createElement('button');item.type='button';item.className='smart-select-option';item.setAttribute('role','option');item.setAttribute('aria-selected',String(option.value===select.value));item.textContent=option.text;item.title=option.text;item.onpointerdown=event=>event.preventDefault();item.onclick=()=>choose(option);results.append(item)}if(!visible.length){const empty=document.createElement('div');empty.className='smart-select-empty';empty.textContent='Nessun risultato';results.append(empty)}else if(matches.length>visible.length){const more=document.createElement('div');more.className='smart-select-more';more.textContent=`Altri ${matches.length-visible.length} risultati · continua a digitare`;results.append(more)}active=-1;highlight()};
    const open=()=>{closeSmartSelects(wrapper);draw('');wrapper.classList.add('open');menu.classList.add('open');trigger.setAttribute('aria-expanded','true');const rect=wrapper.getBoundingClientRect(),width=Math.max(rect.width,210);menu.style.left=`${Math.max(8,Math.min(rect.left,window.innerWidth-width-8))}px`;menu.style.width=`${width}px`;menu.style.top=`${rect.bottom+4}px`;requestAnimationFrame(()=>{if(rect.bottom+menu.offsetHeight+8>window.innerHeight&&rect.top>menu.offsetHeight)menu.style.top=`${rect.top-menu.offsetHeight-4}px`;search.focus()})};
    trigger.onclick=()=>wrapper.classList.contains('open')?close():open();trigger.onkeydown=event=>{if(['ArrowDown','Enter',' '].includes(event.key)){event.preventDefault();open()}};search.oninput=()=>draw(search.value);search.onkeydown=event=>{if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();if(visible.length){active=event.key==='ArrowDown'?Math.min(active+1,visible.length-1):Math.max(active-1,0);highlight();results.querySelector('.smart-select-option.active')?.scrollIntoView({block:'nearest'})}}else if(event.key==='Enter'){event.preventDefault();choose(visible[active>=0?active:0])}else if(event.key==='Escape'){event.preventDefault();close();trigger.focus()}else if(event.key==='Tab')close()};select._smartSyncHandler=sync;select.addEventListener('change',sync);sync();
  })
}
function confirmChange(title,message,confirmLabel='Conferma'){return new Promise(resolve=>{closeSmartSelects();const layer=document.createElement('div');layer.className='confirm-bg';layer.innerHTML=`<div class="confirm-box" role="alertdialog" aria-modal="true"><h3>${esc(title)}</h3><p>${esc(message)}</p><div class="confirm-actions"><button data-confirm-cancel>Annulla</button><button class="primary" data-confirm-accept>${esc(confirmLabel)}</button></div></div>`;const finish=value=>{layer.remove();resolve(value)};layer.querySelector('[data-confirm-cancel]').onclick=()=>finish(false);layer.querySelector('[data-confirm-accept]').onclick=()=>finish(true);layer.onclick=event=>{if(event.target===layer)finish(false)};layer.onkeydown=event=>{if(event.key==='Escape'){event.preventDefault();finish(false)}};document.body.append(layer);layer.querySelector('[data-confirm-accept]').focus()})}
function bindDatePickers(root=document){root.querySelectorAll('[data-open-date]').forEach(button=>button.onclick=()=>{const input=root.querySelector(`[name="${button.dataset.openDate}"]`);if(input?.showPicker)input.showPicker();else{input?.focus();input?.click()}})}
function initQuickTooltips(){if(document._quickTooltipsBound)return;const tip=document.createElement('div');tip.id='quick-tooltip';document.body.append(tip);let target=null;const move=event=>{if(!target)return;const width=Math.min(520,window.innerWidth-24);tip.style.width=`${width}px`;const left=Math.max(12,Math.min(event.clientX+12,window.innerWidth-width-12)),top=Math.max(12,Math.min(event.clientY+16,window.innerHeight-tip.offsetHeight-12));tip.style.left=`${left}px`;tip.style.top=`${top}px`};document.addEventListener('pointerover',event=>{const next=event.target.closest('[data-full-text],[data-chart-tip]');if(!next)return;target=next;tip.textContent=next.dataset.chartTip||next.dataset.fullText;tip.classList.add('show');move(event)});document.addEventListener('pointermove',move);document.addEventListener('pointerout',event=>{if(target&&event.target.closest('[data-full-text],[data-chart-tip]')===target&&!target.contains(event.relatedTarget)){target=null;tip.classList.remove('show')}});document.addEventListener("focusin",event=>{const next=event.target.closest("[data-chart-tip]");if(!next)return;target=next;tip.textContent=next.dataset.chartTip;tip.classList.add("show");const rect=next.getBoundingClientRect();move({clientX:rect.left+rect.width/2,clientY:rect.top+rect.height/2})});document.addEventListener("focusout",event=>{if(target===event.target){target=null;tip.classList.remove("show")}});document._quickTooltipsBound=true}
function polar(cx,cy,r,angle){const a=(angle-90)*Math.PI/180;return{x:cx+r*Math.cos(a),y:cy+r*Math.sin(a)}}function ringPath(cx,cy,outer,inner,start,end){const a=polar(cx,cy,outer,end),b=polar(cx,cy,outer,start),c=polar(cx,cy,inner,start),d=polar(cx,cy,inner,end),large=end-start>180?1:0;return`M ${a.x} ${a.y} A ${outer} ${outer} 0 ${large} 0 ${b.x} ${b.y} L ${c.x} ${c.y} A ${inner} ${inner} 0 ${large} 1 ${d.x} ${d.y} Z`}
function donutChart(items,total,tone){if(!items.length||!total)return'';const palette=tone==='red'?['#a91f35','#c52d45','#da4057','#e45b6e','#ea7585','#ef8e9b','#f3a7b0','#f7c0c8','#d69aa5']:['#087354','#0e8a65','#159f76','#25af85','#3dbb94','#5bc8a6','#79d3b7','#9adfca','#b9e8da'],shown=items.slice(0,8).map(x=>[x[0],Math.abs(x[1])]),used=shown.reduce((s,x)=>s+x[1],0);if(total-used>.01)shown.push(['Altre voci',total-used]);let angle=0,labels='';const slices=shown.map((x,i)=>{const share=x[1]/total,span=share*360,gap=Math.min(1.5,span*.18),start=angle+gap/2,end=angle+span-gap/2,mid=angle+span/2,p=polar(80,80,48,mid),push=polar(0,0,4,mid);angle+=span;if(share>=.065)labels+=`<text class="donut-percent" x="${p.x}" y="${p.y+3}" text-anchor="middle">${(share*100).toFixed(0)}%</text>`;return`<path class="donut-slice" tabindex="0" data-chart-tip="${esc(x[0])}&#10;Importo: ${esc(moneyCents(x[1]))}&#10;Quota: ${(share*100).toFixed(1)}%" d="${ringPath(80,80,67,37,start,end)}" style="fill:${palette[i%palette.length]};--tx:${push.x}px;--ty:${push.y}px" aria-label="${esc(x[0])}: ${money(x[1])}, ${(share*100).toFixed(1)}%"><title>${esc(x[0])} · ${money(x[1])} · ${(share*100).toFixed(1)}% del totale</title></path>`}).join(''),legend=shown.map((x,i)=>`<div class="legend-row"><i style="background:${palette[i%palette.length]}"></i><span title="${esc(x[0])}">${esc(x[0])}</span><b>${money(x[1])} · ${(x[1]/total*100).toFixed(1)}%</b></div>`).join('');return`<div class="donut-layout"><svg class="donut" viewBox="0 0 160 160" role="img" aria-label="Ripartizione percentuale sul totale">${slices}${labels}<circle class="donut-center" cx="80" cy="80" r="31"/><text class="donut-label" x="80" y="75">TOTALE</text><text class="donut-total" x="80" y="94">${money(total)}</text></svg><div class="donut-legend">${legend}</div></div>`}
function cashFlowChart(values,year){const labels=['Gen','Feb','Mar','Apr','Mag','Giu','Lug','Ago','Set','Ott','Nov','Dic'],peak=Math.max(...values.map(Math.abs),1),step=Math.pow(10,Math.floor(Math.log10(peak))),scale=Math.ceil(peak/step)*step,w=920,h=330,left=78,right=18,top=18,bottom=42,plotW=w-left-right,plotH=h-top-bottom,zero=top+plotH/2,barW=plotW/12*.62,y=v=>zero-v/scale*(plotH/2),ticks=[scale,scale/2,0,-scale/2,-scale],cumulative=values.map((_,i)=>values.slice(0,i+1).reduce((s,v)=>s+v,0));return`<div class="cashflow-chart"><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Cash flow mensile con assi e scala numerica"><defs><linearGradient id="cash-positive" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#19bd94"/><stop offset="100%" stop-color="#087354"/></linearGradient><linearGradient id="cash-negative" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#ed8893"/><stop offset="100%" stop-color="#c52d45"/></linearGradient></defs>${ticks.map(v=>`<line class="chart-grid" x1="${left}" y1="${y(v)}" x2="${w-right}" y2="${y(v)}"/><text class="axis-label" x="${left-10}" y="${y(v)+4}" text-anchor="end">${esc(new Intl.NumberFormat('it-IT',{notation:'compact',maximumFractionDigits:1}).format(v))} €</text>`).join('')}<line class="chart-axis" x1="${left}" y1="${top}" x2="${left}" y2="${h-bottom}"/><line class="chart-axis" x1="${left}" y1="${zero}" x2="${w-right}" y2="${zero}"/><path class="cash-trend" d="${values.map((v,i)=>`${i?'L':'M'} ${left+(i+.5)*plotW/12} ${y(v)}`).join(' ')}"/>${values.map((v,i)=>{const x=left+(i+.5)*plotW/12-barW/2,barY=v>=0?y(v):zero,height=Math.max(1,Math.abs(y(v)-zero));const delta=i?v-values[i-1]:null,tip=`${labels[i]} ${year}\nCash flow: ${moneyCents(v)}\n${i?`Variazione su ${labels[i-1]}: ${delta>=0?'+':''}${moneyCents(delta)}`:"Primo mese dell’anno"}\nCumulato: ${moneyCents(cumulative[i])}`;return`<g class="cash-bar" role="img" tabindex="0" aria-label="${esc(labels[i])}: ${esc(moneyCents(v))}" data-chart-tip="${esc(tip).replace(/\n/g,'&#10;')}"><rect x="${x}" y="${barY}" width="${barW}" height="${height}" rx="4" class="${v<0?'negative':''}" style="--bar-delay:${i*35}ms"></rect><circle class="cash-point" cx="${x+barW/2}" cy="${y(v)}" r="3.5"/><text class="month-label" x="${x+barW/2}" y="${h-16}" text-anchor="middle">${labels[i]}</text></g>`}).join('')}</svg><div class="chart-caption"><span><i class="legend-dot positive"></i>Cash flow positivo</span><span><i class="legend-dot negative"></i>Cash flow negativo</span><span>Passa sui mesi per i dettagli</span></div></div>`}
function keywordMatches(text,keyword){const raw=String(keyword||'').toLowerCase(),needle=raw.trim();if(!needle)return false;return raw!==needle?` ${text} `.includes(raw):text.includes(needle)}
function classifyMovement(x,cats){const movement=(+x.amount||0)<0?'USCITE':'ENTRATE',text=`${x.causale||''} ${x.extended_description||x.description||''} ${x.combined||''}`.toLowerCase(),rules=cats.filter(c=>+c.year===+x.year&&c.movement===movement&&String(c.keywords||'').trim()),explicit=String(x.source_category||'').toLowerCase().replace(/^\*+|\*+$/g,''),exact=explicit&&rules.find(c=>String(c.keywords||'').toLowerCase().replace(/^\*+|\*+$/g,'')===explicit),matches=rules.filter(c=>keywordMatches(text,c.keywords)).sort((a,b)=>String(b.keywords).trim().length-String(a.keywords).trim().length),match=matches[0]||exact;return match?.name||(movement==='USCITE'?'USCITE VARIE':'ENTRATE VARIE')}
function isCashPlan(p){return p?.movement==='ENTRATE'&&p?.group==='ENTRATE EXTRA'&&p?.category==='ENTRATE VARIE'}
function monthSelected(x,months){return!months||months.includes(+x.month)}
function cashComponents(ms,year,months=null){const totalCash=ms.filter(x=>+x.year===+year&&!x.is_opening_balance&&!x.excluded&&monthSelected(x,months)&&String(x.bank||'').toUpperCase()==='CASH').reduce((s,x)=>s+(+x.amount||0),0),cashExpenses=Math.abs(totalCash),withdrawals=Math.abs(ms.filter(x=>+x.year===+year&&!x.is_opening_balance&&!x.excluded&&monthSelected(x,months)&&x.category==='PRELEVAMENTI'&&+x.amount<0).reduce((s,x)=>s+(+x.amount||0),0));return{totalCash,cashExpenses,withdrawals,net:cashExpenses-withdrawals}}
function movementPeriodValue(plan,ms,year,months=null){return ms.filter(x=>+x.year===+year&&!x.is_opening_balance&&!x.excluded&&monthSelected(x,months)&&x.movement===plan.movement&&x.group===plan.group&&x.category===plan.category).reduce((s,x)=>s+(+x.amount||0),0)+(isCashPlan(plan)?cashComponents(ms,year,months).net:0)}
function movementMetrics(plan,ms,y,months=null){return{actual:movementPeriodValue(plan,ms,y,months),ly:movementPeriodValue(plan,ms,y-1,months),lly:movementPeriodValue(plan,ms,y-2,months),cash:cashComponents(ms,y,months)}}
function overviewIncomeCash(ms,year,months=null){const cash=cashComponents(ms,year,months);return{totalCash:cash.totalCash,cashPositive:cash.cashExpenses,withdrawalsPositive:cash.withdrawals,net:cash.net}}
function reportPlanKey(p){return[+p.year,String(p.movement||'').trim().toUpperCase(),String(p.group||'').trim().toUpperCase(),String(p.category||'').trim().toUpperCase()].join('|')}
function sourceBackedPlan(p){return/contabilit|db analisi/i.test(String(p.source||''))||['actual_source','ly_source','lly_source'].some(k=>p[k]!=null)}
// The old orphan matcher moved VARIE FIGLI into SCUOLA, then the v8
// consolidation added it to the imported summary. The v7 seed was later
// reassigned there again. Recover the summary without rewriting the archive.
function sourcePlanRows(list){
  const first=list[0];
  if(+first.year!==2026||first.movement!=='USCITE'||first.group!=='FIGLI'||first.category!=='SCUOLA'||list.length<2)return list;
  const [budget,forecast]=defaultChildPlans[first.year];
  const misplaced=p=>sourceBackedPlan(p)&&+p.budget===budget&&+p.forecast===forecast;
  if(!list.some(misplaced)||!list.some(p=>!misplaced(p)&&sourceBackedPlan(p)))return list;
  return list.filter(p=>!misplaced(p)).map(p=>{
    if(!/voci consolidate/i.test(p.source)||p.budget>=budget||p.forecast>=forecast)return p;
    return {...p,budget:p.budget-budget,forecast:p.forecast-forecast,
      budget_month:(p.budget-budget)/12,forecast_month:(p.forecast-forecast)/12};
  });
}
function mergeReportPlanGroup(list,ms){const ordered=[...sourcePlanRows(list)].sort((a,b)=>(+a.id||0)-(+b.id||0)),latest=ordered.at(-1),sourceRows=ordered.filter(sourceBackedPlan),fields=['budget','forecast','budget_month','forecast_month','actual_source','ly_source','lly_source'],signature=p=>fields.map(k=>p[k]??'').join('|'),uniqueSource=[...new Map(sourceRows.map(p=>[signature(p),p])).values()];let merged={...latest};if(uniqueSource.length>1){for(const field of fields){const values=uniqueSource.map(p=>p[field]).filter(v=>v!=null);merged[field]=values.length?values.reduce((s,v)=>s+(+v||0),0):null}merged.source=`${latest.source||'Contabilità'} · voci consolidate`}else if(uniqueSource.length===1){const source=uniqueSource[0];for(const field of ['actual_source','ly_source','lly_source','actual_adjustment','ly_adjustment','lly_adjustment'])if(merged[field]==null&&source[field]!=null)merged[field]=source[field]}for(const[sourceKey,adjustmentKey,year]of[['actual_source','actual_adjustment',+merged.year],['ly_source','ly_adjustment',+merged.year-1],['lly_source','lly_adjustment',+merged.year-2]])if(merged[sourceKey]!=null){const calculated=ms.filter(x=>+x.year===year&&!x.is_opening_balance&&!x.excluded&&x.movement===merged.movement&&x.group===merged.group&&x.category===merged.category).reduce((s,x)=>s+(+x.amount||0),0)+(isCashPlan(merged)?cashComponents(ms,year).net:0);merged[adjustmentKey]=+(+merged[sourceKey]-calculated).toFixed(2)}return merged}
function mergeReportPlans(rows,ms){const grouped=new Map;for(const row of rows){const key=reportPlanKey(row);if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(row)}return[...grouped.values()].map(group=>mergeReportPlanGroup(group,ms))}
// Use the editable detail lines in both views. Imported summaries may be stale.
function annualPlanRows(ms,plans,y){
  const annual=plans.filter(p=>+p.year===+y);
  const rows=new Map();
  for(const plan of mergeReportPlans(annual.filter(p=>p.scope!=='management'),ms)){
    rows.set(reportPlanKey(plan),{_key:'plan:'+plan.id,plan,details:[]});
  }
  for(const d of annual.filter(p=>p.scope==='management')){
    const identity={year:y,movement:d.movement,group:d.group,category:d.analysis_category};
    const key=reportPlanKey(identity);
    if(!rows.has(key))rows.set(key,{_key:'detail:'+d.id,plan:null,identity,details:[]});
    rows.get(key).details.push(d);
  }
  return [...rows.values()].map(row=>{
    const identity=row.plan||row.identity;
    const lines=row.details.length?row.details:[row.plan];
    const total=field=>lines.reduce((sum,d)=>sum+(+d[field]||0),0);
    return {...row,movement:identity.movement,group:identity.group,voice:identity.category,
      budget:total('budget'),forecast:total('forecast')};
  });
}
function analysisSourceRows(ms,cats,plans,y){
  const yearCats=cats.filter(c=>+c.year===+y);
  const rows=new Map();
  for(const {plan,movement,group,voice,budget,forecast} of annualPlanRows(ms,plans,y)){
    const row={...plan,year:y,movement,group,category:voice,budget,forecast};
    rows.set(reportPlanKey(row),row);
  }
  if(!rows.size)for(const c of yearCats){
    const row={year:y,movement:c.movement,group:c.group,category:c.name};
    rows.set(reportPlanKey(row),row);
  }
  for(const x of ms){
    if(+x.year!==+y||x.is_opening_balance||x.excluded||!x.category)continue;
    const movement=x.movement||(+x.amount<0?'USCITE':'ENTRATE');
    const group=x.group||yearCats.find(c=>c.name===x.category&&c.movement===movement)?.group||'ALTRE VOCI';
    const row={year:y,category:x.category,movement,group};
    const key=reportPlanKey(row);
    if(!rows.has(key))rows.set(key,row);
  }
  return [...rows.values()];
}
function analysisActualRows(ms,cats,plans,y,months=null){const yearCats=cats.filter(x=>+x.year===+y);return analysisSourceRows(ms,cats,plans,y).map(plan=>{const category=yearCats.find(x=>x.name===plan.category&&x.movement===plan.movement)||{},metrics=movementMetrics(plan,ms,y,months);return{...plan,name:plan.category,movement:plan.movement||category.movement||'ALTRO',group:plan.group||category.group||'ALTRE VOCI',actual:metrics.actual,ly:metrics.ly,lly:metrics.lly,cash:isCashPlan(plan)?metrics.cash:null}})}
function actualRowsByCategory(rows,movement){const totals=new Map;rows.filter(x=>x.movement===movement).forEach(x=>totals.set(x.name,(totals.get(x.name)||0)+x.actual));return[...totals.entries()]}
async function normalizeCategories(cats){const seen=new Set;for(const c of cats){const parts=[...new Set(String(c.keywords||'').split(';').filter(k=>k.trim()))],unique=parts.filter(k=>{const key=`${c.year}|${c.movement}|${k.toLowerCase()}`;if(seen.has(key))return false;seen.add(key);return true});if(parts.length&&!unique.length){await del('categories',c.id);continue}const first=unique.shift()||'';if(String(c.keywords||'')!==first)await put('categories',{...c,keywords:first});for(const keyword of unique){const copy={...c,keywords:keyword};delete copy.id;await put('categories',copy)}}}
async function reclassifyYear(year,cats){const movements=await all('movements'),yearCats=cats.filter(c=>+c.year===+year),targets=movements.filter(x=>+x.year===+year&&!x.is_opening_balance&&x.classification_mode!=='manuale');let updated=0;for(const x of targets){const category=classifyMovement(x,yearCats),rule=yearCats.find(c=>c.name===category&&c.movement===((+x.amount||0)<0?'USCITE':'ENTRATE'));if(x.category!==category||x.group!==(rule?.group||'')){x.category=category;x.group=rule?.group||'';x.classification_mode='regola';await put('movements',x);updated++}}return{processed:targets.length,updated}}
async function renamePlanReferences(oldDef,newDef,year){const plans=await all('plans');let matched=false;for(const p of plans){if(+p.year===+year&&p.movement===oldDef.movement&&p.group===oldDef.group){
  const field=p.scope==='management'?'analysis_category':'category';
  if(p[field]!==oldDef.name)continue;
  await put('plans',{...p,movement:newDef.movement,group:newDef.group,[field]:newDef.name});matched=true}}if(!matched&&plans.some(p=>+p.year===+year&&p.scope!=='management')&&!plans.some(p=>+p.year===+year&&p.scope!=='management'&&p.movement===newDef.movement&&p.group===newDef.group&&p.category===newDef.name))await put('plans',{scope:'analysis',year:+year,movement:newDef.movement,group:newDef.group,category:newDef.name,budget:0,forecast:0,actual_adjustment:0,ly_adjustment:0,lly_adjustment:0,source:'app'})}

async function migrateCashLogic(ms){const plans=await all('plans');for(const p of plans){if(!isCashPlan(p)||p.cash_logic_v5)continue;const next={...p,cash_logic_v5:true};for(const [sourceKey,adjustmentKey,year] of [['actual_source','actual_adjustment',+p.year],['ly_source','ly_adjustment',+p.year-1],['lly_source','lly_adjustment',+p.year-2]])if(p[sourceKey]!=null){const raw=ms.filter(x=>+x.year===year&&!x.is_opening_balance&&x.category===p.category).reduce((s,x)=>s+(+x.amount||0),0);next[adjustmentKey]=+(+p[sourceKey]-raw-cashComponents(ms,year).net).toFixed(2)}await put('plans',next)}}
async function ensureRuleMigration(){const meta=await all('meta');if(meta.some(x=>x.key==='classification-rules-v5'))return;let cats=await all('categories');await normalizeCategories(cats);cats=await all('categories');const movements=await all('movements'),years=[...new Set(movements.map(x=>+x.year).filter(Boolean))];for(const year of years)await reclassifyYear(year,cats);await migrateCashLogic(await all('movements'));await put('meta',{key:'classification-rules-v5',completedAt:new Date().toISOString()})}
async function ensureSearchFieldsMigration(){const meta=await all('meta');if(meta.some(x=>x.key==='classification-search-fields-v6'))return;const[movements,cats]=await Promise.all([all('movements'),all('categories')]);for(const movement of movements.filter(x=>!x.is_opening_balance&&x.classification_mode!=='manuale')){const category=classifyMovement(movement,cats),rule=cats.find(c=>+c.year===+movement.year&&c.name===category&&c.movement===((+movement.amount||0)<0?'USCITE':'ENTRATE'));if(movement.category!==category||movement.group!==(rule?.group||''))await put('movements',{...movement,category,group:rule?.group||'',classification_mode:'regola'})}await put('meta',{key:'classification-search-fields-v6',completedAt:new Date().toISOString()})}
async function normalizeBlankBanks(){const movements=await all('movements');let updated=0;for(const movement of movements)if(!String(movement.bank||'').trim()){await put('movements',{...movement,bank:'ISP'});updated++}return updated}
const defaultChildPlans={2019:[-400,-400],2020:[-850,-250],2021:[-810,-1310],2022:[-1020,-1600],2023:[-1000,-1945],2024:[-2190,-2330],2025:[-2500,-1990],2026:[-1845,-1170]};
const defaultChildCategory={movement:'USCITE',group:'FIGLI',name:'VARIE FIGLI',keywords:'_VARIE FIGLI_',description:'Associazione storica dal file Contabilità',source:'DB ANALISI_Consolidato'};
const defaultMigrationKeys=new Set(['classification-rules-v5','classification-search-fields-v6','varie-figli-source-v7','historical-report-reconciliation-v8','movement-actual-source-v9']);
function isStarterArchive(records){
  if(records.movements.length||records.loans.length||records.meta.some(record=>!defaultMigrationKeys.has(record.key)))return false;
  const matches=(record,defaults)=>{
    const {id,...data}=record;
    return Object.keys(data).length===Object.keys(defaults).length&&Object.keys(defaults).every(key=>data[key]===defaults[key]);
  };
  return records.categories.every(record=>Object.hasOwn(defaultChildPlans,record.year)&&matches(record,{...defaultChildCategory,year:record.year}))&&
    records.plans.every(record=>{
      if(!Object.hasOwn(defaultChildPlans,record.year))return false;
      const [budget,forecast]=defaultChildPlans[record.year];
      return matches(record,{scope:'analysis',year:record.year,movement:'USCITE',group:'FIGLI',category:'VARIE FIGLI',budget,forecast,actual_adjustment:0,ly_adjustment:0,lly_adjustment:0,source:'BUDGET-FRCST (Year) · Contabilità'});
    });
}

async function ensureVarieFigliMigration(){const meta=await all('meta');if(meta.some(x=>x.key==='varie-figli-source-v7'))return;const planValues=defaultChildPlans;let[cats,plans,movements]=await Promise.all([all('categories'),all('plans'),all('movements')]);for(const year of Object.keys(planValues).map(Number)){const existing=cats.find(c=>+c.year===year&&String(c.movement).toUpperCase()==='USCITE'&&String(c.group).toUpperCase()==='FIGLI'&&String(c.name).toUpperCase()==='VARIE FIGLI');if(existing){if(existing.movement!=='USCITE'||existing.group!=='FIGLI'||existing.name!=='VARIE FIGLI'||existing.keywords!=='_VARIE FIGLI_')await put('categories',{...existing,movement:'USCITE',group:'FIGLI',name:'VARIE FIGLI',keywords:'_VARIE FIGLI_',description:existing.description||'Associazione storica dal file Contabilità'})}else await put('categories',{year,...defaultChildCategory});cats=await all('categories');if(!plans.some(p=>+p.year===year&&p.scope!=='management'&&String(p.movement).toUpperCase()==='USCITE'&&String(p.group).toUpperCase()==='FIGLI'&&String(p.category).toUpperCase()==='VARIE FIGLI')){const[budget,forecast]=planValues[year];await put('plans',{scope:'analysis',year,movement:'USCITE',group:'FIGLI',category:'VARIE FIGLI',budget,forecast,actual_adjustment:0,ly_adjustment:0,lly_adjustment:0,source:'BUDGET-FRCST (Year) · Contabilità'});plans=await all('plans')}}let updated=0;for(const movement of movements){const text=`${movement.causale||''} ${movement.extended_description||movement.description||''} ${movement.combined||''} ${movement.source_category||''}`.toUpperCase();if(+movement.amount<0&&text.includes('_VARIE FIGLI_')&&movement.classification_mode!=='manuale'&&(movement.category!=='VARIE FIGLI'||movement.group!=='FIGLI')){await put('movements',{...movement,category:'VARIE FIGLI',group:'FIGLI',classification_mode:'storico'});updated++}}await put('meta',{key:'varie-figli-source-v7',completedAt:new Date().toISOString(),updatedMovements:updated,sourceRows:140})}
async function ensureHistoricalReportMigration(){const meta=await all('meta');if(meta.some(x=>x.key==='historical-report-reconciliation-v8'))return;let[plans,movements]=await Promise.all([all('plans'),all('movements')]),groups=new Map,mergedPlans=0,removedPlans=0;for(const plan of plans.filter(p=>p.scope!=='management')){const key=reportPlanKey(plan);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(plan)}for(const group of groups.values())if(group.length>1){const merged=mergeReportPlanGroup(group,movements),canonical=[...group].sort((a,b)=>(+a.id||0)-(+b.id||0)).at(-1);await put('plans',{...merged,id:canonical.id});for(const plan of group)if(plan.id!==canonical.id){await del('plans',plan.id);removedPlans++}mergedPlans++}await put('meta',{key:'historical-report-reconciliation-v8',completedAt:new Date().toISOString(),mergedPlans,removedPlans,source:'BUDGET-FRCST (Year) · Contabilità'})}
async function ensureMovementActualMigration(){const meta=await all('meta');if(meta.some(x=>x.key==='movement-actual-source-v9'))return;let[plans,movements]=await Promise.all([all('plans'),all('movements')]),restoredMovements=0,restoredPlans=0;for(const movement of movements)if(movement.exclusion_reason==='Fuori dal prospetto BUDGET-FRCST (Year) del file Contabilità'){const{exclusion_reason,...restored}=movement;await put('movements',{...restored,excluded:false});restoredMovements++}for(const plan of plans)if(plan.report_excluded&&String(plan.category||'').toUpperCase()==='USCITE STRAORDINARIE'){const{report_excluded,...restored}=plan;await put('plans',restored);restoredPlans++}await put('meta',{key:'movement-actual-source-v9',completedAt:new Date().toISOString(),restoredMovements,restoredPlans,source:'MOVIMENTI'})}
async function recalculateAndRender(year){let latest=await all('categories');await normalizeCategories(latest);latest=await all('categories');const plansUpdated=0,result=await reclassifyYear(year,latest);await refreshYears();await render();return{plansUpdated,...result}}
function table(id,cols,rows){let st=sort[id],v=[...rows];if(st)v.sort((a,b)=>((a[st.k]??'')<(b[st.k]??'')?-1:(a[st.k]??'')>(b[st.k]??'')?1:0)*st.d);return `<div class="tablewrap"><table data-table="${id}"><thead><tr>${cols.map(c=>`<th data-k="${c.k}" class="${c.num?'num ':''}${c.head||''}">${c.l} ${st?.k===c.k?(st.d>0?'▲':'▼'):'↕'}</th>`).join('')}</tr></thead><tbody>${v.map(r=>`<tr>${cols.map(c=>`<td class="${c.num?'num ':''}${c.cls||''}">${c.r?c.r(r[c.k],r):esc(r[c.k]??'–')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`}function bindTable(id,draw){document.querySelectorAll(`[data-table="${id}"] th`).forEach(h=>h.onclick=()=>{let o=sort[id];sort[id]={k:h.dataset.k,d:o?.k===h.dataset.k?-o.d:1};draw()})}
function modal(title,body){$('#modal').innerHTML=`<div class="modal-bg"><div class="modal-box"><div class="section-head"><h2>${title}</h2><button data-close>Chiudi</button></div>${body}</div></div>`;$('[data-close]').onclick=closeModal;$('.modal-bg').onclick=e=>e.target===e.currentTarget&&closeModal();const save=$('.modal-box form button.primary');if(save){save.type='button';save.onclick=()=>{const form=save.form;if(form.reportValidity())form.dispatchEvent(new Event('submit',{cancelable:true}))}}queueMicrotask(()=>{const box=$('.modal-box');if(box)enhanceSelects(box)})}function closeModal(){closeSmartSelects();$('#modal').querySelectorAll('select').forEach(select=>select._smartMenu?.remove());$('#modal').innerHTML=''}
const mobileLayout=matchMedia('(max-width:900px)');
const mobileMenuButton=$('#open-mobile-menu');
const mobileBar=$('.mobile-tabs');

function setMobileMenu(open,restoreFocus=true){
  if(!mobileLayout.matches)open=false;
  const wasOpen=mobileMenuButton.getAttribute('aria-expanded')==='true';
  if(wasOpen===open)return;
  closeSmartSelects();
  mobileMenuButton.setAttribute('aria-expanded',String(open));
  document.body.classList.toggle('mobile-menu-open',open);
  $('#mobile-backdrop').hidden=!open;
  $('main').inert=open;
  mobileBar.inert=open;
  if(open)$('#close-mobile-menu').focus();
  else if(restoreFocus&&mobileLayout.matches)mobileMenuButton.focus();
}

function navigateTo(nextPage){
  const fromMenu=mobileMenuButton.getAttribute('aria-expanded')==='true';
  setMobileMenu(false,false);
  page=nextPage;
  const update=render();
  if(fromMenu)$('#title').focus();
  return update;
}

function renderNav(){
  const navButton=([id,label],extra='')=>
    `<button type="button" class="nav ${extra} ${page===id?'active':''}" data-page="${id}" ${page===id?'aria-current="page"':''}>${label}</button>`;
  $('#nav').innerHTML=Object.entries(navs).map(([group,items])=>
    `<div class="group">${group}</div>`+items.map(item=>navButton(item)).join('')
  ).join('')+navButton(logicNav,'nav-logic');
  mobileBar.querySelectorAll('[data-page]').forEach(button=>{
    if(button.dataset.page===page)button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  });
  mobileMenuButton.classList.toggle('section-active',!mobileBar.querySelector('[aria-current="page"]'));
}

$('#nav').onclick=mobileBar.onclick=event=>{
  const button=event.target.closest('[data-page]');
  if(button)navigateTo(button.dataset.page);
};
mobileMenuButton.onclick=()=>setMobileMenu(true);
$('#close-mobile-menu').onclick=$('#mobile-backdrop').onclick=()=>setMobileMenu(false);
mobileLayout.addEventListener('change',()=>{
  setMobileMenu(false,false);
  if(db&&page==='movimenti')render();
  else enhanceSelects($('.actions'));
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&mobileMenuButton.getAttribute('aria-expanded')==='true'){
    event.preventDefault();
    setMobileMenu(false);
  }
});

async function saldo(ms,cats,plans,y){
  const ys=ms.filter(x=>+x.year===y&&!x.excluded),through=ms.filter(x=>+x.year<=y&&!x.excluded),latest=[...through].sort((a,b)=>String(a.accounting_date).localeCompare(String(b.accounting_date))).pop();
  const available=through.filter(x=>String(x.bank).toUpperCase()!=='CASH').reduce((s,x)=>s+(+x.amount||0),0),monthly=Array.from({length:12},(_,i)=>ys.filter(x=>+x.month===i+1&&!x.is_opening_balance).reduce((s,x)=>s+ +x.amount,0)+cashComponents(ms,y,[i+1]).net),accounts={};
  through.forEach(x=>{if(x.bank&&String(x.bank).toUpperCase()!=='CASH')accounts[x.bank]=(accounts[x.bank]||0)+ +x.amount});
  const reportMonths=Array.from({length:12},(_,i)=>i+1),actualRows=analysisActualRows(ms,cats,plans,y,reportMonths),expenseRows=actualRowsByCategory(actualRows,'USCITE'),incomeRows=actualRowsByCategory(actualRows,'ENTRATE'),expenseActual=expenseRows.reduce((sum,x)=>sum+x[1],0),expenseTotal=Math.abs(expenseActual),incomeActual=incomeRows.reduce((sum,x)=>sum+x[1],0),incomeTotal=Math.abs(incomeActual),cashFlowNet=incomeActual+expenseActual,forecastDelta=actualRows.reduce((sum,row)=>sum+(+row.forecast||0)-(+row.actual||0),0),nextYearStart=available+forecastDelta;
  const top=expenseRows.filter(x=>x[1]<0).sort((a,b)=>a[1]-b[1]).slice(0,8),incomeTop=incomeRows.filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]).slice(0,8);
  const bankLead=Object.entries(accounts).sort((a,b)=>b[1]-a[1])[0],incomeLead=incomeTop[0],expenseLead=top[0];
  const positiveMonths=monthly.filter(v=>v>0).length,expenseToIncome=incomeTotal>0?`${(expenseTotal/incomeTotal*100).toLocaleString('it-IT',{maximumFractionDigits:1})}%`:'–';
  $('#app').innerHTML=`<div class="kpis overview-kpis"><div class="card kpi kpi-basic"><small>Saldo disponibile</small><strong class="${available<0?'bad':'good'}">${money(available)}</strong><div class="kpi-details"><div class="kpi-detail-row"><span>Conti bancari</span><b>${Object.keys(accounts).length.toLocaleString('it-IT')}</b></div><div class="kpi-detail-row"><span>Banca principale</span><b title="${esc(bankLead?.[0]||'–')}">${esc(bankLead?.[0]||'–')} · ${bankLead?money(bankLead[1]):'–'}</b></div></div></div><div class="card kpi kpi-basic"><small>Entrate</small><strong class="good">${money(incomeActual)}</strong><div class="kpi-details"><div class="kpi-detail-row"><span>Voci attive</span><b>${incomeRows.filter(x=>x[1]>0).length}</b></div><div class="kpi-detail-row"><span title="${esc(incomeLead?.[0]||'Nessuna voce')}">Top · ${esc(incomeLead?.[0]||'–')}</span><b>${incomeLead?money(incomeLead[1]):'–'}</b></div></div></div><div class="card kpi kpi-basic"><small>Uscite</small><strong class="bad">${money(expenseActual)}</strong><div class="kpi-details"><div class="kpi-detail-row"><span>Voci attive</span><b>${expenseRows.filter(x=>x[1]<0).length}</b></div><div class="kpi-detail-row"><span title="${esc(expenseLead?.[0]||'Nessuna voce')}">Top · ${esc(expenseLead?.[0]||'–')}</span><b>${expenseLead?money(expenseLead[1]):'–'}</b></div></div></div><div class="card kpi kpi-basic"><small>Cash flow netto</small><strong class="${cashFlowNet<0?'bad':cashFlowNet>0?'good':''}">${money(cashFlowNet)}</strong><div class="kpi-details"><div class="kpi-detail-row"><span>Mesi positivi</span><b>${positiveMonths}/12</b></div><div class="kpi-detail-row"><span>Uscite / entrate</span><b>${expenseToIncome}</b></div></div></div><div class="card kpi kpi-projection"><span class="projection-eyebrow">PROIEZIONE · ${y+1}</span><small>SALDO INIZIO ANNO NUOVO</small><strong class="${nextYearStart<0?'bad':nextYearStart>0?'good':''}">${money(nextYearStart)}</strong><div class="projection-detail">Saldo disponibile: ${money(available)}</div><div class="projection-detail">+ Totale Δ Actual vs FRCST: ${money(forecastDelta)}</div><div class="projection-note">Proiezione su tutti i 12 mesi del ${y}</div></div></div><div class="grid"><div class="card span2"><div class="section-head"><h2>Cash flow mensile</h2><span class="muted">Valori in euro · seleziona una colonna per il dettaglio</span></div>${cashFlowChart(monthly,y)}</div><section class="card span2 trend" id="trend"></section><div class="card"><h2>Saldi per banca</h2>${Object.entries(accounts).map(x=>`<p class="section-head"><span>${esc(x[0])}</span><b class="${x[1]<0?'bad':'good'}">${money(x[1])}</b></p>`).join('')||'<div class="empty">Nessun dato</div>'}</div><div class="card"><h2>Archivio</h2><p class="section-head"><span>Movimenti ${y}</span><b>${ys.length.toLocaleString('it-IT')}</b></p><p class="section-head"><span>Ultimo movimento</span><b>${esc(latest?.accounting_date||'–')}</b></p></div><div class="card"><h2>Principali uscite</h2>${donutChart(top,expenseTotal,'red')}${top.length?top.map(x=>`<p class="section-head"><span>${esc(x[0])}</span><b class="bad">${money(x[1])}</b></p>`).join(''):'<div class="empty">Nessun dato</div>'}</div><div class="card"><h2>Principali entrate</h2>${donutChart(incomeTop,incomeTotal,'green')}${incomeTop.map(x=>`<p class="section-head"><span>${esc(x[0])}</span><b class="good">${money(x[1])}</b></p>`).join('')||'<div class="empty">Nessun dato</div>'}</div></div>`;
  Analytics.mount($('#trend'),ms,y,actualRows);
}
function yearThermometer(ms,y){const latest=ms.filter(x=>+x.year===+y&&!x.excluded&&!x.is_opening_balance&&x.accounting_date).sort((a,b)=>String(a.accounting_date).localeCompare(String(b.accounting_date))).pop();if(!latest)return`<div class="year-thermometer empty-thermometer"><div><b>Tempo residuo dell'anno</b><small>Nessun movimento disponibile per il ${y}</small></div></div>`;const parts=String(latest.accounting_date).slice(0,10).split('-').map(Number),date=Date.UTC(parts[0],parts[1]-1,parts[2]),start=Date.UTC(y,0,1),days=(Date.UTC(y+1,0,1)-start)/86400000,day=Math.min(days,Math.max(1,Math.floor((date-start)/86400000)+1)),remaining=days-day,pct=remaining/days*100,label=pct.toLocaleString('it-IT',{minimumFractionDigits:1,maximumFractionDigits:1});return`<div class="year-thermometer"><div class="thermometer-head"><div><b>Tempo residuo fino al 31/12/${y}</b><small>Calcolato sull'ultimo movimento del ${esc(latest.accounting_date)}</small></div><strong>${label}%</strong></div><div class="thermometer-visual" role="meter" aria-label="Tempo residuo dell'anno" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct.toFixed(1)}"><span class="thermometer-bulb"></span><span class="thermometer-track"><span class="thermometer-fill" style="width:${pct.toFixed(3)}%"></span></span></div></div>`}
async function planning(ms,cats,plans,y){
  const planningScroll=scrollSnapshot();
  const selectedMonths=[...planningMonths].sort((a,b)=>a-b),monthLabels=['Gen','Feb','Mar','Apr','Mag','Giu','Lug','Ago','Set','Ott','Nov','Dic'];
  const rows=Analytics.plan(analysisActualRows(ms,cats,plans,y,selectedMonths),Analytics.periods(ms,y),selectedMonths);
  const sumRows=list=>({budget:list.reduce((s,x)=>s+x.budget,0),forecast:list.reduce((s,x)=>s+x.forecast,0),actual:list.reduce((s,x)=>s+x.actual,0),ly:list.reduce((s,x)=>s+x.ly,0),lly:list.reduce((s,x)=>s+x.lly,0)});
  const planAmount=n=>Math.round(n*100)%100?amountCents(n):amount(n);
  const values=(row,movement='')=>{const delta=Math.round((row.forecast-row.actual)*100)/100,pct=row.forecast?delta/Math.abs(row.forecast)*100:null,tone=!movement&&delta!==0?(delta>0?'positive-total':'alert-delta'):Analytics.adverse(movement,delta)?'alert-delta':'neutral-delta';const income=value=>movement==='ENTRATE'&&value>0?'income-value':'';return`<td class="num ${income(row.budget)}">${planAmount(row.budget)}</td><td class="num ${income(row.forecast)}">${planAmount(row.forecast)}</td><td class="num actual-col ${income(row.actual)}">${amount(row.actual)}</td><td class="num variance"><span class="${tone}">${delta>=0.005?"+":""}${Math.round(delta*100)%100?moneyCents(delta):money(delta||0)}</span></td><td class="num variance"><span class="${tone}">${pct===null?'–':`${pct>0?'+':''}${pct.toLocaleString('it-IT',{maximumFractionDigits:1})}%`}</span></td><td class="num ${income(row.ly)}">${amount(row.ly)}</td><td class="num ${income(row.lly)}">${amount(row.lly)}</td>`};
  let body='';
  for(const movement of [...new Set(rows.map(x=>x.movement))]){
    const movementRows=rows.filter(x=>x.movement===movement),movementKey=movement.replace(/[^a-z0-9]/gi,'_');
    const expanded=expandedPlanningMovements.has(movement);body+=`<tr class="movement-row"><td><button class="toggle-plan" data-movement="${movementKey}" data-movement-name="${esc(movement)}">${expanded?'−':'+'}</button>${esc(movement)}</td>${values(sumRows(movementRows),movement)}</tr>`;
    for(const group of [...new Set(movementRows.map(x=>x.group))]){
      const groupRows=movementRows.filter(x=>x.group===group),groupKey=`${movementKey}_${group.replace(/[^a-z0-9]/gi,'_')}`;
      const groupExpanded=expanded&&expandedPlanningGroups.has(groupKey);body+=`<tr class="group-row ${expanded?'':'hidden-row'} movement-${movementKey}"><td><button class="toggle-plan" data-group="${groupKey}">${groupExpanded?'−':'+'}</button>${esc(group)}</td>${values(sumRows(groupRows),movement)}</tr>`;
      body+=groupRows.map(row=>`<tr class="category-row ${groupExpanded?'':'hidden-row'} group-${groupKey}"><td><button class="category-link" data-category-detail="${esc(row.name)}" data-detail-movement="${esc(row.movement)}" data-detail-group="${esc(row.group)}" data-cash-expenses="${row.cash?.cashExpenses||0}" data-withdrawals="${row.cash?.withdrawals||0}">${esc(row.name)}</button></td>${values(row,movement)}</tr>`).join('');
    }
  }
  body+=`<tr class="grand-row"><td>TOTALE GENERALE</td>${values(sumRows(rows))}</tr>`;
  $('#app').innerHTML=`<div class="card planning-page">${yearThermometer(ms,y)}<div class="month-filter-panel"><div><b>Periodo di analisi</b><small>${selectedMonths.length} ${selectedMonths.length===1?'mese selezionato':'mesi selezionati'} · ${selectedMonths.length?'Budget e Forecast · pesi mensili LY e LLY':'Seleziona un mese o premi Tutti'}</small></div><div class="month-filter-actions"><button id="all-planning-months" aria-pressed="${selectedMonths.length===12}" class="${selectedMonths.length===12?'active':''}">Tutti</button>${monthLabels.map((label,i)=>`<button aria-pressed="${planningMonths.has(i+1)}" class="month-filter ${planningMonths.has(i+1)?'active':''}" data-planning-month="${i+1}">${label}</button>`).join('')}</div></div><p class="mobile-table-hint">Scorri a lato per risultati, scostamenti e storico.</p><div class="tablewrap planning-table"><table><colgroup><col style="width:29%"><col style="width:10%"><col style="width:10%"><col style="width:10%"><col style="width:12%"><col style="width:10%"><col style="width:9%"><col style="width:10%"></colgroup><thead><tr><th rowspan="2">Struttura del prospetto</th><th colspan="2" class="head-plan">Pianificazione</th><th colspan="3" class="head-actual">Risultati e scostamenti</th><th colspan="2" class="head-history">Storico</th></tr><tr><th class="head-plan">Budget</th><th class="head-plan">Forecast</th><th class="head-actual">Actual</th><th class="head-actual">Δ Actual vs FRCST</th><th class="head-actual">Δ Actual vs FRCST %</th><th class="head-history">LY</th><th class="head-history">LLY</th></tr></thead><tbody>${body}</tbody></table></div></div>`;
  document.querySelectorAll('[data-planning-month]').forEach(button=>button.onclick=()=>{const month=+button.dataset.planningMonth;if(planningMonths.has(month)){planningMonths.delete(month)}else planningMonths.add(month);planning(ms,cats,plans,y)});$('#all-planning-months').onclick=()=>{planningMonths=new Set(planningMonths.size===12?[]:Analytics.yearMonths);planning(ms,cats,plans,y)};
  document.querySelectorAll('[data-movement]').forEach(button=>button.onclick=()=>{const movement=button.dataset.movementName;if(expandedPlanningMovements.has(movement))expandedPlanningMovements.delete(movement);else expandedPlanningMovements.add(movement);planning(ms,cats,plans,y)});
  document.querySelectorAll('[data-group]').forEach(button=>button.onclick=()=>{const group=button.dataset.group;if(expandedPlanningGroups.has(group))expandedPlanningGroups.delete(group);else expandedPlanningGroups.add(group);planning(ms,cats,plans,y)});
  document.querySelectorAll('[data-category-detail]').forEach(button=>button.onclick=()=>movementDetail(button.dataset.categoryDetail,button.dataset.detailMovement,button.dataset.detailGroup,ms,y,{cashExpenses:+button.dataset.cashExpenses||0,withdrawals:+button.dataset.withdrawals||0},selectedMonths));
  restoreScroll(planningScroll);
}
function movementDetail(category,movement,group,ms,y,cash={},months=null){const rows=ms.filter(x=>+x.year===y&&!x.is_opening_balance&&!x.excluded&&monthSelected(x,months)&&x.movement===movement&&x.group===group&&x.category===category).sort((a,b)=>String(b.accounting_date).localeCompare(String(a.accounting_date))),cols=[{k:'accounting_date',l:'Data movimento'},{k:'bank',l:'Banca'},{k:'extended_description',l:'Descrizione',r:(v,r)=>esc(v||r.description||r.causale||'')},{k:'amount',l:'Importo',num:1,r:amount},{k:'note',l:'Note'}],cashNote=cash.cashExpenses||cash.withdrawals?`<p class="reconciliation-note"><b>Componente CASH:</b> spese CASH ${money(cash.cashExpenses)} − PRELEVAMENTI ${money(cash.withdrawals)} = <b>${money(cash.cashExpenses-cash.withdrawals)}</b></p>`:'';modal(`${category} · ${rows.length} movimenti`,`${cashNote}${rows.length?table('category-detail',cols,rows):'<div class="empty">Nessun movimento per questa voce</div>'}`)}
function planForm(category,p,y){modal(`Pianificazione · ${category}`,`<form id="form" class="form"><label>Budget<input name="budget" type="number" step="1" value="${p?.budget||0}"></label><label>Forecast<input name="forecast" type="number" step="1" value="${p?.forecast||0}"></label><label class="wide">Note<textarea name="notes">${esc(p?.notes||'')}</textarea></label><button class="primary wide">Salva</button></form>`);$('#form').onsubmit=async e=>{e.preventDefault();if(!await confirmChange('Conferma pianificazione',`Applicare le modifiche a ${category}?`,'Salva'))return;let x=Object.fromEntries(new FormData(e.target));await put('plans',{...(p||{}),category,year:y,budget:+x.budget,forecast:+x.forecast,notes:x.notes});closeModal();render();toast('Pianificazione salvata')}}
async function actual(ms,cats,plans,y){let names=[...new Set(cats.filter(x=>+x.year===y).map(x=>x.name))],rows=names.map(name=>{let m=cats.find(x=>x.name===name),sum=yr=>ms.filter(x=>+x.year===yr&&x.category===name).reduce((s,x)=>s+ +x.amount,0),p=plans.find(x=>+x.year===y&&x.category===name)||{},a=sum(y);return{movement:m?.movement||'',group:m?.group||'',name,budget:+p.budget||0,forecast:+p.forecast||0,actual:a,ly:sum(y-1),lly:sum(y-2),vb:a-(+p.budget||0),vf:a-(+p.forecast||0)}}),cols=[{k:'movement',l:'Movimento'},{k:'group',l:'Gruppo'},{k:'name',l:'Voce'},{k:'budget',l:'Budget',num:1,r:amount},{k:'forecast',l:'Forecast',num:1,r:amount},{k:'actual',l:'Actual',num:1,cls:'actual',r:amount},{k:'ly',l:'LY',num:1,r:amount},{k:'lly',l:'LLY',num:1,r:amount},{k:'vb',l:'Δ vs Budget',num:1,cls:'variance',r:(v,r)=>amount(v,'variance',r.movement)},{k:'vf',l:'Δ vs Forecast',num:1,cls:'variance',r:(v,r)=>amount(v,'variance',r.movement)}];let draw=()=>{replaceTableMarkup($('#actual-table'),table('actual',cols,rows));bindTable('actual',draw)};$('#app').innerHTML=`<div class="card"><div class="section-head"><h2>Actual vs Budget, Forecast, LY e LLY</h2></div><div id="actual-table"></div></div>`;draw()}
async function budgetPage(ms,cats,plans,y){const rows=annualPlanRows(ms,plans,y).map(r=>({...r,...movementMetrics(r.plan||r.identity,ms,y)})),maybeAmount=v=>v==null?'–':amount(v),cols=[{k:'movement',l:'Movimento'},{k:'group',l:'Gruppo'},{k:'voice',l:'Voce'},{k:'budget',l:'Budget',num:1,head:'head-plan',r:amount},{k:'forecast',l:'Forecast',num:1,head:'head-plan',r:amount},{k:'actual',l:'Actual',num:1,head:'head-actual',cls:'actual',r:maybeAmount},{k:'ly',l:'LY',num:1,head:'head-history',r:maybeAmount},{k:'lly',l:'LLY',num:1,head:'head-history',r:maybeAmount},{k:'_key',l:'Gestione',r:v=>`<button data-plan-edit="${esc(v)}">Modifica</button>`}];const findRow=key=>rows.find(r=>r._key===key),draw=()=>{replaceTableMarkup($('#budget-table'),table('budget-management',cols,rows));bindTable('budget-management',draw);document.querySelectorAll('[data-plan-edit]').forEach(b=>b.onclick=()=>planVoiceForm(findRow(b.dataset.planEdit),plans,cats,y))};$('#app').innerHTML=`<div class="card compact-page"><div class="section-head"><div><h2>Gestione Budget & Forecast</h2><p class="muted">Una riga per Movimento · Gruppo · Voce. Budget e Forecast sono i totali delle righe di dettaglio.</p></div><div class="plan-actions"><button id="create-planning-year">+ Prepara anno</button><button class="primary" id="new-plan-voice">+ Nuova riga</button></div></div><div id="budget-table"></div></div>`;$('#create-planning-year').onclick=()=>openFutureYearSetup('plans',y);$('#new-plan-voice').onclick=()=>planVoiceForm(null,plans,cats,y);draw()}
function detailEditorRow(detail={},movement='ENTRATE'){return`<div class="planning-detail-row"><label>Descrizione<input required name="detail_description" value="${esc(detail.category||detail.description||'')}"></label><label>BDG<input name="detail_budget" type="number" step="1" value="${Math.abs(+detail.budget||0)}"></label><label>FOR<input name="detail_forecast" type="number" step="1" value="${Math.abs(+detail.forecast||0)}"></label><button type="button" class="danger remove-plan-detail" title="Elimina dettaglio">×</button></div>`}
function planVoiceForm(row,plans,cats,y){const plan=row?.plan,details=row?.details?.length?row.details:[{category:row?.voice||'',budget:plan?.budget||0,forecast:plan?.forecast||0}],groups=[...new Set(cats.filter(c=>+c.year===y).map(c=>c.group).filter(Boolean))],voices=[...new Set(cats.filter(c=>+c.year===y).map(c=>c.name).filter(Boolean))];modal(row?'Modifica riga Budget & Forecast':'Nuova riga Budget & Forecast',`<form id="plan-voice-form" class="form planning-form"><label>Movimento<select required name="movement"><option>ENTRATE</option><option>USCITE</option></select></label><label>Gruppo<input required name="group" list="planning-groups" value="${esc(row?.group||'')}"><datalist id="planning-groups">${groups.map(x=>`<option value="${esc(x)}">`).join('')}</datalist></label><label class="wide">Voce<input required name="voice" list="planning-voices" value="${esc(row?.voice||'')}"><datalist id="planning-voices">${voices.map(x=>`<option value="${esc(x)}">`).join('')}</datalist></label><div class="wide planning-details-head"><div><b>Righe di dettaglio</b><small> Descrizione, Budget e Forecast</small></div><button type="button" id="add-plan-detail">+ Aggiungi dettaglio</button></div><div class="wide planning-details" id="planning-details">${details.map(d=>detailEditorRow(d,row?.movement)).join('')}</div><label class="wide">Note<textarea name="notes" rows="3">${esc(plan?.notes||row?.details?.find(x=>x.notes)?.notes||'')}</textarea></label><div class="wide category-form-actions">${row?'<button type="button" class="danger" id="delete-plan-voice">Elimina riga</button>':'<span></span>'}<button class="primary">Salva Budget & Forecast</button></div></form>`);const form=$('#plan-voice-form');form.movement.value=row?.movement||'ENTRATE';const bindRemove=()=>document.querySelectorAll('.remove-plan-detail').forEach(b=>b.onclick=()=>{if(document.querySelectorAll('.planning-detail-row').length>1)b.closest('.planning-detail-row').remove();else toast('Mantieni almeno una riga di dettaglio')});bindRemove();$('#add-plan-detail').onclick=()=>{$('#planning-details').insertAdjacentHTML('beforeend',detailEditorRow());bindRemove()};if(row)$('#delete-plan-voice').onclick=()=>deletePlanVoice(row);form.onsubmit=async e=>{e.preventDefault();const values=Object.fromEntries(new FormData(form)),movement=values.movement,group=values.group.trim(),voice=values.voice.trim(),sign=movement==='USCITE'?-1:1,detailRows=[...document.querySelectorAll('.planning-detail-row')].map(el=>({description:el.querySelector('[name=detail_description]').value.trim(),budget:sign*Math.abs(+el.querySelector('[name=detail_budget]').value||0),forecast:sign*Math.abs(+el.querySelector('[name=detail_forecast]').value||0)})).filter(x=>x.description);if(!detailRows.length){toast('Inserisci almeno una riga di dettaglio');return}if(!await confirmChange(row?'Conferma modifica':'Conferma creazione',`Applicare Budget e Forecast per ${movement} · ${group} · ${voice}?`,'Salva'))return;for(const d of row?.details||[])await del('plans',d.id);const budget=detailRows.reduce((s,x)=>s+x.budget,0),forecast=detailRows.reduce((s,x)=>s+x.forecast,0),next={...(plan||{}),scope:'analysis',year:y,movement,group,category:voice,budget,forecast,notes:values.notes,source:plan?.source||'app'};const analysisId=await put('plans',next);for(const d of detailRows)await put('plans',{scope:'management',year:y,movement,group,analysis_category:voice,category:d.description,budget:d.budget,forecast:d.forecast,notes:values.notes,source:'app',parent_plan_id:analysisId});closeModal();render();toast('Budget e Forecast salvati')}}
function deletePlanVoice(row){modal('Elimina riga Budget & Forecast',`<p>Vuoi eliminare <b>${esc(row.movement)} · ${esc(row.group)} · ${esc(row.voice)}</b> e tutte le sue righe di dettaglio?</p><div class="toolbar"><button class="danger" id="confirm-plan-delete">Elimina</button><button id="cancel-plan-delete">Annulla</button></div>`);$('#cancel-plan-delete').onclick=closeModal;$('#confirm-plan-delete').onclick=async()=>{for(const d of row.details||[])await del('plans',d.id);if(row.plan?.id)await del('plans',row.plan.id);closeModal();render();toast('Riga eliminata')}}
function movementForm(x,ms,cats,y){let banks=[...new Set(ms.map(r=>r.bank).filter(Boolean))];for(let b of['MPS','ISP','CASH'])if(!banks.includes(b))banks.push(b);modal(x?'Modifica movimento':'Nuovo movimento',`<form id="movement-form" class="form"><label>Banca<select name="bank">${banks.map(b=>`<option>${esc(b)}</option>`).join('')}</select></label><label>Importo<input required name="amount" type="number" step="0.01" value="${x?.amount||0}"></label><label>Data movimento<div class="date-input"><input required name="accounting_date" type="date" value="${x?.accounting_date||`${y}-01-01`}"><button type="button" data-open-date="accounting_date" aria-label="Apri calendario data movimento">📅</button></div></label><label>Data valuta<div class="date-input"><input required name="value_date" type="date" value="${x?.value_date||x?.accounting_date||`${y}-01-01`}"><button type="button" data-open-date="value_date" aria-label="Apri calendario data valuta">📅</button></div></label><label class="wide">Causale<input name="causale" value="${esc(x?.causale||'')}"></label><label class="wide">Descrizione estesa<textarea name="description" rows="3">${esc(x?.extended_description||x?.description||'')}</textarea></label><label>Voce<select name="category"><option>Da classificare</option>${cats.filter(c=>+c.year===y).map(c=>`<option>${esc(c.name)}</option>`).join('')}</select></label><label class="wide">Note<textarea name="note">${esc(x?.note||'')}</textarea></label><div class="wide category-form-actions">${x?'<button type="button" class="danger" id="delete-movement">Elimina movimento</button>':'<span></span>'}<button class="primary">Salva movimento</button></div></form>`);let f=$('#movement-form');if(x){f.bank.value=x.bank;f.category.value=x.category||'Da classificare';$('#delete-movement').onclick=async()=>{const description=x.extended_description||x.description||x.causale||'movimento selezionato';if(!await confirmChange('Conferma eliminazione',`Eliminare definitivamente il movimento del ${x.accounting_date||'–'} “${description}” per ${moneyCents(x.amount)}?`,'Elimina'))return;const button=$('#delete-movement');button.disabled=true;await del('movements',x.id);closeModal();await refreshYears();await render();toast('Movimento eliminato · Overview e report ricalcolati')}}bindDatePickers(f);f.onsubmit=async e=>{e.preventDefault();if(!await confirmChange(x?'Conferma modifica movimento':'Conferma nuovo movimento',x?'Applicare le modifiche a questo movimento?':'Inserire il nuovo movimento?','Conferma'))return;let v=Object.fromEntries(new FormData(f)),date=v.accounting_date,cat=cats.find(c=>+c.year===+date.slice(0,4)&&c.name===v.category),item={...(x||{}),...v,amount:+v.amount,credit:+v.amount>0?+v.amount:0,debit:+v.amount<0?Math.abs(+v.amount):0,extended_description:v.description,combined:`${v.causale} ${v.description}`.trim(),year:+date.slice(0,4),month:+date.slice(5,7),movement:+v.amount>=0?'ENTRATE':'USCITE',group:cat?.group||'',currency:x?.currency||'EUR',classification_mode:'manuale',excluded:false};item.fingerprint=fingerprint(item);await put('movements',item);closeModal();await refreshYears();await render();toast(x?'Movimento aggiornato · report ricalcolati':'Movimento inserito · report ricalcolati')}}
async function movements(ms,cats,y){
  let q='',pageNo=0,pageSize=250,running=0;
  const chronological=[...ms].sort((a,b)=>String(a.accounting_date).localeCompare(String(b.accounting_date))||(+a.id||0)-(+b.id||0));
  chronological.forEach(x=>{if(String(x.bank).toUpperCase()!=='CASH')running+=+x.amount||0;x.display_balance=running});
  const ordered=[...chronological].reverse(),currentBalance=chronological.length?chronological[chronological.length-1].display_balance:0;
  if(!sort.movements)sort.movements={k:'accounting_date',d:-1};
  const cols=[{k:'bank',l:'Banca',r:fullText},{k:'accounting_date',l:'Data movimento'},{k:'value_date',l:'Data valuta'},{k:'causale',l:'Causale',r:fullText},{k:'extended_description',l:'Descrizione estesa',r:(v,r)=>fullText(v||r.description)},{k:'movement',l:'Movimento',r:fullText},{k:'amount',l:'Importo',num:1,r:amountCents},{k:'display_balance',l:'Saldo progressivo',num:1,r:amountCents},{k:'category',l:'Voce app',r:(v,r)=>`<select data-cat="${r.id}" title="${esc(v||'Da classificare')}"><option>${esc(v||'Da classificare')}</option>${cats.filter(x=>+x.year===y).map(x=>`<option>${esc(x.name)}</option>`).join('')}</select>`},{k:'group',l:'Gruppo',r:fullText},{k:'note',l:'Note',r:v=>String(v||'').trim()?`<span title="${esc(v)}" aria-label="Nota presente">✓</span>`:''},{k:'id',l:'Gestione',r:(v,r)=>`<button data-edit-movement="${v}"${r.classification_mode==='manuale'?' class="manual-edit-button" title="Movimento modificato manualmente"':''}>Modifica</button>`}];
  if(mobileLayout.matches){
    const priority=['bank','accounting_date','amount','extended_description','id'];
    const rank=key=>priority.includes(key)?priority.indexOf(key):priority.length;
    cols.sort((a,b)=>rank(a.k)-rank(b.k));
  }
  const draw=()=>{const filtered=ordered.filter(x=>+x.year===y&&JSON.stringify(x).toLowerCase().includes(q)),pages=Math.max(1,Math.ceil(filtered.length/pageSize));if(pageNo>=pages)pageNo=pages-1;const rows=filtered.slice(pageNo*pageSize,(pageNo+1)*pageSize);replaceTableMarkup($('#mov-table'),table('movements',cols,rows));bindTable('movements',draw);enhanceSelects($('#mov-table'));document.querySelectorAll('[data-cat]').forEach(select=>select.onchange=async()=>{const x=ms.find(m=>m.id==select.dataset.cat),previous=x.category||'Da classificare',next=select.value;if(!await confirmChange('Conferma modifica voce',`Cambiare la voce da “${previous}” a “${next}”?`,'Modifica')){select.value=previous;select._smartSyncHandler?.();return}const cat=cats.find(c=>+c.year===y&&c.name===next);x.category=next;x.group=cat?.group||x.group;x.classification_mode='manuale';select.title=next;await put('movements',x);await render();toast('Voce aggiornata · report ricalcolati')});document.querySelectorAll('[data-edit-movement]').forEach(button=>button.onclick=()=>movementForm(ms.find(x=>x.id==button.dataset.editMovement),ms,cats,y));$('#mov-count').textContent=`${filtered.length.toLocaleString('it-IT')} movimenti`;$('#page-label').textContent=`Pagina ${pageNo+1} di ${pages}`;$('#prev').disabled=pageNo===0;$('#next').disabled=pageNo>=pages-1};
  $('#app').innerHTML=`<div class="card compact-page"><div class="section-head"><div><h2>Movimenti</h2><p class="muted">Inserisci o modifica movimenti, descrizioni, importi e note. CASH non concorre al saldo.</p></div><div class="movement-head-actions"><div class="current-balance"><small>Saldo attuale</small><strong class="${currentBalance<0?'bad':'good'}">${moneyCents(currentBalance)}</strong></div><button class="primary" id="new-movement">+ Nuovo movimento</button></div></div><div class="toolbar"><input id="search" placeholder="Cerca"><span id="mov-count"></span></div><p class="mobile-table-hint">Scorri a lato per descrizioni, modifiche e altre colonne.</p><div id="mov-table"></div><div class="toolbar"><button id="prev">← Precedente</button><span id="page-label"></span><button id="next">Successiva →</button></div></div>`;
  $('#new-movement').onclick=()=>movementForm(null,ms,cats,y);$('#search').oninput=frameDebounce(e=>{q=e.target.value.toLowerCase();pageNo=0;draw()});$('#prev').onclick=()=>{if(pageNo>0){pageNo--;draw()}};$('#next').onclick=()=>{pageNo++;draw()};draw();
}
async function categories(cats,y){
  await normalizeCategories(cats);cats=await all('categories');
  const rows=cats.filter(x=>+x.year===y),cols=[{k:'movement',l:'Movimento'},{k:'group',l:'Gruppo'},{k:'name',l:'Voce'},{k:'keywords',l:'Keyword esatta',r:v=>`<code class="keyword-exact" title="Gli spazi tra le barre fanno parte della keyword">|${esc(v)}|</code>`},{k:'name',l:'Gestione',r:(v,r)=>`<button data-edit-cat="${r.id}">Modifica</button>`}];
  const draw=()=>{replaceTableMarkup($('#cat-table'),table('categories',cols,rows));bindTable('categories',draw);document.querySelectorAll('[data-edit-cat]').forEach(button=>button.onclick=()=>categoryForm(cats.find(x=>x.id==button.dataset.editCat),y))};
  $('#app').innerHTML=`<div class="card compact-page"><div class="section-head"><div><h2>Voci dei prospetti · ${y}</h2><p class="muted">Ogni riga contiene una sola keyword. Gli spazi tra le barre | | sono parte della regola e vengono rispettati esattamente.</p></div><div class="plan-actions"><button class="primary" id="refresh-rules">↻ Aggiorna</button><button id="create-category-year">+ Prepara anno</button><button id="new-cat">+ Nuova voce</button></div></div><div id="cat-table"></div></div>`;$('#create-category-year').onclick=()=>openFutureYearSetup('categories',y);$('#new-cat').onclick=()=>categoryForm(null,y);$('#refresh-rules').onclick=async()=>{if(!await confirmChange('Conferma aggiornamento','Rielaborare movimenti, Overview e tutti i report con le regole correnti?','Aggiorna'))return;const button=$('#refresh-rules');button.disabled=true;button.textContent='Aggiornamento…';try{const result=await recalculateAndRender(y);toast(`${result.processed.toLocaleString('it-IT')} movimenti automatici rielaborati · ${result.updated.toLocaleString('it-IT')} movimenti e ${result.plansUpdated.toLocaleString('it-IT')} prospetti aggiornati · modifiche manuali preservate`)}catch(error){button.disabled=false;button.textContent='↻ Aggiorna';toast(`Aggiornamento non riuscito: ${error.message}`)}};draw();
}
function categoryForm(c,y){
  modal(c?'Modifica voce':'Nuova voce',`<form id="category-form" class="form"><label>Movimento<select name="movement"><option>ENTRATE</option><option>USCITE</option></select></label><label>Gruppo<input name="group" value="${esc(c?.group||'')}"></label><label>Voce<input required name="name" value="${esc(c?.name||'')}"></label><label class="wide">Keyword esatta<input name="keywords" value="${esc(String(c?.keywords||'').split(';')[0])}" placeholder="Una sola parola o frase"><small>Gli eventuali spazi iniziali e finali vengono salvati e usati nella ricerca.</small></label><div class="category-form-actions wide">${c?'<button type="button" id="delete-category" class="danger">Elimina voce</button>':''}<button type="button" id="save-category" class="primary">Salva</button></div></form>`);
  const form=$('#category-form');if(c)form.movement.value=c.movement;
  const save=async()=>{if(!form.elements.namedItem('name').value.trim()){toast('Inserisci il nome della voce');return}const x=Object.fromEntries(new FormData(form)),keyword=x.keywords,existing=(await all('categories')).find(row=>+row.year===y&&row.id!==c?.id&&row.movement===x.movement&&keyword.trim()&&String(row.keywords||'').toLowerCase()===keyword.toLowerCase());if(existing){toast('Keyword esatta già presente in un’altra riga');return}if(!await confirmChange(c?'Conferma modifica voce':'Conferma nuova voce',c?`Applicare le modifiche alla voce ${c.name}?`:`Creare la nuova voce ${x.name}?`,'Conferma'))return;const button=$('#save-category');button.disabled=true;try{const oldDef=c?{movement:c.movement,group:c.group,name:c.name}:null,newDef={movement:x.movement,group:x.group,name:x.name};if(c&&(oldDef.movement!==newDef.movement||oldDef.group!==newDef.group||oldDef.name!==newDef.name)){const related=(await all('categories')).filter(row=>+row.year===y&&row.movement===oldDef.movement&&row.group===oldDef.group&&row.name===oldDef.name);for(const row of related)await put('categories',{...row,movement:newDef.movement,group:newDef.group,name:newDef.name,keywords:row.id===c.id?keyword:row.keywords});await renamePlanReferences(oldDef,newDef,y)}else{await put('categories',{...(c||{}),...x,year:y,keywords:keyword});await renamePlanReferences(newDef,newDef,y)}closeModal();const result=await recalculateAndRender(y);toast(`Voce salvata · ${result.updated.toLocaleString('it-IT')} movimenti e report ricalcolati`)}catch(error){button.disabled=false;toast(`Salvataggio non riuscito: ${error.message}`)}};$('#save-category').onclick=save;form.onsubmit=e=>{e.preventDefault();save()};if(c)$('#delete-category').onclick=()=>{modal('Elimina voce',`<p>Vuoi eliminare la regola <b>${esc(c.name)}</b> con keyword <code class="keyword-exact">|${esc(c.keywords||'')}|</code>?</p><p class="muted">Movimenti, Overview e report saranno ricalcolati automaticamente.</p><div class="toolbar"><button class="danger" id="confirm-category-delete">Elimina</button><button id="cancel-category-delete">Annulla</button></div>`);$('#cancel-category-delete').onclick=closeModal;$('#confirm-category-delete').onclick=async()=>{await del('categories',c.id);const remaining=(await all('categories')).some(row=>+row.year===y&&row.movement===c.movement&&row.group===c.group&&row.name===c.name);if(!remaining){const plans=await all('plans');for(const p of plans.filter(p=>+p.year===y&&p.scope!=='management'&&p.movement===c.movement&&p.group===c.group&&p.category===c.name))await del('plans',p.id)}closeModal();const result=await recalculateAndRender(y);toast(`Voce eliminata · ${result.updated.toLocaleString('it-IT')} movimenti e report ricalcolati`)}};
}
async function loansPage(loans,ms){let filter='APERTO',lastMovement=ms.map(x=>x.accounting_date).filter(Boolean).sort().pop(),cols=[{k:'description',l:'Finanziamento',r:fullText},{k:'lender',l:'Finanziatore',r:fullText},{k:'start',l:'Attivazione'},{k:'end',l:'Scadenza'},{k:'total',l:'Rate totali',num:1},{k:'paid',l:'Rate pagate',num:1},{k:'payment',l:'Rata',num:1,r:amount},{k:'status',l:'Stato'},{k:'id',l:'Gestione',r:(v,r)=>{const note=String(r.notes??r.note??'').trim();return`<button class="loan-edit-button" data-loan="${v}"${note?` data-full-text="${esc(note)}" aria-label="Modifica finanziamento. Note: ${esc(note)}"`:' aria-label="Modifica finanziamento"'}>Modifica${note?'<span class="loan-note-indicator" aria-hidden="true"></span>':''}</button>`}}];let calc=x=>{let a=new Date(x.start),b=new Date(x.end),cutoff=new Date(lastMovement||new Date()),months=(u,v)=>Math.max(0,(v.getFullYear()-u.getFullYear())*12+v.getMonth()-u.getMonth()+1);return{...x,total:months(a,b),paid:Math.min(months(a,cutoff),months(a,b))}},draw=()=>{let rows=loans.map(calc).filter(x=>filter==='TUTTI'||x.status===filter);const total=rows.reduce((sum,loan)=>sum+(Number(loan.payment)||0),0),markup=table('loans',cols,rows).replace('</tbody>',`</tbody><tfoot><tr class="loan-total-row"><td colspan="6">TOTALE RATE MENSILI <small>· righe visualizzate</small></td><td class="num">${amount(total)}</td><td colspan="2"></td></tr></tfoot>`);replaceTableMarkup($('#loan-table'),markup);bindTable('loans',draw);document.querySelectorAll('[data-loan]').forEach(b=>b.onclick=()=>loanForm(loans.find(x=>x.id==b.dataset.loan)))};$('#app').innerHTML=`<div class="card loans-page"><div class="section-head"><div><h2>Finanziamenti</h2><p class="muted">Rate pagate calcolate fino all'ultimo movimento del ${lastMovement||'database'}.</p></div><button class="primary" id="new-loan">+ Nuovo</button></div><div class="toolbar"><label>Stato <select id="loan-filter"><option>TUTTI</option><option>APERTO</option><option>CHIUSO</option></select></label></div><div id="loan-table"></div></div>`;$('#loan-filter').value=filter;$('#loan-filter').onchange=e=>{filter=e.target.value;draw()};$('#new-loan').onclick=()=>loanForm();draw()}
function loanForm(x){modal(x?'Modifica finanziamento':'Nuovo finanziamento',`<form id="form" class="form"><label>Descrizione<input required name="description" value="${esc(x?.description||'')}"></label><label>Finanziatore<input name="lender" value="${esc(x?.lender||'')}"></label><label>Attivazione<div class="date-input"><input required type="date" name="start" value="${x?.start||''}"><button type="button" data-open-date="start" aria-label="Apri calendario attivazione">📅</button></div></label><label>Scadenza<div class="date-input"><input required type="date" name="end" value="${x?.end||''}"><button type="button" data-open-date="end" aria-label="Apri calendario scadenza">📅</button></div></label><label>Rata<input type="number" name="payment" value="${x?.payment||0}"></label><label>Stato<select name="status"><option>APERTO</option><option>CHIUSO</option></select></label><label class="wide">Note<textarea name="notes" rows="3" placeholder="Aggiungi informazioni sul finanziamento…">${esc(x?.notes??x?.note??'')}</textarea></label><button class="primary wide">Salva</button></form>`);let f=$('#form');if(x)f.status.value=x.status;bindDatePickers(f);f.onsubmit=async e=>{e.preventDefault();if(!await confirmChange(x?'Conferma modifica finanziamento':'Conferma nuovo finanziamento',x?'Applicare le modifiche al finanziamento?':'Creare il nuovo finanziamento?','Conferma'))return;let v=Object.fromEntries(new FormData(f));v.payment=+v.payment;await put('loans',{...(x||{}),...v});closeModal();render();toast('Finanziamento salvato')}}
function normalizedText(value){return String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim().toUpperCase()}function movementKeys(x){const base=[x.accounting_date||'',x.value_date||'',Math.round((+x.amount||0)*100)].join('|'),causale=normalizedText(x.causale),description=normalizedText(x.extended_description||x.description),label=causale||normalizedText(x.description);return[`STRICT|${base}|${causale}|${description}`,`LABEL|${base}|${label}`]}function fingerprint(x){return movementKeys(x)[0]}
function excelDate(v){if(v instanceof Date&&!isNaN(v))return`${v.getFullYear()}-${String(v.getMonth()+1).padStart(2,'0')}-${String(v.getDate()).padStart(2,'0')}`;if(typeof v==='number'){let d=XLSX.SSF.parse_date_code(v);return d?`${d.y}-${String(d.m).padStart(2,'0')}-${String(d.d).padStart(2,'0')}`:''}let s=String(v||'').trim(),m=s.match(/(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})/);return m?`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`:s.slice(0,10)}function pick(o,names){const entries=Object.entries(o),wanted=names.map(normalizedText),exact=entries.find(([key])=>wanted.includes(normalizedText(key))),partial=entries.find(([key])=>wanted.some(name=>normalizedText(key).includes(name)));return(exact||partial)?.[1]??''}
async function importExcel(file){
  if(!window.XLSX)throw Error('Libreria Excel non disponibile: controlla la connessione');
  const wb=XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:true});let sheet,headerIndex=-1;for(const name of wb.SheetNames){const candidate=wb.Sheets[name],matrix=XLSX.utils.sheet_to_json(candidate,{header:1,defval:''}),index=matrix.findIndex(row=>{const headers=row.map(normalizedText);return headers.includes('DATA CONTABILE')||headers.includes('DATA MOVIMENTO')||headers.includes('DATA OPERAZIONE')});if(index>=0){sheet=candidate;headerIndex=index;break}}if(!sheet)throw Error('Intestazione dei movimenti non trovata nel file');
  const rows=XLSX.utils.sheet_to_json(sheet,{range:headerIndex,defval:''}),old=await all('movements'),index=new Map,used=new Set,cats=await all('categories'),affectedYears=new Set;old.forEach((movement,i)=>movementKeys(movement).forEach(key=>{if(!index.has(key))index.set(key,[]);index.get(key).push(i)}));const consume=keys=>{for(const key of keys){const candidates=index.get(key)||[];while(candidates.length&&used.has(candidates[0]))candidates.shift();if(candidates.length){used.add(candidates.shift());return true}}return false};let added=0,dups=0,skipped=0;
  for(const row of rows){
    const date=excelDate(pick(row,['data movimento','data contabile','data operazione'])),valueDate=excelDate(pick(row,['data valuta','valuta']))||date,shortDescription=String(pick(row,['descrizione','causale','tipo operazione'])),causale=String(pick(row,['causale','tipo operazione'])||shortDescription),desc=String(pick(row,['descrizione estesa','descrizione completa'])||shortDescription||causale),credit=+pick(row,['accrediti','accredito','entrate','avere'])||0,debit=+pick(row,['addebiti','addebito','uscite','dare'])||0;let amount=+(pick(row,['importo','amount'])||0);if(!amount)amount=credit-Math.abs(debit);if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(amount)||(!amount&&!credit&&!debit)){skipped++;continue}
    const x={bank:'ISP',accounting_date:date,value_date:valueDate,causale,description:desc,extended_description:desc,combined:`${causale} ${desc}`.trim(),amount,credit:amount>0?amount:credit,debit:amount<0?Math.abs(amount):debit,currency:String(pick(row,['divisa','currency'])||'EUR'),balance:+pick(row,['saldo progressivo','saldo'])||0,year:+date.slice(0,4),month:+date.slice(5,7),movement:amount>=0?'ENTRATE':'USCITE',note:String(pick(row,['note'])),excluded:false,classification_mode:'regola'};
    x.category=classifyMovement(x,cats);const rule=cats.find(c=>+c.year===x.year&&c.name===x.category&&c.movement===x.movement);x.group=rule?.group||'';
    if(consume(movementKeys(x))){dups++;continue}x.fingerprint=fingerprint(x);await put('movements',x);affectedYears.add(x.year);added++;
  }
  let currentCats=await all('categories'),reclassified=0;
  for(const year of affectedYears){await cloneCategories(currentCats,year);currentCats=await all('categories');const result=await reclassifyYear(year,currentCats);reclassified+=result.processed}
  return{added,dups,skipped,reclassified,affectedYears:[...affectedYears]};
}
function installedApp(){
  return navigator.standalone===true||matchMedia('(display-mode:standalone)').matches;
}

async function requestArchivePersistence(){
  try{
    const storage=navigator.storage;
    if(!storage?.persist)return false;
    return await storage.persisted?.()||await storage.persist();
  }catch{
    return false;
  }
}

async function showDevicePairing(mode,initialLink){
  try{
    const {openPairing}=await import('./device-pairing.js?v=49');
    openPairing(driveSync,{mode,initialLink,onConnected:result=>{
      document.body.classList.remove('owner-locked');
      if(result.conflict)void navigateTo('backup');
      else{
        void navigateTo('saldo');
        toast('Dispositivo collegato a Google Drive.');
      }
    }});
  }catch{
    toast('Collegamento non disponibile. Riprova quando sei online.');
  }
}

window.addEventListener('hashchange',()=>{
  if(!driveSync||!location.hash.startsWith('#pair='))return;
  const link=location.href;
  history.replaceState(history.state,'',location.pathname+location.search);
  void showDevicePairing('receive',link);
});

function showArchiveTransfer(){
  const notice=document.createElement('div');
  notice.className='card archive-notice';
  notice.innerHTML=`<div><h2>Nessun movimento in questo archivio</h2><p>Hai già un archivio Home Finance? Collegalo per ritrovare i tuoi dati.</p></div><div class="toolbar">
    <button class="primary" type="button" data-start-pair>Collega questo dispositivo</button>
    <button type="button" data-start-backup>Importazione e backup</button></div>`;
  notice.querySelector('[data-start-pair]').onclick=()=>showDevicePairing('receive');
  notice.querySelector('[data-start-backup]').onclick=()=>navigateTo('backup');
  $('#app').prepend(notice);
}

async function backupPage(ms,cats,plans,y,loans){
  const counts=Object.fromEntries(await Promise.all(stores.slice(0,4).map(async store=>[store,(await all(store)).length])));
  $('#app').innerHTML=`
    <div class="grid backup-grid">
      <section class="card span2"><h2>Email famiglia · ${y}</h2><p class="muted">PET, FIGLI, SPESA e USCITE VARIE con le cinque spese principali per descrizione. Controlla l’anteprima prima di inviare.</p><button class="primary" id="family-report">Prepara email</button></section>
      <section class="card span2" id="analysis-export">
        <h2>Esporta analisi · ${y}</h2>
        <p class="muted">Overview, grafici, Actual vs FRCST, criticità, finanziamenti e movimenti con note. Anno intero, indipendentemente dai filtri.</p>
        <div class="toolbar"><button class="primary" data-format="xlsx">Esporta Excel</button><button data-format="pdf">Esporta PDF</button></div>
        <small role="status" class="muted">I documenti contengono dati personali in chiaro e vengono generati sul dispositivo.</small>
      </section>
      <div class="card backup-transfer">
        <h2>Backup e trasferimento</h2>
        <p class="muted">Per trasferire l’archivio, scarica il backup dove vedi i tuoi dati. Poi apri Home Finance dall’icona sullo smartphone e scegli il file JSON da File o Download.</p>
        <div class="toolbar">
          <button class="primary" id="export" type="button">Scarica backup</button>
          <button id="open-restore" type="button">Scegli backup JSON</button>
          <input type="file" id="restore" accept=".json,application/json" aria-label="Scegli backup JSON" hidden>
        </div>
        <p class="muted backup-storage" id="backup-storage"></p>
      </div>
      <div class="card">
        <h2>Importa nuovi movimenti</h2>
        <p class="muted">File Excel. Le righe già presenti vengono riconosciute e ignorate.</p>
        <div class="toolbar"><input type="file" id="excel" accept=".xlsx,.xls,.xlsb" aria-label="Scegli file Excel"><button class="primary" id="do-import">Importa Excel</button></div>
        <p id="result" role="status"></p>
      </div>
      <div class="card span2" id="drive-panel">
        <h2>Sincronizzazione con Google Drive</h2>
        <p id="drive-status" role="status"></p>
        <div id="drive-conflict" class="toolbar" hidden>
          <button type="button" id="drive-use-remote">Usa archivio Drive</button>
          <button type="button" id="drive-use-local">Usa archivio di questo dispositivo</button>
        </div>
        <div class="toolbar">
          <button class="primary" type="button" id="drive-pair-send">Collega un altro dispositivo</button>
          <button class="primary" type="button" id="drive-pair-receive">Collega questo dispositivo</button>
        </div>
        <details class="drive-advanced">
          <summary>Impostazioni avanzate</summary>
          <p class="muted">Conserva la chiave privata per recuperare l’archivio cifrato.</p>
        <form class="form" id="drive-form">
          <label>Indirizzo Apps Script <input name="endpoint" type="url" autocomplete="off" placeholder="https://script.google.com/macros/s/…/exec"></label>
          <label>Chiave privata <input name="secret" type="password" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
          <div class="toolbar wide">
            <button class="primary" type="submit">Collega e sincronizza</button>
            <button type="button" id="drive-new-key">Genera chiave</button>
            <button type="button" id="drive-show-key" aria-pressed="false">Mostra chiave</button>
            <button type="button" id="drive-hash">Codice di verifica per Apps Script</button>
            <button type="button" id="drive-disconnect">Scollega</button>
          </div>
          <input class="wide" id="drive-verifier" aria-label="Valore della proprietà HF_AUTH_SHA256" readonly hidden>
        </form>
        </details>
      </div>
      <div class="card span2">
        <h2>Dati in questo archivio</h2>
        <p>Movimenti: <b>${counts.movements}</b> · Voci: <b>${counts.categories}</b> · Piani: <b>${counts.plans}</b> · Finanziamenti: <b>${counts.loans}</b></p>
        <p class="muted">I dati sono salvati localmente. Su iPhone l’app installata e la scheda del browser hanno archivi distinti. Conserva una copia del backup in File o sul tuo spazio personale.</p>
        <button type="button" id="drive-pair-fallback" hidden>Collega un altro dispositivo</button>
      </div>
    </div>`;
  $('#family-report').onclick=()=>FamilyReport.open(ms,cats,plans,y);
  bindAnalysisExport(ms,cats,plans,y,loans);
  driveSync?.mount($('#drive-form'));
  if(driveSync?.ownerManaged){
    $('#drive-pair-send').parentElement.hidden=true;
    $('.drive-advanced').hidden=true;
    $('#drive-panel').hidden=$('#drive-conflict').hidden;
    $('#drive-pair-fallback').hidden=$('#drive-pair-send').hidden;
    $('#drive-pair-fallback').onclick=()=>showDevicePairing('send');
  }
  $('#drive-pair-send').onclick=()=>showDevicePairing('send');
  $('#drive-pair-receive').onclick=()=>showDevicePairing('receive');
  const storageStatus=$('#backup-storage');
  navigator.storage?.persisted?.().then(persisted=>{
    if(persisted)storageStatus.textContent='Archiviazione persistente attiva in questa app.';
  }).catch(()=>{});
  $('#do-import').onclick=async()=>{let f=$('#excel').files[0];if(!f)return toast('Seleziona un file Excel');if(!await confirmChange('Conferma importazione',`Importare i nuovi movimenti dal file ${f.name} e aggiornare tutti i report?`,'Importa'))return;const button=$('#do-import');button.disabled=true;$('#result').textContent='Confronto con la tabella Movimenti…';try{let r=await importExcel(f);await refreshYears();await render();if($('#result'))$('#result').innerHTML=`<b>${r.added}</b> nuove righe categorizzate · <b>${r.dups}</b> già presenti · report aggiornati`;toast(`${r.added} nuovi movimenti categorizzati · Overview e report aggiornati`)}catch(e){button.disabled=false;$('#result').textContent=e.message}};
  $('#export').onclick=async event=>{
    const button=event.currentTarget;
    button.disabled=true;
    try{await exportBackup()}
    catch(error){toast('Backup non scaricato: '+error.message)}
    finally{button.disabled=false}
  };
  $('#open-restore').onclick=()=>$('#restore').click();
  $('#restore').onchange=async event=>{
    const input=event.target,file=input.files[0];
    input.value='';
    if(!file)return;
    const button=$('#open-restore');
    button.disabled=true;
    try{await restoreBackup(file)}
    finally{button.disabled=false}
  };
}
async function logicPage(ms,cats,plans,y){const yearMovements=ms.filter(x=>+x.year===y&&!x.is_opening_balance),yearRules=cats.filter(x=>+x.year===y),manual=yearMovements.filter(x=>x.classification_mode==='manuale').length,last=[...yearMovements].filter(x=>x.accounting_date).sort((a,b)=>String(a.accounting_date).localeCompare(String(b.accounting_date))).pop(),cash=overviewIncomeCash(ms,y),sections=[
  {id:'flusso',tag:'ORDINARIA',title:'Flusso e aggiornamento dei dati',summary:'Dal file Excel ai report, senza duplicazioni.',body:`<ol><li>L'importazione confronta più chiavi identificative con MOVIMENTI e inserisce soltanto le righe nuove.</li><li>Le nuove righe ricevono banca ISP quando la banca è vuota.</li><li>Dopo importazione, modifica o riclassificazione vengono ricalcolati Overview e report.</li><li>I dati restano nel database del browser; GitHub pubblica soltanto l'app.</li></ol>`},
  {id:'categorie',tag:'ORDINARIA',title:'Associazione Regole e Categorie',summary:'Causale e descrizione estesa determinano la Voce.',body:`<ol><li>La ricerca usa insieme <b>Causale</b> e <b>Descrizione estesa</b>.</li><li>Le keyword conservano gli spazi significativi; tra più corrispondenze prevale la keyword specifica più lunga.</li><li>La regola è applicata soltanto al Movimento coerente: ENTRATE oppure USCITE.</li><li>Se nessuna regola coincide, vengono usate ENTRATE VARIE o USCITE VARIE.</li><li>Le voci modificate manualmente sono protette dagli aggiornamenti automatici e il pulsante Modifica diventa giallo.</li></ol>`},
  {id:'cash',tag:'STRAORDINARIA',title:'Gestione CASH',summary:'CASH è escluso dal saldo bancario e rettificato nei report.',body:`<div class="logic-formula"><span>Principali entrate</span><b>${money(cash.cashPositive)} − ${money(cash.withdrawalsPositive)} = ${money(cash.net)}</b><small>|Totale banca CASH| − |PRELEVAMENTI negativi|</small></div><ul><li>La banca CASH non concorre al Saldo disponibile né al Saldo progressivo bancario.</li><li>In Principali entrate, il totale netto confluisce in ENTRATE VARIE.</li><li>Entrambi gli elementi della formula sono esposti come valori positivi prima della sottrazione.</li><li>Nel dettaglio ACTUAL, la componente CASH resta esplicitata separatamente.</li></ul>`},
  {id:'actual',tag:'ORDINARIA',title:'Actual vs FRCST',summary:'ACTUAL nasce esclusivamente dalle righe MOVIMENTI.',body:`<ol><li>Ogni voce usa la chiave completa <b>Movimento · Gruppo · Voce</b>.</li><li>Anno e mesi selezionati filtrano direttamente MOVIMENTI; apertura ed esclusioni non entrano nel calcolo.</li><li>LY e LLY applicano la stessa selezione mesi ai due anni precedenti.</li><li>Per ogni voce Budget e Forecast seguono la media delle quote mensili sull’anno di LY e LLY, in valore assoluto. Con un solo anno si usa quello. Senza storico si divide per 12. Gli arrotondamenti preservano il totale annuo al centesimo.</li><li>Δ Actual vs FRCST = Forecast − Actual.</li></ol>`},
  {id:'budget',tag:'ORDINARIA',title:'Budget e Forecast',summary:'Pianificazione modificabile con righe di dettaglio.',body:`<ul><li>Una riga principale identifica Movimento, Gruppo e Voce.</li><li>I due prospetti sommano i dettagli di Budget e Forecast. Solo in assenza di dettagli usano il totale della voce.</li><li>Creazione, modifica ed eliminazione richiedono conferma.</li><li>ACTUAL, LY e LLY sono calcolati dai movimenti con le stesse regole di Actual vs FRCST.</li></ul>`},
  {id:'anni',tag:'STRAORDINARIA',title:'Anni, continuità e storicità',summary:'Gli anni chiusi restano separati; dal 2027 si replica Y−1.',body:`<ul><li>Regole, categorie e pianificazione sono gestite per anno.</li><li>Dal 2027, se l'anno non esiste, le voci partono dalla struttura dell'anno precedente.</li><li>Gli anni storici non vengono modificati dalla duplicazione automatica.</li><li>Le modifiche manuali ai movimenti restano sempre prioritarie.</li></ul>`},
  {id:'finanziamenti',tag:'ORDINARIA',title:'Finanziamenti',summary:'Rate e stato derivano da date e ultimo movimento.',body:`<ul><li>Una rata equivale a un mese.</li><li>Le rate totali derivano da attivazione e scadenza.</li><li>Le rate pagate sono calcolate fino alla data dell'ultimo movimento disponibile.</li><li>Il filtro iniziale mostra i finanziamenti APERTI.</li></ul>`},
  {id:'formati',tag:'TRASVERSALE',title:'Segni, colori e conferme',summary:'La lettura economica determina il colore.',body:`<ul><li>Gli importi negativi usano il segno meno, mai le parentesi.</li><li>Rosso indica effetto sfavorevole; verde effetto favorevole o risparmio.</li><li>Gli importi MOVIMENTI mantengono i centesimi; i prospetti mostrano valori interi.</li><li>Ogni modifica persistente richiede conferma prima del salvataggio.</li></ul>`}
];$('#app').innerHTML=`<div class="logic-page"><div class="card logic-hero"><div><small>MAPPA FUNZIONALE · ${y}</small><h2>Logiche di Home Finance</h2><p>Regole operative aggiornate in base al comportamento effettivo dell'app.</p></div><div class="logic-live"><span><b>${yearMovements.length.toLocaleString('it-IT')}</b> movimenti</span><span><b>${yearRules.length.toLocaleString('it-IT')}</b> regole</span><span><b>${manual.toLocaleString('it-IT')}</b> manuali</span><span><b>${esc(last?.accounting_date||'–')}</b> ultimo dato</span></div></div><div class="card logic-flow"><button data-logic-target="flusso">Importazione</button><i>→</i><button data-logic-target="categorie">Classificazione</button><i>→</i><button data-logic-target="actual">Calcoli</button><i>→</i><button data-logic-target="cash">Eccezioni</button><i>→</i><button data-logic-target="budget">Report</button></div><div class="card logic-tools"><input id="logic-search" type="search" placeholder="Cerca una logica…"><button id="logic-expand">Espandi tutte</button><button id="logic-collapse">Comprimi tutte</button></div><div class="logic-sections">${sections.map((section,index)=>`<details class="card logic-item" id="logic-${section.id}" ${index===0?'open':''}><summary><div><span>${section.tag}</span><h3>${section.title}</h3><p>${section.summary}</p></div><b>＋</b></summary><div class="logic-body">${section.body}</div></details>`).join('')}</div></div>`;const items=[...document.querySelectorAll('.logic-item')];$('#logic-search').oninput=e=>{const q=normalizedText(e.target.value);items.forEach(item=>{const match=!q||normalizedText(item.textContent).includes(q);item.hidden=!match;if(q&&match)item.open=true})};$('#logic-expand').onclick=()=>items.filter(x=>!x.hidden).forEach(x=>x.open=true);$('#logic-collapse').onclick=()=>items.forEach(x=>x.open=false);document.querySelectorAll('[data-logic-target]').forEach(button=>button.onclick=()=>{const item=$(`#logic-${button.dataset.logicTarget}`);item.hidden=false;item.open=true;item.scrollIntoView({behavior:'smooth',block:'start'})})}
async function readArchive(){
  const transaction=db.transaction(stores);
  const entries=await Promise.all(stores.map(store=>new Promise((resolve,reject)=>{
    const request=transaction.objectStore(store).getAll();
    request.onsuccess=()=>resolve([store,request.result]);
    request.onerror=()=>reject(request.error);
  })));
  return Object.fromEntries(entries);
}

async function exportBackup(){
  const records=await readArchive();
  const createdAt=new Date().toISOString();
  const data={format:'casa-finance-backup',version:1,createdAt,data:records};
  const link=document.createElement('a');
  const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
  link.href=url;
  link.download=`casa-finance-backup-${createdAt.slice(0,10)}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}

function validBackupRows(rows){
  return Array.isArray(rows)&&rows.every(row=>row&&typeof row==='object'&&!Array.isArray(row)&&Object.keys(row).length>0);
}

function writeBackup(data,historical,expectedLocal){
  return new Promise((resolve,reject)=>{
    const transaction=db.transaction(historical?['plans']:stores,'readwrite');
    let writeError;
    transaction.oncomplete=()=>{
      if(expectedLocal===undefined)driveSync?.schedule();
      resolve();
    };
    transaction.onabort=()=>reject(writeError||transaction.error||Error('Scrittura interrotta'));
    const write=callback=>{
      try{callback()}
      catch(error){writeError=error;transaction.abort()}
    };
    if(historical){
      const plans=transaction.objectStore('plans');
      const request=plans.getAll();
      request.onsuccess=()=>write(()=>{
        for(const plan of request.result)if(+plan.year>=2017&&+plan.year<=2025)plans.delete(plan.id);
        for(const {id,...plan} of data.plans)plans.put(plan);
      });
      return;
    }
    const replace=()=>{
      for(const name of stores){
        const store=transaction.objectStore(name);
        store.clear();
        for(const row of data[name]??[])store.put(row);
      }
    };
    if(expectedLocal===undefined){
      write(replace);
      return;
    }
    const local=Object.fromEntries(stores.map(name=>[name,null]));
    let pending=stores.length;
    for(const name of stores){
      const request=transaction.objectStore(name).getAll();
      request.onsuccess=()=>write(()=>{
        local[name]=request.result;
        if(--pending)return;
        if(JSON.stringify(local)!==expectedLocal)throw Error('L’archivio locale è cambiato durante la sincronizzazione.');
        replace();
      });
    }
  });
}

async function restoreBackup(file){
  let committed=false;
  try{
    const backup=JSON.parse(await file.text());
    const historical=backup?.format==='casa-finance-plan-update';
    const data=backup?.data;
    if(historical){
      if(!validBackupRows(data?.plans)||!data.plans.length||data.plans.some(plan=>!(+plan.year>=2017&&+plan.year<=2025))){
        throw Error('Il file non contiene un aggiornamento valido dei piani storici.');
      }
    }else if(backup?.format!=='casa-finance-backup'||!stores.slice(0,4).every(name=>validBackupRows(data?.[name]))||
        (data.meta!==undefined&&!validBackupRows(data.meta))){
      throw Error('Il file non contiene un backup completo di Home Finance.');
    }
    const confirmed=await confirmChange('Conferma ripristino',historical
      ? `Sostituire i piani dal 2017 al 2025 con le ${data.plans.length} righe del file?`
      : `Sostituire l’archivio di questa app con il backup selezionato (${data.movements.length} movimenti, ${data.categories.length} voci, ${data.plans.length} piani, ${data.loans.length} finanziamenti)?`,'Ripristina');
    if(!confirmed)return;
    void requestArchivePersistence();
    await writeBackup(data,historical);
    committed=true;
    if(!historical){
      await ensureRuleMigration();
      await ensureSearchFieldsMigration();
      await ensureVarieFigliMigration();
      await normalizeBlankBanks();
    }
    await ensureHistoricalReportMigration();
    await ensureMovementActualMigration();
    await refreshYears();
    await render();
    toast(historical?`${data.plans.length} piani storici aggiornati`:'Backup ripristinato · Archivio disponibile su questo dispositivo');
  }catch(error){
    toast((committed?'Dati salvati, aggiornamento della vista interrotto: ':'Ripristino non riuscito: ')+error.message);
  }
}


/* Future financial years are explicit: no overwrite of existing annual records. */
const setupYearPrefix='active-year:';
const categoryCopyKey=c=>JSON.stringify([c.movement||'',c.group||'',c.name||'',String(c.keywords||'')]);
const planCopyKey=p=>JSON.stringify([p.movement||'',p.group||'',p.category||'']);
const detailCopyKey=p=>JSON.stringify([p.movement||'',p.group||'',p.analysis_category||'',p.category||'']);
function cleanPlanCopy(source,target,from){
  const row={...source,year:target,source:'app',copied_from_year:from};delete row.id;
  for(const key of ['actual_source','ly_source','lly_source','actual_adjustment','ly_adjustment','lly_adjustment','cash_logic_v5','parent_plan_id'])delete row[key];
  return row;
}
async function copyYearSection(section,target,source,categories,plans){
  if(!source)return 0;
  let created=0;
  if(section==='categories'){
    const existing=new Set(categories.filter(x=>+x.year===target).map(categoryCopyKey));
    for(const category of categories.filter(x=>+x.year===source)){
      const key=categoryCopyKey(category);
      if(existing.has(key))continue;
      const copy={...category,year:target,copied_from_year:source};delete copy.id;
      await put('categories',copy);existing.add(key);created++;
    }
    return created;
  }
  const sourcePlans=plans.filter(x=>+x.year===source);
  const destinationPlans=plans.filter(x=>+x.year===target);
  const targetAnalyses=new Map(destinationPlans.filter(x=>x.scope!=='management').map(x=>[planCopyKey(x),x.id]));
  for(const p of sourcePlans.filter(x=>x.scope!=='management')){
    const key=planCopyKey(p);if(targetAnalyses.has(key))continue;
    const id=await put('plans',cleanPlanCopy(p,target,source));targetAnalyses.set(key,id);created++;
  }
  const existingDetails=new Set(destinationPlans.filter(x=>x.scope==='management').map(detailCopyKey));
  for(const p of sourcePlans.filter(x=>x.scope==='management')){
    const key=detailCopyKey(p);if(existingDetails.has(key))continue;
    const copy=cleanPlanCopy(p,target,source);
    copy.parent_plan_id=targetAnalyses.get(JSON.stringify([p.movement||'',p.group||'',p.analysis_category||'']))||null;
    await put('plans',copy);existingDetails.add(key);created++;
  }
  return created;
}
async function openFutureYearSetup(section,selectedYear){
  const [categories,plans]=await Promise.all([all('categories'),all('plans')]);
  const isCategories=section==='categories',rows=isCategories?categories:plans;
  const sourceYears=[...new Set(rows.map(r=>+r.year).filter(Number.isInteger))].sort((a,b)=>b-a);
  const minimum=new Date().getFullYear()+1,defaultYear=Math.max(minimum,+selectedYear||0);
  const defaultSource=sourceYears.find(year=>year<defaultYear);
  modal(isCategories?'Prepara anno · Regole e Categorie':'Prepara anno · Budget & Forecast',
  '<form id="future-year-form" class="form">'+
  '<label>Anno futuro da creare<input type="number" name="target_year" min="'+minimum+'" max="2100" step="1" required value="'+defaultYear+'"></label>'+
  '<label>Copia la base dall’anno<select name="source_year"><option value="">Nessuna copia · anno vuoto</option>'+
  sourceYears.map(year=>'<option value="'+year+'"'+(year===defaultSource?' selected':'')+'>'+year+'</option>').join('')+'</select></label>'+
  '<p class="wide muted">Puoi preparare anche anni non consecutivi. Le voci già presenti nell’anno di destinazione non saranno sovrascritte né duplicate. La copia riguarda solo '+(isCategories?'categorie e keyword':'Budget, Forecast e relativi dettagli')+', non movimenti o risultati Actual.</p>'+
  '<div class="wide category-form-actions"><span></span><button class="primary" type="submit">Crea / integra anno</button></div></form>');
  const form=$('#future-year-form');
  form.onsubmit=async event=>{
    event.preventDefault();
    const target=Number(form.elements.namedItem('target_year').value),source=Number(form.elements.namedItem('source_year').value)||null;
    if(!Number.isInteger(target)||target<new Date().getFullYear()+1||target>2100){toast('Inserisci un anno futuro valido');return}
    if(source===target){toast('L’anno da copiare deve essere diverso dall’anno di destinazione');return}
    if(source&&!rows.some(r=>+r.year===source)){toast('L’anno sorgente non contiene dati da copiare');return}
    const targetCount=rows.filter(r=>+r.year===target).length,sourceCount=source?rows.filter(r=>+r.year===source).length:0;
    if(!await confirmChange('Prepara anno '+target,
      (source?'Copia '+sourceCount+' righe dal '+source+' al '+target+'. ':'Crea il '+target+' senza copia. ')+
      (targetCount?'Sono già presenti '+targetCount+' righe: saranno conservate e verranno aggiunte solo quelle mancanti.':'Le altre annualità resteranno inalterate.'),
      'Conferma'))return;
    const save=form.querySelector('button.primary');save.disabled=true;
    try{
      const created=await copyYearSection(section,target,source,categories,plans);
      const meta=await all('meta'),key=setupYearPrefix+target;
      if(!meta.some(m=>m.key===key))await put('meta',{key,year:target,created_at:new Date().toISOString()});
      closeModal();await refreshYears();$('#year').value=String(target);await render();
      toast('Anno '+target+' pronto · '+created+' '+(isCategories?'voci':'righe')+' copiate');
    }catch(error){save.disabled=false;toast('Creazione anno non riuscita: '+error.message)}
  };
}

async function cloneCategories(cats,y){if(y<2027||cats.some(x=>+x.year===y))return;let prev=cats.filter(x=>+x.year===y-1);for(let c of prev){let n={...c,year:y};delete n.id;await put('categories',n)}}async function refreshYears(){const [ms,cats,plans,meta]=await Promise.all([all('movements'),all('categories'),all('plans'),all('meta')]);const ys=[...new Set([...years(ms),...cats.map(c=>+c.year),...plans.map(p=>+p.year),...meta.filter(x=>String(x.key||'').startsWith(setupYearPrefix)).map(x=>+x.year)])].filter(y=>Number.isInteger(y)&&y>=1900&&y<=2100).sort((a,b)=>b-a),sel=$('#year'),old=+sel.value||ys[0];sel.innerHTML=ys.map(y=>`<option>${y}</option>`).join('');sel.value=ys.includes(old)?old:ys[0]}
let lastRenderedPage=null;
function scrollSnapshot(){return {y:window.scrollY,tables:[...document.querySelectorAll('#app .tablewrap')].map(el=>({top:el.scrollTop,left:el.scrollLeft}))}}
function restoreScroll(snapshot){if(!snapshot)return;const restore=()=>{document.querySelectorAll('#app .tablewrap').forEach((el,i)=>{const p=snapshot.tables[i];if(p){el.scrollTop=p.top;el.scrollLeft=p.left}});window.scrollTo({top:snapshot.y,behavior:'instant'})};restore();requestAnimationFrame(restore)}
function replaceTableMarkup(mount,markup){const old=mount.querySelector('.tablewrap'),state=old?{top:old.scrollTop,left:old.scrollLeft}:null,vertical=window.scrollY;mount.innerHTML=markup;const next=mount.querySelector('.tablewrap');if(state&&next){next.scrollTop=state.top;next.scrollLeft=state.left}requestAnimationFrame(()=>{if(next&&state){next.scrollTop=state.top;next.scrollLeft=state.left}window.scrollTo({top:vertical,behavior:'instant'})})}
async function render(){closeSmartSelects();const keepPosition=lastRenderedPage===page,position=keepPosition?scrollSnapshot():null;lastRenderedPage=page;const version=++renderVersion;renderNav();const y=+$('#year').value,requestedPage=page,label=requestedPage===logicNav[0]?logicNav[1]:Object.values(navs).flat().find(x=>x[0]===requestedPage)?.[1];$('#title').textContent=label;$('#crumb').textContent=label;if(!keepPosition){$('#app').replaceChildren($('#app-loading').content.cloneNode(true));window.scrollTo({top:0,behavior:'instant'})}let[ms,cats,plans,loans]=await Promise.all([all('movements'),all('categories'),all('plans'),all('loans')]);if(y>=2027&&!cats.some(x=>+x.year===y)&&!(await all('meta')).some(x=>x.key===setupYearPrefix+y)){await cloneCategories(cats,y);cats=await all('categories')}if(version!==renderVersion)return;if(requestedPage==='saldo'){await saldo(ms,cats,plans,y);if(version===renderVersion&&!ms.length&&!loans.length)showArchiveTransfer()}else if(requestedPage==='planning')await planning(ms,cats,plans,y);else if(requestedPage==='budget')await budgetPage(ms,cats,plans,y);else if(requestedPage==='movimenti')await movements(ms,cats,y);else if(requestedPage==='categorie')await categories(cats,y);else if(requestedPage==='finanziamenti')await loansPage(loans,ms);else if(requestedPage==='logiche')await logicPage(ms,cats,plans,y);else await backupPage(ms,cats,plans,y,loans);if(version===renderVersion){enhanceSelects();restoreScroll(position)}}
let installPrompt;
const installButtons=[$('#install'),$('#mobile-install')];
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();
  installPrompt=event;
  installButtons.forEach(button=>button.hidden=false);
});
installButtons.forEach(button=>button.onclick=async()=>{
  if(!installPrompt)return;
  const prompt=installPrompt;
  installPrompt=null;
  try{await prompt.prompt()}
  finally{installButtons.forEach(button=>button.hidden=true)}
});
$('#year').onchange=$('#refresh').onclick=render;
$('#theme').onclick=()=>document.body.classList.toggle('dark');
const launchScreen=$('#launch-screen');
const logoEntrance=Promise.allSettled(launchScreen.firstElementChild.getAnimations().map(animation=>animation.finished));

async function dismissLaunchScreen(){
  await logoEntrance;
  launchScreen.classList.add('is-ready');
  await Promise.allSettled(launchScreen.getAnimations().map(animation=>animation.finished));
  launchScreen.remove();
}

function showOwnerAccess(message='Conferma il tuo account per aprire l’archivio Home Finance.',retry){
  document.body.classList.add('owner-locked');
  const root=$('#app');
  root.innerHTML='<div class="card"><h2>Accedi a Home Finance</h2><p role="status"></p><button type="button" class="primary">Continua con Google</button> <button type="button" data-owner-pair>Collega da un altro dispositivo</button></div>';
  root.querySelector('p').textContent=message;
  root.querySelector('[data-owner-pair]').onclick=()=>showDevicePairing('receive');
  const button=root.querySelector('button');
  if(retry){button.textContent='Riprova';button.onclick=retry;return}
  button.onclick=()=>{
    try{
      driveSync.beginOwnerAccess(error=>{
        if(error)root.querySelector('p').textContent=error;
        else location.reload();
      });
      root.querySelector('p').textContent='Scegli l’account Google che usi per Home Finance, poi torna all’app.';
    }catch(error){root.querySelector('p').textContent=error.message}
  };
}

async function startApp(){
  $('#app').replaceChildren($('#app-loading').content.cloneNode(true));
  if('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(()=>{});
  }
  try{
    db=await openDB();
    initQuickTooltips();
    await ensureRuleMigration();
    await ensureSearchFieldsMigration();
    await ensureVarieFigliMigration();
    await normalizeBlankBanks();
    await ensureHistoricalReportMigration();
    await ensureMovementActualMigration();
    driveSync=window.createHomeFinanceDriveSync?.({
      read:readArchive,
      isStarter:isStarterArchive,
      replace:(records,expected)=>{
        if(!stores.every(name=>validBackupRows(records?.[name])))throw Error('Archivio Drive incompleto.');
        return writeBackup(records,false,expected);
      },
      refresh:async()=>{await refreshYears();await render()},
      confirm:async message=>{
        if(!await confirmChange('Conferma archivio da conservare',message,'Continua'))return false;
        try{await exportBackup();return true}
        catch(error){toast('Prima della sostituzione serve un backup locale. '+error.message);return false}
      },
    });
    const initialPairLink=driveSync?.initialPairLink;
    if(driveSync&&!await driveSync.startOwnerAccess(showOwnerAccess)){
      if(initialPairLink)void showDevicePairing('receive',initialPairLink);
      return;
    }
    await refreshYears();
    await render();
    if(initialPairLink)void showDevicePairing('receive',initialPairLink);
    if(installedApp())void requestArchivePersistence();
  }catch(error){
    $('#app').innerHTML='<div class="card" role="alert"><h2>Archivio non accessibile</h2><p></p><button type="button">Riprova</button></div>';
    $('#app p').textContent=error.message;
    $('#app button').onclick=()=>location.reload();
  }finally{
    await dismissLaunchScreen();
  }
}
startApp();
