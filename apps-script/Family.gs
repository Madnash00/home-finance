// Fixed private recipients in Script Properties, never supplied by a client.
function enableFamilyEmail() {
  return MailApp.getRemainingDailyQuota();
}
function familyEmail_(req,props){
  const to=props.getProperty('HF_FAMILY_TO');
  if(!to||to.split(',').length!==2||!req.payload||JSON.stringify(req.payload).length>12000)return reply_({ok:false,error:'family_setup'});
  const data=req.payload,names=['PET','FIGLI','SPESA','USCITE VARIE'];
  if(!/^\d{4}-\d\d-\d\d$/.test(data.date)||!Array.isArray(data.areas)||data.areas.length!==4)return reply_({ok:false,error:'invalid_request'});
  if(data.basis!=='budget-month'||typeof data.comment!=='string'||data.comment.length>1000||+data.date.slice(5,7)<1||+data.date.slice(5,7)>12)return reply_({ok:false,error:'invalid_request'});
  const valid=r=>['actual','target','annual'].every(k=>Number.isSafeInteger(r[k])&&Math.abs(r[k])<1e12);
  for(const [i,r] of data.areas.entries()){
    if(r.name!==names[i]||!valid(r)||!Array.isArray(r.items)||r.items.length>30||!r.items.every(valid)||!Array.isArray(r.top)||r.top.length>5||!r.top.every(v=>Number.isSafeInteger(v.amount)&&Number.isSafeInteger(v.count)))return reply_({ok:false,error:'invalid_request'});
  }
  const {html,subject,body}=familyView_(data);
  if(html.length>90000)return reply_({ok:false,error:'invalid_request'});
  const cache=CacheService.getScriptCache(),hash=sha256_(html+to);
  if(req.action==='family_preview'){
    const token=Utilities.getUuid();
    cache.put('family:'+token,hash,600);
    return reply_({ok:true,html,to,token});
  }
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(5000))return reply_({ok:false,error:'busy'});
  try{
    const key='family:'+req.token;
    if(cache.get(key)!==hash||cache.get('sent:'+hash)||enableFamilyEmail()<2)return reply_({ok:false,error:'family_expired'});
    cache.remove(key);cache.put('sent:'+hash,'1',120);
  }finally{lock.releaseLock()}
  MailApp.sendEmail({to,subject,body,htmlBody:html,name:'Home Finance'});
  return reply_({ok:true});
}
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
