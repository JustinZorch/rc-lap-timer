/* End-to-end tests with a fake camera (a canvas stream) in Playwright.
   Run: cd tests && npm install && node run.js            (all tests)
        node run.js practice grid                          (some tests)
   The pairing test starts a local PeerJS server on 127.0.0.1:9000. */
const {chromium}=require('playwright'),http=require('http'),fs=require('fs'),path=require('path');
const ROOT=path.join(__dirname,'..'),sim=require('./sim.js');
const types={'.html':'text/html','.js':'text/javascript','.json':'application/json','.png':'image/png','.webmanifest':'application/manifest+json','.woff2':'font/woff2'};
function serve(port){return new Promise(r=>{const s=http.createServer((q,res)=>{let p=path.join(ROOT,decodeURIComponent(q.url.split('?')[0]));if(!p.startsWith(ROOT)){res.writeHead(403);res.end();return}if(p.endsWith('/'))p+='index.html';
  fs.readFile(p,(e,d)=>{if(e){res.writeHead(404);res.end();return}res.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'});res.end(/\?inside$/.test(q.url)?String(d).replace('window.__rclt={','window.__ev=s=>eval(s);window.__rclt={'):d)})}).listen(port,'127.0.0.1',()=>r(s))})}

/* the fake camera: grey floor, scenes chosen through localStorage 'scene' */
function camInit(){
  localStorage.setItem('rclt_peer',JSON.stringify({host:'127.0.0.1',port:9000,path:'/',secure:false,config:{iceServers:[]}}));
  navigator.mediaDevices.enumerateDevices=async()=>[];
  navigator.mediaDevices.getUserMedia=async()=>{const c=document.createElement('canvas');c.width=640;c.height=+localStorage.getItem('camh')||480;const x=c.getContext('2d'),t0=performance.now();
    /* 'lux' = a room with that much light: the picture's brightness follows the shutter and ISO the app sets */
    let cam={exposureMode:'continuous',exposureTime:167,iso:400};const lux=()=>+localStorage.getItem('lux');
    if(lux()){cam.iso=Math.min(3200,Math.max(50,8.1e6/lux()/167));window.__cam=()=>cam}
    (function draw(){if(lux()){const v=Math.min(1,.2*cam.iso*cam.exposureTime*lux()/8.1e6),g=Math.round(255*Math.pow(v,1/2.2));x.fillStyle=`rgb(${g},${g},${g})`;x.fillRect(0,0,640,480);return requestAnimationFrame(draw)}
      const hold=+localStorage.getItem('hold')||0;const now0=performance.now();if(hold&&now0-(window.__hd||0)<hold)return requestAnimationFrame(draw);window.__hd=now0;const sc=localStorage.getItem('scene')||'move',T=performance.now()-t0;x.fillStyle=localStorage.getItem('floor')||'#b4b4b4';x.fillRect(0,0,640,480);
      if(localStorage.getItem('distract')){x.fillStyle='#c41414';x.fillRect(20,330,150,140)}
      if(sc==='dir'){ /* a 120 x 50 mm car seen from 45 cm (63 x 36 cm view); 'way' = right, wrong, turnout (turns round outside the view), turnin (turns round inside it); 'v' in cm/s, 'hold' = the picture only changes every so many ms */
        const H=c.height,k=640/63;
        const way=localStorage.getItem('way'),v=+localStorage.getItem('v')||200,L=H/k+16,tt=(performance.now()-(+localStorage.getItem('t0')||0))/1000,run=L/v,P=Math.max(3,Math.ceil(run+.8));let y=null,u=tt%P;
        if(tt>0){if(way==='right'){u=(tt+Math.floor(tt/P)*.017)%P;if(u<run)y=-8+u*v}else if(way==='wrong'){if(u<run)y=L-8-u*v}
          else if(way==='turnout'){const a=run+.7,w=tt%(2*a);y=w<run?-8+w*v:w>=a&&w<a+run?L-8-(w-a)*v:null}
          else{y=H/k/2+13*Math.sin(tt*v/13)}}
        if(y!=null){x.fillStyle='rgba(0,0,0,.2)';x.fillRect(303,y*k-54,51,122);x.fillStyle='#ff5fa8';x.beginPath();x.roundRect(295,y*k-61,51,122,10);x.fill();x.fillStyle='#111';x.fillRect(302,y*k-28,37,16);x.fillRect(300,y*k+12,41,20)}
        const id=x.getImageData(0,0,640,H),d=id.data;for(let i=0;i<d.length;i+=4){const n=(Math.random()-.5)*16;d[i]+=n;d[i+1]+=n;d[i+2]+=n}x.putImageData(id,0,0);return requestAnimationFrame(draw)}
      if(sc==='sized'){ /* view 63 x 36 cm. objects: {x cm, c colour, v cm/s, p period s, o start s, l, w cm, a angle, k 'car' | 'speck' | 'hand', smear cm} */
        const H=c.height,k=640/63,tt=T/1000-1.5;for(const o of JSON.parse(localStorage.getItem('objs')||'[]')){
          if(o.k==='grain'){if(tt<0)continue;x.fillStyle=o.c;for(let i=0;i<o.n;i++){const s=(.3+Math.random()*o.l)*k;x.fillRect(Math.random()*640,Math.random()*H,s,s*(.4+Math.random()*.6))}continue} /* flickering specks all over the floor */
          const u=tt-(o.o||0);if(u<0)continue;const w=(u%o.p)*o.v,y=w-15;if(y>H/k+15)continue;
          const n=o.smear?6:1;for(let i=0;i<n;i++){x.save();x.globalAlpha=n>1?.34:1;x.translate(o.x*k,(y-(o.smear||0)*i/n)*k);x.rotate((o.a||0)*Math.PI/180);x.scale(k,k);
            if(o.k==='speck'){x.fillStyle=o.c;x.fillRect(-o.l/2,-o.l/2,o.l,o.l)}
            else if(o.k==='hand'){x.fillStyle='#d9a07c';x.fillRect(-14,-9,28,18);x.fillStyle=o.c;x.fillRect(-14,-9,28,8)}
            else{if(!i){x.fillStyle='rgba(0,0,0,.2)';x.fillRect(-2,-5.6,5,12)}x.fillStyle=o.c;x.beginPath();x.roundRect(-2.5,-6,5,12,1);x.fill();x.fillStyle='#111';x.fillRect(-1.9,-2.8,3.8,1.6);x.fillRect(-2,1.2,4,2);if(o.split){x.fillStyle=localStorage.getItem('floor')||'#b4b4b4';x.fillRect(-2.5,-1,5,2)}for(const a of [-2.8,2.3])for(const b of [-4.6,2.8])x.fillRect(a,b,.5,2)}x.restore()}}
        const id=x.getImageData(0,0,640,H),d=id.data;for(let i=0;i<d.length;i+=4){const n=(Math.random()-.5)*16;d[i]+=n;d[i+1]+=n;d[i+2]+=n}x.putImageData(id,0,0);return requestAnimationFrame(draw)}
      if(sc==='size'){const S=JSON.parse(localStorage.getItem('sizecar')),[cx,cy,a,ppm]=S; // a 102 x 44 mm car with wheels, windows and a soft shadow
        if(localStorage.getItem('pattern'))for(let i=0;i<640;i+=16)for(let j=0;j<480;j+=48){x.fillStyle=['#b98b5a','#a87a4a','#c79a68'][(i/16+j/48*2)%3];x.fillRect(i,j,16,48)}
        x.save();x.translate(cx+5,cy+5);x.rotate(a);x.filter='blur(4px)';x.fillStyle='rgba(0,0,0,.3)';x.fillRect(-51*ppm,-22*ppm,102*ppm,44*ppm);x.filter='none';x.restore();
        x.save();x.translate(cx,cy);x.rotate(a);x.scale(ppm,ppm);x.fillStyle=localStorage.getItem('colA')||'#f5d000';x.beginPath();x.roundRect(-51,-20,102,40,9);x.fill();x.fillStyle='#111';for(const u of [-32,32])for(const v of [-22,16])x.fillRect(u-8,v,16,6);x.fillRect(-20,-15,14,30);x.fillRect(12,-16,16,32);x.fillStyle='#fff';x.fillRect(-45,-6,20,12);x.restore();
        const id=x.getImageData(0,0,640,480),d=id.data;for(let i=0;i<d.length;i+=4){const n=(Math.random()-.5)*16;d[i]+=n;d[i+1]+=n;d[i+2]+=n}x.putImageData(id,0,0);return requestAnimationFrame(draw)}
      if(sc==='real'){const dim=+(localStorage.getItem('dim')||1),blur=+(localStorage.getItem('blur')||0);
        const car=(cx,y,col)=>{for(let k=0;k<=blur;k++){x.globalAlpha=blur?1/(blur+1)*1.6:1;const yy=y-k*6;x.fillStyle=col;x.fillRect(cx-20,yy,40,70);x.fillStyle='#111';x.fillRect(cx-15,yy+18,30,14);x.fillStyle='#fff';x.fillRect(cx-12,yy+4,24,3);x.fillStyle='#222';x.fillRect(cx-22,yy+8,4,12);x.fillRect(cx+18,yy+8,4,12);x.fillRect(cx-22,yy+48,4,12);x.fillRect(cx+18,yy+48,4,12)}x.globalAlpha=1};
        const t=T%3000;if(T>1500&&t<1200)car(200,-40+t/1200*560,localStorage.getItem('colA'));const t2=(T+1500)%3000;if(T>1500&&t2<1200)car(420,-40+t2/1200*560,localStorage.getItem('colB'));
        if(dim<1){x.fillStyle=`rgba(20,12,0,${1-dim})`;x.fillRect(0,0,640,480)}
        const id=x.getImageData(0,0,640,480),d=id.data;for(let i=0;i<d.length;i+=4){const n=(Math.random()-.5)*18*(2-dim);d[i]+=n;d[i+1]+=n;d[i+2]+=n}x.putImageData(id,0,0);
        return requestAnimationFrame(draw)}
      if(sc==='move'||sc==='one'){const t=T%3000,L=localStorage.getItem('odd1')&&T<4500?150:70;if(T>1500&&t<1200){x.fillStyle=localStorage.getItem('colA')||'#d01818';x.fillRect(200,-40+t/1200*560,40,L)}
        if(sc==='one')return requestAnimationFrame(draw);const t2=(T+1500)%3000;if(T>1500&&t2<1200){x.fillStyle=localStorage.getItem('colB')||'#1530d8';x.fillRect(420,-40+t2/1200*560,40,70)}}
      else if(sc==='grid')JSON.parse(localStorage.getItem('gridpos')||'[]').forEach(([px,py,col])=>{x.fillStyle=col;x.fillRect(px-20,py-35,40,70);x.fillStyle='#222';x.fillRect(px-14,py-10,28,22)});
      requestAnimationFrame(draw)})();
    const st=c.captureStream(30);if(!lux()){const tr=st.getVideoTracks()[0],g=tr.getSettings.bind(tr);tr.getSettings=()=>({...g(),deviceId:localStorage.getItem('camdev')||'camA',width:+localStorage.getItem('camw')||640,height:480,zoom:+localStorage.getItem('camzoom')||1});
      if(localStorage.getItem('camzoom')){tr.getCapabilities=()=>({zoom:{min:1,max:8},torch:true});tr.applyConstraints=async q=>{for(const a of q.advanced||[]){if(a.torch!=null)throw new DOMException('no light here','NotSupportedError');if(a.zoom&&(performance.now()<9000||!localStorage.getItem('zstuck')))localStorage.setItem('camzoom',a.zoom)}}}}if(lux()){const tr=st.getVideoTracks()[0];tr.getCapabilities=()=>({exposureMode:['continuous','manual'],exposureTime:{min:1,max:10000},iso:{min:50,max:3200}});tr.getSettings=()=>({width:640,height:480,frameRate:30,...cam});tr.applyConstraints=async q=>{for(const a of q.advanced||[])cam={...cam,...a}}}
    return st}}
const CARS=[{name:'Red',color:'#e53935',key:null},{name:'Blue',color:'#1e88e5',key:null}];
async function page(b,url,opt={},cfg,inside){const ctx=await b.newContext(opt),p=await ctx.newPage();p.errors=[];p.on('pageerror',e=>p.errors.push(e.message));p.on('crash',()=>console.log('  ! the page crashed'));
  await p.addInitScript(camInit);if(cfg)await p.addInitScript(c=>{if(!localStorage.getItem('rclt_cfg'))localStorage.setItem('rclt_cfg',c)},JSON.stringify(cfg));await p.goto(url+(inside?'?inside':''));await p.waitForTimeout(1200);return p} // inside: with __ev, which reaches what the app keeps to itself
const S=p=>p.evaluate(()=>{const R=__rclt.R;return R?{t0:R.t0,cars:R.cars.map(c=>({n:c.name,key:!!c.key,start:c.start,laps:c.laps.map(Math.round)}))}:null});
const anyway=p=>p.evaluate(()=>{const b=[...document.querySelectorAll('dialog[open] button')].find(b=>/start anyway/i.test(b.textContent));if(b)b.click()});
let fails=0;const ok=(c,m)=>{console.log((c?'  ✓ ':'  ✗ ')+m);if(!c)fails++};

const T={
  /* practice: cars are found by colour, then every 3 s loop counts as a 3.00 s lap */
  async practice(b,U){const p=await page(b,U,{viewport:{width:1280,height:800}},{mode:'free',src:'cam',cars:CARS});
    await p.click('#start',{force:true});for(let i=0;i<10;i++){await p.waitForTimeout(2000);await anyway(p)}
    const s=await S(p);for(const c of s.cars){const L=c.laps;ok(L.length>=2,`${c.n}: ${L.length} laps counted`);ok(L.every(x=>Math.abs(x-3000)<60),`${c.n}: laps are 3.00 s (${L.join(', ')})`)}
    ok(!p.errors.length,'no page errors '+p.errors.join('; '));await p.context().close()},
  /* pink and yellow cars (found by themselves, then known) count in practice; floor colour and light can be set */
  async pinkyellow(b,U){for(const [A,B,floor,dim,blur] of [['#ff5fa8','#f5d000','#b4b4b4',1,0],['#f4a6c8','#ffe14d','#c8c8c8',1,3],['#e8559a','#e6c200','#d8d2c4',.55,2],['#ff5fa8','#f5d000','#9a9a9a',.4,4],['#f4a6c8','#ffe14d','#a8a8a8',.4,5],['#d0478a','#c9a800','#808080',.3,4]]){
    const p=await page(b,U,{viewport:{width:1280,height:800}},{mode:'free',src:'cam',intro:false,cars:[{name:'Pink',color:'#ff69b4',key:null},{name:'Yellow',color:'#fdd835',key:null}]});
    await p.evaluate(([A,B,F,dm,bl])=>{localStorage.setItem('colA',A);localStorage.setItem('colB',B);localStorage.setItem('floor',F);localStorage.setItem('dim',dm);localStorage.setItem('blur',bl);localStorage.setItem('scene','real')},[A,B,floor,dim,blur]);await p.reload();await p.waitForTimeout(1200);
    await p.click('#start',{force:true});for(let i=0;i<10;i++){await p.waitForTimeout(2000);await anyway(p)}
    const s=await S(p),pl=await p.evaluate(()=>JSON.stringify(__rclt.passLog.slice(0,6).map(x=>[x.name,x.ok,x.why,+x.conf.toFixed(2)])));
    for(const c of s.cars)ok(c.laps.length>=2,`${A}/${B} on ${floor} light ${dim} blur ${blur}: ${c.n} ${c.laps.length} laps (${c.laps.join(', ')}) key ${c.key}`);console.log('   ',pl);
    ok(!p.errors.length,'no page errors '+p.errors.join('; '));await p.context().close()}},
  /* the shutter follows the light: 2 ms in a lit room, 4 or 8 ms in a dark one, and back to 2 ms when a lamp goes on */
  async darkroom(b,U){const p=await page(b,U,{viewport:{width:412,height:915},isMobile:true,hasTouch:true},{src:'cam'});
    const open=async lux=>{await p.evaluate(l=>localStorage.setItem('lux',l),lux);await p.reload();await p.waitForTimeout(1000);await p.evaluate(()=>document.querySelector('#openCam').onclick());await p.waitForTimeout(5500);
      return p.evaluate(()=>{const f=__rclt.v2().floor;return {...__cam(),floor:f&&Math.round(f[1])}})};
    for(const [lux,want,why] of [[400,20,'lit room'],[60,40,'dim room'],[15,80,'dark room'],[400,20,'lamp on again']]){const c=await open(lux);ok(c.exposureMode==='manual'&&c.exposureTime===want&&c.floor>=70&&c.floor<=180,`${why} (${lux} lux): shutter ${c.exposureTime/10} ms, ISO ${Math.round(c.iso)}, floor ${c.floor}`)}
    ok(!p.errors.length,'no page errors '+p.errors.join('; '));await p.context().close()},
  /* with 2 cars a lap call is only name and time (plus one highlight); while the voice is busy it is shorter still */
  async calls(b,U){const ctx=await b.newContext(),p=await ctx.newPage();p.errors=[];p.on('pageerror',e=>p.errors.push(e.message));p.on('crash',()=>console.log('  ! the page crashed'));
    await p.addInitScript(()=>{window.__said=[];const S={speaking:false,pending:false,getVoices:()=>[],cancel(){},speak(u){__said.push(u.text);S.speaking=true;setTimeout(()=>{S.speaking=false;u.onend&&u.onend()},1500)}};Object.defineProperty(window,'speechSynthesis',{value:S});window.SpeechSynthesisUtterance=function(t){this.text=t}});
    await p.addInitScript(c=>localStorage.setItem('rclt_cfg',c),JSON.stringify({mode:'laps',laps:30,src:'tap',countdown:false,intro:false,stageOn:false,minLap:.5,cars:CARS}));
    await p.goto(U);await p.waitForTimeout(800);await p.click('#start',{force:true});await p.waitForTimeout(3500);
    for(let k=0;k<5;k++){for(const n of ['1','2']){await p.keyboard.press(n);await p.waitForTimeout(250)}await p.waitForTimeout(2400+k*60)}
    await p.waitForTimeout(3000);const said=(await p.evaluate(()=>__said)).filter(t=>/^(Red|Blue),/.test(t));console.log('   ',said.join(' | '));
    ok(said.some(t=>/^Red, \d+\.\d\d\./.test(t)),'voice free: name and exact time');ok(said.some(t=>/^Blue, \d+\.\d($|\. )/.test(t)),'voice busy: time rounded to 0.1 s');ok(!said.some(t=>/lap \d/.test(t)),'no lap number with 2 cars');
    ok(!p.errors.length,'no page errors '+p.errors.join('; '));await ctx.close()},
  /* Settings → Voice: every announcement can be switched off per race type; switched-off calls are not said in that race type only */
  async saychoice(b,U){const ctx=await b.newContext({viewport:{width:1280,height:800}}),p=await ctx.newPage();p.errors=[];p.on('pageerror',e=>p.errors.push(e.message));
    await p.addInitScript(()=>{window.__said=[];const S={speaking:false,pending:false,getVoices:()=>[],cancel(){},speak(u){__said.push(u.text);S.speaking=true;setTimeout(()=>{S.speaking=false;u.onend&&u.onend()},300)}};Object.defineProperty(window,'speechSynthesis',{value:S});window.SpeechSynthesisUtterance=function(t){this.text=t}});
    await p.addInitScript(c=>{if(!localStorage.getItem('rclt_cfg'))localStorage.setItem('rclt_cfg',c)},JSON.stringify({mode:'laps',laps:30,src:'tap',countdown:true,lightsMin:.5,lightsMax:.6,intro:false,stageOn:false,minLap:.5,cars:CARS}));
    await p.goto(U);await p.waitForTimeout(800);
    await p.click('[data-go="more"]');await p.waitForTimeout(600);await p.evaluate(()=>{document.querySelector('#vSayBox').closest('details.card').open=true;document.querySelector('#vSayBox').open=true});
    const n=await p.evaluate(()=>document.querySelectorAll('#vSay input[data-say]').length);ok(n>=40,`the table has a switch for every announcement and race type (${n})`);
    await p.click('#vSay input[data-say="time"][data-col="2"]');await p.click('#vSay input[data-say="start"][data-col="2"]');
    const vs=await p.evaluate(()=>JSON.parse(localStorage.getItem('rclt_cfg')).vSay);ok(vs.time==='1101'&&vs.start==='1101','unticking saves for Race only ('+JSON.stringify(vs)+')');
    await p.click('[data-go="race"]');await p.waitForTimeout(500);await p.click('#start',{force:true});await p.waitForTimeout(7000);
    for(let k=0;k<3;k++){for(const n of ['1','2']){await p.keyboard.press(n);await p.waitForTimeout(300)}await p.waitForTimeout(2000)}
    await p.waitForTimeout(1500);let said=await p.evaluate(()=>__said);console.log('   race:',said.join(' | '));
    ok(said.some(t=>/^(Red|Blue)/.test(t)),'race laps are still called');ok(!said.some(t=>/\d\.\d/.test(t)),'race: no lap times said');ok(!said.some(t=>/^Go!|Drivers ready/.test(t)),'race: no lights calls');
    await p.evaluate(()=>{const c=JSON.parse(localStorage.getItem('rclt_cfg'));c.mode='free';localStorage.setItem('rclt_cfg',JSON.stringify(c))});await p.goto(U);await p.waitForTimeout(800);
    await p.evaluate(()=>__said.length=0);await p.click('#start',{force:true});await p.waitForTimeout(2500);
    for(let k=0;k<3;k++){for(const n of ['1','2']){await p.keyboard.press(n);await p.waitForTimeout(300)}await p.waitForTimeout(2000)}
    await p.waitForTimeout(1500);said=await p.evaluate(()=>__said);console.log('   practice:',said.join(' | '));ok(said.some(t=>/\d\.\d/.test(t)),'practice still says lap times');
    ok(!p.errors.length,'no page errors '+p.errors.join('; '));await ctx.close()},
  /* the line-up screen turns each grid slot green only when its own car sits in it, even with something of the same colour elsewhere */
  async grid(b,U){const p=await page(b,U,{viewport:{width:1280,height:800}},{mode:'free',src:'cam',intro:false,cars:CARS});
    await p.click('#start',{force:true});for(let i=0;i<5;i++){await p.waitForTimeout(2000);await anyway(p)}
    const cases={ok:[[[192,168,'#d01818'],[448,168,'#1530d8']],'All cars in position'],swap:[[[192,168,'#1530d8'],[448,168,'#d01818']],'Waiting'],out:[[[192,168,'#d01818'],[448,330,'#1530d8']],'Waiting'],distract:[[[200,175,'#d01818'],[440,160,'#1530d8']],'All cars in position']};
    for(const [k,[G,want]] of Object.entries(cases)){
      await p.evaluate(([G,k])=>{const c=JSON.parse(localStorage.getItem('rclt_cfg'));c.mode='laps';c.stageOn=true;c.intro=false;localStorage.setItem('rclt_cfg',JSON.stringify(c));
        const T=JSON.parse(localStorage.getItem('rclt_tracks')||'{}');for(const n of Object.keys(T)){T[n].slots=[[.3,.35],[.7,.35]];T[n].slotW=.045;T[n].slotH=.075}localStorage.setItem('rclt_tracks',JSON.stringify(T));
        localStorage.setItem('gridpos',JSON.stringify(G));localStorage.setItem('scene','grid');if(k==='distract')localStorage.setItem('distract','1');else localStorage.removeItem('distract')},[G,k]);
      await p.goto(U);await p.waitForTimeout(1200);await p.click('#start',{force:true});for(let i=0;i<4;i++){await p.waitForTimeout(1500);await anyway(p)}
      const msg=await p.evaluate(()=>document.querySelector('#stageMsg')?.innerText||'');ok(msg.startsWith(want),`grid ${k}: "${msg}"`)}
    ok(!p.errors.length,'no page errors '+p.errors.join('; '));await p.context().close()},
  /* a car of known size is the ruler: tap it and the app says how many cm the picture shows and how high the phone is */
  async camview(b,U){const cases=[['yellow, straight','#f5d000',[320,240,0,1.1],''],['pink, turned 30°','#ff5fa8',[300,250,.52,1.1],''],['yellow on a wood floor, turned','#f5d000',[340,230,1.2,1.3],'1'],['black car','#1a1a1a',[320,240,.2,1.1],''],['small (high phone)','#ff5fa8',[320,240,.9,.6],'']];
    for(const [nm,col,car,pat] of cases){const p=await page(b,U,{viewport:{width:412,height:915},isMobile:true,hasTouch:true},{src:'cam',cars:[{name:'Test',color:'#f5d000',key:null,specs:{size:'102 × 44'}}]});
      await p.evaluate(([c,s,q])=>{localStorage.setItem('scene','size');localStorage.setItem('colA',c);localStorage.setItem('sizecar',JSON.stringify(s));if(q)localStorage.setItem('pattern','1')},[col,car,pat]);await p.reload();await p.waitForTimeout(1200);
      await p.evaluate(()=>document.querySelector('#openCam').onclick());await p.waitForTimeout(2500);await p.click('#wzMore');await p.click('[data-more=size]');
      const o=await p.locator('#ov').boundingBox();await p.touchscreen.tap(o.x+car[0]/640*o.width,o.y+car[1]/480*o.height);await p.waitForTimeout(1500);
      const v=await p.evaluate(()=>({v:__rclt.line().view,t:document.querySelector('#szOut').textContent,m:document.querySelector('#szMsg').textContent})),want=640/car[3]/10;
      ok(v.v&&Math.abs(v.v.w/want-1)<.045,`${nm}: sees ${v.v&&v.v.w} cm, real ${want.toFixed(1)} · ${v.t}`);ok(/fit the car exactly/.test(v.m),'  box has the shape of the car');
      if(nm[0]==='p'){await p.screenshot({path:path.join(__dirname,'cam-view.png')});
        const before=v.v.w;await p.evaluate(()=>{const i=document.querySelector('#szL');i.value='120';i.oninput();const w=document.querySelector('#szW');w.value='51.8';w.oninput()});ok(await p.evaluate(b=>Math.abs(__rclt.line().view.w/b-1.176)<.02,before),'  a longer car on paper = a bigger view');
        await p.evaluate(()=>{document.querySelector('#szH').value='61';document.querySelector('#szHset').click()});ok(/Phone: 61 cm above/.test(await p.textContent('#szOut')),'  a typed height makes the height exact')}
      ok(!p.errors.length,'no page errors '+p.errors.join('; '));await p.context().close()}},
  /* only crossings along the arrow count, and coming back over the line after a wrong-way crossing is not a lap. View 63 x 36 cm */
  async direction(b,U){const run=async(det,hold,v)=>{const p=await page(b,U,{viewport:{width:900,height:700}},{mode:'free',src:'cam',intro:false,minLap:.5,det,detSet:true,cars:[{name:'Pink',color:'#ff69b4',key:null}]});
      const way=async(w,ms,v,h)=>{await p.evaluate(([w,v,h])=>{localStorage.setItem('v',v);localStorage.setItem('hold',h);localStorage.setItem('way',w);localStorage.setItem('t0',performance.now()+1500)},[w,v,h]);await p.waitForTimeout(700);const a=await laps();await p.waitForTimeout(ms);return await laps()-a};
      const nm=`${det==='classic'?'Classic':'Smart'}, ${v} cm/s, ${hold?Math.round(1000/hold):30} pictures/s`,laps=()=>p.evaluate(()=>__rclt.R?__rclt.R.cars.reduce((a,c)=>a+c.laps.length,0):0);
      await p.evaluate(()=>{localStorage.setItem('camh',360);localStorage.setItem('scene','dir');localStorage.setItem('v',150);localStorage.setItem('hold',0);localStorage.setItem('way','right');localStorage.setItem('t0',1500)});await p.reload();await p.waitForTimeout(1000);
      await p.click('#start',{force:true});for(let i=0;i<7;i++){await p.waitForTimeout(1500);await anyway(p)} // the car is learned at an easy speed first
      const P=Math.max(3,Math.ceil(52/v+.8))*1000;
      const r=await way('right',P*3.6+800,v,hold);const far=v*hold>18000; // the car moves half the view between two pictures: some passes can't be seen, but the wrong way must still give nothing
      ok(far||r>=3,`${nm}: right way, 4 passes: ${r} laps`);
      const w=await way('wrong',P*3.6+800,v,hold);ok(w===0,`${nm}: 4 passes against the arrow: ${w} laps`);
      const o=await way('turnout',Math.min(20000,8000+52/v*2000),v,hold);ok(far||o<=1,`${nm}: back and forth, turning outside the view: ${o} laps`);
      const n=await way('turnin',7000,Math.min(v,80),hold);ok(n<=1,`${nm}: back and forth, turning inside the view: ${n} laps`);
      if(process.env.SHOW)console.log(await p.evaluate(()=>JSON.stringify(__rclt.passLog.map(x=>[x.dir,x.ok?1:x.why,x.frames,+x.conf.toFixed(1)]).reverse())));
      ok(!p.errors.length,'no page errors '+p.errors.join('; '));await p.context().close()};
    const C=JSON.parse(process.env.DIR||'0')||[['v2',0,15],['v2',0,150],['v2',0,417],['v2',50,250],['v2',66,417],['classic',0,30],['classic',0,250],['classic',0,417]];for(let i=0;i<C.length;i+=4)await Promise.all(C.slice(i,i+4).map(c=>run(...c)))},
  /* testing on a strip: back and forth counts in Practice with the switch on, and never without it, in qualifying or in a race */
  async strip(b,U){const run=async(mode,strip,want)=>{const p=await page(b,U,{viewport:{width:900,height:700}},{mode,strip,src:'cam',intro:false,countdown:false,minLap:.5,laps:50,cars:[{name:'Pink',color:'#ff69b4',key:{h:333,s:.63,v:1,hex:'#ff5fa8'}}]});
      await p.evaluate(()=>{localStorage.setItem('camh',360);localStorage.setItem('scene','dir');localStorage.setItem('v',150);localStorage.setItem('hold',0);localStorage.setItem('way','turnout');localStorage.setItem('t0',3000)});await p.reload();await p.waitForTimeout(900);
      const box=await p.isVisible('#stripBox');await p.click('#start',{force:true});await p.waitForTimeout(1500);const sub=await p.textContent('#clock');let why='';for(let i=0;i<24;i++){await p.waitForTimeout(500);why+=await p.textContent('#toast')+'|'}
      const n=await p.evaluate(()=>__rclt.R.cars[0].laps.length),bad=await p.evaluate(()=>__rclt.passLog.filter(x=>!x.ok).map(x=>x.why));
      ok(want(n)&&box===(mode==='free')&&/back and forth/.test(sub)===(mode==='free'&&strip),`${mode}, switch ${strip?'on':'off'}: ${n} laps back and forth${strip&&mode==='free'?'':' ('+[...new Set(bad)].join(', ')+')'}`);
      ok(/wrong way, no lap/.test(why)&&(strip&&mode==='free'||/came back over the line, no lap/.test(why)),'the screen says why');ok(!p.errors.length,'no page errors '+p.errors.join('; '));await p.context().close()};
    await Promise.all([run('free',true,n=>n>=2),run('free',false,n=>n<=1)]);await Promise.all([run('quali',true,n=>n<=1),run('laps',true,n=>n<=1)])},
  /* with a measured view the app knows how big a car is: specks and hands in a car's colour don't count, every real pass does */
  async realsize(b,U){const COL=[['Pink','#ff5fa8'],['Yellow','#f5d000'],['Red','#cc1a1a'],['Blue','#1550d8']],hsv=h=>{const [r,g,b]=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255),M=Math.max(r,g,b),d=M-Math.min(r,g,b);let H=d?(M===r?((g-b)/d+6)%6:M===g?(b-r)/d+2:(r-g)/d+4)*60:0;return {h:H,s:M?d/M:0,v:M,hex:h}};
    const run=async(nm,n,objs,want,o={})=>{const p=await page(b,U,{viewport:{width:900,height:700}},{mode:'free',src:'cam',intro:false,minLap:.5,det:o.det||'v2',detSet:true,autoFind:!!o.find,cars:COL.slice(0,n).map(([name,color],i)=>({name,color,key:o.find&&i===n-1?null:hsv(color),specs:{size:'120 × 50'}}))});
      await p.evaluate(([objs,view,hold])=>{localStorage.setItem('hold',hold);localStorage.setItem('camh',360);localStorage.setItem('scene','sized');localStorage.setItem('objs',JSON.stringify(objs));const T=JSON.parse(localStorage.getItem('rclt_tracks')||'{}');
        const c=JSON.parse(localStorage.getItem('rclt_cfg')),key=c.track||'My track';for(const k of [key,key+' (landscape)'])T[k]={ax:.02,ay:.5,bx:.98,by:.5,dir:1,zone:.6,z2:1,set:true,...(view?{view:{w:63,h:35.4,z:1}}:{})};localStorage.setItem('rclt_tracks',JSON.stringify(T))},[objs,o.view!==false,+process.env.HOLD||0]);
      await p.reload();await p.waitForTimeout(700);await p.click('#start',{force:true});for(let i=0;i<9;i++){await p.waitForTimeout(1500);await anyway(p)}
      const g=await p.evaluate(()=>({n:__rclt.R.cars.map(c=>[c.name,__rclt.emitLog.filter(e=>e[0]===c.i).length]),dup:__rclt.R.cars.map(c=>{const T=__rclt.emitLog.filter(e=>e[0]===c.i).map(e=>e[1]).sort((a,b)=>a-b);return T.filter((x,i)=>i&&x-T[i-1]<900).length}),why:__rclt.passLog.filter(x=>!x.ok).map(x=>x.why+' '+x.frames)}));
      const got=g.n.map(x=>x[1]);ok(want(got,g),`${nm}: crossings ${g.n.map(x=>x.join(' ')).join(', ')}${g.dup.some(x=>x)?' | seen twice: '+g.dup.join(','):''}${g.why.length?' | not counted: '+g.why.join('; '):''}`);if(process.env.SHOW)console.log(JSON.stringify(g));ok(!p.errors.length,'no page errors '+p.errors.join('; '));await p.context().close()};
    const gr=(i,n,l)=>({k:'grain',c:COL[i][1],n,l});const car=(i,x,v,p,o,e={})=>({x,c:COL[i][1],v,p,o,...e}),sp=(i,x,l,e={})=>({k:'speck',x,c:COL[i][1],l,v:60,p:2,o:.5,...e}),all=(n,lo)=>g=>g.every((v,i)=>i>=n||v>=lo),lanes=(v,p,e)=>[0,1,2,3].map(i=>car(i,9+i*15,v,p,i*p/4,e));
    const L=[
      ['1.5 cm and 2.5 cm specks in the car\'s colour',1,[sp(0,20,1.5),sp(0,42,2.5,{o:1.2})],g=>g[0]===0],
      ['the same without a measured view (as before)',1,[sp(0,20,1.5),sp(0,42,2.5,{o:1.2})],()=>true,{view:false}],
      ['a sleeve in the car\'s colour',1,[{k:'hand',x:30,c:COL[0][1],v:60,p:3,o:.5}],g=>g[0]===0],
      ['flickering yellow specks all over the floor, no car',2,[gr(1,40,1)],g=>g[1]===0],
      ['the yellow car among 25 yellow specks a picture, 150 cm/s',2,[gr(1,25,1),car(1,30,150,2,0)],g=>g[1]>=5&&g[1]<=7],
      ['the pink car among 40 yellow specks a picture, 150 cm/s',2,[gr(1,40,1),car(0,30,150,2,0)],g=>g[0]>=5&&g[0]<=7&&g[1]===0],
      ['the yellow car among 60 yellow specks a picture, 15 km/h',2,[gr(1,60,1),car(1,30,417,2,0)],g=>g[1]>=5&&g[1]<=7],
      ['1 car, crawling',1,[car(0,30,20,4,0)],all(1,2)],
      ['1 car, 15 km/h',1,[car(0,30,417,2,0)],all(1,5)],
      ['1 car, 15 km/h, smeared 3.5 cm, 40 degrees turned, specks around',1,[car(0,30,417,2,0,{smear:3.5,a:40}),sp(0,8,1.5),sp(0,56,2)],g=>g[0]>=5&&g[0]<=7],
      ['1 car split in two by a stripe in the floor\'s colour',1,[car(0,30,150,2,0,{split:1})],g=>g[0]>=5&&g[0]<=7],
      ['1 car half outside the line\'s end of the picture',1,[car(0,1.5,150,2,0)],all(1,4)],
      ['4 cars, crawling',4,lanes(20,4),all(4,2)],
      ['4 cars, 150 cm/s',4,lanes(150,3),all(4,3)],
      ['4 cars, 15 km/h',4,lanes(417,3),all(4,3)],
      ['2 cars touching side by side',2,[car(0,28,200,2,0),car(1,33,200,2,0)],all(2,5)],
      ['2 cars nose to tail',2,[car(0,30,200,2,0),car(1,30,200,2,.062)],all(2,5)],
      ['finding: a speck in a new colour is not a car',2,[car(0,20,150,2,0),sp(1,45,2.5)],(g,x)=>g[1]===0,{find:1}],
      ['finding: a new car is found',2,[car(0,20,150,2,0),car(1,45,150,2,1)],(g)=>g[1]>=3,{find:1}],
      ['Classic, 4 cars, 150 cm/s',4,lanes(150,3),all(4,3),{det:'classic'}],
      ['Classic, specks',1,[sp(0,20,1.5),sp(0,42,2.5,{o:1.2})],g=>g[0]===0,{det:'classic'}]];
    const K=process.env.ONLY?L.filter(x=>x[0].includes(process.env.ONLY)):L;for(let i=0;i<K.length;i+=3)await Promise.all(K.slice(i,i+3).map(x=>run(...x)))},
  /* a car's name and colour are the driver's: whatever the camera sees, they never change, and no second car appears */
  async looks(b,U){const hsv=h=>{const [r,g,b]=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255),M=Math.max(r,g,b),d=M-Math.min(r,g,b);let H=d?(M===r?((g-b)/d+6)%6:M===g?(b-r)/d+2:(r-g)/d+4)*60:0;return {h:H,s:M?d/M:0,v:M,hex:h}};
    const run=async(nm,cars,objs,click,want)=>{const p=await page(b,U,{viewport:{width:900,height:700}},{mode:'free',src:'cam',intro:false,minLap:.5,autoFind:true,...(cars?{cars:cars.map(([name,color,look])=>({name,color,key:look?hsv(look):null,specs:{size:'120 × 50'}}))}:{})});
      await p.evaluate(o=>{localStorage.setItem('camh',360);localStorage.setItem('scene','sized');localStorage.setItem('floor','#b4b4b4');localStorage.setItem('objs',JSON.stringify(o));
        const c=JSON.parse(localStorage.getItem('rclt_cfg')),key=c.track||'My track',T={};for(const k of [key,key+' (landscape)'])T[k]={ax:.02,ay:.5,bx:.98,by:.5,dir:1,zone:.6,z2:1,set:true,view:{w:63,h:35.4,z:1}};localStorage.setItem('rclt_tracks',JSON.stringify(T))},objs);
      await p.reload();await p.waitForTimeout(700);await p.click('#start',{force:true});let asked=0;for(let i=0;i<14;i++){await p.waitForTimeout(1000);await anyway(p);if(await p.isVisible('#whoDlg')){asked++;if(click)await p.click(`#whoBtns button:has-text("${click}")`)}}
      const g=await p.evaluate(()=>({c:__rclt.cfg().cars.map(c=>[c.name,c.color,!!c.key,(c.key?.alt||[]).length]),l:Object.fromEntries(__rclt.R.cars.map(c=>[c.name,c.laps.length]))}));
      ok(want(g,asked)&&(!cars||cars.every(([n,c],i)=>g.c[i][0]===n&&g.c[i][1]===c)),`${nm}: laps ${JSON.stringify(g.l)}, asked ${asked}, cars ${g.c.map(x=>x[0]+(x[2]?'':' (no look)')+(x[3]?' +'+x[3]:'')).join(', ')}`);ok(!p.errors.length,'no page errors '+p.errors.join('; '));await p.context().close()};
    const Y=['Yellow Supra','#f5b800'],P=['Pink Supra','#ff4fa3'],W=['Tom','#1e6bff'],ob=(c,x=30,o=0)=>({x,c,v:200,p:2,o});
    const K=[['one car without a look, seen as orange',[Y],[ob('#e07818')],0,(g,a)=>g.l['Yellow Supra']>=3&&!a&&g.c.length===1],
      ['one car learned yellow, today seen as orange-red',[[...Y,'#f5d000']],[ob('#e0501c')],0,(g,a)=>g.l['Yellow Supra']>=2&&!a&&g.c.length===1],
      ['yellow and pink without a look, yellow seen as orange',[Y,P],[ob('#e07818',20),ob('#ff5fa8',45,1)],0,(g,a)=>g.l['Yellow Supra']>=3&&g.l['Pink Supra']>=3&&!a&&g.c.length===2],
      ['a green car, could be either: asks once',[Y,P],[ob('#14a44d')],'Pink Supra',(g,a)=>g.l['Pink Supra']>=2&&a===1&&g.c.length===2],
      ['not a car: never asks again',[[...Y,'#f5d000'],[...P,'#ff5fa8']],[ob('#14a44d')],'Not a car',(g,a)=>a===1&&g.c.length===2&&g.l['Pink Supra']===0],
      ['a blue card for a car that looks yellow',[W],[ob('#f5d000')],0,(g,a)=>g.l.Tom>=3&&!a],
      ['first use, untouched cards',null,[ob('#ff5fa8')],0,(g,a)=>!a&&g.c.length===4&&Object.values(g.l).some(x=>x>=3)]];
    for(let i=0;i<K.length;i+=3)await Promise.all(K.slice(i,i+3).map(x=>run(...x)))},
  /* the Test step and a real session must see the same: same car, same passes */
  async testrace(b,U){const hsv=h=>{const [r,g,b]=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255),M=Math.max(r,g,b),d=M-Math.min(r,g,b);let H=d?(M===r?((g-b)/d+6)%6:M===g?(b-r)/d+2:(r-g)/d+4)*60:0;return {h:H,s:M?d/M:0,v:M,hex:h}};
    const Y='#e8c020',P='#ff5fa8',run=async(nm,o)=>{const cars=[['Yellow',Y],['Pink',P]].map(([name,color])=>({name,color,key:hsv(color),specs:{size:'120 × 50'}})).slice(0,o.one?1:2);if(o.nokey)cars[1].key=null;
      const p=await page(b,U,{viewport:o.vp||{width:1366,height:700}},{mode:'free',src:'cam',intro:!!o.intro,minLap:.5,autoFind:true,cars,...(o.cfg||{})});
      await p.evaluate(([objs,view,floor])=>{localStorage.setItem('camh',360);localStorage.setItem('scene','sized');localStorage.setItem('floor',floor);localStorage.setItem('objs',JSON.stringify(objs));
        const c=JSON.parse(localStorage.getItem('rclt_cfg')),key=c.track||'My track',T={};for(const k of [key,key+' (landscape)'])T[k]={ax:.02,ay:.5,bx:.98,by:.5,dir:1,zone:.6,z2:1,set:true,...(view?{view:{w:63,h:35.4,z:1}}:{})};localStorage.setItem('rclt_tracks',JSON.stringify(T))},[[...(o.specks||[]),{x:30,c:o.look||Y,v:o.v||200,p:2,o:0}],!!o.view,o.floor||'#b98d62']);
      await p.reload();await p.waitForTimeout(700);
      await p.evaluate(()=>document.querySelector('#openCam').click());await p.waitForTimeout(800);await p.evaluate(()=>document.querySelector('[data-redo="3"]').click());await p.waitForTimeout(9000);
      const get=()=>p.evaluate(()=>({n:__rclt.emitLog.filter(e=>e[0]===0).length,cars:__rclt.cfg().cars.map(c=>c.name),bad:__rclt.passLog.filter(x=>!x.ok).map(x=>x.name+' '+x.why+' '+x.frames)}));
      const a=await get();if(o.mid)await p.evaluate(o.mid);await p.evaluate(()=>{document.querySelector('#camBack').click();__rclt.emitLog.length=0;__rclt.passLog.length=0});await p.waitForTimeout(500);await p.click('#start',{force:true});await p.waitForTimeout(1200);await anyway(p);
      if(o.intro)await p.waitForTimeout(9000);await p.waitForTimeout(9500);const s=await get(),L=await p.evaluate(()=>__rclt.R?.cars.map(c=>c.name+' '+c.laps.length));if(process.env.PIC)await p.screenshot({path:'/tmp/tr-'+nm.replace(/\W+/g,'-')+'.png'});
      ok(a.n>=3&&s.n>=3&&s.cars.length===cars.length,`${nm}: Test ${a.n} passes, session ${s.n} passes, laps ${L} (cars: ${s.cars})${s.bad.length?' | '+s.bad.slice(0,8).join('; '):''}`);ok(!p.errors.length,'no page errors '+p.errors.join('; '));await p.context().close()};
    const g=(n,l,c)=>({k:'grain',c:c||'#d0a050',n,l});
    const A=[['clean wooden floor',{}],['a few specks',{specks:[g(6,.5)]}],['more specks',{specks:[g(15,.8)]}],['orange specks',{specks:[g(10,.8,'#e08a30')]}],['orange specks, measured view',{view:1,specks:[g(10,.8,'#e08a30')]}],['camera panel off',{cfg:{camView:false}}],['TV screen',{cfg:{tv:true}}],['with intro',{intro:1}],['a hand moves by',{specks:[{k:'hand',x:50,c:'#d9a07c',v:60,p:4,o:1}]}],['the yellow car looks orange today',{look:'#e59a28'}],['the yellow car looks orange today, pink has no look yet',{look:'#e59a28',nokey:1}],['orange today, one car',{look:'#e59a28',one:1}],['deep orange today, one car',{look:'#e07818',one:1}],['deep orange today',{look:'#e07818'}],['phone screen',{vp:{width:412,height:800}}]];
    const K=process.env.ONLY?A.filter(x=>x[0].includes(process.env.ONLY)):A;for(let i=0;i<K.length;i+=3)await Promise.all(K.slice(i,i+3).map(x=>run(...x)))},
  /* the typed height is kept per phone, lens and resolution, follows the zoom and is never exported */
  async lens(b,U){const p=await page(b,U,{viewport:{width:1280,height:800}},{src:'cam',cars:[{name:'Pink',color:'#ff5fa8',key:null,specs:{size:'102 × 44'}}]});
    await p.evaluate(()=>{localStorage.setItem('scene','size');localStorage.setItem('colA','#ff5fa8');localStorage.setItem('sizecar','[320,240,0,1.1]')});
    const go=async(o,measure=true)=>{await p.evaluate(o=>{for(const k in o)localStorage.setItem(k,o[k])},o);await p.reload();await p.waitForTimeout(900);await p.evaluate(()=>document.querySelector('#openCam').onclick());await p.waitForTimeout(1800);await p.click('#wzMore');await p.click('[data-more=size]');
      if(measure){const v=await p.locator('#ov').boundingBox();await p.mouse.click(v.x+v.width/2,v.y+v.height/2);await p.waitForTimeout(1300)}return p.textContent('#szOut')},type=h=>p.evaluate(h=>{document.querySelector('#szH').value=h;document.querySelector('#szHset').click();return document.querySelector('#szOut').textContent},h);
    ok(/estimate/.test(await go({camdev:'camA'})),'new camera: estimate');ok(/Phone: 50 cm/.test(await type(50)),'camera A: 50 cm typed');
    ok(await go({camdev:'camB'},false)===''||await p.evaluate(()=>document.querySelector('#szOut').hidden),'another camera: the old measurement is not shown');
    ok(/estimate/.test(await go({camdev:'camB'})),'camera B: estimate again');ok(/Phone: 30 cm/.test(await type(30)),'camera B: 30 cm typed');
    let s=await go({camdev:'camA'});ok(/Phone: (49|50|51) cm/.test(s),'back to camera A: its own height · '+s);
    s=await go({camdev:'camA',camzoom:2});ok(/Phone: (99|100|101) cm/.test(s),'2x zoom, same size in the picture: twice as high · '+s);
    s=await go({camzoom:1,camw:853});ok(/about (49|50|51) cm/.test(s),'other resolution of camera A: its own value, but "about" · '+s);
    ok(!/camA|lens/i.test(await p.evaluate(()=>localStorage.getItem('rclt_cfg')+localStorage.getItem('rclt_tracks'))),'no camera id in the settings and tracks that Export saves');
    ok(!p.errors.length,'no page errors '+p.errors.join('; '));await p.context().close()},
  /* measuring the camera view is done from the laptop, the phone is fixed on its mount: phone = main (mirrored setup), and phone = camera only */
  async viewlaptop(b,U){let ps=null;try{const express=require('express'),{ExpressPeerServer}=require('peer'),app=express();ps=app.listen(9000,'127.0.0.1');app.use('/',ExpressPeerServer(ps,{path:'/'}))}catch(e){console.log('  - skipped: npm install in tests/ first');return}
    const want=640/1.1/10,scene=p=>p.evaluate(()=>{localStorage.setItem('scene','size');localStorage.setItem('colA','#ff5fa8');localStorage.setItem('sizecar','[300,250,0.52,1.1]')}),view=p=>p.evaluate(()=>__rclt.line().view),PH={viewport:{width:412,height:915},isMobile:true,hasTouch:true},LP={viewport:{width:1280,height:800}},car=[{name:'Pink',color:'#ff5fa8',key:null}];
    { const ph=await page(b,U,PH,{src:'cam',cars:car}),lp=await page(b,U,LP,{});await scene(ph);
      await ph.evaluate(()=>document.querySelector('#lkHost').onclick());await ph.waitForTimeout(2500);const code=await ph.evaluate(()=>JSON.parse(localStorage.getItem('rclt_cfg')).lkCode);
      await lp.evaluate(c=>{document.querySelector('#scrIn').value=c;document.querySelector('#scrJoin').click()},code);await lp.waitForTimeout(4000);await lp.click('#rmCamSet');await lp.waitForTimeout(5000);
      const fr=lp.frameLocator('#rsFrame');await fr.locator('#wzMore').click();await lp.waitForTimeout(1500);await fr.locator('[data-more=size]').click();await lp.waitForTimeout(1500);
      for(const [id,v] of [['#szL','102'],['#szW','44']]){await fr.locator(id).click();await lp.keyboard.type(v,{delay:120});await lp.waitForTimeout(900)}
      ok(await ph.evaluate(()=>document.querySelector('#szL').value+'x'+document.querySelector('#szW').value)==='102x44','phone = main: size typed on the laptop reaches the phone');
      const i=await fr.locator('#rsImg').boundingBox();await lp.mouse.click(i.x+i.width*300/640,i.y+i.height*250/480);await lp.waitForTimeout(3000);
      const v=await view(ph);ok(v&&Math.abs(v.w/want-1)<.045,`phone = main: clicking the car on the laptop measures ${v&&v.w} cm, real ${want.toFixed(1)}`);
      ok(/Floor in the picture/.test(await fr.locator('#szOut').textContent()),'phone = main: the result shows on the laptop');await lp.screenshot({path:path.join(__dirname,'view-main.png')});
      ok(!ph.errors.length&&!lp.errors.length,'no page errors '+[...ph.errors,...lp.errors].join('; '));await ph.context().close();await lp.context().close()}
    { const lp=await page(b,U,LP,{src:'cam',cars:[{...car[0],specs:{size:'102 × 44'}}]}),ph=await page(b,U,PH,{});await scene(ph);
      await lp.evaluate(()=>document.querySelector('#lkCamHost').onclick());await lp.waitForTimeout(2500);const code=await lp.evaluate(()=>JSON.parse(localStorage.getItem('rclt_cfg')).lkCam);
      await ph.evaluate(c=>{document.querySelector('#cam1In').value=c;document.querySelector('#cam1Join').onclick()},code);await ph.waitForTimeout(8000);
      await lp.evaluate(()=>document.querySelector('#openCam').onclick());await lp.waitForTimeout(3000);await lp.click('#wzMore');await lp.click('[data-more=size]');
      const o=await lp.locator('#ov').boundingBox();await lp.mouse.click(o.x+o.width*300/640,o.y+o.height*250/480);await lp.waitForTimeout(2500);
      const v=await view(lp);ok(v&&Math.abs(v.w/want-1)<.045,`phone = camera only: clicking the car on the laptop measures ${v&&v.w} cm, real ${want.toFixed(1)}`);await lp.screenshot({path:path.join(__dirname,'view-stream.png')});
      ok(!ph.errors.length&&!lp.errors.length,'no page errors '+[...ph.errors,...lp.errors].join('; '));await ph.context().close();await lp.context().close()}
    ps.close()},
  /* car card: picking a model fills in its details and shows the data sheet; everything stays editable */
  async model(b,U){const p=await page(b,U,{viewport:{width:412,height:915},isMobile:true,hasTouch:true},{src:'cam',cars:[{name:'Test',color:'#f5d000',key:null}]});
    await p.evaluate(()=>document.querySelector('[data-spec-i="0"]').click());await p.waitForTimeout(300);await p.click('#cdName1>summary');await p.selectOption('#cdModel','absima-supra-43');
    ok(await p.inputValue('#cdLen')==='120'&&await p.inputValue('#cdWid')==='50','length and width filled in');ok(/75 g[\s\S]*33 mm[\s\S]*USB-C/.test(await p.innerText('#cdSheetL')),'data sheet shown');
    await p.click('[data-mcol="3"]');ok(await p.inputValue('#cdColor')==='#e53935'&&/Red/.test(await p.innerText('#cdSheetL')),'colour picked from the model\'s four');
    await p.locator('#carDlg').screenshot({path:path.join(__dirname,'car-model.png')});
    await p.fill('#cdLen','118.5');ok(/118.5 × 50 mm/.test(await p.innerText('#cdSheetL')),'own measurement goes into the data sheet');
    await p.selectOption('#cdModel','other');ok(await p.isVisible('#cdModelBox')&&!await p.isVisible('#cdSheet')&&await p.inputValue('#cdLen')==='118.5','Other: type your own name, sizes stay');
    ok(!p.errors.length,'no page errors '+p.errors.join('; '));await p.context().close()},
  /* camera phone battery: shown on the main device, warned about once when low */
  async battery(b,U){let ps=null;try{const express=require('express'),{ExpressPeerServer}=require('peer'),app=express();ps=app.listen(9000,'127.0.0.1');app.use('/',ExpressPeerServer(ps,{path:'/'}))}catch(e){console.log('  - skipped: npm install in tests/ first');return}
    const lp=await page(b,U,{viewport:{width:1280,height:800}},{}),ph=await page(b,U,{viewport:{width:412,height:915},isMobile:true,hasTouch:true},{});
    await ph.addInitScript(()=>{const B={level:.64,charging:false};window.__bat=B;navigator.getBattery=async()=>B;window.__pcs=[];const P=window.RTCPeerConnection;window.RTCPeerConnection=class extends P{constructor(...a){super(...a);window.__pcs.push(this)}}});await ph.reload();await ph.waitForTimeout(1000);
    await lp.evaluate(()=>document.querySelector('#lkCamHost').onclick());await lp.waitForTimeout(2500);const code=await lp.evaluate(()=>JSON.parse(localStorage.getItem('rclt_cfg')).lkCam);
    await ph.evaluate(c=>{document.querySelector('#cam1In').value=c;document.querySelector('#cam1Join').onclick()},code);await ph.waitForTimeout(9000);
    const txt=()=>lp.evaluate(()=>document.querySelector('.bats').textContent);ok(/1 🔋64%/.test(await txt()),'main device shows camera 1: '+await txt());
    /* the phone's screen goes black and keeps sending just as many pictures; a tap or the laptop shows the picture again */
    const dark=()=>ph.evaluate(()=>document.querySelector('#camsend').classList.contains('dark'));
    const rate=()=>ph.evaluate(async()=>{const q=async()=>{let n=0;for(const p of __pcs)if(p.connectionState==='connected')(await p.getStats()).forEach(r=>{if(r.type==='outbound-rtp'&&r.kind==='video')n+=r.framesSent||0});return n},a=await q();await new Promise(r=>setTimeout(r,4000));return (await q()-a)/4});
    const own=()=>ph.evaluate(async()=>{const v=document.querySelector('#video');let n=0,go=true;const f=()=>{n++;if(go)v.requestVideoFrameCallback(f)};v.requestVideoFrameCallback(f);await new Promise(r=>setTimeout(r,4000));go=false;return n/4});
    const l1=await rate(),o1=await own();for(let i=0;i<25&&!await dark();i++)await ph.waitForTimeout(1000);ok(await dark(),'phone screen went black by itself');await ph.waitForTimeout(6000);
    const l2=await rate(),o2=await own();ok(await dark()&&l1>5&&l2>l1*.8&&o2>o1*.8,`black screen films on: sent ${l1} then ${l2} a second, looked at ${o1} then ${o2}`);
    const mx=await lp.evaluate(async b=>{const i=new Image();i.src='data:image/png;base64,'+b;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);const d=x.getImageData(0,0,c.width,c.height).data;let m=0;for(let k=0;k<d.length;k++)if(k%4<3&&d[k]>m)m=d[k];return m},(await ph.screenshot()).toString('base64'));ok(mx<=8,'brightest dot '+mx+' of 255');
    await ph.tap('#csDark');await ph.waitForTimeout(300);ok(!await dark(),'a tap shows the picture');
    const flip=()=>lp.evaluate(()=>document.querySelector('#phDark').onclick());
    await flip();await ph.waitForTimeout(600);await flip();await ph.waitForTimeout(2600);ok(await dark(),'black again from the laptop');await flip();await ph.waitForTimeout(600);ok(!await dark(),'picture again from the laptop');
    await lp.evaluate(()=>{window.__t=[];const t=document.querySelector('#toast');new MutationObserver(()=>__t.push(t.textContent)).observe(t,{childList:true})});
    await ph.evaluate(()=>{__bat.level=.18;__bat.onlevelchange()});await lp.waitForTimeout(8000);
    ok(await lp.evaluate(()=>!!document.querySelector('.bat.low')),'red at 18%');const n=await lp.evaluate(()=>__t.filter(x=>/battery 18%/.test(x)).length);ok(n===1,`warned once (${n})`);
    await ph.evaluate(()=>{__bat.charging=true;__bat.onchargingchange()});await lp.waitForTimeout(6000);ok(/⚡18%/.test(await txt())&&await lp.evaluate(()=>!document.querySelector('.bat.low')),'charging: no warning colour');
    ok(!ph.errors.length&&!lp.errors.length,'no page errors '+[...ph.errors,...lp.errors].join('; '));await ph.context().close();await lp.context().close();ps.close()},
  /* the Connect button at the top: each setup shows the right choice and the right connect box */
  /* the page must start with whatever this device saved before: every kind of setup and role, with a whole track and saved set-ups */
  async restart(b,U){const D={w:770,h:340,width:60,closed:true,dir:1,sf:.1,sec:.4,sec2:.7,pts:[[60,60,0,90],[600,60],[700,170],[600,280],[60,280]],bars:[{x:100,y:100,l:60,a:20}],items:[],mt:{e:[0,1].map(()=>Array.from({length:30},(_,i)=>[(i%6)/6+.05,(i/6|0)/5+.05,(i%6)*120,(i/6|0)*60])),a:[.5625,.5625]}},S=[{t:1,auto:false,n:'Real track',e:D.mt.e,l:[.1,.4,.7,1],g:'',d:{pts:D.pts,bars:D.bars,items:[],w:770,h:340}}];
    const L=[['laptop, two phones',{setup:'lapcam',devRole:'main',camHostOn:true,secHostOn:true,camCode:'ABCD',secCode:'EFGH'}],['laptop, three phones',{setup:'lapcam',devRole:'main',camHostOn:true,secHostOn:true,sec3HostOn:true,secEver:true,sec3Ever:true}],['laptop, no role saved',{camHostOn:true,secHostOn:true}],['phone 1',{setup:'lapcam',devRole:'cam1',camLast:'ABCD',camAt:Date.now()}],['phone 2',{setup:'lapcam',devRole:'cam2',secLast:'EFGH'}],['screen',{setup:'pair',devRole:'screen',scrOn:true}],['one phone with a laptop screen',{setup:'pair',devRole:'main',hostOn:true}],['one phone',{setup:'solo'}]];
    for(const [nm,o] of L){const x=await b.newContext({viewport:{width:1280,height:800}}),p=await x.newPage(),E=[];p.on('pageerror',e=>E.push(e.message));await p.addInitScript(([o,D,S])=>{if(localStorage.getItem('rclt_cfg'))return;localStorage.setItem('rclt_designs',JSON.stringify({Real:D}));localStorage.setItem('rclt_mapsaves',JSON.stringify({Real:S}));localStorage.setItem('rclt_cfg',JSON.stringify({mode:'free',src:'cam',track:'Real',vOn:false,cars:[['Yellow','#f5d000'],['Pink','#ff5fa8']].map(([name,color],i)=>({name,color,key:null,mk:[.2,i*.3,.1]})),...o}))},[o,D,S]);
      await p.goto(U);await p.waitForTimeout(2500);await p.reload();await p.waitForTimeout(1500);const r=await p.evaluate(()=>({all:!!(window.__rclt&&__rclt.map),conn:typeof document.querySelector('#connBtn').onclick}));let open=true;if(!/^phone|^screen/.test(nm)){await p.click('#connBtn',{timeout:3000}).catch(()=>{});open=await p.evaluate(()=>!document.querySelector('#conn').hidden)}ok(!E.length&&r.all&&r.conn==='function'&&open,`${nm}: the page starts and Connect opens ${E.join('; ')}`);await x.close()}},
  async setup(b,U){const p=await page(b,U,{viewport:{width:412,height:915},isMobile:true,hasTouch:true},{});
    await p.evaluate(()=>{document.querySelector('#connBtn').click();document.querySelector('#linkCard').open=true});
    const st=()=>p.evaluate(()=>{const c=JSON.parse(localStorage.getItem('rclt_cfg'));const vis=s=>{const e=document.querySelector(s);return !!(e&&e.offsetParent)};return {setup:c.setup,role:c.devRole,screenBox:vis('#lkIn'),cam1Code:vis('#lkCamHost'),cam1Join:vis('#cam1Join'),scrCode:vis('#lkScreen'),pick:vis('#devPick')}});
    await p.click('[data-recipe=solo]');let s=await st();ok(s.setup==='solo'&&s.role==='main'&&!s.screenBox&&!s.cam1Code&&!s.pick,'phone only: nothing to connect');
    await p.click('[data-recipe=pair]');s=await st();ok(s.role==='main'&&s.screenBox&&!s.cam1Code,'phone + screen, phone: types the screen code');
    await p.click('[data-pick="1"]');s=await st();ok(s.role==='screen'&&s.scrCode,'phone + screen, TV: shows a code');
    await p.click('[data-recipe=lapcam]');s=await st();ok(s.role==='main'&&s.cam1Code&&!s.screenBox,'laptop + phone camera, laptop: shows the camera code');
    await p.click('[data-pick="1"]');s=await st();ok(s.role==='cam1'&&s.cam1Join,'laptop + phone camera, phone: connects as camera 1');
    await p.click('#xRoles summary');await p.click('[data-role=cam2]');s=await st();ok(s.role==='cam2'&&!s.pick,'extra role camera 2 reachable');
    ok(!p.errors.length,'no page errors '+p.errors.join('; '));await p.context().close()},
  /* the five pages: nothing sticks out, what is missing before a start is said with a button that fixes it, and the Connect button works on every page */
  async layout(b,U){for(const [w,h] of [[1366,768],[390,844],[360,740],[820,1180]]){const p=await page(b,U,{viewport:{width:w,height:h}},{src:'cam',track:'Attic',cars:[{name:'Pink Supra',color:'#ec407a',key:null,driver:'Guest'},{name:'Yellow Supra',color:'#fdd835',key:null}],drivers:['Guest']}),bad=[];
      for(const t of ['race','cars','tracks','results','more']){await p.click(`[data-go=${t}]`);await p.waitForTimeout(500);await p.evaluate(t=>document.querySelectorAll(`[data-tab=${t}] details`).forEach(d=>d.open=true),t);await p.waitForTimeout(100);
        const o=await p.evaluate(t=>{const e=document.querySelector(`#tabs [data-tab=${t}]`),r=e.getBoundingClientRect();return [Math.round(r.left),e.scrollWidth-e.clientWidth,...[...e.querySelectorAll('button,input,select,p,b')].filter(x=>x.offsetParent&&!x.closest('.scroll,.vsay')&&x.getBoundingClientRect().right>r.right+1).map(x=>x.id||x.textContent.slice(0,20))]},t);if(Math.abs(o[0])>1||o[1]||o.length>2)bad.push(t+' '+o.join())}
      ok(!bad.length,`${w} x ${h}: all five pages fit ${bad.join(' | ')}`);
      await p.click('[data-go=race]');await p.waitForTimeout(500);ok(/finish line is not set/i.test(await p.textContent('#readyList')),'the start says that the finish line is missing');
      await p.click('#connBtn');ok(await p.isVisible('#linkCard')&&await p.isVisible('#start'),'Connect opens in place, Start stays in sight');await p.click('#connBtn');ok(!await p.isVisible('#conn'),'and closes again');
      await p.click('#readyList [data-need]');await p.waitForTimeout(1500);ok(await p.isVisible('#cam'),'its button opens the finish line');await p.click('#camBack');await p.waitForTimeout(600);ok(/ready/.test(await p.textContent('#readyList')),'after that everything is ready');
      await p.click('[data-go=cars]');await p.waitForTimeout(500);await p.click('[data-spec-i="1"]');ok(await p.textContent('#cdTitle')==='Yellow Supra','a tap shows the page of that car');await p.click('[data-cdtyre="Drift"]');ok(await p.evaluate(()=>/Drift/.test(document.querySelector('[data-lutyre="1"]').textContent)),'its tyres are the same on the Drive page');
      await p.click('[data-go=tracks]');await p.waitForTimeout(500);await p.click('#tkSec>button');ok(await p.isVisible('#tkGrid')&&!await p.isVisible('#openCam'),'one step open at a time');
      ok(!p.errors.length,'no page errors '+p.errors.join('; '));await p.context().close()}},
  /* no control lost: every element id the app had stays (ids.json, taken before the 3.40 clean-up; 3.72 merged 3 of them into others) */
  async features(b,U){const html=fs.readFileSync(path.join(ROOT,'index.html'),'utf8'),ids=JSON.parse(fs.readFileSync(path.join(__dirname,'ids.json'),'utf8'));
    const gone=ids.filter(i=>!html.includes(` id="${i}"`));ok(!gone.length,`all ${ids.length} controls still there${gone.length?': missing '+gone.join(', '):''}`)},
  /* the demos run every feature with simulated cars: race with events, pit lane and sectors, then a full weekend */
  async demo(b,U){const p=await page(b,U,{viewport:{width:1280,height:800}},{});
    for(const [k,extra] of [['laps',['#demoSec','#demoPit']],['free',[]],['party',[]]]){await p.goto(U);await p.waitForTimeout(1200);
      await p.evaluate(([k,extra])=>{document.querySelectorAll('details').forEach(d=>d.open=true);for(const e of extra){const c=document.querySelector(e);if(c&&!c.checked)c.click()}document.querySelector(`[data-demo="${k}"]`).click()},[k,extra]);
      await p.waitForTimeout(k==='free'?15000:35000);const s=await S(p);ok(s&&s.cars.some(c=>c.laps.length>=1),`demo ${k}: laps are timed (${s?s.cars.map(c=>c.laps.length).join('/'):'no session'})`)}
    ok(!p.errors.length,'no page errors '+p.errors.join('; '));await p.context().close()},
  /* Cars tab: learn a car with the camera from its card, test runs, then the card shows what the camera remembers */
  async carmemory(b,U){const p=await page(b,U,{viewport:{width:412,height:915},isMobile:true,hasTouch:true},{src:'cam',cars:[{name:'Red',color:'#e53935',key:null}]});
    await p.evaluate(()=>{localStorage.setItem('scene','one')});await p.reload();await p.waitForTimeout(1200);
    await p.evaluate(()=>document.querySelector('[data-spec-i="0"]').click());await p.waitForTimeout(500);
    ok(await p.evaluate(()=>/Nothing yet/.test(document.querySelector('#cdMem').innerText)),'new car: card says nothing learned yet');
    await p.click('#cdLearn');await p.waitForTimeout(14000);
    const k=await p.evaluate(()=>{const c=JSON.parse(localStorage.getItem('rclt_cfg')).cars[0];return c.key?{snap:!!c.key.snap,fp:!!c.key.fp,sz:!!c.key.sz}:null});
    ok(k&&k.fp&&k.sz,'3 passes taught the colour mix and size');ok(k&&k.snap,'a picture of the car was kept');
    ok(await p.evaluate(()=>document.querySelector('[data-pane="test"]')&&!document.querySelector('[data-pane="test"]').hidden),'after teaching it goes to the test step');
    await p.waitForTimeout(7000);const passes=await p.evaluate(()=>__rclt.passLog.filter(x=>x.ok&&x.name==='Red').length);console.log('   passlog',await p.evaluate(()=>JSON.stringify(__rclt.passLog.slice(0,5).map(x=>[x.name,x.ok,x.why,+x.conf.toFixed(2)]))),await p.evaluate(()=>JSON.stringify(__rclt.blobs)));ok(passes>=1,`test runs counted (${passes})`);
    await p.click('#camBack');await p.waitForTimeout(1200);
    ok(await p.evaluate(()=>!document.querySelector('#carDlg').hidden&&!!document.querySelector('#cdMem img')),'Done goes back to the card, which shows the picture');
    await p.locator('#carDlg').screenshot({path:path.join(__dirname,'car-memory.png')}).catch(()=>{});
    ok(!p.errors.length,'no page errors '+p.errors.join('; '));await p.context().close()},
  /* teaching is only sure when 3 passes in a row look the same: an odd first pass (a car twice as long) makes it ask for one more */
  async teachsure(b,U){const p=await page(b,U,{viewport:{width:412,height:915},isMobile:true,hasTouch:true},{src:'cam',cars:[{name:'Red',color:'#e53935',key:null}]});
    await p.evaluate(()=>{localStorage.setItem('scene','one');localStorage.setItem('odd1','1')});await p.reload();await p.waitForTimeout(1200);
    await p.evaluate(()=>{window.__msgs=[];new MutationObserver(()=>__msgs.push(document.querySelector('#carMsg').textContent)).observe(document.querySelector('#carMsg'),{childList:true,characterData:true,subtree:true})});
    await p.evaluate(()=>document.querySelector('[data-spec-i="0"]').click());await p.waitForTimeout(500);await p.click('#cdLearn');
    await p.waitForTimeout(17000);const m1=await p.evaluate(()=>__msgs.join('|')),i1=m1.indexOf('Not sure yet'),i2=m1.indexOf('learned');
    ok(i1>0&&i2>i1&&/●●●○/.test(m1),'after 3 passes with an odd one it asks for one more, then learns');
    const k=await p.evaluate(()=>JSON.parse(localStorage.getItem('rclt_cfg')).cars[0].key);
    ok(k&&k.fp&&k.sz&&k.sz.L<.2,`then learns from the passes that agree (length ${k&&k.sz&&k.sz.L})`);
    ok(!p.errors.length,'no page errors '+p.errors.join('; '));await p.context().close()},
  /* whole track: the demo's own laps against the truth, then a set-up and a race with two pretend phones (camera 1 through getUserMedia, camera 2 as a paired phone) */
  async mapdemo(b,U){const p=await page(b,U,{viewport:{width:1280,height:800}},{});
    await p.evaluate(()=>document.querySelectorAll('.mapDemo')[1].onclick());
    /* the set-up steps, played to the end */
    const wait=async(f,ms=40000)=>{for(let i=0;i<ms/250;i++){if(await p.evaluate(f))return true;await p.waitForTimeout(250)}return false},next=()=>p.click('#mapMode [data-step="next"]'),shot=async n=>{if(process.env.SHOT)await p.screenshot({path:process.env.SHOT+'-step'+n+'.png'})};
    await p.waitForTimeout(1500);await shot(1);await next();ok(await wait(()=>__rclt.map._.demo.drawn===1),'set-up demo: the track gets drawn');
    for(const k of [0,1]){await next();await p.waitForTimeout(3300);await shot(k+3);ok(await wait(k===0?()=>__rclt.map._.E[0].pts.length===6&&__rclt.map._.E[0].err<1:()=>__rclt.map._.E[1].pts.length===6&&__rclt.map._.E[1].err<1),`set-up demo: camera ${k+1} matched with 6 spots`)}
    await next();ok(await wait(()=>__rclt.map._.demo.m.pit.P.length===4),'set-up demo: pit lane with 2 boxes');await shot(5);await next();await p.waitForTimeout(800);await shot(6);await next();
    await wait(()=>__rclt.map._.demo.cars[0].mk);await p.waitForTimeout(6000);await shot(7);await wait(()=>__rclt.map._.demo.cars[1].mk);ok(await p.evaluate(()=>{const m=__rclt.map._.demo.cars[0].mz;return m.done&&m.z[0].filter(Boolean).length+m.z[1].filter(Boolean).length>=14}),'set-up demo: the first car is learned over 2 laps, in every part of the track');ok(await wait(()=>__rclt.map._.demo.cars.every(c=>c.mk)),'set-up demo: the 4 cars are taught one by one');await next();ok(await wait(()=>!__rclt.map._.demo.cars[0].hide),'then the cars race');
    await p.evaluate(()=>{window.__t0=__rclt.map._.demo.t;window.__pit=[];const t=__rclt.map._.tr.o,o=t.pit;t.pit=(c,m)=>{__pit.push([c,m.k,m.fit]);o(c,m)}});
    const demoT=()=>p.evaluate(()=>__rclt.map._.demo.t-__t0),till=async ms=>{for(let i=0;i<240&&await demoT()<ms;i++)await p.waitForTimeout(250)};
    await till(9000);await p.click('[data-pitcar="1"]');await till(26000);
    const r=await p.evaluate(()=>{const M=__rclt.map._;return M.demo.cars.map((c,i)=>({n:c.name,true:c.cross.filter(t=>t>__t0+4000&&t<__t0+25500),laps:(M.table[i]||{laps:[]}).laps}))});
    for(const c of r){const T=c.true.slice(1).map((t,i)=>t-c.true[i]),L=c.laps,bad=T.filter(t=>!L.some(l=>Math.abs(l-t)<40));ok(L.length>=2&&!bad.length,`demo, ${c.n}: laps ${L.map(l=>(l/1000).toFixed(2)).join(', ')} are the real ones (${T.map(l=>(l/1000).toFixed(2)).join(', ')})`)}
    const pit=await p.evaluate(()=>__pit.filter(m=>m[0]===1).map(m=>m[1]).join(' '));ok(/in .*lock .*go .*out/.test(pit),'demo pit stop: in, stopped in the box, GO, out');
    await p.click('#mapMode [data-x]');ok(!await p.$('#mapMode')&&!await p.evaluate(()=>__rclt.map.on),'the demo closes');ok(!p.errors.length,'no page errors '+p.errors.join('; '));await p.context().close()},
  async maprace(b,U){/* two pretend phones on the same invented track; the page only gets their pictures */
    const x=await b.newContext({viewport:{width:1280,height:800}}),q=await x.newPage();q.errors=[];q.on('pageerror',e=>q.errors.push(e.message));
    await q.route(u=>u.pathname==='/',async r=>{const z=await r.fetch();r.fulfill({response:z,body:(await z.text()).replace('window.__rclt={','window.__ev=s=>eval(s);window.__rclt={')})});
    await q.addInitScript(cars=>{navigator.mediaDevices.enumerateDevices=async()=>[];navigator.mediaDevices.getUserMedia=async()=>{while(!window.__sim)await new Promise(r=>setTimeout(r,50));const s=__sim.cams[0].c.captureStream(30),t=s.getVideoTracks()[0],S=window.__set={zoom:2,width:1280,height:720,lens:'camera2 0, facing back',exposureMode:'continuous',exposureTime:160,iso:400,exposureCompensation:0,torch:false};
        t.getCapabilities=()=>({zoom:{min:.5,max:8,step:.1},torch:true,exposureMode:['continuous','manual'],exposureTime:{min:1,max:330},iso:{min:50,max:3200},exposureCompensation:{min:-2,max:2,step:.1}});t.getSettings=()=>({...S});t.applyConstraints=async c=>{for(const a of c.advanced||[])Object.assign(S,a)};return s};
      localStorage.setItem('rclt_cfg',JSON.stringify({mode:'free',src:'cam',track:'Attic',intro:false,vOn:false,cars}))},[['Yellow','#f5d000'],['White','#f2f2f0'],['Pink','#ff5fa8'],['Red','#c8161c']].map(([name,color])=>({name,color,key:null})));
    await q.goto(U);await q.waitForTimeout(800);
    await q.evaluate(()=>{const M=__rclt.map._,S=window.__sim=new M.Demo(M.samples,{W:960,lag:100});__ev('designs')['Attic']={...JSON.parse(JSON.stringify(S.D)),mt:{pit:S.D.mt.pit}};__ev('save();saveDesigns()');window.__all=S.cars;S.cars=[];window.__go=()=>{};
      let l=performance.now();S.cams[1].st=S.cams[1].c.captureStream(30);const f=()=>{const n=performance.now();let d=Math.min(200,n-l);l=n;while(d>0){S.step(Math.min(d,17));d-=17}S.off=n-S.t;S.draw(0);S.draw(1)};f();setInterval(f,33);__ev('SECS')[2].L={stream:S.cams[1].st,conn:{open:true,send(){},close(){}}}});
    await q.evaluate(()=>document.querySelector('#mapSetup').onclick());await q.waitForTimeout(1500);
    /* tap the matching spots: first on the map, then in the picture */
    for(const k of [0,1]){await q.click(`#mapMode [data-tab="c${k}"]`);await q.waitForTimeout(400);
      const P=await q.evaluate(k=>{const C=[...document.querySelectorAll('#mapMode canvas')],m=C[2].getBoundingClientRect(),c=C[k].getBoundingClientRect(),D=__ev('designs').Attic,S=__sim.G.S,xs=S.map(s=>s[0]),ys=S.map(s=>s[1]),x0=Math.min(0,...xs.map(v=>v-20)),y0=Math.min(0,...ys.map(v=>v-20)),x1=Math.max(D.w,...xs.map(v=>v+20)),y1=Math.max(D.h,...ys.map(v=>v+20)),s=Math.min((m.width-16)/(x1-x0),(m.height-16)/(y1-y0)),ox=(m.width-s*(x1-x0))/2-x0*s,oy=(m.height-s*(y1-y0))/2-y0*s,a=16/9;let W=c.width,H=W/a;if(H>c.height){H=c.height;W=H*a}
        return __sim.cams[k].pts.slice(0,6).map(p=>[m.x+ox+p[2]*s,m.y+oy+p[3]*s,c.x+(c.width-W)/2+p[0]*W,c.y+(c.height-H)/2+p[1]*H])},k);
      for(const [a,c,d,e] of P){await q.mouse.click(a,c);await q.mouse.click(d,e)}
      const t=await q.textContent('#mapMode .msg');ok(/fit well/.test(t),`camera ${k+1} set up by tapping: ${t}`)}
    ok(await q.evaluate(()=>__set.exposureMode)==='continuous','the fast shutter of the finish line camera is not used from up high');
    await q.click('#mapMode [data-tab="c0"]');const how=await q.textContent('#mapMode [data-pic]');if(process.env.SHOT)await q.screenshot({path:process.env.SHOT+'-zoom.png'});await q.click('#mapMode [data-z1]');await q.waitForFunction(()=>!document.querySelector('#mapMode [data-z1]')&&/found|nothing was changed/.test(document.querySelector('#mapMode .msg').textContent),null,{timeout:90000});ok(/Zoom 2.0× · 1280 × 720 · lens 0/.test(how)&&await q.evaluate(()=>__set.zoom===1&&__set.width===1280&&!document.querySelector('#mapMode [data-z1]')&&/Zoom 1.0×/.test(document.querySelector('#mapMode [data-pic]').textContent)),'a zoomed camera goes back to 1x from the laptop, same picture size');
    await q.click('#mapMode [data-more]');await q.click('#mapMode [data-lit]');await q.waitForTimeout(300);ok(await q.evaluate(()=>__set.torch)&&await q.getAttribute('#mapMode [data-lit]','aria-pressed')==='true','the light of camera 1 has a button in the set-up');
    await q.click('#mapMode [data-lit]');await q.waitForTimeout(300);ok(!await q.evaluate(()=>__set.torch),'and goes off again');if(process.env.SHOT)await q.screenshot({path:process.env.SHOT+'-pic.png'});
    /* save the set-up, hang phone 1 a bit differently, restore and correct 2 spots: the others follow */
    const e0=()=>q.evaluate(()=>JSON.parse(JSON.stringify(__ev('designs').Attic.mt.e[0]))),good=await e0();await q.click('#mapMode [data-tab="c0"]');await q.click('#mapMode [data-saves]');await q.click('#mapMode [data-keep]');if(process.env.SHOT)await q.screenshot({path:process.env.SHOT+'-saved.png'});
    await q.evaluate(()=>{const e=__ev('designs').Attic.mt.e;e[0]=[[.5,.5,1,1]]});await q.click('#mapMode [data-back="0"]');await q.waitForTimeout(200);ok(JSON.stringify(await e0())===JSON.stringify(good),'a saved set-up comes back');
    const mv=p=>{const x=(p[0]-.5)*16/9,y=p[1]-.5,a=.03,z=1.02;return [((x*Math.cos(a)-y*Math.sin(a))*z+.05)*9/16+.5,(x*Math.sin(a)+y*Math.cos(a))*z-.03+.5]},pic=(u,v)=>q.evaluate(([u,v])=>{const c=document.querySelectorAll('#mapMode canvas')[0].getBoundingClientRect(),A=__rclt.map._.E[0].asp;let W=c.width,H=W/A;if(H>c.height){H=c.height;W=H*A}return [c.x+(c.width-W)/2+u*W,c.y+(c.height-H)/2+v*H]},[u,v]);
    const dragS=async i=>{const now=(await e0())[i],to=mv(good[i]);await q.mouse.move(...await pic(now[0],now[1]));await q.mouse.down();await q.mouse.move(...await pic(...to),{steps:4});await q.mouse.up();await q.waitForTimeout(150)},errS=async()=>Math.max(...(await e0()).map((p,i)=>{const t=mv(good[i]);return Math.hypot((p[0]-t[0])*960,(p[1]-t[1])*540)}));
    const s0=Math.max(...good.map(p=>{const t=mv(p);return Math.hypot((p[0]-t[0])*960,(p[1]-t[1])*540)}));await dragS(0);const s1=await errS();await dragS(1);const s2e=await errS();ok(s2e<4&&s2e<s0/5,`phone hangs differently: spots off by ${s0.toFixed(0)} px, after 1 correction ${s1.toFixed(0)}, after 2 ${s2e.toFixed(1)}`);
    await q.click('#mapMode [data-saves]');const nS=await q.evaluate(()=>document.querySelectorAll('#mapMode [data-back]').length);ok(nS===2,'what was there before restoring is kept too');await q.click('#mapMode [data-back="1"]');await q.waitForTimeout(200);ok(JSON.stringify(await e0())===JSON.stringify(good),'and the saved one still comes back');
    /* the finish and sector lines are dragged along the map */
    await q.click('#mapMode [data-tab="lines"]');await q.waitForTimeout(300);const L0=await q.evaluate(()=>{const D=__ev('designs').Attic;return [D.sf,D.sec,D.sec2,D.dir]});
    const at=f=>q.evaluate(f=>{const m=document.querySelectorAll('#mapMode canvas')[2].getBoundingClientRect(),G=__sim.G,D=__ev('designs').Attic,xs=G.S.map(s=>s[0]),ys=G.S.map(s=>s[1]),x0=Math.min(0,...xs.map(v=>v-20)),y0=Math.min(0,...ys.map(v=>v-20)),x1=Math.max(D.w,...xs.map(v=>v+20)),y1=Math.max(D.h,...ys.map(v=>v+20)),s=Math.min((m.width-16)/(x1-x0),(m.height-16)/(y1-y0)),p=G.at(f);return [m.x+(m.width-s*(x1-x0))/2-x0*s+p.x*s,m.y+(m.height-s*(y1-y0))/2-y0*s+p.y*s]},f);
    if(process.env.SHOT)await q.screenshot({path:process.env.SHOT+'-lines.png'});const drag=async(a,b)=>{const A=await at(a),Z=await at(b);await q.mouse.move(...A);await q.mouse.down();await q.mouse.move(...Z,{steps:5});await q.mouse.up();await q.waitForTimeout(150)},rd=()=>q.evaluate(()=>{const D=__ev('designs').Attic;return [D.sf,D.sec,D.sec2]});
    await drag(L0[0],L0[0]+.05);let L1=await rd();ok(Math.abs(L1[0]-L0[0]-.05)<.01,'the finish line can be dragged on the map');await drag(L1[0],L0[0]);
    await q.click('#mapMode [data-sec="2"]');ok((await rd())[2]==null,'sector line 2 off');await q.click('#mapMode [data-sec="2"]');L1=await rd();ok(L1[1]!=null&&L1[2]!=null,'and on again');await q.evaluate(L=>{const D=__ev('designs').Attic;[D.sf,D.sec,D.sec2,D.dir]=L;__ev('saveDesigns()')},L0);
    /* a line gets its own length and angle with the squares at its ends, with a warning when it reaches the next lane; extra lines and grid spots come with + */
    const ends=()=>q.evaluate(()=>{const l=__rclt.map._.E[0].G.lines[0],D=__ev('designs').Attic,m=document.querySelectorAll('#mapMode canvas')[2].getBoundingClientRect(),G=__sim.G,xs=G.S.map(s=>s[0]),ys=G.S.map(s=>s[1]),x0=Math.min(0,...xs.map(v=>v-20)),y0=Math.min(0,...ys.map(v=>v-20)),x1=Math.max(D.w,...xs.map(v=>v+20)),y1=Math.max(D.h,...ys.map(v=>v+20)),s=Math.min((m.width-16)/(x1-x0),(m.height-16)/(y1-y0)),P=p=>[m.x+(m.width-s*(x1-x0))/2-x0*s+p[0]*s,m.y+(m.height-s*(y1-y0))/2-y0*s+p[1]*s],u=[l.A[0]-l.x,l.A[1]-l.y],z=k=>P([l.x+u[0]*k-u[1]*k*.3,l.y+u[1]*k+u[0]*k*.3]);return {A:P(l.A),long:z(2),far:P([l.x+u[0]*9,l.y+u[1]*9]),a:l.a,b:l.b,ln:D.mt.ln||null,other:l.other}});
    const pull=async(a,b)=>{await q.mouse.move(...a);await q.mouse.down();await q.mouse.move(...b,{steps:6});await q.mouse.up();await q.waitForTimeout(200)},Le0=await ends();await pull(Le0.A,Le0.long);const Le1=await ends();ok(Le1.a>Le0.a*1.7&&Math.abs(Le1.b-Le0.b)<1&&Math.abs(Math.abs(Le1.ln.fin[2])-.29)<.06,`the finish line made longer and turned at one end: ${Math.round(Le0.a)} to ${Math.round(Le1.a)} cm, the other end ${Math.round(Le1.b)}`);
    await pull(Le1.A,Le1.far);const Le2=await ends();ok(Le2.other&&/reaches into another part/.test(await q.textContent('#mapMode .msg')),`too long (${Math.round(Le2.a)} cm) says so: `+(await q.textContent('#mapMode .msg')).slice(0,70));await q.evaluate(()=>{delete __ev('designs').Attic.mt.ln});
    for(let i=0;i<4;i++)await q.click('#mapMode [data-ms="1"]');await q.click('#mapMode [data-ms="-1"]');for(let i=0;i<3;i++)await q.click('#mapMode [data-gr="1"]');const mk=await q.evaluate(()=>{const G=__rclt.map._.E[0].G;return {n:G.order.length,first:G.order[0],grid:G.grid.length,on:G.grid.every(g=>G.S.some(s=>Math.hypot(s[0]-g.x,s[1]-g.y)<s[2]/2))}});ok(mk.n===6&&mk.first==='fin'&&mk.grid===3&&mk.on,'3 extra lines make 6 small sectors, 3 grid spots on the track: '+JSON.stringify(mk));
    await q.click('#mapMode [data-big]');const wd=await q.evaluate(()=>document.querySelectorAll('#mapMode canvas')[2].clientWidth/innerWidth);ok(wd>.9,`big map fills ${Math.round(wd*100)}% of the width`);if(process.env.SHOT)await q.screenshot({path:process.env.SHOT+'-big.png'});await q.click('#mapMode [data-big]');
    /* the pit lane is set in the picture of the camera that sees it: both are shown, and a tap there lands on the right place on the map */
    await q.click('#mapMode [data-tab="pit"]');await q.waitForTimeout(400);const pt=await q.evaluate(()=>{const D=__ev('designs').Attic,was=JSON.stringify(D.mt.pit);D.mt.pit={on:true,P:[],hw:9};const C=[...document.querySelectorAll('#mapMode canvas')],out=[];window.__pit=was;for(const [k,p] of [[1,[250,70]],[1,[300,80]],[0,[120,80]]]){const c=C[k].getBoundingClientRect(),a=16/9;let W=c.width,H=W/a;if(H>c.height){H=c.height;W=H*a}const z=__rclt.map._.E[k].toPic(...p);out.push([c.x+(c.width-W)/2+z[0]*W,c.y+(c.height-H)/2+z[1]*H,z[0]>0&&z[0]<1&&z[1]>0&&z[1]<1,...p])}return {seen:C.slice(0,2).map(c=>c.offsetParent?1:0).join(),out}});
    for(const o of pt.out)if(o[2])await q.mouse.click(o[0],o[1]);await q.waitForTimeout(300);if(process.env.SHOT)await q.screenshot({path:process.env.SHOT+'-pit.png'});const pg=await q.evaluate(()=>{const D=__ev('designs').Attic,P=D.mt.pit.P;D.mt.pit=JSON.parse(__pit);return P}),wn=pt.out.filter(o=>o[2]);ok(pt.seen==='1,1'&&wn.length>1&&pg.length===wn.length&&pg.every((p,i)=>Math.hypot(p[0]-wn[i][3],p[1]-wn[i][4])<3),'pit spots tapped in the camera pictures land right: '+JSON.stringify(pg));await q.click('#mapMode [data-tab="lines"]');
    /* more spots: a drawing that is up to 8 cm off gets followed */
    const B=await q.evaluate(()=>{const M=__rclt.map._,S=__sim,h=M.homog(S.cams[0].pts),off=(x,y)=>[8*Math.sin(x/90),6*Math.cos(y/70)],G=S.G,A=[];for(let u=.08;u<1;u+=.105)for(let v=.25;v<1;v+=.13){const p=M.apply(h,u,v);if(p[0]>-20&&p[1]>-20&&p[0]<G.D.w+20&&p[1]<G.D.h+20){const o=off(p[0],p[1]);A.push([u,v,p[0]+o[0],p[1]+o[1]])}}
      const run=n=>{const E=new M.Eye(),P=A.filter((_,i)=>i%Math.ceil(A.length/n)===0);E.set(P,G);E.sg=1;let e=0,b=0;for(const p of A){const q=E.to(p[0],p[1]);e=Math.max(e,Math.hypot(q[0]-p[2],q[1]-p[3]));const z=E.toPic(p[2],p[3]);if(z){const w=E.to(z[0],z[1]);b=Math.max(b,Math.hypot(w[0]-p[2],w[1]-p[3]))}}return [P.length,+e.toFixed(1),+b.toFixed(1)]};return [run(5),run(12),run(24)]});
    ok(B[2][1]<3&&B[2][1]<B[0][1]/2&&B[2][2]<1,'more spots follow a drawing that is off [spots, worst cm, there and back cm]: '+JSON.stringify(B));
    await q.click('#mapMode [data-tab="cars"]');await q.click('#mapMode [data-learn]');await q.waitForTimeout(3500);
    for(const i of [0,1,2,3]){await q.evaluate(i=>{const c=__all[i];c.s=__sim.G.L*.2;c.v=0;c.top0=c.top0||c.top;c.top=0;__sim.cars=[c]},i);await q.waitForTimeout(500);await q.click(`#mapMode [data-car="${i}"]`);await q.waitForTimeout(1900);const t=await q.textContent('#mapMode .msg');ok(/seen\. Now drive it 2 laps/.test(t),t);if(i===0){await q.evaluate(()=>{__sim.cars[0].top=205});for(let n=0;n<100&&!/learned all around/.test(await q.textContent('#mapMode .msg'));n++)await q.waitForTimeout(250);ok(/learned all around/.test(await q.textContent('#mapMode .msg')),await q.textContent('#mapMode .msg'))}}
    await q.evaluate(()=>{__sim.cars=[]});if(process.env.SHOT)await q.screenshot({path:process.env.SHOT+'-cars.png'});await q.click('#mapMode [data-x]');
    await q.waitForTimeout(300);ok(await q.evaluate(()=>document.querySelector('#mapSeg [data-sys=map]').getAttribute('aria-pressed')==='true'&&/Whole track/.test(document.querySelector('#lineOk').textContent)),'whole track is chosen by itself and the Race tab says so');
    /* open floor: a car far beside the drawn track is only seen with the button on */
    await q.evaluate(()=>{window.__mk=__ev('cfg').cars[3].mk;__ev('cfg').cars[3].mk=null;document.querySelector('#mapSetup').onclick()});await q.click('#mapMode [data-tab="drive"]');{const t=await q.textContent('#mapMode .msg');ok(/Drive with Yellow, White, Pink\. Not taught yet, so not followed: Red/.test(t),t)}await q.evaluate(()=>{__ev('cfg').cars[3].mk=__mk});await q.waitForTimeout(2600);
    const off=()=>q.evaluate(async()=>{const c=__all[0],G=__sim.G,D=G.D,st=__rclt.map._.E[0];const I=st.I.length;return I}),a0=await off();await q.click('#mapMode [data-open]');await q.waitForTimeout(2600);const a1=await off();
    /* two upright phones at both ends: right after a phone's page opens its place must be right (the shape of its picture was not known then, and cars were put 16 to 20 cm apart), and one car seen by both is one smooth place, also when a still spot of its colour is in view */
    const two=await q.evaluate(()=>{const M=__rclt.map._,see=(C,to,f)=>{const n=v=>{const l=Math.hypot(...v);return v.map(a=>a/l)},X=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],F=n([to[0]-C[0],to[1]-C[1],-C[2]]),r=n(X([0,0,1],F)),d=X(r,F);return(x,y,z=0)=>{const p=[x-C[0],y-C[1],z-C[2]],w=p[0]*F[0]+p[1]*F[1]+p[2]*F[2];return[.5+f*(p[0]*r[0]+p[1]*r[1]+p[2]*r[2])/w,.5+f*9/16*(p[0]*d[0]+p[1]*d[1]+p[2]*d[2])/w]}},C=[[0,140,180],[700,120,140]],G=M.E[0].G,S=C.map((c,k)=>see(c,[350,150],1.2)),c=document.createElement('canvas');c.width=360;c.height=640;
      const E=S.map(p=>{const e=new M.Eye();e.set([[200,60],[500,60],[200,240],[500,240],[350,150]].map(([x,y])=>[...p(x,y),x,y]),G);e.step(c,1,[],false);return e}),T=new M.Tracker(G,{line(){},wrong(){},pit(){},need:()=>0});T.clocks('xx');T.cam=E.map(e=>e.pos);let jump=0,off=0,last=null,q=3;const rnd=()=>(q=q*16807%2147483647)/2147483647-.5;
      const at=t=>[350+150*Math.cos(t/1500),150+70*Math.sin(t/1500)];for(let i=0;i<260;i++){const k=i%2,t=100+i*70;if(i%50>38&&k===(i/50|0)%2)continue;const [x,y]=at(t),e=E[k],p=S[k](x,y,1.8),g=e.to(p[0]+rnd()/360,p[1]+rnd()/640),z=1.8/e.pos[2],m=q=>[q[0]+(e.pos[0]-q[0])*z,q[1]+(e.pos[1]-q[1])*z],D=(a,o)=>({c:0,x:a[0]+o,y:a[1],q:.9,a:0,px:[.5,.5,.03],minor:false,B:{}}),L=[D(m(g),k?3:-3)];if(!k&&i>60)L.push(D([520,60],0));T.add(k,L,t);const f=T.T[0]&&T.T[0].f;if(!f||i<20)continue;const a=at(f.t),o=[f.x-a[0],f.y-a[1]];off=Math.max(off,Math.hypot(...o));if(last)jump=Math.max(jump,Math.hypot(o[0]-last[0],o[1]-last[1]));last=o}
      return {high:E.map(e=>Math.round(e.pos[2])),jump:+jump.toFixed(1),off:+off.toFixed(1)}});ok(Math.abs(two.high[0]-180)<4&&Math.abs(two.high[1]-140)<4&&two.jump<4&&two.off<9,'two upright phones, one smooth place: '+JSON.stringify(two));
    const w=await q.evaluate(()=>{const M=__rclt.map._,G=M.E[0].G,l=G.lines[0],T=new M.Tracker(G,{line:(c,k)=>o.push(k),wrong:(c,k)=>o.push('wrong '+k),pit(){},need:()=>0}),o=[],run=(d,back)=>{for(let i=0;i<=20;i++){const s=(i-10)*2*(back?-1:1);T.add(0,[{c:0,x:l.x+l.ux*s-l.uy*d,y:l.y+l.uy*s+l.ux*d,q:1,a:0,px:[.5,.5,.02]}],1000+run.t+i*30)}run.t+=3000};run.t=0;run(45);run(0,1);return o});
    ok(a1>a0*1.3&&w.join()==='fin,wrong fin',`open floor: ${a0} pixels watched, then ${a1}; a car 45 cm beside the middle counts, the wrong way says so: ${w}`);await q.click('#mapMode [data-open]');await q.waitForTimeout(2600);
    /* a real drive in the set-up: each crossing shows at once, also a sector line before the first finish */
    await q.evaluate(()=>{const c=__all[0],G=__sim.G;c.top=c.top0;c.v=0;c.cross=[];c.s=G.L*((((G.lines[1].f??G.D.sec)-.06)%1+1)%1);__sim.cars=[c]});const EV=[],row=()=>q.evaluate(()=>[...document.querySelectorAll('#mapMode .mt2 tr:nth-child(2) td')].map(t=>t.textContent));let z0;
    for(let n=0;n<60;n++){await q.waitForTimeout(150);const c=await row(),t=c.at(-1);if(EV.at(-1)!==t){EV.push(t);z0=c}if(EV.length>=8)break}
    ok(/Sector line 1 ✓/.test(EV.join('|'))&&/Sector line 2: \d/.test(EV.join('|'))&&/Finish: clock started/.test(EV.join('|'))&&/Sector line 1: \d/.test(EV.join('|')),'every line shows right away: '+EV.join(' | ')+' | row: '+z0.join(' '));if(process.env.SHOT)await q.screenshot({path:process.env.SHOT+'-drive.png'});
    await q.evaluate(()=>{__sim.cars=[]});await q.click('#mapMode [data-x]');await q.waitForTimeout(300);
    ok(/ready/.test(await q.textContent('#mapState')),'the card says: '+await q.textContent('#mapState'));
    await q.evaluate(()=>{__all.forEach((c,i)=>{c.s=__sim.G.L*(.9-i*.07);c.v=0;c.top=c.top0;c.cross=[]});__sim.cars=__all});await q.click('#start',{force:true});await q.waitForTimeout(12000);
    if(process.env.SHOT)await q.screenshot({path:process.env.SHOT+'-race.png'});const p0=await q.evaluate(()=>{const b=document.querySelector('#raceBox .mtRace'),d=[...b.children].map(e=>e.offsetWidth);return {half:d[2]/(d[0]+d[1]),h:b.offsetHeight/innerHeight,hint:document.querySelectorAll('.pitn').length,x:document.querySelector('.pitn')?.textContent}});ok(p0.half>.9&&p0.h>.45&&p0.hint===4&&/Pit lane is on/.test(p0.x),'the map gets half of the picture row and Practice says the pit lane is on: '+JSON.stringify(p0));
    await q.evaluate(()=>{window.__box=[];setInterval(()=>{for(const z of __ev('pitSpots()'))__box.push(z.ph+':'+z.box+':'+z.txt);const c=__sim.place(__all[0]),t=__rclt.map._.tr,S=t&&t.pits[0];if(S&&S.ph==='lock')window.__off=Math.hypot(S.lk[0]-c.x,S.lk[1]-c.y)},100);__sim.pitStop(0)});await q.waitForFunction(()=>__box.some(z=>/^lock:\d:[12]\./.test(z)),null,{timeout:15000}).catch(()=>{});if(process.env.SHOT)await q.screenshot({path:process.env.SHOT+'-pitrace.png'});await q.waitForTimeout(300);await q.evaluate(()=>setTimeout(()=>{__all[0].go=1},3200));
    await q.evaluate(()=>{window.__seen=0;window.__n=0;setInterval(()=>{__n++;const R=__rclt.R;if(R&&R.mt&&R.cars.every(c=>__rclt.map.pos(c.i)))__seen++},200)});await q.evaluate(()=>{const t=document.querySelector('#tvBtn');t.click()});await q.waitForTimeout(12000);if(process.env.SHOT)await q.screenshot({path:process.env.SHOT+'-tv.png'});
    const z=await q.evaluate(()=>{const R=__rclt.R;return {seen:__seen/__n,mt:R.mt,sec3:R.sec3,ms:__rclt.map._.E.map(e=>Math.round(e.ms)),lag:Math.round(__rclt.map._.tr.lag),cars:R.cars.map((c,i)=>({n:c.name,abs:[c.start,...c.cross].map(t=>t+R.t0+R.pausedTotal),laps:c.laps,s1:c.s1.filter(v=>v!=null).length,s2:c.s2.filter(v=>v!=null).length,s3:c.s3.filter(v=>v!=null).length,pits:(c.pits||[]).map(v=>[Math.round(v.lane),v.stop,v.fit]),true:__all[i].cross.map(t=>t+__sim.off)}))}});
    ok(z.mt&&z.sec3,'the race runs on the map, with 3 sectors');console.log('    ms per picture',z.ms,'camera 2 is later by',z.lag,'ms');ok(z.seen>.9,`all 4 cars have a place on the map ${Math.round(z.seen*100)}% of the time`);
    for(const c of z.cars){const T=c.true.slice(1).map((t,i)=>t-c.true[i]);ok(c.laps.length>=2&&c.laps.every(l=>T.some(t=>Math.abs(t-l)<90)),`race, ${c.n}: laps ${c.laps.map(l=>(l/1000).toFixed(2)).join(', ')} (real ${T.map(l=>(l/1000).toFixed(2)).join(', ')})`);ok(Math.min(c.s1,c.s2,c.s3)>=c.laps.length-1&&c.s1>0,`   sectors ${c.s1}/${c.s2}/${c.s3} of ${c.laps.length}`)}
    ok(z.cars[0].pits.length===1&&z.cars[0].pits[0][2]>60,'one pit stop for the car that stopped: '+JSON.stringify(z.cars.map(c=>c.pits)));
    const pb=await q.evaluate(()=>({t:[...new Set(__box.map(z=>z.split(':')[0]))].join(),n:__ev('pitLine(R.cars[0])'),tv:document.querySelectorAll('#map .pitx rect').length,off:Math.round(__off*10)/10}));ok(/lane,lock/.test(pb.t)&&/done/.test(pb.t)&&/^Pit stops 1 · last/.test(pb.n)&&pb.tv===2&&pb.off<2.5,'the map shows the stop: in the lane, countdown, time; the car has its pit times; the TV map has the boxes: '+JSON.stringify(pb));
    const mn=await q.evaluate(()=>__rclt.R.cars.map(c=>[c.mn&&c.mn.was,document.querySelectorAll('.mnb i').length]));ok(mn.every(m=>/^[pgy]{6}$/.test(m[0]||''))&&mn[0][1]>=24,'6 small sectors per car, each with its colour: '+mn.map(m=>m[0]).join(' '));
    /* the TV map and a paired screen show the real places */
    const far=()=>q.evaluate(()=>{updMap();const G=document.querySelectorAll('#map .dots > g');return __rclt.R.cars.map((c,i)=>{const m=/translate\(([-\d.]+),([-\d.]+)/.exec(G[i]?.getAttribute('transform')||'');const p=__all[i],a=p.x!=null?[p.x,p.y]:null,t=__rclt.map.pos(i);return m&&t?Math.round(Math.hypot(m[1]-t.x,m[2]-t.y)):null})});
    await q.evaluate(()=>{window.updMap=()=>__ev('updateMap()')});const F=await far();ok(F.filter(v=>v!=null).length>=3&&F.every(v=>v==null||v<6),'the TV map shows the tracked places, cm apart: '+F.join(', '));
    const msgs=await q.evaluate(async()=>{const M=[];__ev('lkConns').push({open:true,send:m=>M.push(JSON.parse(JSON.stringify(m)))});await new Promise(r=>setTimeout(r,1000));__ev('lkConns').length=0;return {st:M.filter(m=>m.race).at(-1)||JSON.parse(JSON.stringify(__ev('snapshot()'))),mps:M.filter(m=>m.mps)}});
    ok(msgs.mps.length>=12&&msgs.st.race.mt,'a paired screen gets the places '+msgs.mps.length+' times a second');
    const s2=await x.newPage();await s2.route(u=>u.pathname==='/',async r=>{const z=await r.fetch();r.fulfill({response:z,body:(await z.text()).replace('window.__rclt={','window.__ev=s=>eval(s);window.__rclt={')})});await s2.goto(U);await s2.waitForTimeout(800);
    const S2=await s2.evaluate(({st,mps})=>{window.__m=[st,mps.at(-1)];__ev("RM={conn:{send(){},open:true}};show('race');setTV(true)");__ev('onPhoneMsg(__m[0])');__ev('onPhoneMsg(__m[1])');__ev('updateMap()');const d=[...document.querySelectorAll('#map .dots > g')].map(g=>/translate\(([-\d.]+),([-\d.]+)/.exec(g.getAttribute('transform')).slice(1).map(Number)),P=__m[1].mps.filter(Boolean);return P.map(p=>Math.round(Math.min(...d.map(e=>Math.hypot(e[0]-p[0],e[1]-p[1])))))},msgs);
    ok(S2.length>=3&&S2.every(v=>v<6),'and draws them there, cm apart: '+S2.join(', '));await s2.close();
    await q.evaluate(()=>{window.__keep=__sim.cars;__sim.cars=[]});await q.waitForTimeout(6800);ok(await q.evaluate(()=>{updMap();return [...document.querySelectorAll('#map .dots > g')].every(g=>g.getAttribute('opacity')==='0.35')}),'cars out of sight stay faded at their last place');
    ok(/not seen on the track/.test(await q.textContent('.mtRace .why')),'and the panel says so: '+await q.textContent('.mtRace .why'));await q.evaluate(()=>{__sim.cars=__keep});
    /* camera 2 drops out: the race goes on, and after the race the camera is free again */
    await q.evaluate(()=>{const K=__ev('SECS')[2];K.L=null});await q.waitForTimeout(2500);ok(await q.evaluate(()=>!!__rclt.R&&__rclt.map.on),'without camera 2 the race goes on');
    await q.evaluate(()=>__ev('finish()'));await q.waitForTimeout(800);ok(await q.evaluate(()=>!__rclt.map.on&&!document.querySelector('.mtRace')),'after the race the map lets go of the cameras');
    /* starting grid on the map: who stands right, who moved before the lights went out, and the reaction time of the others */
    await q.evaluate(()=>{__ev('show')('setup');const G=__sim.G,L=G.L;__sim.cars=[];__all.forEach((c,i)=>{c.top=0;c.v=0;c.ph='race';c.s=((L*(.93-i*.08))%L+L)%L});const C=__ev('cfg');C.mode='laps';C.laps=3;C.countdown=true;C.stageOn=true;C.lightsMin=2;C.lightsMax=2;C.cars[3].out=true;__ev('loadForm()');});await q.waitForTimeout(400);
    await q.evaluate(()=>{const D=__ev('designs').Attic;D.mt.grid=__all.slice(0,3).map(c=>{const p=__sim.G.at(c.s/__sim.G.L);return [Math.round(p.x),Math.round(p.y)]});[D.mt.grid[1],D.mt.grid[2]]=[D.mt.grid[2],D.mt.grid[1]];__ev('SECS')[2].L={stream:__sim.cams[1].st,conn:{open:true,send(){},close(){}}};__ev('saveDesigns()');document.querySelector('#start').click()});await q.waitForTimeout(5500);await q.evaluate(()=>{__sim.cars=__all});await q.waitForTimeout(1500);
    const st=()=>q.evaluate(()=>__rclt.R&&__rclt.R.stage?{st:__rclt.R.stage.st.map(s=>s.ok?1:0).join(''),msg:document.querySelector('#stageMsg').textContent,map:!!document.querySelector('#stageBox .mtRace')}:null),g1=await st();ok(g1&&g1.st==='100'&&g1.map,'line-up: car 1 stands right, 2 and 3 are swapped: '+JSON.stringify(g1));if(process.env.SHOT)await q.screenshot({path:process.env.SHOT+'-grid.png'});
    await q.evaluate(()=>{const m=__ev('designs').Attic.mt.grid,g=__rclt.map.grid();[m[1],m[2]]=[m[2],m[1]];const a=[g[1].x,g[1].y];g[1].x=g[2].x;g[1].y=g[2].y;g[2].x=a[0];g[2].y=a[1]});await q.waitForTimeout(700);const g2=await st();ok(g2&&g2.st==='111'&&/All/.test(g2.msg),'all three on their spot: '+JSON.stringify(g2));
    await q.click('#stageGo');await q.waitForFunction(()=>document.querySelectorAll('#lights i.r').length>=3,null,{timeout:15000});await q.evaluate(()=>{__all[1].top=__all[1].top0});await q.waitForFunction(()=>__rclt.R.t0!=null,null,{timeout:15000});await q.evaluate(()=>setTimeout(()=>{__all[0].top=__all[0].top0;__all[2].top=__all[2].top0},250));await q.waitForTimeout(3000);
    const js=await q.evaluate(()=>__rclt.R.cars.map(c=>[!!c.jumped,c.react??null,c.pen||0]));ok(!js[0][0]&&js[1][0]&&!js[2][0]&&js[1][2]===5000&&js[0][1]>200&&js[0][1]<900&&js[2][1]>200&&js[2][1]<900,'jump start seen by the map, reaction times of the others: '+JSON.stringify(js));
    await q.evaluate(()=>__ev('finish()'));await q.waitForTimeout(600);
    ok(!q.errors.length,'no page errors '+q.errors.join('; '));await x.close()},
  /* finish line and sector cameras against the true moments: a video that keeps changing size, a dark room, 6 cars at once */
  /* the app finds the track in a still by itself: two pretend phones look at round foam barriers on a wooden floor, laid along the demo's own track */
  async stills(b,U){const x=await b.newContext({viewport:{width:1280,height:800}}),q=await x.newPage();q.errors=[];q.on('pageerror',e=>q.errors.push(e.message));
    await q.addInitScript(()=>{navigator.mediaDevices.enumerateDevices=async()=>[];navigator.mediaDevices.getUserMedia=async()=>{while(!window.__foam)await new Promise(r=>setTimeout(r,50));return __foam[0].captureStream(10)};
      localStorage.setItem('rclt_cfg',JSON.stringify({mode:'free',src:'cam',track:'Attic',intro:false,vOn:false,cars:[{name:'Yellow',color:'#f5d000',key:null}]}))});
    await q.goto(U+'?inside');await q.waitForTimeout(800);await q.addScriptTag({url:U+'match.js'});await q.evaluate(sim.foam);await q.evaluate(()=>document.querySelector('#mapSetup').onclick());await q.waitForTimeout(1500);
    await q.click('#mapMode [data-tab="c0"]');await q.click('#mapMode [data-find]');await q.waitForFunction(()=>/Check that|not found|no still/.test(document.querySelector('#mapMode .msg').textContent),null,{timeout:90000});
    const msg=await q.textContent('#mapMode .msg');ok((msg.match(/: found/g)||[]).length===2,`both cameras matched with one click: ${msg}`);if(process.env.SHOT)await q.screenshot({path:process.env.SHOT});
    for(const k of [0,1]){const r=await q.evaluate(sim.foamOff,k);ok(r.n>60&&r.mid<1&&r.p95<2.5,`camera ${k+1}: places on the track ${r.mid} cm off in the middle, 95% within ${r.p95} cm (${r.n} places)`)}
    ok(await q.evaluate(()=>/^data:image\/jpeg/.test(__rclt.map.still(0))),'the still can be saved');
    const same=await q.evaluate(()=>{const o=JSON.stringify(__ev('designs').Attic.pts);document.querySelector('#mapMode [data-more]').click();document.querySelector('#mapMode [data-fix]').click();return JSON.stringify(__ev('designs').Attic.pts)===o&&/already right/.test(document.querySelector('#mapMode .msg').textContent)});ok(same,'a drawing that is right is left alone');
    const kept=await q.evaluate(async()=>{let d=null;addEventListener('rclt-stills',e=>{e.preventDefault();d=e.detail;d.done(true)},{once:true});document.querySelector('#mapMode [data-stills]').click();return {n:d.stills.map(s=>s.camera).join(),t:d.track,p:d.design.pts.length,m:document.querySelector('#mapMode .msg').textContent}});ok(kept.n==='1,2'&&kept.t==='Attic'&&kept.p>5&&/saved in the Lap Timer folder/.test(kept.m),'the page round the app can keep the stills itself');
    const off=await q.evaluate(()=>{const M=__rclt.map,D=JSON.parse(JSON.stringify(__ev('designs').Attic)),w={t:5,auto:false,n:'With the <pit>',e:D.mt.e,l:[.2,null,null,1],g:'',d:{pts:D.pts.map(p=>[p[0]+3,...p.slice(1)]),bars:[],items:[],w:D.w,h:D.h}};w.g=JSON.stringify(w.d.pts);const r=[M.offer('Other',w),M.offer('Attic',{...w,d:{pts:['x']}}),M.offer('Attic',w),M.offer('Attic',w)];document.querySelector('#mapMode [data-saves]').click();const L=[...document.querySelectorAll('#mapMode .sv')],i=L.findIndex(e=>/With the <pit>/.test(e.textContent)),same=JSON.stringify(__ev('designs').Attic.pts)===JSON.stringify(D.pts);L[i].querySelector('[data-back]').click();const A=__ev('designs').Attic,ok2=JSON.stringify(A.pts)===w.g&&A.sf===.2;document.querySelector('#mapMode [data-saves]').click();document.querySelector('#mapMode [data-back="0"]').click();return {r:r.join(),same,ok2,back:JSON.stringify(A.pts)===JSON.stringify(D.pts)}});ok(off.r==='false,false,true,true'&&off.same&&off.ok2&&off.back,'a corrected drawing is offered under Saved, restored with one click and undone again '+JSON.stringify(off));
    await q.click('#mapMode [data-x]');await q.reload();await q.waitForTimeout(800);ok(await q.evaluate(()=>__rclt.map.camOk(0)&&__rclt.map.camOk(1)),'the set-up is still there after a reload');await q.addScriptTag({url:U+'match.js'});await q.evaluate(sim.foam);await q.evaluate(()=>__rclt.map.open('c1'));await q.waitForTimeout(1200);ok(await q.evaluate(()=>!!__rclt.map.still(1)),'and so are the stills');
    ok(!q.errors.length,'no page errors '+q.errors.join(' '));await x.close()},
  /* the drawing is far off: the app draws the real track itself from two stills and a few taps */
  async redraw(b,U){const x=await b.newContext({viewport:{width:1280,height:800}}),q=await x.newPage();q.errors=[];q.on('pageerror',e=>q.errors.push(e.message));
    await q.addInitScript(()=>{navigator.mediaDevices.enumerateDevices=async()=>[];navigator.mediaDevices.getUserMedia=async()=>{while(!window.__foam)await new Promise(r=>setTimeout(r,50));return __foam[0].captureStream(10)};
      localStorage.setItem('rclt_cfg',JSON.stringify({mode:'free',src:'cam',track:'Attic',intro:false,vOn:false,cars:[{name:'Yellow',color:'#f5d000',key:null}]}))});
    await q.goto(U+'?inside');await q.waitForTimeout(800);await q.addScriptTag({url:U+'match.js'});await q.evaluate(sim.foam);await q.evaluate(sim.drawnOff);const w=await q.evaluate(sim.foamWrong,+process.env.MUCH||1.5),msg=()=>q.textContent('#mapMode .msg');console.log(`  - the drawing is ${w.mid} cm wrong in the middle, 95% within ${w.p95}`);
    await q.evaluate(()=>document.querySelector('#mapSetup').onclick());await q.waitForTimeout(1500);await q.click('#mapMode [data-tab="c0"]');const old=await q.evaluate(()=>JSON.stringify(__ev('designs').Attic.pts));
    await q.click('#mapMode [data-find]');await q.waitForFunction(()=>/Check that|not found|no still/.test(document.querySelector('#mapMode .msg').textContent),null,{timeout:90000});console.log('  - '+await msg());
    await q.click('#mapMode [data-more]');await q.click('#mapMode [data-fix]');await q.waitForFunction(()=>/Check the blue|nothing was changed|did not fit/.test(document.querySelector('#mapMode .msg').textContent),null,{timeout:120000});const r=await q.evaluate(()=>__drawnOff());if(process.env.SHOT)await q.screenshot({path:process.env.SHOT});
    ok(/now follows/.test(await msg()),await msg());ok(r.mid<w.mid/2&&r.mid<4&&r.p95<w.p95/2,`the drawing is now ${r.mid} cm off in the middle, 95% within ${r.p95}`);
    await q.click('#mapMode [data-saves]');await q.click('#mapMode [data-back="0"]');ok(await q.evaluate(o=>JSON.stringify(__ev('designs').Attic.pts)===o,old),'the old drawing can be put back');
    ok(!q.errors.length,'no page errors '+q.errors.join(' '));await x.close()},
  async linecam(b,U){const run=async(nm,o,max)=>{const p=await page(b,U,{},{mode:'free',src:'cam',mapOn:false,intro:false,minLap:.4,vOn:false,autoFind:false,cars:[['Yellow','#f5d000'],['White','#f2f2f0'],['Pink','#ff5fa8'],['Red','#c8161c'],['Blue','#1e55c8'],['Green','#1f9a4a']].slice(0,o.cars||4).map(([name,color])=>({name,color,key:null}))},true);
      const r=await p.evaluate(sim.line,o);ok(!r.lost&&!r.extra&&r.p95<=max,`${nm}: ${r.of-r.lost} of ${r.of} crossings, ${r.extra} extra, 95% within ${r.p95} ms`);ok(!p.errors.length,'no page errors '+p.errors.join('; '));await p.context().close()};
    await Promise.all([run('the video keeps changing size',{fps:24,vw:[1280,854,638,482,426]},5),run('a small video, 6 cars',{fps:24,vw:[480],cars:6,n:36},5),run('a dark room',{fps:24,vw:[640],lum:.3,noise:26},12)])},
  /* whole track with two real camera phones: they look for the cars themselves and send only places. Then one goes silent (back to its video), and one gets turned */
  async seer(b,U){let ps=null;try{const express=require('express'),{ExpressPeerServer}=require('peer'),app=express();ps=app.listen(9000,'127.0.0.1');app.use('/',ExpressPeerServer(ps,{path:'/'}))}catch(e){console.log('  - skipped: npm install in tests/ first');return}
    const T0=Math.floor(Date.now()/1000)*1000,CS=[['Yellow','#f5d000'],['White','#f2f2f0'],['Pink','#ff5fa8'],['Red','#c8161c']].map(([name,color])=>({name,color,key:null}));
    const m=await page(b,U,{viewport:{width:1200,height:760}},{mode:'free',src:'cam',track:'Attic',intro:false,countdown:false,stageOn:false,mapOn:true,vOn:false,cars:CS},true),P=[];for(const k of [0,1]){const p=await page(b,U,{viewport:{width:700,height:400}},{},true);await p.addInitScript(sim.phone,[k,T0]);await p.reload();await p.waitForTimeout(800);P.push(p)}
    const L=await m.evaluate(()=>{const M=__rclt.map._,S=window.__sim=new M.Demo(M.samples,{W:320}),D=JSON.parse(JSON.stringify(S.D));D.mt={pit:null,e:S.cams.map(c=>c.pts.map(p=>[...p]))};__ev('designs').Attic=D;__ev('save();saveDesigns()');document.querySelector('#lkCamHost').onclick();document.querySelector('#secHostBtn').onclick();return S.G.L});await m.waitForTimeout(1500);
    const code=await m.evaluate(()=>{const c=JSON.parse(localStorage.getItem('rclt_cfg'));return [c.lkCam,c.lkSec]});for(const k of [0,1])await P[k].evaluate(c=>{document.querySelector('#secIn').value=c;document.querySelector('#secJoinBtn').onclick()},code[k]);await m.waitForTimeout(4000);
    const world=w=>Promise.all(P.map(p=>p.evaluate(w=>localStorage.setItem('world',JSON.stringify(w)),w)));await m.evaluate(()=>document.querySelector('#mapSetup').onclick());await m.waitForTimeout(5000);
    ok((await m.evaluate(()=>__rclt.map.speed())).every(s=>s&&s.phone),'both phones look for the cars themselves');await m.click('#mapMode [data-tab="cars"]');
    for(let i=0;i<4;i++){const w=[null,null,null,null];w[i]={s0:L*.2,v:0};await world(w);await m.waitForTimeout(700);await m.click(`#mapMode [data-car="${i}"]`);await m.waitForTimeout(1900);const t=await m.textContent('#mapMode .msg');ok(/ seen\. Now drive/.test(t),`${CS[i].name} learned`)}
    await world([]);await m.waitForTimeout(400);await m.click('#mapMode [data-tab="drive"]');const at=(Date.now()-T0)/1000,w=[0,1,2,3].map(i=>({s0:L*(1-i*.2)-(170+i*3)*at,v:170+i*3}));await world(w);await m.waitForTimeout(2500);
    let r=await m.evaluate(sim.compare,[w,T0,5000]);ok(r.miss<=2&&r.cm<5,`4 driving cars: ${r.cm} cm from their true place, unseen ${r.miss}%, places ${r.sp.map(s=>s.late).join(' and ')} ms old, ${r.sp.map(s=>s.fps).join(' and ')} a second`);
    for(const p of P)await p.evaluate(async()=>{const s=__ev('camSend').call.peerConnection.getSenders().find(s=>s.track&&s.track.kind==='video'),q=s.getParameters();q.encodings[0].scaleResolutionDownBy=2.37;await s.setParameters(q)});
    await P[0].evaluate(()=>Object.defineProperty(__ev('camSend'),'eye',{get:()=>null,set(){}}));await m.waitForTimeout(2000);r=await m.evaluate(sim.compare,[w,T0,4000]);ok(!r.sp[0].phone&&r.sp[1].phone&&r.miss<=5&&r.cm<12,`phone 1 sends no places and both videos shrink: its video is used, ${r.cm} cm, unseen ${r.miss}%`);
    await P[1].evaluate(()=>{const C=__sim.cams[1].c,c=document.createElement('canvas');c.width=C.height;c.height=C.width;const x=c.getContext('2d');setInterval(()=>{x.setTransform(0,1,-1,0,c.width,0);x.drawImage(C,0,0)},33);const t=c.captureStream(30).getVideoTracks()[0],v=document.querySelector('video');__ev('camSend').call.peerConnection.getSenders().find(s=>s.track&&s.track.kind==='video').replaceTrack(t);v.srcObject=new MediaStream([t]);v.play()});
    await m.waitForTimeout(3500);ok(/camera 2 was turned/.test(await m.textContent('#mapMode .msg')),'a phone that was turned is noticed');const E=[m,...P].flatMap(p=>p.errors);ok(!E.length,'no page errors '+E.join('; '));for(const p of [m,...P])await p.context().close();ps.close()},
  /* the laptop sets the zoom of camera 2: the phone does it, or starts again when its running camera doesn't take it, and says so when a setting is refused */
  async zoomout(b,U){let ps=null;try{const express=require('express'),{ExpressPeerServer}=require('peer'),app=express();ps=app.listen(9000,'127.0.0.1');app.use('/',ExpressPeerServer(ps,{path:'/'}))}catch(e){console.log('  - skipped: npm install in tests/ first');return}
    const m=await page(b,U,{viewport:{width:1200,height:760}},{mode:'free',src:'cam',track:'Attic',intro:false,mapOn:true,vOn:false,cars:[]}),c=await page(b,U,{},{});await c.evaluate(()=>{localStorage.setItem('camzoom','1.7');localStorage.setItem('zstuck','1')});await c.reload();
    await m.evaluate(()=>localStorage.setItem('rclt_designs',JSON.stringify({Attic:{w:240,h:140,width:20,pts:[[50,40],[190,40],[190,100],[50,100]],sf:.05,dir:1}})));await m.reload();await m.waitForTimeout(1000);
    await m.evaluate(()=>document.querySelector('#secHostBtn').onclick());await m.waitForTimeout(1500);const code=await m.evaluate(()=>JSON.parse(localStorage.getItem('rclt_cfg')).lkSec);await c.waitForTimeout(8000);await c.evaluate(k=>{document.querySelector('#secIn').value=k;document.querySelector('#secJoinBtn').onclick()},code);await m.waitForTimeout(5000);
    await m.evaluate(()=>__rclt.map.open('c1'));await m.waitForSelector('#mapMode [data-z1]',{timeout:15000});ok(/Zoom 1\.7×/.test(await m.textContent('#mapMode [data-pic]')),'the laptop sees that camera 2 is zoomed in');
    await m.click('#mapMode [data-more]');await m.click('#mapMode [data-lit]');await m.waitForFunction(()=>/did not take/.test(document.querySelector('#mapMode .msg').textContent),null,{timeout:9000});ok(/no light here/.test(await m.textContent('#mapMode .msg')),'a refused setting is told: '+await m.textContent('#mapMode .msg'));
    const r=await m.evaluate(()=>__rclt.map.ask({do:'zoom1',camera:2}));ok(r.ok&&/^Zoom 1\.0×/.test(r.cameras[1].shows)&&r.cameras[1].picture,'zoomed out from the laptop, also when the running camera did not take it: '+r.cameras[1].shows+' '+r.say);
    ok(!(await m.evaluate(()=>__rclt.map.ask({do:'go'}))).ok,'only set-up words are taken');ok(![m,c].some(p=>p.errors.length),'no page errors '+[m,c].flatMap(p=>p.errors).join('; '));for(const p of [m,c])await p.context().close();ps.close()},
  /* camera 2 as a real paired device: the map takes over its picture and gives it back */
  async mappair(b,U){let ps=null;try{const express=require('express'),{ExpressPeerServer}=require('peer'),app=express();ps=app.listen(9000,'127.0.0.1');app.use('/',ExpressPeerServer(ps,{path:'/'}))}catch(e){console.log('  - skipped: npm install in tests/ first');return}
    const m=await page(b,U,{viewport:{width:1200,height:760}},{mode:'free',src:'cam',track:'Attic',intro:false,mapOn:true,vOn:false,cars:[{name:'Red',color:'#e53935',mk:[2,.1,-.3]}]}),c=await page(b,U,{},{});
    await m.evaluate(()=>localStorage.setItem('rclt_designs',JSON.stringify({Attic:{w:240,h:140,width:20,pts:[[50,40],[190,40],[190,100],[50,100]],sf:.05,dir:1,sec:.5,mt:{e:[0,1].map(()=>[[.1,.1,0,0],[.9,.1,240,0],[.9,.9,240,140],[.1,.9,0,140]])}}})));await m.reload();await m.waitForTimeout(1200);
    await m.evaluate(()=>document.querySelector('#secHostBtn').onclick());await m.waitForTimeout(1500);const code=await m.evaluate(()=>JSON.parse(localStorage.getItem('rclt_cfg')).lkSec);await c.evaluate(k=>{document.querySelector('#secIn').value=k;document.querySelector('#secJoinBtn').onclick()},code);await m.waitForTimeout(6000);
    const line=()=>m.evaluate(()=>{const v=document.querySelector('#cam2f').contentDocument.querySelector('#video');return !!v.srcObject&&v.videoWidth>100});ok(await line(),'camera 2 is connected and films its line');
    await m.evaluate(()=>document.querySelector('#mapSetup').onclick());await m.waitForTimeout(3500);ok(await m.evaluate(()=>__rclt.map.seen().every(Boolean)&&__rclt.map._.E.every(e=>e.W===640)),'the map gets both pictures');ok(!await line(),'the line camera rests meanwhile');await m.click('#mapMode [data-tab="c1"]');await m.waitForTimeout(1500);const how=await m.textContent('#mapMode [data-pic]');ok(/\d+ × \d+/.test(how),`the laptop shows how camera 2 films: ${how}`);await m.click('#mapMode [data-tab="drive"]');
    await m.click('#mapMode [data-x]');await m.waitForTimeout(3000);ok(await line(),'closed: camera 2 films its line again');
    await m.click('#start',{force:true});await m.waitForTimeout(4000);ok(await m.evaluate(()=>!!__rclt.R&&__rclt.R.mt&&__rclt.map.seen().every(Boolean)),'a session uses both pictures');
    ok(!m.errors.length&&!c.errors.length,'no page errors '+[...m.errors,...c.errors].join('; '));await m.context().close();await c.context().close();ps.close()},
  /* two camera phones: they come back by themselves after the main device reloads, and restart when it asks */
  async phones(b,U){let ps=null;try{const express=require('express'),{ExpressPeerServer}=require('peer'),app=express();ps=app.listen(9000,'127.0.0.1');app.use('/',ExpressPeerServer(ps,{path:'/'}))}catch(e){console.log('  - skipped: npm install in tests/ first');return}
    const m=await page(b,U,{viewport:{width:1200,height:760}},{mode:'free',src:'cam',track:'Attic',intro:false,vOn:false}),A=await page(b,U,{},{}),B=await page(b,U,{},{}),C=()=>m.evaluate(()=>{const c=JSON.parse(localStorage.getItem('rclt_cfg'));return [c.lkCam,c.lkSec]});
    await m.evaluate(()=>{document.querySelector('#lkCamHost').onclick();document.querySelector('#secHostBtn').onclick()});await m.waitForTimeout(1500);const codes=await C();
    for(const [p,k,i] of [[A,codes[0],0],[B,codes[1],1]])await p.evaluate(k=>{document.querySelector('#secIn').value=k;document.querySelector('#secJoinBtn').onclick()},k);
    const st=()=>m.evaluate(()=>document.querySelector('#phonesState').textContent),both=async s=>{for(let n=0;n<s*4;n++){if(await st()==='Phone 1: connected · Phone 2: connected')return true;await m.waitForTimeout(250)}return false};
    ok(await both(12),'both phones are connected');await A.evaluate(()=>window.__old=1);await B.evaluate(()=>window.__old=1);
    await m.reload();ok(await both(30),'the main device reloads: both come back by themselves');ok((await C()).join()===codes.join(),'with the same codes');ok(await A.evaluate(()=>window.__old===1),'the phones did not have to restart for that');
    ok(await m.evaluate(()=>document.querySelector('#connBtn').className.includes('ok')),'the button at the top is green with both phones there');await m.evaluate(()=>document.querySelector('#phonesGo').onclick());await m.waitForTimeout(3000);
    ok(await both(30),'Refresh phones: both are back');ok(!(await A.evaluate(()=>window.__old))&&!(await B.evaluate(()=>window.__old)),'and both restarted');ok((await C()).join()===codes.join(),'still the same codes');
    /* both phones stand next to each other under Connect, and one of them can be paired again on its own */
    await m.evaluate(()=>{const c=document.querySelector('#conn');if(c.hidden)document.querySelector('#connBtn').click();document.querySelector('#linkCard').open=true;document.querySelector('[data-recipe=lapcam]').click()});await m.waitForTimeout(1700);
    const two=await m.evaluate(()=>{const v=e=>!!e&&!!e.offsetParent,q=s=>document.querySelector(s),r=s=>q(s).getBoundingClientRect(),x=q('#linkCard').innerText;return {side:Math.abs(r('#lkCamCode').top-r('#secCode').top)<3,see:v(q('#lkCamCode'))&&v(q('#secCode'))&&v(q('[data-again="1"]'))&&v(q('[data-again="2"]')),old:/sector/i.test(x),three:v(q('#sec3HostBtn')),st:[q('#lkCamState').textContent,q('#secState').textContent]}});
    if(process.env.SHOT)await m.screenshot({path:process.env.SHOT});ok(two.side&&two.see&&!two.old&&!two.three,'phone 1 and 2 side by side, no sectors, no third phone: '+JSON.stringify(two));
    await B.evaluate(()=>window.__old=1);await A.evaluate(()=>window.__old=1);await m.click('[data-again="2"]');await m.waitForTimeout(3000);ok(await both(30)&&!(await B.evaluate(()=>window.__old))&&await A.evaluate(()=>window.__old===1)&&(await C()).join()===codes.join(),'Pair again for phone 2: back with the same code, phone 1 left alone');
    ok(await A.evaluate(()=>document.querySelector('#csTitle').textContent)==='Camera 1'&&await B.evaluate(()=>document.querySelector('#csTitle').textContent)==='Camera 2','each as the same camera');
    ok(![m,A,B].some(p=>p.errors.length),'no page errors '+[m,A,B].flatMap(p=>p.errors).join('; '));for(const p of [m,A,B])await p.context().close();ps.close()},
  /* the tyre change game: its rules, the practice screen, and the pit stop with 1 and 2 simulated car controllers */
  async tyre(b,U){const p=await page(b,U,{viewport:{width:1280,height:800}},{mode:'free',src:'tap',cars:CARS,tg:{on:true,wheels:2,level:1}});
    /* players who react 0.2 s late on what the screen shows, on every level */
    const sim=await p.evaluate(()=>{const out={};for(const level of [0,1,2])for(const style of ['good','mash','idle']){const T=[];for(let n=0;n<40;n++){const S=new __rclt.tyre.Sim({level,wheels:2,picks:4}),Q=[];let g=0,s=0,t=0;for(;t<55&&S.ph!=='done';t+=.05){Q.push({s,ph:S.ph,mid:S.mid,x:S.x,tq:S.tq,z:S.z0+S.L.zone/2,jam:S.jam,stun:S.miss,armed:S.armed,pk:S.pk});const v=Q.length>4?Q.shift():Q[0];
        const m=v.stun||Math.abs(v.x)>S.L.tol*.8;
        if(style==='good'){if(v.ph==='undo'||v.ph==='place')s=Math.max(-1,Math.min(1,v.s-v.x/1.15));if(v.ph==='undo')g=v.stun||!v.armed||(m&&!g)?0:.8;else if(v.ph==='place')g=m?0:-.6;else if(v.ph==='tight')g=v.tq+.13<v.z?-.6:0;else if(v.ph==='jack')g=v.armed&&v.pk<.85?1:0;else g=v.ph==='go'||v.ph==='pick'&&v.armed?1:0}
        else if(style==='mash'){s=0;g=t%1<.3?0:v.ph==='place'||v.ph==='tight'?-1:1}
        for(let k=0;k<5;k++)S.step(.01,g,s)}T.push(S.ph==='done'?t:99)}T.sort((a,b)=>a-b);out[style+level]=T[20]}return out});
    console.log('    seconds (middle of 40):',JSON.stringify(sim));
    ok([0,1,2].every(l=>sim['good'+l]>4&&sim['good'+l]<30),'a careful player finishes a stop with 2 wheels in 4 to 30 s on every level');
    ok([0,1,2].every(l=>sim['mash'+l]===99),'only squeezing the trigger, without steering, never puts a wheel on');ok(sim.idle1===99,'doing nothing never finishes');
    const back=await p.evaluate(()=>[0,1,2].map(level=>{const S=new __rclt.tyre.Sim({level,wheels:1}),run=(g,f)=>{let n=0;while(!f()&&n++<900)S.step(.01,g,0)};S.go('tight');run(-1,()=>S.tq>=1);run(0,()=>S.pt>9);const stay=S.ph;run(1,()=>S.tq<S.z0+S.L.zone*.7);const good=S.say()[0];S.step(.01,0,0);return [stay,good,S.ph,S.jams].join()}));
    ok(back.every(x=>x==='tight,Let go!,drop,1'),'too tight: pull back into the green, let go, done '+back[1]);
    const parts=await p.evaluate(()=>{const S=new __rclt.tyre.Sim({level:1,wheels:1,picks:4}),run=(g,s,t)=>{for(let i=0;i<t*100;i++)S.step(.01,g,s)},o={};
      const E=new __rclt.tyre.Sim({level:1,wheels:1}),go=(g,t)=>{for(let i=0;i<Math.round(t*100);i++)E.step(.01,g,0)};go(0,1.95);o.timer=E.ph;const F=new __rclt.tyre.Sim({level:1,wheels:1});for(let i=0;i<240;i++)F.step(.01,i>120&&i<140?1:0,0);o.lost=F.ph+F.early+F.h;for(let i=0;i<40;i++)F.step(.01,0,0);o.after=F.ph;
      S.go('jack');run(1,0,1);o.held=S.h;run(0,0,.1);run(1,0,.2);run(0,0,.1);run(1,0,.2);run(0,0,.1);o.two=S.ph;run(1,0,.5);o.up=S.ph;run(1,1,1);o.keep=S.ph;run(0,-1,.2);o.left=S.pick;run(0,1,.2);o.right=S.pick;run(1,1,.05);o.took=S.ph;
      S.go('lights');run(0,0,.2);run(1,0,.2);o.early=S.early;run(1,0,4);o.wait=S.ph;run(0,0,4);o.green=S.ph+S.free;run(0,0,.3);run(1,0,.05);o.end=S.ph;o.react=S.react>4&&S.react<5||S.react;return o});
    ok(parts.timer==='jack'&&parts.lost==='set10'&&parts.after==='jack','the car drives in, 1 s timer, pumping too early makes it 0.8 s longer');
    ok(parts.held===0&&parts.two==='jack'&&parts.up==='pick','three full pulls lift the car, a trigger that was already pulled does nothing');
    ok(parts.keep==='pick'&&parts.left===0&&parts.right===3&&parts.took==='undo','steering points at a tyre, a new pull takes it');
    ok(parts.early===1&&parts.wait==='lights'&&parts.green==='gotrue'&&parts.end==='done','too early starts the wait again, green only with the trigger let go, a pull drives off '+JSON.stringify(parts));
    /* practice with the keyboard opens, plays and closes */
    await p.evaluate(()=>document.querySelector('.tgOpen').onclick());await p.click('[data-start]');await p.waitForTimeout(1700);await p.waitForTimeout(400);await p.keyboard.down('ArrowUp');await p.waitForTimeout(500);
    ok(/pull again|pull all the way|Too early/.test(await p.evaluate(()=>document.querySelector('.tgt').textContent)),'practice listens to the keys');await p.keyboard.up('ArrowUp');await p.keyboard.press('Escape');ok(!await p.$('#tyreGame'),'Escape closes it');
    await p.context().close();
    /* a pit stop: the page's own pit messages, with controllers that play */
    const q=await b.newContext({viewport:{width:1280,height:800}}).then(c=>c.newPage());q.errors=[];q.on('pageerror',e=>q.errors.push(e.message));
    await q.route(u=>u.pathname==='/',async r=>{const x=await r.fetch();r.fulfill({response:x,body:(await x.text()).replace('window.__rclt={','window.__ev=s=>eval(s);window.__rclt={')})});
    await q.addInitScript(c=>localStorage.setItem('rclt_cfg',c),JSON.stringify({mode:'free',src:'tap',countdown:false,introOn:false,stageOn:false,cars:CARS,tg:{on:true,wheels:1,level:0}}));await q.goto(U);await q.waitForTimeout(900);
    await q.click('#start');await q.waitForTimeout(1500);if(!await q.evaluate(()=>__rclt.R&&__rclt.R.t0!=null)){await q.evaluate(()=>{const R=__rclt.R;if(R&&R.stage)__ev('stageGo()')});await q.waitForTimeout(2500)}
    ok(await q.evaluate(()=>!!__rclt.R&&__rclt.R.t0!=null),'a session runs');
    await q.evaluate(()=>{const T=__rclt.tyre,st=window.__c={};window.__plug=(id,name,o)=>{let g=0,s=0;const Q=[];st[id]={held:true,play:true,...o};st[id].t=setInterval(()=>{const c=st[id];if(c.off)return;const el=[...document.querySelectorAll('.tgp')].find(e=>e.querySelector('.tgh span').textContent===name);
        Q.push(el?{t:el.querySelector('.tgt').textContent,l:el.querySelector('.st small').textContent}:{t:'',l:''});const v=Q.length>3?Q.shift():Q[0];
        if(c.play&&v.t){s=/◀/.test(v.t)?Math.max(-95,s-7):/▶/.test(v.t)?Math.min(95,s+7):s;g=/Undoing|Now pull|Pull back/.test(v.t)?70:/Now push|Hold|Not tight/.test(v.t)?-60:/all the way|take it|GO! Pull/.test(v.t)?100:0}else{g=0;s=0}
        T.feed(id,g,s,{name:'Box '+name,color:'#e53935',app:name,held:c.held&&T.holds(id)})},50)}});
    const stop=(n,need=2000)=>q.evaluate(([n,need])=>{const t=performance.now();__ev(`pitMsg({k:'in',car:'${n}',t:${t-900},lp:0},0)`);__ev(`pitMsg({k:'lock',car:'${n}',box:0,t:${t},need:${need},base:2000,fit:96},0)`)},[n,need]);
    const st=n=>q.evaluate(n=>{const c=__rclt.R.cars.find(c=>c.name===n),S=c.pitS;return {ph:S&&S.ph,tg:!!(S&&S.tg),need:S&&S.need,pen:c.pen||0,pits:c.pits||[],h1:__rclt.tyre.holds(1),h2:__rclt.tyre.holds(2),n:document.querySelectorAll('.tgp').length}},n);
    const till=async(f,ms)=>{const t=Date.now();while(Date.now()-t<ms){if(await f())return true;await q.waitForTimeout(80)}return false};
    const msg=(k,n,x='')=>q.evaluate(([k,n,x])=>__ev(`pitMsg({k:'${k}',car:'${n}',t:performance.now()${x}},0)`),[k,n,x]);
    await stop('Red');await q.waitForTimeout(2400);let s=await st('Red');ok(s.ph==='go'&&!s.n,'without a controller the normal countdown counts');await msg('out','Red',",stop:1,need:2000,lane:4000,vmax:10");
    await q.evaluate(()=>{__plug(1,'Red',{});__plug(2,'Blue',{})});await q.waitForTimeout(200);ok(!(await st('Red')).h1,'no hold outside a stop');
    await stop('Red');await q.waitForTimeout(2600);await msg('go','Red');s=await st('Red');ok(s.tg&&s.ph==='lock'&&s.h1&&!s.h2,'the game runs, only that car is held, the camera\'s GO waits');
    await stop('Blue',3200);await q.waitForTimeout(500);s=await st('Blue');ok(s.n===2&&s.h2,'two cars play side by side');await q.waitForTimeout(700);if(process.env.SHOT)await q.screenshot({path:process.env.SHOT});
    ok(await till(async()=>(await st('Red')).ph==='go',30000),'Red gets GO when the wheel is on');s=await st('Red');ok(!s.h1&&s.need>2600,`Red is free again after ${s.need} ms`);
    ok(await till(async()=>(await st('Blue')).ph==='go',30000),'Blue too');await msg('out','Red',",stop:1,need:2000,lane:9000,vmax:10");await msg('out','Blue',",stop:1,need:3200,lane:9000,vmax:10");s=await st('Red');ok(s.pits.at(-1).stop>2600&&!s.pen,'the pit result shows the real stop, no penalty');
    /* with race events on, the tyre that was taken counts, and the cards tell what it does */
    await q.evaluate(()=>__ev("R.cfg.ev=evCfg({});R.cfg.ev.on=true;R.cfg.mode='laps';evInit()"));await stop('Red');ok(await till(()=>q.evaluate(()=>!!document.querySelector('.tgy:not([hidden]) li.sel')),9000),'the tyres show');
    const cards=await q.evaluate(()=>[...document.querySelectorAll('.tgy li')].map(e=>e.innerText.replace(/\s+/g,' ').trim()));if(process.env.SHOT)await q.screenshot({path:process.env.SHOT+'2.png'});ok(cards.length===4&&/Soft Up to 0.5 s a lap faster Worn after 4 laps/.test(cards[0])&&/Lasts longest: 11 laps/.test(cards[2]),'four tyres with pros and cons: '+cards.join(' | '));
    ok(await till(async()=>(await st('Red')).ph==='go',40000),'Red gets GO');const took=await q.evaluate(()=>__rclt.R.cars.find(c=>c.name==='Red').pitTy);await msg('out','Red',",stop:1,need:2000,lane:9000,vmax:10");const on=await q.evaluate(()=>__rclt.R.cars.find(c=>c.name==='Red').ty);ok('SMHW'.includes(took)&&on.k===took&&on.stops===1,'the car leaves on the tyre it took: '+took);await q.evaluate(()=>{__rclt.R.ev=null});await q.waitForTimeout(3300);
    /* everything that can break off lets the car go */
    await stop('Red');await q.waitForTimeout(500);ok((await st('Red')).h1,'held again');await q.evaluate(()=>{__c[1].off=true});await q.waitForTimeout(2300);s=await st('Red');ok(!s.h1&&!s.n&&s.ph==='go','controller gone: game off, normal countdown');await msg('lost','Red');
    await q.evaluate(()=>{__c[1].off=false;__c[1].held=false});await q.waitForTimeout(150);await stop('Red');await q.waitForTimeout(2300);s=await st('Red');ok(!s.h1&&!s.n&&s.ph==='go','a box that can\'t hold the car: no game');await msg('lost','Red');
    await q.evaluate(()=>{__c[1].held=true;__c[1].play=false});await stop('Red');await q.waitForTimeout(500);await msg('lost','Red');ok((await st('Red')).h1,'camera loses the car: the driver may finish');await msg('out','Red',",stop:1,need:2000,lane:4000,vmax:10");s=await st('Red');ok(!s.h1&&s.pen===2000,'driving off before the wheels are on: free, 2 s penalty');
    await stop('Red');await q.waitForTimeout(400);await q.evaluate(()=>{__rclt.R.over=true});ok(!(await st('Red')).h1,'race over: free');await q.evaluate(()=>{__rclt.R.over=false});await q.waitForTimeout(300);
    ok(!q.errors.length,'no page errors '+q.errors.join('; '));await q.context().close()},
  /* phone = main, laptop = screen; the laptop opens and works the phone's camera setup */
  async remote(b,U){let ps=null;try{const express=require('express'),{ExpressPeerServer}=require('peer'),app=express();ps=app.listen(9000,'127.0.0.1');app.use('/',ExpressPeerServer(ps,{path:'/'}))}catch(e){console.log('  - skipped: npm install in tests/ first');return}
    const ph=await page(b,U,{viewport:{width:412,height:915},isMobile:true,hasTouch:true},{mode:'free',src:'cam',cars:CARS});
    const lp=await page(b,U,{viewport:{width:1280,height:800}},{});
    await ph.evaluate(()=>document.querySelector('#lkHost').onclick());await ph.waitForTimeout(2500);
    const code=await ph.evaluate(()=>JSON.parse(localStorage.getItem('rclt_cfg')).lkCode);ok(!!code,'phone shows a code');
    await lp.evaluate(c=>{document.querySelector('#scrIn').value=c;document.querySelector('#scrJoin').click()},code);await lp.waitForTimeout(4000);
    ok(await lp.evaluate(()=>document.querySelector('.view.on')?.id)==='remote','laptop is the remote screen');
    await lp.click('#rmCamSet');await lp.waitForTimeout(5000);
    ok(await ph.evaluate(()=>document.querySelector('.view.on')?.id)==='cam','phone opened its camera setup');
    const fr=lp.frameLocator('#rsFrame'),ib=await fr.locator('#rsImg').boundingBox();ok(!!ib&&ib.width>400,'laptop shows the phone picture big');
    if(ib){await lp.mouse.move(ib.x+ib.width*.08,ib.y+ib.height*.5);await lp.mouse.down();for(let k=1;k<=10;k++){await lp.mouse.move(ib.x+ib.width*(.08+.012*k),ib.y+ib.height*(.5-.02*k));await lp.waitForTimeout(40)}await lp.mouse.up();await lp.waitForTimeout(800)}
    const L=await ph.evaluate(()=>Object.values(JSON.parse(localStorage.getItem('rclt_tracks')||'{}')).map(v=>[v.ax,v.ay]));ok(L.some(([x,y])=>Math.abs(x-.2)<.02&&Math.abs(y-.3)<.02),'dragging on the laptop moved the finish line on the phone');
    await fr.locator('#cam button:visible',{hasText:/Next/}).first().click();await lp.waitForTimeout(3500);
    ok(/Step 2 of 3/.test(await ph.evaluate(()=>document.querySelector('#cam').innerText)),'Next on the laptop moved the phone to step 2');
    await lp.click('#rsDone');ok(!ph.errors.length&&!lp.errors.length,'no page errors '+[...ph.errors,...lp.errors].join('; '));
    await ph.context().close();await lp.context().close();ps.close()}};

(async()=>{const port=+process.env.PORT||8790,srv=await serve(port),U=`http://127.0.0.1:${port}/`,launch=()=>chromium.launch({executablePath:process.env.CHROMIUM||undefined}); // a fresh browser for each test: one browser through the whole list crashed near the end
  const want=process.argv.slice(2).length?process.argv.slice(2):Object.keys(T);
  for(const k of want){console.log(k);const b=await launch();try{await T[k](b,U)}catch(e){ok(false,k+' crashed: '+e.message.split('\n')[0])}await b.close().catch(()=>{})}
  srv.close();console.log(fails?`${fails} failed`:'all passed');process.exit(fails?1:0)})();
