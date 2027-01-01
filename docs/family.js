const FamilyReport=(()=>{
  // Keep the merchant and remove card numbers, terminal identifiers and changing dates.
  function merchant(x){
    const text=String(x.extended_description||x.description||x.causale||'').normalize('NFD')
      .replace(/[\u0300-\u036f]/g,'').toUpperCase()
      .replace(/^.*?\bPRESSO\s+/,'').replace(/^.*?\b(?:A FAVORE DI|BENEFICIARIO)\s*:?\s*/,'')
      .replace(/\d{2}\/\d{2}[- ]\d{2}:\d{2}.*$/,'')
      .replace(/\b(?:CARTA N|IBAN|CRO|TRN|CODICE OPERAZIONE|RIFERIMENTO|COD AUT|AUTORIZZAZIONE)\b.*$/,'')
      .replace(/\b(?:PAGAMENTO|POS|TRAMITE|MEDIANTE|CONTACTLESS|CARTA|ACQUISTO|OPERAZIONE|BONIFICO|DEL|CON|LA|DI|SRL|SPA|XXXX|EUR)\b/g,' ')
      .replace(/\S*@\S*|\b[A-Z0-9]*\d[A-Z0-9]*\b/g,' ').replace(/[^A-Z ]/g,' ').trim().split(/\s+/).filter(w=>w.length>1);
    const stop=text.findIndex((w,i)=>i>0&&['VIA','VIALE','PIAZZA','CORSO','LOCALITA'].includes(w));
    return text.slice(0,stop>0?stop:5).join(' ').slice(0,60)||'';
  }
  function topFive(list){
    const buckets=new Map();
    for(const r of list){
      const label=merchant(r);
      if(!label)continue;
      const key=label.split(' ').slice(0,3).join(' ');
      const group=buckets.get(key)||{label:key,amount:0,count:0};
      group.amount-=Math.round(r.amount*100);group.count++;
      buckets.set(key,group);
    }
    return [...buckets.values()].filter(g=>g.amount>0).sort((a,b)=>b.amount-a.amount).slice(0,5);
  }
  function build(ms,cats,plans,y){
    const entries=ms.filter(r=>+r.year===y&&!r.excluded&&!r.is_opening_balance);
    const date=entries.map(r=>String(r.accounting_date||'').slice(0,10)).filter(v=>/^\d{4}-\d\d-\d\d$/.test(v)).sort().pop();
    if(!date)throw Error('Nessun movimento per il '+y+'. Seleziona un anno con dati.');
    const [,month]=date.split('-').map(Number);
    const months=Analytics.yearMonths.slice(0,month);
    const rows=Analytics.plan(analysisActualRows(ms,cats,plans,y,months),Analytics.periods(ms,y),months).filter(r=>r.movement==='USCITE');
    const areas=['PET','FIGLI','SPESA','USCITE VARIE'].map(name=>{
      const misc=name==='USCITE VARIE';
      const includes=r=>misc?r.category===name:r.group===name&&r.category!=='USCITE VARIE';
      const items=rows.filter(includes).map(r=>{
        const plan=r.bdg.map(v=>Math.round(-v*100));
        const sum=a=>a.reduce((s,n)=>s+n,0);
        return {label:r.category,actual:Math.round(-r.actual*100),annual:sum(plan),
          target:sum(plan.slice(0,month))};
      });
      const amount=k=>items.reduce((s,r)=>s+r[k],0);
      return {name,actual:amount('actual'),annual:amount('annual'),target:amount('target'),
        items:misc?[]:items,top:misc?topFive(entries.filter(r=>r.movement==='USCITE'&&includes(r))):[]};
    });
    return {date,areas,basis:'budget-month',comment:''};
  }
  // Local preview stays available offline and before MailApp activation.
function familyView_(data){
  const safe=s=>String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const euro=n=>(n<0?'-':'')+(Math.abs(n)/100).toFixed(2).replace('.',',').replace(/\B(?=(\d{3})+(?!\d))/g,'.')+' €';
  const [year,m]=data.date.split('-'),date=data.date.split('-').reverse().join('/');
  const month='gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre'.split(' ')[+m-1];
  const period=+m===1?'Gennaio':'Gennaio – '+month;
  const note=(data.comment||'').trim();
  const gap=r=>r.actual-r.target,order=(a,b)=>gap(b)-gap(a);
  const areas=data.areas.slice().sort(order);
  const risks=areas.flatMap(a=>a.items.length?a.items:[{...a,label:a.name}]).filter(r=>gap(r)>0).sort(order);
  const headline=risks.length?safe(risks[0].label)+' supera il budget del periodo di '+euro(gap(risks[0])):'Spese entro il budget del periodo';
  const subject='Home Finance · '+date+' · '+(risks.length?risks.length+' '+(risks.length===1?'voce da controllare':'voci da controllare'):'Spese in linea');
  const pair=(a,b)=>'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font:inherit;color:inherit"><tr><td style="overflow-wrap:anywhere">'+a+'</td><td align="right" style="padding-left:6px;white-space:nowrap">'+b+'</td></tr></table>';
  function meter(r,label,limit){
    const left=limit-r.actual,color=left<0?'#b42341':'#087557';
    const ratio=limit>0?Math.max(0,100*r.actual/limit):null;
    const percent=ratio==null?'':ratio.toFixed(1).replace('.',',')+'%';
    const width=ratio==null?(r.actual>0?100:0):Math.min(100,ratio);
    const balance=limit===0&&r.actual===0?'Senza budget né spese':left<0?'Oltre di '+euro(-left):left===0?'Budget esaurito':'Restano '+euro(left);
    return '<div style="margin-top:11px;font-size:13px">'+pair(label,'<b>'+euro(limit)+'</b>')+
      '<div style="margin:5px 0;background:#dfe8ef;border-radius:8px;overflow:hidden;height:7px"><div class="hf-fill" style="height:7px;background:'+color+';width:'+width.toFixed(2)+'%"></div></div>'+
      '<div style="color:'+color+'">'+pair(balance,percent)+'</div></div>';
  }
  const metrics=r=>meter(r,'Budget · '+period,r.target)+meter(r,'Budget annuo '+year,r.annual);
  const cards=areas.map(a=>{
    const over=a.actual>a.annual,flag=over?'Oltre il budget annuo':gap(a)>0?'Oltre il budget del periodo':'In linea';
    const accent=over?'#b42341':gap(a)>0?'#985400':'#087557';
    const sub=a.items.slice().sort(order).map(r=>'<div style="border-top:1px solid #dfe6ef;margin-top:16px;padding-top:14px;font-size:15px">'+pair('<b>'+safe(r.label)+'</b>','<b>'+euro(r.actual)+'</b>')+metrics(r)+'</div>').join('');
    const top=a.name==='USCITE VARIE'?'<h3 style="font-size:15px;margin:18px 0 6px">Le 5 descrizioni con più peso</h3>'+a.top.map(v=>'<div style="border-top:1px solid #dfe6ef;padding:9px 0;font-size:13px">'+pair(safe(v.label)+'<br>'+v.count+' mov.',euro(v.amount)+'<br>'+(a.actual>0?(v.amount*100/a.actual).toFixed(1).replace('.',',')+'%':'–'))+'</div>').join('')+'<small>Descrizioni simili raggruppate. Il budget è assegnato alla voce complessiva.</small>':'';
    return '<div style="background:white;border:1px solid #dfe6ef;border-radius:16px;margin:14px 0;padding:16px"><b style="color:'+accent+';font-size:13px">'+flag+'</b><h2 style="margin:5px 0;font-size:20px">'+safe(a.name)+'</h2><div style="background:#f1f6fc;padding:12px;border-radius:12px">'+pair('Speso','<b style="font-size:18px">'+euro(a.actual)+'</b>')+metrics(a)+'</div>'+sub+top+'</div>';
  }).join('');
  const html='<meta name="viewport" content="width=device-width, initial-scale=1"><style>@keyframes hfGrow{from{transform:scaleX(0)}to{transform:scaleX(1)}}@media(prefers-reduced-motion:no-preference){.hf-fill{transform-origin:left;animation:hfGrow .7s ease-out}}</style>'+
    '<div style="background:#f1f5fa;padding:8px;font:15px/1.4 Arial,sans-serif;color:#10253f"><div style="max-width:560px;margin:auto"><div style="padding:17px;background:#10253f;color:white;border-radius:16px"><strong style="font-size:13px;color:#76eac8">HOME FINANCE · '+date+'</strong>'+
    (note?'<div style="font-size:16px;margin:14px 0;overflow-wrap:anywhere;word-break:break-word">'+safe(note).replace(/\r?\n/g,'<br>')+'</div>':'')+
    '<h1 style="font-size:21px;line-height:1.25;margin:14px 0 8px">'+headline+'</h1>Spese al '+date+' confrontate con il budget fino a fine '+month+' e con quello annuale.</div>'+cards+
    '<div style="font-size:12px;color:#50657d">Percentuali di budget utilizzato. Le quote mensili seguono la stagionalità delle singole voci. Il mese di '+month+' è incluso per intero.</div></div></div>';
  const textRow=r=>[r.label||r.name,'Speso '+euro(r.actual),period+' '+euro(r.target),'Anno '+euro(r.annual)].join(' · ');
  const body=[note,'Spese al '+date,...areas.map(a=>[textRow(a),...a.items.map(textRow),...a.top.map(v=>v.label+' · '+euro(v.amount))].join('\n'))].filter(Boolean).join('\n\n');
  return {html,subject,body};
}
  const localPreview=familyView_;
  async function open(ms,cats,plans,y){
    const trigger=$('#family-report');
    trigger.disabled=true;
    try{
      const payload=build(ms,cats,plans,y);
      let preview;
      try{preview=await driveSync.family('family_preview',{payload})}
      catch{preview=localPreview(payload)}
      modal('Email famiglia','<div id="family-preview"><p></p><label for="family-comment">Commento iniziale (facoltativo)</label><textarea rows="2" maxlength="1000" id="family-comment" placeholder="Scrivi un messaggio prima dei dati…"></textarea><iframe title="Anteprima email" sandbox=""></iframe><div class="toolbar"><button class="primary" id="family-send">Invia a entrambi</button><span role="status"></span></div></div>');
      const box=$('#family-preview'),send=$('#family-send'),status=box.querySelector('[role=status]');
      box.querySelector('p').textContent='Destinatari · '+preview.to;
      box.querySelector('iframe').srcdoc=preview.html;
      const note=box.querySelector('#family-comment');
      let timer;
      note.oninput=()=>{
        payload.comment=note.value;
        clearTimeout(timer);
        timer=setTimeout(()=>{box.querySelector('iframe').srcdoc=localPreview(payload).html},200);
      };
      if(!preview.token){
        box.querySelector('p').textContent='Anteprima locale · invio diretto non disponibile. Copia il report e incollalo in una nuova email.';
        send.textContent='Copia email formattata';
        send.onclick=async()=>{
          try{
            preview=localPreview(payload);const text=preview.body;
            await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([preview.html],{type:'text/html'}),'text/plain':new Blob([text],{type:'text/plain'})})]);
            status.textContent='Copiata. Oggetto consigliato: '+preview.subject;
          }catch{status.textContent='Copia non disponibile. Seleziona il testo nell’anteprima.'}
        };
        return;
      }
      send.onclick=async()=>{
        send.disabled=true;note.readOnly=true;
        status.textContent='Verifica del messaggio…';
        try{
          const checked=await driveSync.family('family_preview',{payload});
          if(checked.to!==preview.to||checked.html!==localPreview(payload).html)throw Error();
          preview=checked;
        }catch{
          note.readOnly=false;send.disabled=false;status.textContent='Anteprima non confermata. Nessuna email inviata. Riapri il report e riprova.';return;
        }
        status.textContent='Invio in corso…';
        try{
          await driveSync.family('family_send',{payload,token:preview.token});
          status.textContent='Email inviata a entrambi.';send.hidden=true;
        }catch(e){status.textContent='Invio non confermato. Controlla la posta inviata prima di riprovare.'}
      };
    }catch(e){toast(e.message)}
    finally{trigger.disabled=false}
  }
  return {build,open,topFive,localPreview};
})();
