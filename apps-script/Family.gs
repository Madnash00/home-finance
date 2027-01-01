// Fixed private recipients in Script Properties, never supplied by a client.
function enableFamilyEmail() {
  return MailApp.getRemainingDailyQuota();
}
function familyEmail_(req,props){
  const to=props.getProperty('HF_FAMILY_TO');
  if(!to||to.split(',').length!==2||!req.payload||JSON.stringify(req.payload).length>12000)return reply_({ok:false,error:'family_setup'});
  const data=req.payload,names=['PET','FIGLI','SPESA','USCITE VARIE'];
  if(!/^\d{4}-\d\d-\d\d$/.test(data.date)||!Array.isArray(data.areas)||data.areas.length!==4)return reply_({ok:false,error:'invalid_request'});
  const safe=v=>String(v||'').slice(0,65).replace(/[^a-zA-ZÀ-ÿ0-9 &'+()\-]/g,' ').replace(/&/g,'&amp;');
  const euro=n=>(n<0?'-':'')+(Math.abs(n)/100).toFixed(2).replace('.',',').replace(/\B(?=(\d{3})+(?!\d))/g,'.')+' €';
  const date=data.date.split('-').reverse().join('/');
  const red='#b82740',green='#087653',amber='#925700';
  const gap=r=>r.actual-r.target;
  const badge=r=>r.actual>r.annual?[red,r.annual?'Oltre il forecast annuo':'Spesa non prevista']:gap(r)>0?[amber,'Sopra il ritmo previsto']:[green,'In linea'];
  const valid=r=>['actual','target','annual'].every(k=>Number.isSafeInteger(r[k])&&Math.abs(r[k])<1e12);
  for(const [i,r] of data.areas.entries()){
    if(r.name!==names[i]||!valid(r)||!Array.isArray(r.items)||r.items.length>30||!r.items.every(valid)||!Array.isArray(r.top)||r.top.length>5||!r.top.every(v=>Number.isSafeInteger(v.amount)&&Number.isSafeInteger(v.count)))return reply_({ok:false,error:'invalid_request'});
  }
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
  MailApp.sendEmail({to,subject,body:headline+'\n'+areas.map(a=>a.name+' '+euro(a.actual)+' / '+euro(a.target)).join('\n'),htmlBody:html,name:'Home Finance'});
  return reply_({ok:true});
}
