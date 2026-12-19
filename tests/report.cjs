const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const src = fs.readFileSync(__dirname+'/../docs/app.js','utf8');
const ctx = {};
vm.runInNewContext(src.slice(src.indexOf('function isCashPlan'),src.indexOf('function actualRowsByCategory')),ctx);
const base={year:2030,movement:'USCITE',group:'A',category:'X'};
const plans=[
  {...base,id:1,budget:-999,forecast:-999,actual_adjustment:99,ly_adjustment:22,lly_adjustment:33},
  {...base,id:2,scope:'management',category:'a',analysis_category:'X',budget:-10,forecast:-12},
  {...base,id:3,scope:'management',category:'b',analysis_category:'X',budget:-5,forecast:-8},
  {...base,id:4,scope:'management',category:'c',analysis_category:'Y',budget:0,forecast:0},
  {...base,id:5,group:'B',budget:-55,forecast:-22},
  {...base,id:6,scope:'management',year:2029,analysis_category:'X',budget:-500}
];
const ms=[{...base,amount:-4,month:1},{...base,amount:-3,month:2},
  {...base,amount:-50,month:1,excluded:true},{...base,amount:50,is_opening_balance:true},
  {...base,year:2029,amount:-8,month:1},{...base,year:2028,amount:-9,month:1},
  {...base,category:'Z',amount:-6,month:1}];
const report=ctx.analysisActualRows(ms,[],plans,2030);
assert.equal(report.length,4);
const [x,b,y,z]=report;
assert.deepEqual([x.budget,x.forecast,x.actual,x.ly,x.lly],[-15,-20,-7,-8,-9]);
assert.deepEqual([b.budget,b.forecast,y.forecast,z.actual],[-55,-22,0,-6]);
assert.equal(ctx.analysisActualRows(ms,[],plans,2030,[1])[0].actual,-4);
assert.equal(ctx.analysisActualRows(ms,[],[],2030).length,2);
assert.equal(ctx.annualPlanRows(ms,plans,2030)[0].details.length,2);
assert.equal(plans[0].budget,-999);
const cash={...base,movement:'ENTRATE',group:'ENTRATE EXTRA',category:'ENTRATE VARIE'};
assert.equal(ctx.movementMetrics(cash,[{...base,bank:'CASH',amount:-15},{...base,category:'PRELEVAMENTI',amount:-10},{...cash,amount:3}],2030).actual,8);
