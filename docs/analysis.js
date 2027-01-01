const Analytics=(()=>{
  const labels='Gen Feb Mar Apr Mag Giu Lug Ago Set Ott Nov Dic'.split(' ');
  const yearMonths=labels.map((_,i)=>i+1);
  const sum=a=>a.reduce((s,n)=>s+n,0);
  const cents=n=>Math.round((+n||0)*100);
  const adverse=(type,d)=>type==='USCITE'?cents(d)>0:type==='ENTRATE'&&cents(d)<0;
  const key=r=>JSON.stringify([r.movement,r.group,r.category]);
  // Use integer cents and distribute rounding remainders only once.
  function allocate(value,w){
    const total=Math.abs(cents(value)),exact=w.map(x=>total*x),out=exact.map(Math.floor);
    const order=out.map((v,i)=>[i,exact[i]-v]).sort((a,b)=>b[1]-a[1]);
    for(let i=0,left=total-sum(out);i<left;i++)out[order[i][0]]++;
    return out.map(n=>Math.sign(value||0)*n/100);
  }
  function weights(history){
    const valid=history.map(a=>a.map(Math.abs)).filter(a=>sum(a)>0);
    if(!valid.length)return labels.map(()=>1/12);
    return labels.map((_,i)=>sum(valid.map(a=>a[i]/sum(a)))/valid.length);
  }
  function index(ms,y){
    const byKey=new Map(),covered=new Set();
    function add(row,m,n){
      const k=key(row);
      if(!byKey.has(k))byKey.set(k,{...row,series:Array(12).fill(0)});
      byKey.get(k).series[m-1]+=n;
    }
    const cash=Array(12).fill(0),withdrawals=Array(12).fill(0);
    for(const x of ms){
      const m=+x.month;
      if(+x.year!==y||x.excluded||x.is_opening_balance||!yearMonths.includes(m))continue;
      covered.add(m);
      const n=cents(x.amount);
      if(String(x.bank).toUpperCase()==='CASH')cash[m-1]+=n;
      if(x.category==='PRELEVAMENTI'&&n<0)withdrawals[m-1]+=n;
      add({movement:x.movement,group:x.group,category:x.category},m,n);
    }
    cash.forEach((v,i)=>{
      const net=Math.abs(v)+withdrawals[i];
      if(net)add({movement:'ENTRATE',group:'ENTRATE EXTRA',category:'ENTRATE VARIE'},i+1,net);
    });
    for(const r of byKey.values())r.series=r.series.map(n=>n/100);
    return {byKey,covered};
  }
  function periods(ms,y){return [y,y-1,y-2].map(a=>index(ms,a))}
  function plan(rows,idx,months){
    return rows.map(row=>{
      const history=idx.slice(1).map(a=>a.byKey.get(key(row))?.series||Array(12).fill(0));
      const w=weights(history),bdg=allocate(row.budget,w),frc=allocate(row.forecast,w);
      const selected=a=>sum(months.map(m=>cents(a[m-1])))/100;
      return {...row,bdg,frc,w,budget:selected(bdg),forecast:selected(frc),
        basis:history.map((a,i)=>a.some(Boolean)?['LY','LLY'][i]:'').filter(Boolean).join(' + ')||'Uniforme'};
    });
  }
  function trend(idx,type,group='',category=''){
    const series=idx.map(({byKey,covered})=>{
      const rows=[...byKey.values()].filter(r=>r.movement===type&&(!group||r.group===group)&&(!category||r.category===category));
      return yearMonths.map(m=>covered.has(m)?Math.abs(sum(rows.map(r=>cents(r.series[m-1]))))/100:null);
    });
    return [series[0],labels.map((_,i)=>{
      const available=series.slice(1).map(a=>a[i]).filter(n=>n!=null);
      return available.length?sum(available)/available.length:null;
    })];
  }
  function mount(el,ms,y,rows){
    const idx=periods(ms,y),options=[...rows,...idx.flatMap(a=>[...a.byKey.values()])];
    let type='USCITE',group='',category='';
    function draw(){
      const unique=a=>[...new Set(a.filter(Boolean))].sort();
      const pool=options.filter(r=>r.movement===type);
      const select=(label,id,list,current)=>`<label>${label}<select data-trend="${id}" aria-label="${label}">${list.map(v=>`<option value="${esc(v)}" ${v===current?'selected':''}>${esc(v||'Tutte')}</option>`).join('')}</select></label>`;
      const lines=trend(idx,type,group,category),peak=Math.max(1,...lines.flat()),step=10**Math.floor(Math.log10(peak/4)),max=4*step*Math.ceil(peak/(step*4));
      const x=i=>84+65*i,h=v=>207-180*v/max;
      const active=type==='USCITE'?'var(--red)':'var(--green)';
      const value=v=>v==null?'—':v.toLocaleString('it-IT',{style:'currency',currency:'EUR'});
      const info=i=>{
        const current=lines[0][i],mean=lines[1][i],diff=current==null||mean==null?null:current-mean;
        return [labels[i]+' '+y,'Actual  '+value(current),'Media storica  '+value(mean),'Scostamento  '+(diff>0?'+':'')+value(diff)];
      };
      el.innerHTML=`<div class="section-head"><h2>Andamento mensile</h2><div class="trend-controls">${select('Movimento','type',['USCITE','ENTRATE'],type)}${select('Voce · gruppo','group',['',...unique(pool.map(r=>r.group))],group)}${select('Sottovoce','category',['',...unique(pool.filter(r=>!group||r.group===group).map(r=>r.category))],category)}</div></div>
      <div class="trend-key"><b style="color:${active}">● Actual ${y}</b><b style="color:var(--blue)">┄ Media ${y-1} e ${y-2}</b></div>
      <div class="trend-plot"><div class="cashflow-chart"><svg viewBox="0 0 842 250" role="group" aria-label="Confronto mensile in euro">
      ${[0,1,2,3,4].map(i=>`<path class="chart-grid" d="M75 ${207-45*i}H824"/><text class="axis-label" text-anchor="end" x="68" y="${211-45*i}">${(max*i/4).toLocaleString('it-IT',{notation:'compact'})}</text>`).join('')}
      ${labels.map((s,i)=>`<text class="month-label" x="${x(i)}" y="232" text-anchor="middle">${s}</text>`).join('')}
      <g class="trend-reveal">${[1,0].map(j=>{
        const color=j?'var(--blue)':active;
        return '<path fill="none" stroke="'+color+'" stroke-width="3" stroke-dasharray="'+(j?'6 5':'none')+'" d="'+lines[j].map((v,i,a)=>v==null?'':(a[i-1]==null?'M':'L')+x(i)+' '+h(v)).join(' ')+'"/>'+lines[j].map((v,i)=>v==null?'':`<circle cx="${x(i)}" cy="${h(v)}" r="4" fill="${color}"><title>${labels[i]} · ${value(v)}</title></circle>`).join('');
      }).join('')}</g>
      ${labels.map((l,i)=>lines.every(a=>a[i]==null)?'':`<g class="trend-point" data-index="${i}" tabindex="0" role="button" aria-label="${info(i).join(', ')}"><rect x="${x(i)-32}" y="10" width="64" height="219" fill="transparent"/><path d="M${x(i)} 17V215" stroke="var(--muted)" stroke-dasharray="3 4"/>${lines.map((a,j)=>a[i]==null?'':`<circle cx="${x(i)}" cy="${h(a[i])}" r="8" fill="none" stroke="${j?'var(--blue)':active}" stroke-width="2"/>`).join('')}</g>`).join('')}
      </svg></div><div class="trend-tip" role="tooltip" hidden></div></div>
      <small class="muted">Valori assoluti in euro. La media usa solo gli anni con movimenti nel mese. I mesi senza dati restano vuoti.</small>
      <details><summary>Valori mensili</summary><div class="tablewrap"><table><thead><tr><th>Mese</th><th>Actual</th><th>Media storica</th></tr></thead><tbody>${labels.map((l,i)=>`<tr><td>${l}</td><td>${value(lines[0][i])}</td><td>${value(lines[1][i])}</td></tr>`).join('')}</tbody></table></div></details>`;
      const plot=el.querySelector?.('.trend-plot');
      if(plot){
        const tip=plot.querySelector('.trend-tip');
        const hide=()=>{tip.hidden=true;plot.querySelector('.picked')?.classList.remove('picked')};
        plot.onpointerleave=hide;
        plot.querySelector('.cashflow-chart').onscroll=hide;
        plot.querySelectorAll('.trend-point').forEach(point=>{
          const show=()=>{
            hide();
            const i=+point.dataset.index;
            point.classList.add('picked');
            tip.innerHTML=info(i).map((t,j)=>j?'<span>'+t+'</span>':'<b>'+t+'</b>').join('');
            tip.hidden=false;
            const r=point.getBoundingClientRect(),box=plot.getBoundingClientRect(),mid=r.left+r.width/2-box.left;
            tip.style.left=Math.max(0,Math.min(box.width-tip.offsetWidth,mid+16+tip.offsetWidth<=box.width?mid+16:mid-16-tip.offsetWidth))+'px';
          };
          point.onpointerenter=point.onclick=point.onfocus=show;
          point.onblur=hide;
          point.onkeydown=e=>{if(e.key==='Escape')hide();if(['Enter',' '].includes(e.key)){e.preventDefault();show()}};
        });
      }
      el.querySelectorAll('select').forEach(s=>s.onchange=()=>{
        if(s.dataset.trend==='type'){type=s.value;group=category=''}
        else if(s.dataset.trend==='group'){group=s.value;category=''}
        else category=s.value;
        draw();
      });
    }
    draw();
  }
  return {labels,yearMonths,adverse,periods,plan,trend,mount,allocate,weights,key};
})();
