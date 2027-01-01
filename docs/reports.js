const FinanceReports=(()=>{
  const {labels,yearMonths,adverse}=Analytics;
  const round=v=>Math.round(v*100)/100;
  const total=(a,f)=>round(a.reduce((s,r)=>s+(+f(r)||0),0));
  const euro=n=>n==null?'–':n.toLocaleString('it-IT',{style:'currency',currency:'EUR'}).replace(/\s/g,' ');
  const notes=r=>r.notes||r.note||'';
  const date=r=>String(r.accounting_date||'').slice(0,10);
  const fields=['budget','forecast','actual','ly','lly'];
  const numbers=list=>{
    const [b,f,a,l,ll]=fields.map(k=>total(list,r=>r[k]));
    return [b,f,a,round(f-a),f?round(f-a)/Math.abs(f):null,l,ll];
  };
  function model(ms,cats,plans,y,loans){
    const idx=Analytics.periods(ms,y);
    const entries=ms.filter(x=>+x.year===y).sort((a,b)=>date(a).localeCompare(date(b)));
    const last=entries.filter(x=>!x.excluded&&!x.is_opening_balance).at(-1);
    const rows=Analytics.plan(analysisActualRows(ms,cats,plans,y),idx,yearMonths);
    const sorted=rows.sort((a,b)=>Analytics.key(a).localeCompare(Analytics.key(b),'it'));
    const available=total(ms.filter(x=>+x.year<=y&&!x.excluded&&String(x.bank).toUpperCase()!=='CASH'),x=>x.amount);
    const groups=[];
    for(const movement of [...new Set(sorted.map(r=>r.movement))]){
      const subset=sorted.filter(r=>r.movement===movement);
      groups.push({movement,label:movement,level:0,values:numbers(subset)});
      for(const group of [...new Set(subset.map(r=>r.group))]){
        const items=subset.filter(r=>r.group===group);
        groups.push({movement,label:group,level:1,values:numbers(items)});
        for(const row of items)groups.push({movement,label:row.category,level:2,values:numbers([row]),notes:notes(row)});
      }
    }
    const income=total(rows.filter(r=>r.movement==='ENTRATE'),r=>r.actual);
    const expense=total(rows.filter(r=>r.movement==='USCITE'),r=>r.actual);
    const net=round(income+expense),summary=numbers(rows);
    const inc=Analytics.trend(idx,'ENTRATE'),exp=Analytics.trend(idx,'USCITE');
    const monthly=labels.map((l,i)=>{
      const m=i+1,valid=idx[0].covered.has(m);
      const cf=valid?round(total(entries.filter(r=>+r.month===m&&!r.is_opening_balance&&!r.excluded),r=>r.amount)+cashComponents(ms,y,[m]).net):null;
      return [l,cf,inc[0][i],inc[1][i],exp[0][i],exp[1][i],total(rows,r=>r.bdg[i]),total(rows,r=>r.frc[i])];
    });
    // Do not flag unearned future income as a shortfall.
    const cutoff=last?date(last):'';
    const now=new Date();
    const closed=yearMonths.filter(m=>idx[0].covered.has(m)&&(
      new Date(y,m,1)<=now||new Date(Date.UTC(y,m,0)).toISOString().slice(0,10)<=cutoff));
    const issues=[];
    for(const r of rows){
      const over=r.movement==='USCITE'&&adverse(r.movement,r.forecast-r.actual);
      if(!over&&!closed.length)continue;
      const actual=over?r.actual:movementPeriodValue(r,ms,y,closed);
      const forecast=over?r.forecast:total(closed,m=>r.frc[m-1]);
      const delta=round(forecast-actual);
      if(!adverse(r.movement,delta))continue;
      const reason=over?(forecast?'Oltre il forecast annuo':'Uscita non prevista'):r.movement==='ENTRATE'?'Entrate sotto previsione':'Spesa sopra previsione';
      issues.push([r.group,r.category,reason,round(actual),forecast,Math.abs(delta)]);
    }
    issues.sort((a,b)=>b[5]-a[5]);
    const scope='Mesi conclusi con dati: '+(closed.map(m=>labels[m-1]).join(', ')||'nessuno')+'. Gli sforamenti annui includono anche il mese in corso.';
    const detail=annualPlanRows(ms,plans,y).flatMap(r=>(r.details.length?r.details:[r.plan]).map(d=>[r.movement,r.group,r.voice,d.category,+d.budget||0,+d.forecast||0,notes(d)||notes(r.plan||{})]));
    const movements=entries.map(r=>[date(r),r.value_date||'',r.bank,r.movement,r.group,r.category,r.causale,r.extended_description||r.description,+r.amount||0,r.excluded?'Escluso':r.is_opening_balance?'Apertura':r.bank==='CASH'?'CASH':'Incluso',notes(r)]);
    const debt=loans.filter(l=>(!l.start||+String(l.start).slice(0,4)<=y)&&(!l.end||+String(l.end).slice(0,4)>=y)).map(l=>[l.description,l.lender,l.start,l.end,+l.payment||0,l.status,notes(l)]);
    const kpis=[['Saldo disponibile',available],['Entrate',income],['Uscite',expense],['Cash flow netto',net],['Budget annuo',summary[0]],['Forecast annuo',summary[1]],['Saldo proiettato',round(available+summary[3])]];
    return {y,cutoff,rows,groups,summary,monthly,issues,scope,detail,movements,debt,kpis};
  }
  const navy='10253F',blue='246BFD',green='168963',red='C02039',gray='536B84';
  const intro='Aperture ed esclusioni non concorrono all’Actual. Il saldo esclude CASH. Entrate varie include la rettifica CASH al netto dei prelievi.';
  const criteria='Delta = Forecast meno Actual. In rosso le uscite con delta positivo e le entrate con delta negativo.';
  const method='Quote mensili medie di ciascuna voce su LY e LLY. Se manca un anno si usa l’altro, senza storico si divide per 12.';
  const titles=['Voce','Budget','Forecast','Actual','Delta','Delta %','LY','LLY'];
  const riskTitles=['Gruppo','Voce','Criticità','Actual','Forecast','Divario'];
  const monthlyTitles=['Mese','Cash flow','Entrate','Media entrate','Uscite¹','Media uscite¹','Budget netto','FRC netto'];
  const loanTitles=['Finanziamento','Ente','Inizio','Scadenza','Rata','Stato','Note'];
  const chartNames=['Cash flow mensile','Entrate e media storica','Uscite e media storica'];
  const graphCols=[[1],[2,3],[4,5]];
  const palette=[[blue],[green,blue],[red,blue]];
  async function excel(data){
    const {y,kpis,summary,monthly,groups,rows,detail,movements,debt,issues,scope,cutoff}=data;
    const book=new ExcelJS.Workbook();
    book.creator='Home Finance';
    const cash='#,##0.00" €";-#,##0.00" €";0.00" €"';
    const whole='#,##0" €";-#,##0" €";0" €"';
    const deltaFormat=n=>'"+"'+(Number.isInteger(n)?whole:cash);
    const heading=['EAF1FB','E8F4EF','E8F4EF','EAF1FF','EAF1FF','EAF1FF','F3EDF9','F3EDF9','EAF1FB'];
    function accent(cell,bg,fg=navy){
      cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF'+bg}};
      cell.font={...cell.font,bold:true,color:{argb:'FF'+fg}};
    }
    function paint(row,bg,fg,bold){
      row.eachCell({includeEmpty:true},c=>{
        c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF'+bg}};
        c.font={name:'Calibri',size:11,bold,color:{argb:'FF'+fg}};
        c.alignment={...c.alignment,vertical:'middle',wrapText:true};
      });
    }
    function sheet(name,widths,headers,sub,filter=false){
      const s=book.addWorksheet(name,{properties:{tabColor:{argb:'FF'+(name==='Criticità'?red:name==='Overview'?green:blue)}},
        views:[{state:'frozen',ySplit:3,xSplit:name==='Overview'?0:name==='Piano mensile'?5:1,showGridLines:false}],
        pageSetup:{horizontalDpi:300,verticalDpi:300,paperSize:9,orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0,printTitlesRow:'1:3'}});
      widths.forEach((v,i)=>s.getColumn(i+1).width=v);
      for(const [i,t] of ['Home Finance   /   '+y+'     '+name,sub].entries()){
        const r=s.addRow([t]);s.mergeCells(r.number,1,r.number,widths.length);
        paint(r,i?'E9F1FF':navy,i?navy:'FFFFFF',!i);r.height=i?44:32;
      }
      const head=s.addRow(headers);paint(head,blue,'FFFFFF',true);head.height=30;
      if(filter)s.autoFilter={from:{row:3,column:1},to:{row:3,column:headers.length}};
      return s;
    }
    function add(s,values,amounts=[],level=null){
      const r=s.addRow(values.map(x=>x??null));
      paint(r,level===0?'C8DCF9':level===1?'E4EEFC':r.number%2?'F3F7FC':'FFFFFF',navy,level!=null&&level<2);
      r.height=Math.min(400,Math.max(23,...values.map((v,i)=>typeof v==='string'?16*v.split('\n').reduce((n,t)=>n+Math.max(1,Math.ceil(t.length/(s.getColumn(i+1).width*.87))),0)+5:23)));
      for(const i of amounts){
        const c=r.getCell(i);
        c.numFmt=s.name==='Movimenti'||!Number.isInteger(c.value)?cash:whole;
        c.alignment={horizontal:'right',vertical:'middle',shrinkToFit:true};
      }
      if(level!=null){r.outlineLevel=level;r.getCell(1).alignment={...r.getCell(1).alignment,indent:level}}
      return r;
    }
    const ov=sheet('Overview',[30,22,22,22,22,22],['Indicatore','Importo','Riferimento','','',''],'Ultimo movimento: '+(cutoff||'nessuno')+'. '+intro);
    ov.mergeCells(3,3,3,6);
    kpis.forEach(([l,n],i)=>{
      const r=add(ov,[l,n,['Fino all’ultimo movimento disponibile','Actual','Actual','Entrate + uscite','Pianificazione','Previsione','Saldo + forecast netto residuo'][i]], [2]);
      ov.mergeCells(r.number,3,r.number,6);
      r.height=28;r.getCell(2).font={...r.getCell(2).font,size:14,bold:true,color:{argb:'FF'+(n<0?red:green)}};
    });
    const mon=sheet('Mensile',[17,19,19,21,19,21,19,19],monthlyTitles,'¹ Uscite in valore assoluto. Media LY e LLY dei mesi con dati. Le celle vuote indicano mesi senza movimenti.');
    monthly.forEach(a=>{
      const r=add(mon,a,[2,3,4,5,6,7,8]);
      if(a[1]!=null)accent(r.getCell(2),a[1]<0?'FDECEF':'E6F7F1',a[1]<0?red:green);
      for(const i of [4,6])accent(r.getCell(i),'EAF1FF','24549A');
    });
    const annual=add(mon,['Totale annuo',kpis[3][1],kpis[1][1],null,Math.abs(kpis[2][1]),null,summary[0],summary[1]],[2,3,5,7,8],0);
    annual.height=30;
    const report=sheet('Actual vs FRCST',[37,18,18,18,18,15,18,18,45],[...titles,'Note'],criteria+' Usa i livelli a sinistra per espandere i gruppi.');
    report.getRow(3).eachCell((c,i)=>accent(c,heading[i-1]));
    report.getRow(3).getCell(5).value='Δ Actual vs FRCST';
    report.getRow(3).getCell(6).value='Δ Actual vs FRCST %';
    report.properties.outlineLevelRow=2;
    report.properties.outlineProperties={summaryBelow:false,summaryRight:false};
    for(const g of [...groups,{label:'Totale generale',values:summary,level:0}]){
      const r=add(report,[g.label,...g.values,g.notes||''],[2,3,4,5,7,8],g.level);
      const grand=!g.movement,d=g.values[3];
      if(grand){
        r.height=32;r.getCell(1).value='TOTALE GENERALE';
        r.eachCell({includeEmpty:true},(c,i)=>accent(c,heading[i-1]));
      }
      for(const j of [2,3,4,7,8]){
        const c=r.getCell(j);
        c.font={...c.font,bold:grand||g.level<2||j===4,color:{argb:'FF'+(c.value<0?red:c.value>0?green:navy)}};
      }
      r.getCell(5).numFmt=deltaFormat(d);
      r.getCell(6).numFmt='"+"0.0%;-0.0%;0%';
      if(g.values[4]==null)r.getCell(6).value='–';
      const ink=grand?(d<0?red:d>0?green:'000000'):adverse(g.movement,d)?red:'000000';
      for(const j of [5,6])r.getCell(j).font={...r.getCell(j).font,color:{argb:'FF'+ink}};
      if(g.notes)r.getCell(1).note=g.notes;
    }
    const risk=sheet('Criticità',[24,32,32,18,18,18],riskTitles,scope,true);
    issues.forEach(a=>add(risk,a,[4,5,6]).getCell(6).font={bold:true,color:{argb:'FF'+red}});
    if(!issues.length)add(risk,['Nessuna criticità rilevata']);
    const plan=sheet('Piano mensile',[16,26,34,16,16,...labels.map(()=>17),18],['Tipo','Gruppo','Voce','Base','Misura',...labels,'Anno'],method,true);
    for(const row of rows)for(const [metric,list] of [['Peso',row.w],['Budget',row.bdg],['Forecast',row.frc]]){
      const r=add(plan,[row.movement,row.group,row.category,row.basis,metric,...list,metric==='Peso'?1:total(list,x=>x)]);
      for(let j=6;j<=18;j++)r.getCell(j).numFmt=metric==='Peso'?'0.00%':cash;
      if(metric==='Peso')paint(r,'EAF1FF','24549A',true);
      accent(r.getCell(18),'E8F4EF','17654C');
      r.getCell(18).value={formula:'SUM(F'+r.number+':Q'+r.number+')',result:metric==='Peso'?1:total(list,x=>x)};
    }
    const dt=sheet('Dettagli',[16,24,32,37,18,18,45],['Tipo','Gruppo','Voce','Dettaglio','Budget','Forecast','Note'],'Righe di pianificazione e note originali.',true);
    detail.forEach(a=>add(dt,a,[5,6]));
    const loans=sheet('Finanziamenti',[32,25,16,16,18,18,46],loanTitles,'Contratti che interessano l’anno selezionato. Stato come da archivio.',true);
    debt.forEach(a=>add(loans,a,[5]));
    const entries=sheet('Movimenti',[16,16,14,16,24,30,36,64,18,16,48],['Data','Valuta','Banca','Tipo','Gruppo','Voce','Causale','Descrizione','Importo','Trattamento','Note'],intro,true);
    for(const a of movements){
      const r=add(entries,a,[9]);r.getCell(9).font={bold:true,color:{argb:'FF'+(a[8]<0?red:green)}};
      if(a[10])r.getCell(9).note=String(a[10]);
    }
    book.eachSheet(s=>{
      if(s.autoFilter)s.autoFilter=s.rowCount>3?{...s.autoFilter,to:{...s.autoFilter.to,row:s.rowCount}}:undefined;
    });
    return charts(await book.xlsx.writeBuffer(),monthly);
  }
  // ExcelJS writes the sheets. Attach native OOXML charts linked to Mensile.
  async function charts(bytes,monthly){
    const zip=await JSZip.loadAsync(bytes);
    // ExcelJS serializes pageSetUpPr before outlinePr. CT_SheetPr requires the reverse.
    const path='xl/worksheets/sheet3.xml';
    const xml=await zip.file(path).async('string');
    zip.file(path,xml.replace(/(<pageSetUpPr[^>]*\/>)(<outlinePr[^>]*\/>)/,'$2$1')
      .replace(/ collapsed="1"/g,''));
    const ns='http://schemas.openxmlformats.org/',draw=ns+'drawingml/2006/',rel=ns+'officeDocument/2006/relationships';
    const links=items=>'<Relationships xmlns="'+ns+'package/2006/relationships">'+items.map(([t,path],i)=>`<Relationship Id="rId${i+1}" Type="${rel}/${t}" Target="${path}"/>`).join('')+'</Relationships>';
    const append=async(path,end,body)=>zip.file(path,(await zip.file(path).async('string')).replace(end,body+end));
    await append('xl/worksheets/sheet1.xml','</worksheet>',`<drawing xmlns:r="${rel}" r:id="rId1"/>`);
    zip.file('xl/worksheets/_rels/sheet1.xml.rels',links([['drawing','../drawings/drawing1.xml']]));
    zip.file('xl/drawings/_rels/drawing1.xml.rels',links(chartNames.map((_,i)=>['chart','../charts/chart'+(i+1)+'.xml'])));
    const anchors=chartNames.map((name,i)=>{
      const pos=(tag,col,row)=>`<xdr:${tag}><xdr:col>${col}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${row}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:${tag}>`;
      return `<xdr:twoCellAnchor>${pos('from',0,11+i*17)}${pos('to',6,27+i*17)}<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${i+2}" name="${name}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${draw}chart"><c:chart r:id="rId${i+1}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`;
    });
    zip.file('xl/drawings/drawing1.xml',`<xdr:wsDr xmlns:xdr="${draw}spreadsheetDrawing" xmlns:a="${draw}main" xmlns:r="${rel}" xmlns:c="${draw}chart">${anchors.join('')}</xdr:wsDr>`);
    let types='<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>';
    const ref=col=>{
      const letter='ABCDEFGH'[col],t=col?'num':'str';
      return `<c:${t}Ref><c:f>Mensile!$${letter}$4:$${letter}$15</c:f><c:${t}Cache><c:ptCount val="12"/>${monthly.map((a,i)=>a[col]==null?'':`<c:pt idx="${i}"><c:v>${a[col]}</c:v></c:pt>`).join('')}</c:${t}Cache></c:${t}Ref>`;
    };
    chartNames.forEach((name,i)=>{
      const tag=i?'lineChart':'barChart';
      const series=graphCols[i].map((col,j)=>{
        const marks=i?'<c:marker><c:symbol val="'+(j?'diamond':'circle')+'"/><c:size val="6"/></c:marker>':monthly.map((a,k)=>a[1]==null?'':'<c:dPt><c:idx val="'+k+'"/><c:spPr><a:solidFill><a:srgbClr val="'+(a[1]<0?red:green)+'"/></a:solidFill></c:spPr></c:dPt>').join('');
        const fill=`<a:solidFill><a:srgbClr val="${palette[i][j]}"/></a:solidFill>`;
        return `<c:ser><c:idx val="${j}"/><c:order val="${j}"/><c:tx><c:v>${monthlyTitles[col]}</c:v></c:tx><c:spPr>${i?'<a:ln w="31000">'+fill+(j?'<a:prstDash val="dash"/>':'')+'</a:ln>':fill}</c:spPr>${marks}<c:cat>${ref(0)}</c:cat><c:val>${ref(col)}</c:val></c:ser>`;
      }).join('');
      zip.file('xl/charts/chart'+(i+1)+'.xml',`<c:chartSpace xmlns:c="${draw}chart" xmlns:a="${draw}main"><c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>${name} (€)</a:t></a:r></a:p></c:rich></c:tx></c:title><c:plotArea><c:layout/><c:${tag}>${i?'<c:grouping val="standard"/>':'<c:barDir val="col"/><c:grouping val="clustered"/>'}${series}<c:axId val="1"/><c:axId val="2"/></c:${tag}><c:catAx><c:axId val="1"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="b"/><c:tickLblPos val="low"/><c:crossAx val="2"/></c:catAx><c:valAx><c:axId val="2"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="l"/><c:majorGridlines/><c:numFmt formatCode="#,##0&quot; €&quot;" sourceLinked="0"/><c:crossAx val="1"/></c:valAx></c:plotArea>${i?'<c:legend><c:legendPos val="b"/></c:legend>':''}<c:dispBlanksAs val="gap"/></c:chart></c:chartSpace>`);
      types+='<Override PartName="/xl/charts/chart'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>';
    });
    await append('[Content_Types].xml','</Types>',types);
    return zip.generateAsync({type:'uint8array',compression:'DEFLATE'});
  }
  function pdf(data){
    const {y,kpis,summary,monthly,groups,detail,movements,debt,issues,scope,cutoff}=data;
    const doc=new jspdf.jsPDF({orientation:'landscape',unit:'mm',format:'a4',compress:true});
    const clean=t=>String(t??'').replace(/[\u00a0\u202f]/g,' ').replace(/−/g,'-').replace(/[^\x20-\x7e\xa0-\xff€’“”–—…\n]/g,' ');
    const txt=(t,x,z,size=10,color=navy,bold=false,align='left')=>{
      doc.setFont('helvetica',bold?'bold':'normal').setFontSize(size).setTextColor('#'+color).text(clean(t),x,z,{align});
    };
    const chapters=[];
    function start(name,sub){
      if(chapters.length)doc.addPage();
      chapters.push([doc.getNumberOfPages(),name]);
      doc.outline.add(null,name,{pageNumber:doc.getNumberOfPages()});
      txt(name,12,24,18,navy,true);
      doc.setFontSize(9).setFont('helvetica','normal').setTextColor('#'+gray);
      doc.text(doc.splitTextToSize(clean(sub),270),12,31);
    }
    function table(headers,body,moneyCols,config={}){
      doc.autoTable({head:[headers],body:body.map(r=>r.map((v,i)=>clean(moneyCols.includes(i)?euro(v):v))),
        startY:config.top||40,margin:{left:12,right:12,top:18,bottom:15},rowPageBreak:'avoid',
        styles:{fontSize:config.font||8.5,cellPadding:1.75,textColor:'#'+navy,overflow:'linebreak'},
        headStyles:{fillColor:'#'+navy,textColor:'#FFFFFF'},alternateRowStyles:{fillColor:'#F1F6FC'},
        columnStyles:Object.fromEntries(headers.map((_,i)=>[i,{...(moneyCols.includes(i)?{halign:'right'}:{}),...(config.widths?.[i]?{cellWidth:config.widths[i]}:{})}])),
        didParseCell:c=>{
          if(c.section==='head'&&moneyCols.includes(c.column.index))c.cell.styles.halign='right';
          if(c.section==='body')config.format?.(c.cell.styles,c.row.index,c.column.index);
        }});
    }
    start('Overview','Ultimo movimento: '+(cutoff||'nessuno')+'    /    '+movements.length+' righe in archivio    /    Importi in euro');
    kpis.forEach(([label,n],i)=>{
      const x=12+(i%4)*69,z=i<4?39:65;
      doc.setFillColor(i===0?'#10253F':'#EEF4FB').roundedRect(x,z,66,23,2,2,'F');
      txt(label,x+4,z+7,9,i?gray:'FFFFFF');
      txt(euro(n),x+4,z+17,14,i?(n<0?red:green):'FFFFFF',true);
    });
    txt('Voci critiche',223,72,9,gray);txt(issues.length,223,82,16,issues.length?red:green,true);
    function chart(i,left,top,w,h){
      txt(chartNames[i],left,top,12,navy,true);
      const cols=graphCols[i],nums=monthly.flatMap(a=>cols.map(c=>a[c])).filter(v=>v!=null);
      if(!nums.length){txt('Nessun dato disponibile',left,top+14,9,gray);return}
      const low=Math.min(0,...nums),high=Math.max(0,...nums),span=high-low||1;
      const x=m=>left+24+(w-27)*(m+.5)/12,z=n=>top+14+h*(1-(n-low)/span);
      for(let j=0;j<=4;j++){
        const n=low+span*j/4;
        doc.setDrawColor('#DDE6F0').setLineWidth(.25).line(left+23,z(n),left+w,z(n));
        txt(n.toLocaleString('it-IT',{maximumFractionDigits:span<5?2:0}),left+21,z(n)+1,7,gray,false,'right');
      }
      labels.forEach((v,m)=>txt(v,x(m),top+h+20,7,gray,false,'center'));
      cols.forEach((col,j)=>{
        const color=palette[i][j];
        if(i)txt(j?'Media LY e LLY':'Actual',left+j*34,top+7,8,color,true);
        monthly.forEach((a,m)=>{
          const n=a[col];
          if(n==null)return;
          if(!i){doc.setFillColor('#'+(n<0?red:green)).rect(x(m)-6,z(0),12,z(n)-z(0),'F');return}
          const prev=monthly[m-1]?.[col];
          doc.setDrawColor('#'+color).setFillColor('#'+color).setLineWidth(.65);
          if(prev!=null)doc.line(x(m-1),z(prev),x(m),z(n));
          doc.circle(x(m),z(n),1,'F');
        });
      });
    }
    chart(0,12,101,271,53);
    txt(intro,12,187,8,gray);
    start('Andamento mensile','Entrate e uscite in valore assoluto. Media dei due anni precedenti sui mesi disponibili. Un trattino indica un mese senza dati.');
    chart(1,12,44,130,38);chart(2,153,44,130,38);
    table(monthlyTitles,monthly,[1,2,3,4,5,6,7],{top:109,font:7.4});
    start('Aree critiche',scope);
    if(issues.length){
      const top=issues[0];
      const advice=top[2]==='Entrate sotto previsione'?'Controlla se gli accrediti attesi sono in ritardo o se occorre ridurre la previsione.':top[2]==='Uscita non prevista'?'Verifica la classificazione dei pagamenti e se questa voce richiede uno stanziamento.':'Distingui i pagamenti anticipati dalle spese ricorrenti prima di aggiornare la previsione.';
      txt('Divario maggiore: '+top[1]+'   /   '+euro(top[5]),12,45,11,red,true);
      txt(advice+' Il divario è espresso in valore assoluto.',12,52,9,gray);
      table(riskTitles,issues,[3,4,5],{top:58,format:(s,i,j)=>{if(j===5)s.textColor='#'+red}});
    }else txt(cutoff?'Nessuno scostamento sfavorevole rilevato nei periodi valutabili.':'In attesa dei primi movimenti.',12,47,11,green,true);
    start('Actual vs FRCST',criteria+' LY = '+(y-1)+', LLY = '+(y-2)+'.');
    const report=[...groups,{label:'Totale generale',values:summary,level:0}];
    table(titles,report.map(g=>[g.label,...g.values.map((v,i)=>i===4?(v==null?'–':(100*v).toFixed(1).replace('.',',')+'%'):v)]),[1,2,3,4,6,7],{
      widths:[69],format:(s,i,j)=>{
        const g=report[i];
        if(g.level<2){s.fontStyle='bold';s.fillColor=g.level?'#E2EDFB':'#C3D9F6'}
        if(j===0)s.cellPadding={left:2+4*g.level,top:2,bottom:2,right:2};
        if(j===4||j===5)s.textColor=!g.movement&&g.values[3]!==0?'#'+(g.values[3]>0?green:red):adverse(g.movement,g.values[3])?'#'+red:'#000000';
      }});
    start('Budget e forecast',method);
    table(['Tipo','Gruppo','Voce','Dettaglio','Budget','Forecast','Note'],detail,[4,5],{widths:[22,38,44,51,26,26,66],font:8});
    if(debt.length){
      start('Finanziamenti','Contratti relativi all’anno di riferimento. Stato registrato in archivio.');
      table(loanTitles,debt,[4]);
    }
    start('Movimenti',intro);
    if(!movements.length)txt('Nessun movimento per questo anno.',12,46);
    else table(['Data / valuta','Banca','Tipo / gruppo / voce','Causale e descrizione','Importo','Stato','Note'],
      movements.map(([d,v,b,t,g,c,reason,description,n,status,note])=>[[d,v!==d?v:''].filter(Boolean).join('\n'),b,[t,g,c].filter(Boolean).join('\n'),[...new Set([reason,description].filter(Boolean))].join('\n'),n,status,note]),[4],
      {font:7.6,widths:[23,16,44,97,26,19,48],format:(s,i,j)=>{if(j===4)s.textColor='#'+(movements[i][8]<0?red:green)}});
    const count=doc.getNumberOfPages();
    for(let i=1;i<=count;i++){
      doc.setPage(i);doc.setFillColor('#'+navy).rect(0,0,297,11,'F');
      txt('HOME FINANCE     /     '+y,12,7,9,'FFFFFF',true);
      txt(chapters.filter(([p])=>p<=i).at(-1)[1],285,7,9,'FFFFFF',false,'right');
      txt('RISERVATO     /     Analisi annuale',12,204,8,gray);
      txt(i+' / '+count,285,204,8,gray,false,'right');
    }
    return doc.output('arraybuffer');
  }
  return {model,excel,pdf};
})();
const reportScripts=new Map();
async function loadReportScript(name){
  if(!reportScripts.has(name))reportScripts.set(name,new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='vendor/'+name+'.min.js';script.onload=resolve;
    script.onerror=()=>{reportScripts.delete(name);reject(new Error(name))};
    document.head.append(script);
  }));
  return reportScripts.get(name);
}
function bindAnalysisExport(ms,cats,plans,y,loans){
  const panel=$('#analysis-export'),status=panel.querySelector('[role=status]'),buttons=panel.querySelectorAll('button');
  buttons.forEach(b=>b.onclick=async()=>{
    const format=b.dataset.format,isPDF=format==='pdf';
    buttons.forEach(a=>a.disabled=true);status.textContent='Preparazione del documento…';
    try{
      for(const name of isPDF?['jspdf.umd','jspdf.plugin.autotable']:['exceljs','jszip'])await loadReportScript(name);
      const data=FinanceReports.model(ms,cats,plans,y,loans);
      const result=isPDF?FinanceReports.pdf(data):await FinanceReports.excel(data);
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([result],{type:isPDF?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
      link.download='Home-Finance-'+y+'.'+format;document.body.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(link.href),60000);
      status.textContent='Documento pronto · '+link.download;
    }catch(error){console.error(error);status.textContent='Esportazione non riuscita. Riprova dopo aver aggiornato l’app.'}
    finally{buttons.forEach(a=>a.disabled=false)}
  });
}
