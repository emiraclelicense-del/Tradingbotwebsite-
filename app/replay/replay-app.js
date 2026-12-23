// Golden Replay (Kaiser 22 Dec, item 9): Kaiser's working example (Lightweight Charts 4.2.3), run on the site's own data.
// The code below is Kaiser's page script; only the data hooks (api.days / api.candles / api.trades), the root element and the
// clean-up on leaving the page are changed. Minutes are unix minutes (UTC); PKT = UTC + 5 h.
/* eslint-disable */
// @ts-nocheck
export function startReplay(root, api) {
const DAYS=api.days;
const $=i=>root.querySelector('#'+i),LC=api.LC,PKT=300,css=n=>{const e=document.createElement('i');e.style.color=`var(--${n})`;root.append(e);const c=getComputedStyle(e).color;e.remove();return c};
const usd=(v,s=1)=>v==null?'–':(Math.round(v)<0?'−':s&&Math.round(v)?'+':'')+'$'+Math.abs(Math.round(v)).toLocaleString('en-US'),cl=v=>v>0?'up':v<0?'dn':'';
const px=v=>v.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const hm=m=>new Date((m+PKT)*6e4).toISOString().slice(11,16),dn=d=>new Date(d+'T12:00Z').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});
const weekOf=d=>{const x=new Date(d+'T00:00Z');x.setUTCDate(x.getUTCDate()-(x.getUTCDay()+6)%7);return x.toISOString().slice(0,10)},addD=(d,n)=>{const x=new Date(d+'T00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)};
let mem={};try{mem=JSON.parse(localStorage.gr||'{}')}catch{}
const opt={vp:!!mem.vp,zz:!!mem.zz,dk:!!mem.dk,zzd:+mem.zzd||0};
const save=()=>{try{localStorage.gr=JSON.stringify({day:S.day,tf:S.tf,spd,vp:opt.vp,zz:opt.zz,dk:opt.dk,zzd:opt.zzd})}catch{}};
const S={day:DAYS.length?DAYS[DAYS.length-1][0]:'',tf:mem.tf||'own',play:'All',ch:'All',kind:'Taken',sel:null,clock:0,lo:0,hi:0,on:false,follow:true};
let K=[],T=[],trades=[],shown=[],bars=[],lastB=null,ema=[],i0=0,E5=[];
/* (Kaiser 22 Dec replay) the runner's line: EMA 50 of the M5 closes, whatever chart is shown (value at each minute, the open M5 bar counted as it stands) */
function m5ema(){const k=2/51;E5=new Array(K.length);let prev=null,cur=null,last=null;for(let i=0;i<K.length;i++){const q=Math.floor(K[i][0]/5);if(last!==null&&q!==last)prev=cur;last=q;cur=prev==null?K[i][4]:prev+k*(K[i][4]-prev);E5[i]=cur}}
const cache={};
// (site, user 22 Dec) the play and chart filters act on the whole replay: the list, the chart marks, the day's figures and the line
const inF=t=>(S.play==='All'||t.play===S.play)&&(S.ch==='All'||t.chart===S.ch),fOn=()=>S.play!=='All'||S.ch!=='All',fName=()=>[S.play,S.ch].filter(x=>x!=='All').join(' ');
const chMin=c=>c[0]==='H'?60*+c.slice(1):+c.slice(1);
const candles=w=>cache['c'+w]??=api.candles(w).catch(e=>{delete cache['c'+w];throw e});
const rows=w=>cache['t'+w]??=api.trades(w).then(([h,...r])=>r.map(a=>Object.fromEntries(h.map((k,i)=>[k,a[i]])))).catch(e=>{delete cache['t'+w];throw e});
/* chart */
const chart=LC.createChart($('chart'),{autoSize:true,layout:{fontFamily:'"Plus Jakarta Sans",system-ui,sans-serif',fontSize:12},rightPriceScale:{scaleMargins:{top:.12,bottom:.16}},timeScale:{timeVisible:true,secondsVisible:false,rightOffset:6,barSpacing:7,minBarSpacing:1.5},crosshair:{mode:0},handleScroll:{vertTouchDrag:false}});
const cs=chart.addCandlestickSeries({priceLineVisible:true,lastValueVisible:true,priceFormat:{type:'price',precision:2,minMove:.01}});
const vs=chart.addHistogramSeries({priceScaleId:'v',priceFormat:{type:'volume'},lastValueVisible:false,priceLineVisible:false});chart.priceScale('v').applyOptions({scaleMargins:{top:.88,bottom:0}});
/* (site, Kaiser 22 Dec item 11) the Dukascopy ticks per minute as a second volume, above the feed's tick volume */
const ds=chart.addHistogramSeries({priceScaleId:'d',priceFormat:{type:'volume'},lastValueVisible:false,priceLineVisible:false,color:'rgba(92,168,255,.45)'});chart.priceScale('d').applyOptions({scaleMargins:{top:.76,bottom:.12}});
const DK=new Map();const dkWeek=w=>cache['k'+w]??=(api.ticks?api.ticks(w):Promise.resolve([])).then(r=>{for(const[m,n]of r)DK.set(m,n);return r}).catch(e=>{delete cache['k'+w];throw e});
function dkDraw(){if(!opt.dk||!DK.size){ds.setData([]);return}const n=tfMin();ds.setData(bars.map(b=>{let v=0;for(let m=b.t;m<b.t+n;m++)v+=DK.get(m)||0;return{time:(b.t+PKT)*60,value:v}}))}
const es=chart.addLineSeries({lineWidth:1,priceLineVisible:false,lastValueVisible:true,title:'M5 EMA 50',crosshairMarkerVisible:false});
const eqc=LC.createChart($('eq'),{autoSize:true,layout:{fontFamily:'"Plus Jakarta Sans",system-ui,sans-serif',fontSize:11},rightPriceScale:{scaleMargins:{top:.18,bottom:.18}},timeScale:{timeVisible:true,secondsVisible:false},handleScroll:false,handleScale:false,crosshair:{mode:0}});
const eqs=eqc.addBaselineSeries({baseValue:{type:'price',price:0},lineWidth:2,priceLineVisible:false,lastValueVisible:true,priceFormat:{type:'custom',minMove:1,formatter:v=>usd(v)}});
// (site fix) the low / high marks ask the price scale for room above and below; early in a day (few minutes, wide bars) they ask
// more than the 150-pixel line has, the room left goes below zero and the scale turns upside down. The room is capped here.
eqs.applyOptions({autoscaleInfoProvider:o=>{const r=o();if(r&&r.margins){r.margins.above=Math.min(r.margins.above,20);r.margins.below=Math.min(r.margins.below,20)}return r}});
let C={};
const paint=()=>{C=Object.fromEntries(['card','in','line','ink','soft','up','dn','buy','sell','gold'].map(n=>[n,css(n)]));
 chart.applyOptions({layout:{background:{color:C.card},textColor:C.soft},grid:{vertLines:{color:C.line+''},horzLines:{color:C.line}},rightPriceScale:{borderColor:C.line},timeScale:{borderColor:C.line}});
 cs.applyOptions({upColor:C.up,downColor:C.dn,wickUpColor:C.up,wickDownColor:C.dn,borderVisible:false,priceLineColor:C.soft});es.applyOptions({color:'#B5820F'});eqc.applyOptions({layout:{background:{color:C.card},textColor:C.soft},grid:{vertLines:{visible:false},horzLines:{color:C.line}},rightPriceScale:{borderColor:C.line},timeScale:{borderColor:C.line}});eqs.applyOptions({topLineColor:C.up,topFillColor1:alpha(C.up,.22),topFillColor2:alpha(C.up,.03),bottomLineColor:C.dn,bottomFillColor1:alpha(C.dn,.03),bottomFillColor2:alpha(C.dn,.22)});eqN=-1;vpKey='';if(bars.length){draw(true)}};
/* the box of the chosen trade: green to the target, red to the stop */
const box={_c:null,attached(p){this._c=p},detached(){this._c=null},updateAllViews(){},paneViews(){return[{zOrder:()=>'bottom',renderer:()=>({draw:t=>this.draw(t)})}]},
 draw(tg){const t=S.sel;if(!t||!bars.length||S.clock<t.entryMin)return;const ts=chart.timeScale(),x1=ts.timeToCoordinate(bt(t.entryMin)),x2=ts.timeToCoordinate(bt(Math.min(S.clock,t.exitMin))),y=p=>cs.priceToCoordinate(p);if(x1==null||x2==null)return;
 tg.useBitmapCoordinateSpace(({context:c,horizontalPixelRatio:h,verticalPixelRatio:v})=>{const w=Math.max(x2-x1,ts.options().barSpacing)+ts.options().barSpacing/2,X=(x1-ts.options().barSpacing/2)*h,E=y(t.entry),r=(p,col,a)=>{const q=y(p);if(q==null||E==null)return;c.globalAlpha=a;c.fillStyle=col;c.fillRect(X,Math.min(E,q)*v,(w+ts.options().barSpacing/2)*h,Math.abs(q-E)*v);c.globalAlpha=1};
  const best=t.side*(t.exit-t.target)>0&&S.clock>=t.exitMin?t.exit:t.target;r(best,C.up,.10);r(t.target,C.up,.10);r(sl(t),C.dn,.16)})}};
/* M5-close trades: the stop is an M5 close $10 against the entry; the emergency stop on touch is $20 ($15 on Guard rows) */
const sl=t=>t.m5stop?t.entry-t.side*10:t.stop,emg=t=>t.entry-t.side*(t.exitUsed==='Guard'?15:20);
cs.attachPrimitive(box);cs.applyOptions({autoscaleInfoProvider:o=>{const r=o(),t=S.sel;if(r&&r.priceRange&&t){const q=r.priceRange;const z=t.m5stop?emg(t):t.stop;q.minValue=Math.min(q.minValue,z,t.target);q.maxValue=Math.max(q.maxValue,z,t.target)}return r}});
const tfMin=()=>{if(S.tf!=='own')return+S.tf;const c=S.sel?S.sel.chart:'M5';return c[0]==='H'?60:+c.slice(1)},buck=m=>{const n=tfMin();return Math.floor(m/n)*n},bt=m=>(buck(m)+PKT)*60;
const idx=m=>{let a=0,b=K.length-1;while(a<b){const c=(a+b+1)>>1;K[c][0]<=m?a=c:b=c-1}return a};
const alpha=(c,a)=>c.startsWith('rgb(')?c.replace('rgb(','rgba(').replace(')',`,${a})`):c;
function build(){const n=tfMin(),e=idx(S.clock),from=Math.max(0,e-n*400);bars=[];ema=[];let b=null,x=null;const k=2/51;
 for(let i=from;i<=e;i++){const c=K[i],t=Math.floor(c[0]/n)*n;if(!b||b.t!==t){if(b)push();b={t,o:c[1],h:c[2],l:c[3],c:c[4],v:c[5]}}else{b.h=Math.max(b.h,c[2]);b.l=Math.min(b.l,c[3]);b.c=c[4];b.v+=c[5]}b.li=i}
 function push(){x=x==null?b.c:x+k*(b.c-x);bars.push(b);ema.push(x)}
 push();cs.setData(bars.map(cb));vs.setData(bars.map(vb));es.setData(bars.filter(q=>q.li>=250).map(q=>({time:(q.t+PKT)*60,value:E5[q.li]})));i0=e}
const cb=b=>({time:(b.t+PKT)*60,open:b.o,high:b.h,low:b.l,close:b.c}),vb=b=>({time:(b.t+PKT)*60,value:b.v,color:alpha(b.c>=b.o?C.up:C.dn,.35)});
function advance(e){const n=tfMin(),k=2/51;for(let i=i0+1;i<=e;i++){const c=K[i],t=Math.floor(c[0]/n)*n;let b=bars[bars.length-1];if(b.t!==t){b={t,o:c[1],h:c[2],l:c[3],c:c[4],v:c[5]};bars.push(b);ema.push(0)}else{b.h=Math.max(b.h,c[2]);b.l=Math.min(b.l,c[3]);b.c=c[4];b.v+=c[5]}b.li=i;
  const p=ema[ema.length-2]??b.c;ema[ema.length-1]=p+k*(b.c-p);if(i===e||Math.floor(K[i+1][0]/n)*n!==t){cs.update(cb(b));vs.update(vb(b));if(i>=250)es.update({time:(b.t+PKT)*60,value:E5[i]})}}i0=e}
/* profit of a trade at the clock */
const part={Strike:1,Run:.5,Split:.5,Guard:.3},fin=t=>(t.result1lot-17)*t.lot,frac=t=>part[t.exitUsed]??0,hitAt=t=>t.targetMin!=null&&t.targetMin<=t.exitMin&&frac(t)?t.targetMin:null;
const pl=(t,m,p)=>{if(m<t.entryMin)return null;if(m>=t.exitMin)return{done:1,v:fin(t),bank:0};const h=hitAt(t),f=h!=null&&h<=m?frac(t):0,bank=f*t.side*(t.target-t.entry)*100*t.lot;return{v:bank+(1-f)*t.side*(p-t.entry)*100*t.lot-17*t.lot,bank,half:f}};
const price=()=>K[idx(S.clock)][4];
/* the whole day, closed + open, minute by minute */
let EQ=[],eqN=-1;
function eqBuild(){const d=DAYS.find(x=>x[0]===S.day),a=d[1],z=Math.max(d[2],...trades.filter(x=>x.taken&&inF(x)).map(x=>x.exitMin));EQ=[];let i=idx(a);while(i<K.length&&K[i][0]<a)i++;for(;i<K.length&&K[i][0]<=z;i++){const m=K[i][0],p=K[i][4];let v=0;for(const t of trades)if(t.taken&&inF(t)){const r=pl(t,m,p);if(r)v+=r.v}EQ.push([m,v])}eqN=-1}
function eqDraw(){const m=S.clock;let n=0;while(n<EQ.length&&EQ[n][0]<=m)n++;if(n===eqN)return;const pt=([x,v])=>({time:(x+PKT)*60,value:v});
 if(eqN>0&&n>eqN){for(let i=eqN;i<n;i++)eqs.update(pt(EQ[i]))}else eqs.setData(EQ.slice(0,n).map(pt));eqN=n;
 if(!n){eqs.setMarkers([]);$('eqs').textContent='closed today + open now'+(fOn()?' · '+fName()+' only':'');$('eqf').textContent='';return}
 let lo=0,hi=0,li=-1,hj=-1;for(let i=0;i<n;i++){const v=EQ[i][1];if(v<lo){lo=v;li=i}if(v>hi){hi=v;hj=i}}const cur=EQ[n-1][1],M=[];
 if(li>=0)M.push({time:(EQ[li][0]+PKT)*60,position:'belowBar',color:C.dn,shape:'circle',size:.6,text:'low '+usd(lo)+' · '+hm(EQ[li][0])});
 if(hj>=0)M.push({time:(EQ[hj][0]+PKT)*60,position:'aboveBar',color:C.up,shape:'circle',size:.6,text:'high '+usd(hi)+' · '+hm(EQ[hj][0])});
 eqs.setMarkers(M.sort((a,b)=>a.time-b.time));eqc.timeScale().fitContent();
 $('eqs').textContent=`closed today + open now${fOn()?' · '+fName()+' only':''} · ${hm(EQ[n-1][0])} ${usd(cur)}`;
 $('eqf').textContent=`Green above zero, red below. Low ${li>=0?usd(lo)+' at '+hm(EQ[li][0]):'none'} · high ${hj>=0?usd(hi)+' at '+hm(EQ[hj][0]):'none'} · given back from the high ${hj>=0?usd(cur-hi):'none'}`}
let lines=[],mkey='';
/* volume profile (the trading day so far, tick volume spread over each candle's range), POC, value area 70%, and the day before */
let vpL=[],vpData=null,prevVA=null,vpKey='';
function profile(a,z){let i=idx(a);while(i<K.length&&K[i][0]<a)i++;let lo=1e9,hi=-1e9;const L=[];
 for(;i<K.length&&K[i][0]<=z;i++){const c=K[i];L.push(c);if(c[3]<lo)lo=c[3];if(c[2]>hi)hi=c[2]}
 if(L.length<5)return null;const step=Math.max(.25,Math.round((hi-lo)/90*4)/4),nb=Math.floor((hi-lo)/step)+1,v=new Float64Array(nb);
 for(const c of L){const a0=Math.floor((c[3]-lo)/step),a1=Math.floor((c[2]-lo)/step),w=(c[5]||1)/(a1-a0+1);for(let b=a0;b<=a1;b++)v[b]+=w}
 let p=0,tot=0,mx=0;for(let b=0;b<nb;b++){tot+=v[b];if(v[b]>v[p])p=b}mx=v[p];let up=p,dn=p,acc=v[p];
 while(acc<tot*.7&&(up<nb-1||dn>0)){const A=up<nb-1?v[up+1]:-1,B=dn>0?v[dn-1]:-1;if(A>=B){up++;acc+=A}else{dn--;acc+=B}}
 return{lo,step,v,mx,p,up,dn,poc:lo+(p+.5)*step,vah:lo+(up+1)*step,val:lo+dn*step}}
function vpPrev(){const d=DAYS.find(x=>x[0]===S.day);let j=idx(d[1]-1);while(j>0&&K[j][0]>=d[1])j--;prevVA=j>0?profile(K[j][0]-1380,K[j][0]):null;vpKey=''}
function vpLines(){vpL.forEach(l=>cs.removePriceLine(l));vpL=[];if(!opt.vp)return;const add=(p,c,s,t)=>vpL.push(cs.createPriceLine({price:p,color:c,lineWidth:1,lineStyle:s,axisLabelVisible:true,title:t}));
 if(vpData){add(vpData.poc,C.gold,0,'POC');add(vpData.vah,C.soft,2,'VAH');add(vpData.val,C.soft,2,'VAL')}
 if(prevVA){add(prevVA.poc,C.gold,1,'prev POC');add(prevVA.vah,C.soft,1,'prev VAH');add(prevVA.val,C.soft,1,'prev VAL')}}
function vpUpd(){if(!opt.vp){if(vpL.length)vpLines();vpData=null;return}const k=S.day+'|'+S.clock;if(k===vpKey)return;vpKey=k;const d=DAYS.find(x=>x[0]===S.day);vpData=profile(d[1],S.clock);vpLines()}
const vpPrim={attached(){},detached(){},updateAllViews(){},paneViews(){return[{zOrder:()=>'bottom',renderer:()=>({draw:t=>vpPaint(t)})}]}};
function vpPaint(tg){const P=vpData;if(!opt.vp||!P)return;tg.useBitmapCoordinateSpace(({context:c,bitmapSize:Z,verticalPixelRatio:r})=>{const W=Z.width*.22;
 for(let b=0;b<P.v.length;b++){if(!P.v[b])continue;const y1=cs.priceToCoordinate(P.lo+(b+1)*P.step),y0=cs.priceToCoordinate(P.lo+b*P.step);if(y1==null||y0==null)continue;
  const len=P.v[b]/P.mx*W,inV=b>=P.dn&&b<=P.up;c.globalAlpha=b===P.p?.6:inV?.3:.14;c.fillStyle=inV?C.gold:C.soft;c.fillRect(Z.width-len,Math.min(y0,y1)*r,len,Math.max(1,Math.abs(y0-y1)*r-1))}c.globalAlpha=1})}
cs.attachPrimitive(vpPrim);
/* zigzag on the bars shown; the turn it needs grows with the timeframe (about $2.5 on M1, $5.6 on M5, $20 on H1) */
const zs=chart.addLineSeries({lineWidth:2,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false,lineType:0});
function zzDraw(){if(!opt.zz||bars.length<3){zs.setData([]);return}const B=bars,dev=opt.zzd>0?opt.zzd:B[B.length-1].c*.0007*Math.sqrt(tfMin()),P=[];let tr=0,hI=0,lI=0;
 for(let i=1;i<B.length;i++){const b=B[i];
  if(tr===0){if(b.h>B[hI].h)hI=i;if(b.l<B[lI].l)lI=i;if(B[hI].h-B[lI].l>=dev){if(hI<lI){P.push([hI,B[hI].h]);tr=-1}else{P.push([lI,B[lI].l]);tr=1}}}
  else if(tr===1){if(b.h>=B[hI].h)hI=i;else if(B[hI].h-b.l>=dev){P.push([hI,B[hI].h]);tr=-1;lI=i}}
  else{if(b.l<=B[lI].l)lI=i;else if(b.h-B[lI].l>=dev){P.push([lI,B[lI].l]);tr=1;hI=i}}}
 if(tr===1)P.push([hI,B[hI].h]);else if(tr===-1)P.push([lI,B[lI].l]);
 const D=[];let last=-1;for(const[i,v]of P){if(i>last){D.push({time:(B[i].t+PKT)*60,value:v});last=i}}zs.applyOptions({color:C.buy});zs.setData(D)}
function marks(){const m=S.clock,A=[],L=S.sel?[S.sel]:shown;for(const t of L){if(t.entryMin<=m)A.push({time:bt(t.entryMin),position:t.side>0?'belowBar':'aboveBar',shape:t.side>0?'arrowUp':'arrowDown',color:t.side>0?C.buy:C.sell,size:S.sel?1.6:1,text:S.sel?(t.side>0?'Buy ':'Sell ')+px(t.entry):''});
  if(S.sel){const h=hitAt(t);if(h!=null&&h<=m&&h<t.exitMin)A.push({time:bt(h),position:t.side>0?'aboveBar':'belowBar',shape:'circle',color:C.up,size:1,text:`${frac(t)*100}% closed`})}
  if(t.exitMin<=m){const v=t.result1lot-17,h=S.sel&&hitAt(t);A.push({time:bt(t.exitMin),position:(t.side>0)!==(h!=null&&h!==0&&h<t.exitMin)?'aboveBar':'belowBar',shape:'circle',color:v>0?C.up:v<0?C.dn:'#8A9692',size:S.sel?1.4:.8,text:S.sel?'Closed':''})}}
 const key=A.length+'|'+S.tf+(S.sel?.id||'')+C.up;if(key===mkey)return;mkey=key;A.sort((a,b)=>a.time-b.time);const f=(bars[0].t+PKT)*60;cs.setMarkers(A.filter(a=>a.time>=f))}
function setLines(){lines.forEach(l=>cs.removePriceLine(l.o));lines=[];const t=S.sel;if(!t)return;const add=(p,c,s,n)=>lines.push({n,o:cs.createPriceLine({price:p,color:c,lineWidth:1,lineStyle:s,axisLabelVisible:true,title:n})});add(t.entry,t.side>0?C.buy:C.sell,2,'Entry');if(t.m5stop){add(sl(t),C.dn,1,'Stop (M5 close)');add(emg(t),C.dn,0,'Emergency stop')}else add(t.stop,C.dn,0,'Stop');add(t.target,C.up,0,'Target')}
const put=(e,v,c='')=>{e.textContent=v;e.className=c};
function draw(full){const e=idx(S.clock);if(full||e<i0||e-i0>600){mkey='';build()}else if(e>i0)advance(e);if(full)setLines();marks();
 const m=S.clock,p=price();let done=0,open=0,n=0,w=0,l=0;for(const t of trades)if(t.taken&&inF(t)){const r=pl(t,m,p);if(!r)continue;if(r.done){done+=r.v;const nt=t.result1lot-17;nt>0?w++:nt<0?l++:0}else{done+=r.bank;open+=r.v-r.bank;n++}}
 put($('s2'),usd(done),cl(Math.round(done)));put($('s3'),n?usd(open):'none',n?cl(Math.round(open)):'soft');$('l3').textContent=n?`Open now (${n})`:'Open now';
 const t=S.sel;if(t){const r=pl(t,m,p);$('l1').textContent=!r?'Waiting for entry':r.done?'Closed':r.half?'Open, target hit':'Open';put($('s1'),r?usd(r.v):hm(t.entryMin),r?cl(Math.round(r.v)):'')}else{$('l1').textContent='Won / lost after cost';put($('s1'),`${w} / ${l}`)}
 eqDraw();vpUpd();zzDraw();dkDraw();$('now').textContent=hm(m);$('pos').value=e;$('leg').textContent=`Gold, ${S.tf==='own'&&S.sel?S.sel.chart[0]==='H'?'H1':S.sel.chart:tfMin()===60?'H1':'M'+tfMin()}  ${px(p)}`;
 if(done_!==(done_=trades.filter(x=>x.exitMin<=m).length+'|'+(t?pl(t,m,p)?.done:''))){if($('hide').checked)list();card()}}
let done_='';
/* text under the chart */
const el=(h,c,x)=>{const e=document.createElement(h);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
function story(t){const v=t.result1lot,h=hitAt(t),mins=t.exitMin-t.entryMin,d=mins>=60?`${Math.floor(mins/60)} h ${mins%60} min`:`${mins} min`,g=t.side*(t.exit-t.entry);
 if(t.exitUsed==='Strike'&&h!=null)return`Closed in full at the first target after ${d}.`;
 if(h!=null){const q=frac(t)*100;return Math.abs(g)<.35?`First target at ${hm(h)}, ${q}% closed. The rest came back to the entry and closed after ${d}.`:g>0?`First target at ${hm(h)}, ${q}% closed. The rest ran to ${px(t.exit)} and closed after ${d}.`:`First target at ${hm(h)}, ${q}% closed. The rest closed at ${px(t.exit)} after ${d}.`}
 return v>0?`Closed in profit at ${px(t.exit)} after ${d}.`:v<0?`Closed at a loss at ${px(t.exit)} after ${d}, before the first target.`:`Closed at the entry after ${d}.`}
function card(){const c=$('tcard');c.replaceChildren();const t=S.sel;if(!t){const d=DAYS.find(x=>x[0]===S.day);const f=fOn(),ft=trades.filter(inF);c.append(el('h2','',f?`Whole day · ${fName()} only`:'Whole day'),el('p','say',f?`Press play to watch ${dn(S.day)} from its open with the ${fName()} trades only: ${ft.filter(x=>x.taken).length} taken and ${ft.filter(x=>!x.taken).length} zones skipped. The figures and the line count these trades only. Pick a trade in the list to replay that one alone.`:`Press play to watch ${dn(S.day)} from its open: ${d[3]} trades taken and ${d[7]} zones skipped. Pick a trade in the list to replay that one alone.`));return}
 const open=!$('hide').checked||S.clock>=t.exitMin,i=shown.indexOf(t);
 const hd=el('div','hd'),h=el('h2');h.append(`${t.play} ${t.chart} `,el('span',t.side>0?'buy':'sell',t.side>0?'Buy':'Sell'));const nv=el('div','nav'),b=(x,f,a,dis)=>{const q=el('button','b',x);q.setAttribute('aria-label',a);q.disabled=dis;q.onclick=f;nv.append(q)};
 b('‹',()=>pick(shown[i-1]),'Previous trade',i<1);b('›',()=>pick(shown[i+1]),'Next trade',i<0||i>=shown.length-1);b('Whole day',()=>pick(null),'Replay the whole day',false);hd.append(h,nv);c.append(hd);
 if(!t.taken)c.append(el('p','say soft',`Skipped by the rules: ${t.skip||'no reason logged'}. The result is on paper.`));
 c.append(el('p','say',open?story(t):'Result hidden. Press play and see how it goes.'));
 const kv=el('div','kv'),a=(k,v,z)=>{const d=el('div');d.append(el('span','',k),el('b',z||'',v));kv.append(d)};
 a('Entry',`${hm(t.entryMin)}  ${px(t.entry)}`);if(t.m5stop){a('Stop (M5 close)',px(sl(t)));a('Emergency stop',px(emg(t)))}else a('Stop',px(t.stop));a('First target',px(t.target));if(open)a('Exit',`${hm(t.exitMin)}  ${px(t.exit)}`);a('Lot',String(t.lot));if(open)a('Result',usd(fin(t)),cl(fin(t)));a('Market',t.dot||'–');a('H1 / H4 ADX',`${t.h1adx??'–'} / ${t.h4adx??'–'}`);a('Tide',t.tide==null?'–':`${t.tide} of 4`);a('Golden Map',t.how||t.exitUsed);c.append(kv);
 if(open){const x=el('div','ex'),f=(n,v,on)=>{const d=el('div',on?'on':'');d.append(el('span','',n),el('b',v==null?'':cl(v-17),v==null?'–':usd((v-17)*t.lot)));x.append(d)};f('Golden Map',t.result1lot,1);f('Run',t.run);f('Strike',t.strike);f('Guard',t.guard);c.append(x)}}
function list(){const hd=$('hide').checked,L=$('list');shown=trades.filter(t=>inF(t)&&(S.kind==='Taken'?t.taken:S.kind==='Skipped'?!t.taken:S.kind==='Won'?t.taken&&t.result1lot>17:t.taken&&t.result1lot<17));
 L.replaceChildren(...shown.map(t=>{const b=el('button','it'+(t===S.sel?' sel':'')),n=el('span');n.append(el('b','',`${t.play} ${t.chart}`),el('small','',t.taken?`${t.lot} lot`:t.skip));const k=!hd||S.clock>=t.exitMin;b.append(el('b','',hm(t.entryMin)),el('span',t.side>0?'buy':'sell',t.side>0?'▲':'▼'),n,el('b',k?cl(fin(t)):'soft',k?usd(fin(t)):'hidden'));b.onclick=()=>{pick(t);if(innerWidth<1000)$('stage').scrollIntoView({block:'start'})};return b}));if(!shown.length)L.append(el('p','say',' No trades here. Change the filter.'));const q=L.querySelector('.sel');if(q){const r=q.getBoundingClientRect(),o=L.getBoundingClientRect();if(r.top<o.top)L.scrollTop-=o.top-r.top;else if(r.bottom>o.bottom)L.scrollTop+=r.bottom-o.bottom}}
function pick(t){stop();S.sel=t||null;const d=DAYS.find(x=>x[0]===S.day);if(t){const n=tfMin();S.lo=Math.max(K[0][0],t.entryMin-Math.max(30,6*n));S.hi=t.exitMin+Math.max(20,4*n);S.clock=S.lo}else{S.lo=d[1];S.hi=Math.max(d[2],...trades.filter(x=>x.taken&&inF(x)).map(x=>x.exitMin));S.clock=S.lo}
 const p=$('pos');p.min=idx(S.lo);p.max=idx(S.hi);$('t0').textContent=hm(S.lo);$('t1').textContent=hm(S.hi);done_='';draw(true);view();list();card()}
const view=()=>{chart.priceScale('right').applyOptions({autoScale:true});const n=bars.length,w=$('chart').clientWidth<600?55:110;chart.timeScale().setVisibleLogicalRange({from:n-w,to:n+7})};
/* playing */
let raf=0,last=0,acc=0;
const ico=()=>{$('pic').setAttribute('d',S.on?'M6 4h4v16H6zM14 4h4v16h-4z':'M7 4v16l13-8z');$('play').setAttribute('aria-label',S.on?'Pause':'Play')};
const stop=()=>{S.on=false;cancelAnimationFrame(raf);ico()};
function step(n){const e=Math.min(idx(S.hi),Math.max(idx(S.lo),idx(S.clock)+n)),was=S.clock;S.clock=e===idx(S.hi)?S.hi:K[e][0];draw(false);return S.clock!==was}
function tick(ts){if(!S.on)return;acc+=Math.min(200,ts-last)/1000*spd;last=ts;let n=Math.floor(acc);if(n){acc-=n;const t=S.sel;if(t&&$('stopat').checked){const ev=[t.entryMin,hitAt(t),t.exitMin].filter(x=>x!=null&&x>S.clock).sort((a,b)=>a-b)[0],d=ev!=null?idx(ev)-idx(S.clock):1e9;if(d<=n){step(Math.max(d,1));stop();return}}if(!step(n)){stop();return}}raf=requestAnimationFrame(tick)}
const play=()=>{if(S.on)return stop();if(S.clock>=S.hi){S.clock=S.lo;draw(true);view()}S.on=true;ico();last=performance.now();acc=0;raf=requestAnimationFrame(tick)};
$('play').onclick=play;$('fwd').onclick=()=>{stop();step(1)};$('back').onclick=()=>{stop();step(-1)};$('rew').onclick=()=>{stop();S.clock=S.lo;draw(true);view()};$('end').onclick=()=>{stop();S.clock=S.hi;draw(true);view()};
$('pos').oninput=e=>{stop();{const v=+e.target.value;S.clock=v===idx(S.hi)?S.hi:K[v][0]}draw(false)};const SP=[1,3,8,20,60];let spd=SP.includes(mem.spd)?mem.spd:8;const spt=()=>{$('speed').textContent=spd===60?'1 h/s':spd+' min/s'};$('speed').onclick=()=>{spd=SP[(SP.indexOf(spd)+1)%SP.length];spt();save()};spt();$('hide').onchange=()=>{fillDays();list();card()};
const onKey=e=>{if(/SELECT|INPUT/.test(e.target.tagName))return;if(e.key===' '){e.preventDefault();play()}else if(e.key==='ArrowRight'){stop();step(1)}else if(e.key==='ArrowLeft'){stop();step(-1)}else if(e.key==='Escape')$('stage').classList.remove('full')};addEventListener('keydown',onKey);
chart.subscribeClick(p=>{if(!p.time||S.sel||!p.point)return;const y=cs.coordinateToPrice(p.point.y),L=shown.filter(t=>t.entryMin<=S.clock&&(bt(t.entryMin)===p.time||bt(t.exitMin)===p.time));if(L.length)pick(L.sort((a,b)=>Math.abs(a.entry-y)-Math.abs(b.entry-y))[0])});
/* controls */
const group=(id,L,get,set)=>{const d=$(id),r=()=>d.querySelectorAll('[data-v]').forEach(b=>b.classList.toggle('on',b.dataset.v===String(get())));L.forEach(([v,n])=>{const b=el('button','b',n);b.dataset.v=v;b.onclick=()=>{set(v);r()};d.append(b)});r()};
group('tfs',[['own','Own'],['1','M1'],['5','M5'],['15','M15'],['30','M30'],['60','H1']],()=>S.tf,v=>{S.tf=v;save();draw(true);view()});
{for(const[k,n]of[['vp','Volume profile'],['zz','ZigZag'],['dk','Dukascopy ticks']]){const b=el('button','b',n);b.setAttribute('aria-pressed',opt[k]);b.onclick=()=>{opt[k]=!opt[k];b.setAttribute('aria-pressed',opt[k]);save();vpKey='';if(k==='dk'&&opt.dk)dkLoad();draw(true)};$('tfs').append(b)}
 const zi=el('input','b');zi.type='number';zi.min='0';zi.step='0.5';zi.placeholder='auto';zi.title='ZigZag swing in $ (empty = about $2.50 on M1, $5.60 on M5, $20 on H1)';zi.style.width='70px';zi.value=opt.zzd||'';zi.onchange=()=>{opt.zzd=+zi.value||0;save();draw(true)};const zl=el('span','sp','swing $');$('tfs').append(zl,zi)}
{const s=el('span','sp'),f=el('button','b fs');const fi=o=>{f.innerHTML=`<svg viewBox="0 0 24 24"><path d="${o?'M5 5l14 14M19 5L5 19':'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5'}"/></svg>`;f.setAttribute('aria-label',o?'Close full screen':'Full screen')};fi(false);f.onclick=()=>{const o=$('stage').classList.toggle('full');fi(o);chart.applyOptions({handleScroll:{vertTouchDrag:o}})};$('tfs').append(s,f)}
const re=()=>{eqBuild();list();mkey='';done_='';if(S.sel&&!inF(S.sel)){pick(null);return}draw(false);card()};
function fillCh(){const d=$('fchart'),L=['All',...[...new Set(trades.map(t=>t.chart))].sort((a,b)=>chMin(a)-chMin(b))];if(!L.includes(S.ch))S.ch='All';d.replaceChildren();
 const r=()=>d.querySelectorAll('[data-v]').forEach(b=>b.classList.toggle('on',b.dataset.v===S.ch));for(const v of L){const b=el('button','b',v);b.dataset.v=v;b.onclick=()=>{S.ch=v;r();re()};d.append(b)}r()}
group('fplay',['All','Bounce','Break','Rebound','Reclaim'].map(x=>[x,x]),()=>S.play,v=>{S.play=v;re()});
group('fkind',['Taken','Won','Lost','Skipped'].map(x=>[x,x]),()=>S.kind,v=>{S.kind=v;re()});
function fillDays(){const s=$('day'),h=$('hide').checked;s.replaceChildren();let g,w='';for(const d of [...DAYS].reverse()){const k=weekOf(d[0]);if(k!==w){w=k;g=document.createElement('optgroup');g.label='Week of '+dn(k).slice(4).trim();s.append(g)}const o=el('option','',h?dn(d[0]):`${dn(d[0])}   ${usd(d[4])}`);o.value=d[0];g.append(o)}s.value=S.day}
function dkLoad(){if(!opt.dk||!S.day)return;const w=weekOf(S.day);Promise.all([dkWeek(addD(w,-7)),dkWeek(w)]).then(()=>{if(opt.dk)draw(false)}).catch(()=>{})}
async function load(day){stop();S.day=day;S.sel=null;$('day').value=day;const i=DAYS.findIndex(d=>d[0]===day);$('dprev').disabled=i<1;$('dnext').disabled=i>=DAYS.length-1;$('now').textContent='Loading…';
 try{const w=weekOf(day),[a,b,t]=await Promise.all([candles(addD(w,-7)),candles(w),rows(w)]);if(S.day!==day)return;K=a.concat(b);m5ema();trades=t.filter(x=>x.day===day);fillCh();eqBuild();vpPrev();pick(null);save();dkLoad()}catch(e){$('now').textContent='The data did not load. Reload the page.'}}
$('day').onchange=e=>load(e.target.value);const go=n=>{const i=DAYS.findIndex(d=>d[0]===S.day)+n;if(DAYS[i])load(DAYS[i][0])};$('dprev').onclick=()=>go(-1);$('dnext').onclick=()=>go(1);
const mo=new MutationObserver(paint);mo.observe(root,{attributes:true,attributeFilter:['data-theme']});const mq=matchMedia('(prefers-color-scheme:dark)');mq.addEventListener('change',paint);
paint();fillDays();
if(!DAYS.length){$('now').textContent='No days yet.';return()=>{}}
const h=location.hash.slice(1);load(DAYS.some(d=>d[0]===h)?h:DAYS.some(d=>d[0]===mem.day)?mem.day:S.day);
window.GR={S,setSpeed(v){spd=v;spt()},pick,get trades(){return trades},load,step,draw,pl};
return()=>{stop();mo.disconnect();mq.removeEventListener('change',paint);removeEventListener('keydown',onKey);try{chart.remove();eqc.remove()}catch{}delete window.GR};
}
