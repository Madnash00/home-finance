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
  // Local preview stays available offline and before MailApp activation.
  function localPreview(data){
  const safe=v=>String(v||'').slice(0,65).replace(/[^a-zA-ZÀ-ÿ0-9 &'+()\-]/g,' ').replace(/&/g,'&amp;');
  const euro=n=>(n<0?'-':'')+(Math.abs(n)/100).toFixed(2).replace('.',',').replace(/\B(?=(\d{3})+(?!\d))/g,'.')+' €';
  const date=data.date.split('-').reverse().join('/');
  const red='#b82740',green='#087653',amber='#925700';
  const gap=r=>r.actual-r.target;
  const badge=r=>r.actual>r.annual?[red,r.annual?'Oltre il forecast annuo':'Spesa non prevista']:gap(r)>0?[amber,'Sopra il ritmo previsto']:[green,'In linea'];
  const areas=data.areas.slice().sort((a,b)=>gap(b)-gap(a));
  const risks=areas.flatMap(a=>a.items.length?a.items.map(r=>({...r,group:a.name})):[{...a,label:a.name,group:''}]).filter(r=>gap(r)>0).sort((a,b)=>gap(b)-gap(a));
  const lead=risks[0];
  const subject='Home Finance · '+date+' · '+(lead?risks.length+' '+(risks.length===1?'voce da controllare':'voci da controllare'):'Spese in linea');
  const headline=lead?safe(lead.label)+' supera la previsione di '+euro(gap(lead)):'Le spese sono in linea con il piano';
  const line=(left,right,color)=>'<table width="100%" role="presentation" style="border-top:1px solid #e4ebf3;font-size:14px"><tr><td style="padding:9px 0;overflow-wrap:anywhere">'+left+'</td><td align="right" style="padding:9px 0;color:'+color+';white-space:nowrap">'+right+'</td></tr></table>';
  const bar=(pct,color)=>'<div style="background:#e8eef5;height:8px;border-radius:8px;margin:9px 0"><div style="height:8px;background:'+color+';width:'+Math.min(100,Math.max(0,pct))+'%;border-radius:8px"></div></div>';
  const cards=areas.map(a=>{
    const [color,state]=badge(a),delta=gap(a);
    const extra=a.name==='USCITE VARIE'?'<h4 style="margin:18px 0 6px">Le 5 descrizioni con più peso</h4>'+ (a.top.map(v=>line(safe(v.label)+'<br><small>'+v.count+' mov.</small>',euro(v.amount)+'<br><small>'+(a.actual>0?(100*v.amount/a.actual).toFixed(1).replace('.',',')+'%':'–')+'</small>','#183952')).join('')||'Nessuna descrizione raggruppabile.')+'<small>Gruppi stimati dalle descrizioni. Le operazioni senza testo utile restano nel totale.</small>':
      a.items.slice().sort((x,y)=>gap(y)-gap(x)).map(r=>line(safe(r.label)+'<br><small>Previsti '+euro(r.target)+'</small>', '<b>'+euro(r.actual)+'</b><br><small>'+(gap(r)>0?'+'+euro(gap(r)):gap(r)<0?euro(gap(r)):'In linea')+'</small>',badge(r)[0])).join('');
    return '<div style="margin:14px 0;padding:18px;background:#fff;border-radius:16px;border:1px solid #dfe7ef"><b style="color:'+color+';font-size:13px">'+state+'</b><h2 style="margin:4px 0;font-size:19px">'+a.name+'</h2><strong style="font-size:25px">'+euro(a.actual)+'</strong><div style="font-size:14px">Previsti '+euro(a.target)+'</div>'+bar(a.target?100*a.actual/a.target:a.actual?100:0,color)+'<b style="color:'+color+'">'+euro(Math.abs(delta))+(delta>0?' sopra il previsto':delta<0?' sotto il previsto':' di scostamento')+'</b><p style="font-size:13px;color:#51627a">Forecast annuo '+euro(a.annual)+' · '+(a.actual>a.annual?'Superato di ':'Restano ')+euro(Math.abs(a.annual-a.actual))+'</p>'+extra+'</div>';
  }).join('');
  const html='<meta name="viewport" content="width=device-width, initial-scale=1"><div style="background:#f1f5fa;padding:10px;font:16px/1.45 Arial,sans-serif;color:#10253f"><div style="max-width:560px;margin:auto"><div style="background:#10253f;color:#fff;border-radius:16px;padding:22px"><b style="color:#76eac8;font-size:13px">HOME FINANCE · '+date+'</b><h1 style="font-size:23px;margin:12px 0">'+headline+'</h1>Dal 1° gennaio al '+date+'. '+(lead?'Controlliamo prima le spese evidenziate, per distinguere gli anticipi dagli aumenti effettivi.':'Continuiamo a monitorare le quattro aree.')+'</div>'+cards+'<p style="font-size:12px;color:#50657d">Spese espresse in positivo. Il forecast segue i pesi mensili storici e considera il mese in corso fino all’ultimo movimento registrato. Rosso per il superamento annuo, arancione per quello del periodo.</p></div></div>';
    return {html,subject};
  }
  async function open(ms,cats,plans,y){
    const trigger=$('#family-report');
    trigger.disabled=true;
    try{
      const payload=build(ms,cats,plans,y);
      let preview;
      try{preview=await driveSync.family('family_preview',{payload})}
      catch{preview=localPreview(payload)}
      modal('Email famiglia','<div id="family-preview"><p></p><iframe title="Anteprima email" sandbox=""></iframe><div class="toolbar"><button class="primary" id="family-send">Invia a entrambi</button><span role="status"></span></div></div>');
      const box=$('#family-preview'),send=$('#family-send'),status=box.querySelector('[role=status]');
      box.querySelector('p').textContent='Destinatari · '+preview.to;
      box.querySelector('iframe').srcdoc=preview.html;
      if(!preview.token){
        box.querySelector('p').textContent='Anteprima locale · invio diretto non disponibile. Copia il report e incollalo in una nuova email.';
        send.textContent='Copia email formattata';
        send.onclick=async()=>{
          try{
            const text=new DOMParser().parseFromString(preview.html,'text/html').body.textContent;
            await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([preview.html],{type:'text/html'}),'text/plain':new Blob([text],{type:'text/plain'})})]);
            status.textContent='Copiata. Oggetto consigliato: '+preview.subject;
          }catch{status.textContent='Copia non disponibile. Seleziona il testo nell’anteprima.'}
        };
        return;
      }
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
  return {build,open,topFive,localPreview};
})();
