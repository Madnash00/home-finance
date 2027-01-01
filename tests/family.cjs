const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(__dirname+'/../'+f,'utf8');
const app=read('docs/app.js'),sent=[],cache=new Map();
const ctx={MailApp:{getRemainingDailyQuota:()=>2,sendEmail:m=>sent.push(m)},CacheService:{getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v),remove:k=>cache.delete(k)})},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},Utilities:{newBlob:(content,type,name)=>({content,type,name}),getUuid:()=>'token'},sha256_:v=>v,reply_:v=>v};
vm.runInNewContext(app.slice(app.indexOf('function isCashPlan'),app.indexOf('function actualRowsByCategory'))+read('docs/analysis.js')+read('docs/family.js')+read('apps-script/Family.gs')+';this.F=FamilyReport',ctx);
const base={movement:'USCITE',year:2027,month:1,accounting_date:'2027-01-31',group:'USCITE EXTRA',category:'USCITE VARIE',amount:-22};
const list=['Shop ABC 123','Shop ABC 456','Aaa','Bbb','Ccc','Ddd','Eee'].map(description=>({...base,description}));
const payload=ctx.F.build([...list,{...base,excluded:true},{...base,group:'FIGLI',category:'ABBIGLIAMENTO FIGLI',amount:-200}],[],[{...base,group:'FIGLI',category:'ABBIGLIAMENTO FIGLI',budget:-1200,forecast:-4500}],2027);
assert.equal(payload.areas[1].target,10000);
assert.equal(payload.areas[3].top.length,6);
assert.equal(payload.areas[3].top[0].amount,4400);
assert.equal(payload.areas[3].actual,15400);
const props={getProperty:()=>'a@example.com,b@example.com'};
const {token,html}=ctx.familyEmail_({action:'family_preview',payload},props);
assert.ok(!html.includes('SCUOLA'));assert.equal(sent.length,0);
const send=()=>ctx.familyEmail_({action:'family_send',payload,token,to:'other@example.com'},props);
assert.ok(send().ok);assert.equal(sent[0].to,props.getProperty());assert.equal(send().ok,false);assert.equal(sent.length,1);
assert.equal(ctx.F.localPreview(payload).html,html);
const clothing={...base,group:'FIGLI',category:'ABBIGLIAMENTO FIGLI',month:3,accounting_date:'2027-03-13',amount:-600};
const march=ctx.F.build([clothing,...[10,20,30,40].map((n,i)=>({...clothing,month:i+1,year:2026,amount:-n}))],[],[{...clothing,budget:-1000,forecast:-9999}],2027);
for(const row of [march.areas[1]]){
  assert.equal(row.target,60000);
  assert.equal(row.annual,100000);
  assert.equal(row.actual,60000);
}
march.comment='Ciao famiglia!\n<test> & più';
const mail=ctx.F.localPreview(march);
assert.ok(mail.html.includes('Ciao famiglia!<br>&lt;test&gt; &amp; più'));
assert.ok(mail.html.indexOf('Ciao famiglia')<mail.html.indexOf('<h1'));
assert.ok(mail.body.includes(march.comment));
assert.ok(mail.html.includes('Gennaio – marzo'));
assert.ok(mail.html.includes('1.000,00 €'));
const check=ctx.familyEmail_({action:'family_preview',payload:march},props);
assert.equal(check.html,mail.html);
march.comment='modifica';
assert.equal(ctx.familyEmail_({action:'family_send',payload:march,token:check.token},props).ok,false);
assert.equal(sent.length,1);
assert.equal(sent[0].attachments[0].type,'text/html');
assert.match(sent[0].attachments[0].content,/<details><summary/);
assert.doesNotMatch(sent[0].attachments[0].content,/<script|https?:\/\//);
assert.equal(march.areas[1].frcTarget,599940);
assert.equal(march.areas[1].frcAnnual,999900);
march.mode='forecast';
const alternative=ctx.F.localPreview(march);
assert.match(alternative.attachment,/id="hf-forecast" name="hf-mode" checked/);
assert.ok(alternative.attachment.indexOf('class="hf-forecast"')<alternative.attachment.indexOf('class="hf-budget"'));
assert.ok(alternative.html.includes('5.999,40 €'));
const over=ctx.F.build([{...clothing,amount:-150}],[],[{...clothing,budget:-480,forecast:-960}],2027);
const overView=ctx.F.localPreview(over);
assert.match(overView.html,/\+25,0% oltre/);
assert.match(overView.html,/width:80.000%/);
assert.match(overView.html,/Oltre di 30,00 €/);
assert.doesNotMatch(overView.html,/NaN|Infinity/);
assert.equal(ctx.familyEmail_({action:'family_preview',payload:over},props).html,overView.html);
for(const content of [sent[0].htmlBody,sent[0].body,alternative.html,alternative.body]){
  assert.doesNotMatch(content,/SCUOLA|SHOP ABC|<details|<input|<summary/);
  const parts=content.split('Spese vs Forecast');
  assert.equal(parts.length,2);
  assert.match(parts[0],/Spese vs Budget/);
  for(const part of parts)for(const area of ['VARIE PET','ABBIGLIAMENTO FIGLI','SPESA','USCITE EXTRA'])assert.equal(part.split(area).length,2);
}
assert.doesNotMatch(sent[0].attachments[0].content,/SCUOLA/);
assert.match(sent[0].attachments[0].content,/SHOP ABC/);
assert.equal(alternative.html,ctx.F.localPreview({...march,mode:'budget'}).html);
assert.equal(check.attachment,mail.attachment);
for(const part of [mail.html,mail.attachment]){
  const end=part.indexOf('incluso per intero</div></div>');
  assert.ok(end>0&&part.indexOf('COMMENTO')>end);
  assert.ok(part.indexOf('Ciao famiglia')>end&&part.indexOf('Ciao famiglia')<part.indexOf('<h1'));
  assert.ok(part.includes('&lt;test&gt; &amp; più'));
}
for(const part of [sent[0].htmlBody,sent[0].attachments[0].content])assert.ok(!part.includes('COMMENTO'));
assert.equal(sent[0].subject,'HOME FINANCE | Gestione spese variabili');
const sample=ctx.F.build([...list, ...['Fff','Ggg','Hhh','Iii','Jjj','Kkk'].map(description=>({...base,description,category:'PRELEVAMENTI',amount:-30})),clothing,{...clothing,category:'VARIE FIGLI'},{...clothing,category:'SCUOLA'}],[],[],2027);
assert.equal(sample.areas[1].actual,60000);
assert.equal(sample.areas[1].items.length,0);
assert.equal(sample.areas[3].actual,33400);
assert.equal(sample.areas[3].top.length,10);
assert.equal(sample.areas[3].top[0].count,2);
const view=ctx.F.localPreview(sample);
assert.doesNotMatch(view.attachment,/SCUOLA|VARIE FIGLI/);
assert.match(view.attachment,/ABBIGLIAMENTO FIGLI/);
assert.match(view.attachment,/USCITE EXTRA · Top 10/);
assert.equal(ctx.familyEmail_({action:'family_preview',payload:sample},props).attachment,view.attachment);
for(const [index,group,category,other] of [[0,'PET','VARIE PET','VETERINARIO'],[1,'FIGLI','ABBIGLIAMENTO FIGLI','SCUOLA']]){
  const row={...base,group,category};
  const data=ctx.F.build([...Array.from('ABCDEFGHIJK',(letter,i)=>({...row,description:'Shop '+letter+letter,amount:-i-1})),
    {...row,description:'POS PRESSO Shop AA 1234',amount:-20},{...row,category:other,description:'Excluded',amount:-900}],
    [],[{...row,budget:-120,forecast:-240},{...row,category:other,budget:-500,forecast:-700}],2027);
  const a=data.areas[index];
  assert.equal(a.name,category);
  assert.deepEqual([a.actual,a.annual,a.frcAnnual,a.top.length,a.top[0].count,a.top[0].amount],[8600,12000,24000,10,2,2100]);
  assert.ok(ctx.F.localPreview(data).attachment.includes(category+' · Top 10'));
}
