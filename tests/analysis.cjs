const assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm');
const read=f=>fs.readFileSync(__dirname+'/../docs/'+f,'utf8');
const src=read('app.js');
const ctx={console,setTimeout,clearTimeout,TextEncoder,TextDecoder,Blob,atob,btoa,Uint8Array,ArrayBuffer,Promise};
ctx.window=ctx.self=ctx;ctx.navigator={userAgent:'test'};
vm.createContext(ctx);
vm.runInContext(src.slice(src.indexOf('function isCashPlan'),src.indexOf('function actualRowsByCategory')),ctx);
vm.runInContext(read('analysis.js')+read('reports.js')+';this.A=Analytics;this.R=FinanceReports;',ctx);
const {A,R}=ctx;
const base={movement:'USCITE',category:'Test',group:'Casa',year:2031,month:1,accounting_date:'2031-01-31',amount:-65,bank:'ISP',note:'Nota prova'};
const plans=[{...base,budget:-100.01,forecast:-120.05}];
const ms=[base,...[30,70,80,120].map((n,i)=>({...base,amount:-n,year:i<2?2030:2029,month:i%2?2:1})),{...base,year:2030,excluded:true,amount:-999}];
const idx=A.periods(ms,2031),selected=A.plan(plans,idx,[1])[0];
assert.equal(selected.w[0],.35);
assert.equal(selected.budget,-35);
assert.equal(A.plan(plans,idx,[])[0].budget,0);
assert.equal(A.plan(plans,idx,A.yearMonths)[0].forecast,-120.05);
assert.equal(A.trend(idx,'USCITE','Casa','Test')[1][0],55);
assert.equal(A.trend(idx,'USCITE')[0][1],null);
assert.equal(A.trend(idx,'USCITE','Altro')[0][0],0);
for(const [m,d,expected] of [['USCITE',1,true],['USCITE',-1,false],['ENTRATE',-2,true],['ENTRATE',1,false],['ENTRATE',0,false],['',2,false]])assert.equal(A.adverse(m,d),expected);
for(let n=-1250;n<=1250;n++){
  const w=A.weights([Array.from({length:12},(_,i)=>n%3?(i+1)*n:0),Array(12).fill(0)]);
  assert.equal(A.allocate(n/100,w).reduce((s,v)=>s+Math.round(v*100),0),n);
}
assert.equal(R.model(ms,[],plans,2031,[]).issues.length,1);
assert.equal(R.model([],[],plans,2031,[]).issues.length,0);
async function files(){
  for(const name of ['exceljs','jszip','jspdf.umd','jspdf.plugin.autotable'])vm.runInContext(read('vendor/'+name+'.min.js'),ctx,{filename:name});
  const data=R.model([...ms,...Array.from({length:1800},(_,i)=>({...base,category:'Voce '+(i%42),causale:'Pagamento con carta',extended_description:'Descrizione '+i+' dettagliata del movimento',note:i?'Nota '+i:'=1+2',amount:-2.97}))],[],plans,2031,[]);
  const pdf=R.pdf(data);
  assert.ok(pdf.byteLength>10000);
  const xls=await R.excel(data);
  const archive=await ctx.JSZip.loadAsync(xls);
  assert.ok(archive.file('xl/charts/chart3.xml'));
  for(const sample of [archive,await ctx.JSZip.loadAsync(await R.excel(R.model([],[],plans,2031,[])))]){
    const xml=await sample.file('xl/worksheets/sheet3.xml').async('string');
    assert.match(xml,/<outlinePr[^>]*\/><pageSetUpPr/);
    const book=await new ctx.ExcelJS.Workbook().xlsx.load(await sample.generateAsync({type:'uint8array'}));
    const report=book.getWorksheet('Actual vs FRCST');
    const last=report.lastRow;
    assert.equal(last.getCell(1).value,'TOTALE GENERALE');
    for(let i=1;i<=8;i++)assert.equal(last.getCell(i).fill.fgColor.argb,report.getCell(3,i).fill.fgColor.argb);
    assert.equal(last.getCell(5).font.color.argb,last.getCell(5).value>0?'FF168963':'FFC02039');
    assert.equal(last.getCell(6).font.color.argb,last.getCell(5).font.color.argb);
    assert.equal(book.getWorksheet('Piano mensile').getCell('R4').result,1);
  }
  if(process.env.REPORT_TEST_DIR){
    fs.writeFileSync(process.env.REPORT_TEST_DIR+'/test.pdf',Buffer.from(pdf));
    fs.writeFileSync(process.env.REPORT_TEST_DIR+'/test.xlsx',xls);
  }
  console.log('Validated PDF and Excel',pdf.byteLength,xls.length);
}
files().catch(e=>{console.error(e.stack);process.exitCode=1});
// Exercise the same handlers as the two UI controls, without writing a database.
const elements={'#app':{},'#all-planning-months':{}};
const jan={dataset:{planningMonth:'1'}};
Object.assign(ctx,{$:id=>elements[id],document:{querySelectorAll:s=>s==='[data-planning-month]'?[jan]:[]},scrollSnapshot:()=>0,restoreScroll:()=>{},yearThermometer:()=>'',esc:String,money:String,amount:String,amountCents:String,moneyCents:String,planningMonths:new Set(A.yearMonths),expandedPlanningMovements:new Set(['USCITE']),expandedPlanningGroups:new Set()});
vm.runInContext(src.slice(src.indexOf('async function planning('),src.indexOf('function movementDetail(')),ctx);
(async()=>{
  await ctx.planning(ms,[],plans,2031);
  const all=elements['#all-planning-months'];
  all.onclick();assert.equal(ctx.planningMonths.size,0);
  jan.onclick();assert.equal(ctx.planningMonths.size,1);
  assert.match(elements['#app'].innerHTML,/alert-delta/);
  all.onclick();assert.equal(ctx.planningMonths.size,12);
  assert.match(elements['#app'].innerHTML,/neutral-delta/);
  const selectors=['type','group','category'].map(trend=>({dataset:{trend}}));
  const el={querySelectorAll:()=>selectors};
  A.mount(el,ms,2031,plans);assert.match(el.innerHTML,/Casa/);assert.match(el.innerHTML,/trend-point/);assert.match(el.innerHTML,/role="tooltip"/);
  selectors[0].value='ENTRATE';selectors[0].onchange();
  assert.doesNotMatch(el.innerHTML,/Casa/);
})().catch(e=>{console.error(e);process.exitCode=1});
