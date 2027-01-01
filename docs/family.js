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
    const [,month,day]=date.split('-').map(Number);
    const months=Analytics.yearMonths.slice(0,month);
    const rows=Analytics.plan(analysisActualRows(ms,cats,plans,y,months),Analytics.periods(ms,y),months).filter(r=>r.movement==='USCITE');
    const areas=['PET','FIGLI','SPESA','USCITE VARIE'].map(name=>{
      const misc=name==='USCITE VARIE';
      const includes=r=>misc?r.category===name:r.group===name&&r.category!=='USCITE VARIE';
      const items=rows.filter(includes).map(r=>{
        const plan=r.frc.map(v=>Math.round(-v*100));
        const sum=a=>a.reduce((s,n)=>s+n,0);
        return {label:r.category,actual:Math.round(-r.actual*100),annual:sum(plan),
          target:sum(plan.slice(0,month-1))+Math.round(plan[month-1]*day/new Date(y,month,0).getDate())};
      });
      const amount=k=>items.reduce((s,r)=>s+r[k],0);
      return {name,actual:amount('actual'),annual:amount('annual'),target:amount('target'),
        items:misc?[]:items,top:misc?topFive(entries.filter(r=>r.movement==='USCITE'&&includes(r))):[]};
    });
    return {date,areas};
  }
  async function open(ms,cats,plans,y){
    const trigger=$('#family-report');
    trigger.disabled=true;
    try{
      const payload=build(ms,cats,plans,y);
      const preview=await driveSync.family('family_preview',{payload});
      modal('Email famiglia','<div id="family-preview"><p></p><iframe title="Anteprima email" sandbox=""></iframe><div class="toolbar"><button class="primary" id="family-send">Invia a entrambi</button><span role="status"></span></div></div>');
      const box=$('#family-preview'),send=$('#family-send'),status=box.querySelector('[role=status]');
      box.querySelector('p').textContent='Destinatari · '+preview.to;
      box.querySelector('iframe').srcdoc=preview.html;
      send.onclick=async()=>{
        send.disabled=true;status.textContent='Invio in corso…';
        try{
          await driveSync.family('family_send',{payload,token:preview.token});
          status.textContent='Email inviata a entrambi.';send.hidden=true;
        }catch(e){status.textContent='Invio non confermato. Controlla la posta inviata prima di riprovare.'}
      };
    }catch(e){toast(e.message)}
    finally{trigger.disabled=false}
  }
  return {build,open,topFive};
})();
