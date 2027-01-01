// Fixed private recipients in Script Properties, never supplied by a client.
function enableFamilyEmail() {
  return MailApp.getRemainingDailyQuota();
}
function familyEmail_(req,props){
  const to=props.getProperty('HF_FAMILY_TO');
  if(!to||to.split(',').length!==2||!req.payload||JSON.stringify(req.payload).length>12000)return reply_({ok:false,error:'family_setup'});
  const data=req.payload,names=['PET','FIGLI','SPESA','USCITE VARIE'];
  if(!/^\d{4}-\d\d-\d\d$/.test(data.date)||!Array.isArray(data.areas)||data.areas.length!==4)return reply_({ok:false,error:'invalid_request'});
  if(data.basis!=='dual-month'||!['budget','forecast'].includes(data.mode)||typeof data.comment!=='string'||data.comment.length>1000||+data.date.slice(5,7)<1||+data.date.slice(5,7)>12)return reply_({ok:false,error:'invalid_request'});
  const valid=r=>['actual','target','annual','frcTarget','frcAnnual'].every(k=>Number.isSafeInteger(r[k])&&Math.abs(r[k])<1e12);
  for(const [i,r] of data.areas.entries()){
    if(r.name!==names[i]||!valid(r)||!Array.isArray(r.items)||r.items.length>30||!r.items.every(valid)||!Array.isArray(r.top)||r.top.length>10||!r.top.every(v=>Number.isSafeInteger(v.amount)&&Number.isSafeInteger(v.count)))return reply_({ok:false,error:'invalid_request'});
  }
  const {html,subject,body,attachment}=familyView_(data);
  if(html.length>90000)return reply_({ok:false,error:'invalid_request'});
  const cache=CacheService.getScriptCache(),hash=sha256_(html+attachment+to);
  if(req.action==='family_preview'){
    const token=Utilities.getUuid();
    cache.put('family:'+token,hash,600);
    return reply_({ok:true,html,attachment,to,token});
  }
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(5000))return reply_({ok:false,error:'busy'});
  try{
    const key='family:'+req.token;
    if(cache.get(key)!==hash||cache.get('sent:'+hash)||enableFamilyEmail()<2)return reply_({ok:false,error:'family_expired'});
    cache.remove(key);cache.put('sent:'+hash,'1',120);
  }finally{lock.releaseLock()}
  const file=Utilities.newBlob(attachment,'text/html','Home-Finance-'+data.date+'.html');
  MailApp.sendEmail({to,subject,body,htmlBody:html,attachments:[file],name:'Home Finance'});
  return reply_({ok:true});
}
function familyView_(data){
  const safe=s=>String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const euro=n=>(n<0?'-':'')+(Math.abs(n)/100).toFixed(2).replace('.',',').replace(/\B(?=(\d{3})+(?!\d))/g,'.')+' €';
  const [year,m]=data.date.split('-'),date=data.date.split('-').reverse().join('/');
  const month='gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre'.split(' ')[+m-1];
  const period=+m===1?'Gennaio':'Gennaio – '+month;
  const note=(data.comment||'').trim();
  const subject='HOME FINANCE | Gestione spese variabili';
  const modes=data.mode==='forecast'?['forecast','budget']:['budget','forecast'];
  const label=k=>k==='forecast'?'Forecast':'Budget';
  const pct=n=>(n>0&&n<0.05?'<0,1':n.toFixed(1).replace('.',','))+'%';
  const pair=(a,b)=>'<div style="overflow:hidden"><b style="float:right;margin-left:4px">'+b+'</b>'+a+'</div>';
  const green='#087557',red='#bc2545';
  const bar=(spent,limit)=>{
    const over=spent>limit;
    const width=limit>0?(over?limit/spent:Math.max(0,spent/limit)):0;
    return '<div class="hf-fill" style="background:'+(over?red:'#dce4ef')+';height:11px;border-radius:6px;overflow:hidden;margin:6px 0"><div style="box-sizing:border-box;height:11px;background:'+green+';width:'+(width*100).toFixed(3)+'%;'+(over&&limit>0?'border-right:2px solid white':'')+'"></div></div>';
  };
  function meter(r,title,limit){
    const excess=r.actual-limit;
    const over=excess>0;
    const ratio=limit>0?(over?'+':'')+pct(100*(over?excess:r.actual)/limit)+(over?' oltre':' usato'):'';
    const balance=over?(limit?'Oltre di ':'Non previsti ')+euro(excess):excess===0?(limit?'Limite raggiunto':'Nessuno stanziamento'):'Restano '+euro(-excess);
    return '<div style="margin-top:11px;font-size:13px">'+pair(title,euro(limit))+bar(r.actual,limit)+
      '<div style="color:'+(over?red:green)+';font-weight:700;'+(over?'background:#ffedf1;padding:5px;border-radius:6px':'')+'">'+pair(balance,ratio)+'</div></div>';
  }
  function section(mode){
    const project=r=>mode==='forecast'?{...r,target:r.frcTarget,annual:r.frcAnnual}:r;
    const gap=r=>r.actual-r.target,order=(a,b)=>gap(b)-gap(a);
    const areas=data.areas.map(a=>({...project(a),items:a.items.map(project).sort(order)})).sort(order);
    const risks=areas.flatMap(a=>a.items.length&&a.name!=='FIGLI'?a.items:[{...a,label:a.name}]).filter(r=>gap(r)>0).sort(order);
    const headline=risks.length?safe(risks[0].label)+' supera il '+mode+' del periodo di '+euro(gap(risks[0])):'Spese entro il '+mode+' del periodo';
    const metrics=r=>meter(r,period,r.target)+meter(r,'Anno '+year,r.annual);
    const cards=areas.map(a=>{
      const over=a.actual>a.annual,flag=over?'Oltre il '+mode+' annuo':gap(a)>0?'Oltre il '+mode+' del periodo':'In linea';
      const sub=a.items.map(r=>'<div style="border-top:1px solid #dfe6ef;margin-top:16px;padding-top:14px">'+pair('<b>'+safe(r.label)+'</b>',euro(r.actual))+metrics(r)+'</div>').join('');
      const top=a.name==='USCITE VARIE'?'<h3 style="font-size:15px">USCITE EXTRA · Top 10</h3><small>Peso sul gruppo USCITE EXTRA · '+euro(a.extraTotal)+'</small>'+a.top.map(v=>'<div style="border-top:1px solid #dfe6ef;padding:9px 0;font-size:13px">'+pair(safe(v.label)+' · '+v.count+' mov.',euro(v.amount)+(a.extraTotal>0?' · '+pct(v.amount*100/a.extraTotal):''))+'</div>').join('')+'<small>Descrizioni simili raggruppate. I limiti sopra si riferiscono alla sola voce USCITE VARIE.</small>':'';
      const box='<b style="color:'+(over||gap(a)>0?red:green)+';font-size:13px">'+flag+'</b><div style="font-size:18px;margin:6px 0">'+pair('<strong>'+safe(a.name)+'</strong>',euro(a.actual))+'</div>'+metrics(a);
      return '<div style="background:white;border:1px solid #dfe6ef;border-radius:16px;margin:12px 0;padding:16px">'+(sub||top?'<details><summary style="cursor:pointer;list-style:none">'+box+'<div class="hf-more" style="margin-top:12px;color:#24549a;font-size:13px;font-weight:bold">'+(top?'USCITE EXTRA · Movimenti principali':'Sottovoci · '+a.items.length)+'</div></summary>'+sub+top+'</details>':box)+'</div>';
    }).join('');
    const textRow=r=>[r.label||r.name,'Speso '+euro(r.actual),period+' '+euro(r.target),'Anno '+euro(r.annual)].join(' · ');
    const text=areas.map(a=>[textRow(a),...a.items.map(textRow),...a.top.map(v=>v.label+' · '+euro(v.amount))].join('\n')).join('\n\n');
    return {html:'<div class="hf-'+mode+'"><h1 style="font-size:20px;line-height:1.3;margin:18px 4px 8px">'+label(mode)+' · '+headline+'</h1>'+cards+'</div>',text:label(mode)+'\n'+text};
  }
  const views=modes.map(section);
  const css='<style>.hf-more:after{content:"  ＋"}details[open] .hf-more:after{content:"  −"}summary::-webkit-details-marker{display:none}.hf-tabs label{display:inline-block;cursor:pointer;padding:11px 18px;font-weight:bold;border-radius:10px;background:white}#hf-budget:checked~.hf-forecast,#hf-forecast:checked~.hf-budget{display:none!important}#hf-budget:checked~.hf-tabs .hf-b,#hf-forecast:checked~.hf-tabs .hf-f{background:#10253f;color:white}.hf-toggle:focus-visible~.hf-tabs{outline:2px solid #246bfd}@keyframes hfGrow{from{transform:scaleX(0)}to{transform:scaleX(1)}}@media(prefers-reduced-motion:no-preference){.hf-fill{transform-origin:left;animation:hfGrow .55s ease-out}}</style>';
  const controls=['budget','forecast'].map(k=>'<input type="radio" class="hf-toggle" style="position:absolute;opacity:0;width:1px;height:1px" id="hf-'+k+'" name="hf-mode" '+(k===modes[0]?'checked':'')+'>').join('')+
    '<div class="hf-tabs" style="text-align:center;margin:14px 0"><label class="hf-b" for="hf-budget">Budget</label> <label class="hf-f" for="hf-forecast">Forecast</label></div>';
  const intro='<div style="padding:17px;background:#10253f;color:white;border-radius:16px"><strong style="font-size:13px;color:#76eac8">HOME FINANCE · '+date+'</strong>'+
    '<div style="margin-top:8px">Spese al '+date+' · '+month+' incluso per intero</div></div>'+
    (note?'<div style="background:#fff;color:#10253f;border:1px solid #d6e0ed;border-left:4px solid #087557;border-radius:13px;margin:12px 0;padding:16px;overflow-wrap:anywhere;word-break:break-word"><strong style="font-size:12px;color:#087557;letter-spacing:1px">COMMENTO</strong><div style="font-size:16px;margin-top:6px">'+safe(note).replace(/\r?\n/g,'<br>')+'</div></div>':'');
  const info='<div style="font-size:13px;padding:8px"><b style="color:#087557">■ Entro il limite</b> &nbsp; <b style="color:#bc2545">■ Eccedenza</b><br>Il tratto rosso indica solo la spesa in più. Tocca una voce per i dettagli.</div>';
  const wrap=hint=>'<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+css+
    '<div style="background:#f1f5fa;padding:8px;font:15px/1.4 Arial,sans-serif;color:#10253f"><div style="max-width:560px;margin:auto">'+intro+hint+controls+info+views.map(v=>v.html).join('')+'</div></div>';
  // The message is static and always starts with Budget. Only the attachment follows data.mode.
  const summaries=['budget','forecast'].map(mode=>{
    const title=label(mode);
    const groups=data.areas.map(a=>({
      name:a.name,actual:a.actual,target:mode==='budget'?a.target:a.frcTarget,
      annual:mode==='budget'?a.annual:a.frcAnnual
    })).sort((a,b)=>(b.actual-b.target)-(a.actual-a.target));
    const cards=groups.map(r=>{
      const flag=r.actual>r.annual?'Oltre il '+mode+' annuo':r.actual>r.target?'Oltre il '+mode+' del periodo':'In linea';
      return '<div style="background:#fff;border:1px solid #dfe6ef;border-radius:14px;margin:10px 0;padding:15px">'+
        '<div style="font-size:18px">'+pair('<strong>'+safe(r.name)+'</strong>',euro(r.actual))+'</div>'+
        '<b style="font-size:13px;color:'+(flag==='In linea'?green:red)+'">'+flag+'</b>'+
        meter(r,period,r.target)+meter(r,'Anno '+year,r.annual)+'</div>';
    }).join('');
    const heading='<h1 style="border-radius:12px;padding:13px 15px;margin:20px 0 8px;font-size:19px;color:white;background:'+(mode==='budget'?'#174b7d':'#00695c')+'">Spese vs '+title+'</h1>';
    const balance=n=>n<0?'oltre di '+euro(-n):'restano '+euro(n);
    const text=groups.map(r=>[r.name+' · Speso '+euro(r.actual),period+' '+euro(r.target)+' · '+balance(r.target-r.actual),'Anno '+year+' '+euro(r.annual)+' · '+balance(r.annual-r.actual)].join('\n')).join('\n\n');
    return {html:heading+cards,text:'Spese vs '+title+'\n'+text};
  });
  const hint='Le sottovoci e i movimenti principali sono nell’allegato HTML interattivo.';
  const html='<meta name="viewport" content="width=device-width, initial-scale=1"><div style="background:#f1f5fa;padding:8px;font:15px/1.4 Arial,sans-serif;color:#10253f"><div style="max-width:560px;margin:auto">'+intro+
    '<p style="font-size:13px;color:#50657d">'+hint+'</p><b style="color:#087557">■ Entro il limite</b> &nbsp; <b style="color:#bc2545">■ Eccedenza</b>'+
    summaries.map(s=>s.html).join('')+'</div></div>';
  const attachment='<!doctype html><html lang="it"><head><title>Home Finance</title></head><body style="margin:0">'+wrap('')+'</body></html>';
  const body=['Spese al '+date,note,hint,...summaries.map(v=>v.text)].filter(Boolean).join('\n\n');
  return {html,subject,body,attachment};
}
