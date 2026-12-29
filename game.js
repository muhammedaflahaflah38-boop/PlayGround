(() => {
  'use strict';
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const mapCanvas = document.getElementById('map');
  const mapCtx = mapCanvas.getContext('2d');
  const $ = id => document.getElementById(id);
  const ui = {speed:$('speed'),gear:$('gear'),timer:$('timer'),best:$('bestTime'),lap:$('lapValue'),progress:$('progress'),throttle:$('throttle'),overlay:$('overlay'),title:$('dialogTitle'),copy:$('dialogCopy'),start:$('startBtn'),toast:$('toast'),sound:$('soundBtn')};
  let W=0,H=0,dpr=1, mapW=0,mapH=0;
  const roadWidth=198, shoulderWidth=246;
  const controls=[{x:500,y:250},{x:1040,y:250},{x:1390,y:320},{x:1530,y:570},{x:1500,y:850},{x:1320,y:1100},{x:1050,y:1260},{x:700,y:1270},{x:430,y:1160},{x:230,y:930},{x:190,y:650},{x:250,y:410}];
  const path=[];
  function catmull(p0,p1,p2,p3,t){const t2=t*t,t3=t2*t;return{x:.5*((2*p1.x)+(-p0.x+p2.x)*t+(2*p0.x-5*p1.x+4*p2.x-p3.x)*t2+(-p0.x+3*p1.x-3*p2.x+p3.x)*t3),y:.5*((2*p1.y)+(-p0.y+p2.y)*t+(2*p0.y-5*p1.y+4*p2.y-p3.y)*t2+(-p0.y+3*p1.y-3*p2.y+p3.y)*t3)}}
  for(let i=0;i<controls.length;i++){for(let j=0;j<20;j++){path.push(catmull(controls[(i-1+controls.length)%controls.length],controls[i],controls[(i+1)%controls.length],controls[(i+2)%controls.length],j/20));}}
  const pathLen=path.length;
  const segmentLengths=[];let totalLength=0;
  for(let i=0;i<pathLen;i++){const a=path[i],b=path[(i+1)%pathLen],d=Math.hypot(b.x-a.x,b.y-a.y);segmentLengths.push(d);totalLength+=d;}
  const trackBounds={minX:100,minY:130,maxX:1630,maxY:1380};
  const trees=[];
  let seed=8123;function rand(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;}
  for(let i=0;i<pathLen;i+=4){if(rand()<.69){const p=path[i],next=path[(i+1)%pathLen],a=Math.atan2(next.y-p.y,next.x-p.x),side=rand()<.5?-1:1,dist=shoulderWidth/2+65+rand()*120;trees.push({x:p.x+Math.cos(a+Math.PI/2)*side*dist,y:p.y+Math.sin(a+Math.PI/2)*side*dist,r:10+rand()*18,tone:rand()});}}
  const car={x:path[0].x,y:path[0].y,vx:0,vy:0,angle:Math.atan2(path[1].y-path[0].y,path[1].x-path[0].x),steer:0};
  let ai=[.22,.47,.72].map((p,i)=>({p:p*pathLen,speed:175+i*10,color:['#e46f48','#718cf0','#d3c856'][i],id:i}));
  let input={up:false,down:false,left:false,right:false,brake:false};
  let running=false,finished=false,elapsed=0,lap=1,lastIndex=0,lapStart=0,bestLap=Number(localStorage.getItem('apex-best-lap')||0),toastTimer=0,shake=0,soundOn=false,audio=null,engineOsc=null,engineGain=null;
  const particles=[];
  let lastFrame=performance.now();
  function resize(){dpr=Math.min(devicePixelRatio||1,2);W=innerWidth;H=innerHeight;canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);canvas.style.width=W+'px';canvas.style.height=H+'px';ctx.setTransform(dpr,0,0,dpr,0,0);const r=mapCanvas.getBoundingClientRect();mapW=Math.max(1,r.width);mapH=Math.max(1,r.height);mapCanvas.width=Math.round(mapW*dpr);mapCanvas.height=Math.round(mapH*dpr);mapCtx.setTransform(dpr,0,0,dpr,0,0);drawMap();}
  addEventListener('resize',resize);resize();
  function pathPosition(index){const i=((Math.floor(index)%pathLen)+pathLen)%pathLen,t=index-Math.floor(index),a=path[i],b=path[(i+1)%pathLen];return{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,angle:Math.atan2(b.y-a.y,b.x-a.x)};}
  function nearestPoint(x,y){let best={distance:Infinity,index:0,angle:0};for(let i=0;i<pathLen;i+=2){const a=path[i],b=path[(i+1)%pathLen],dx=b.x-a.x,dy=b.y-a.y,den=dx*dx+dy*dy,t=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/den)),px=a.x+dx*t,py=a.y+dy*t,d=Math.hypot(x-px,y-py);if(d<best.distance)best={distance:d,index:i+t*2,angle:Math.atan2(dy,dx)};}return best;}
  function worldPoint(i,side,offset){const p=pathPosition(i),n=p.angle+Math.PI/2;return{x:p.x+Math.cos(n)*side*offset,y:p.y+Math.sin(n)*side*offset};}
  function drawPathLine(width,color){ctx.beginPath();ctx.moveTo(path[0].x,path[0].y);for(let i=1;i<pathLen;i++)ctx.lineTo(path[i].x,path[i].y);ctx.closePath();ctx.lineJoin='round';ctx.lineCap='round';ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();}
  function drawWorld(now){
    const camX=car.x,camY=car.y+42;
    ctx.save();ctx.translate(W/2-camX,H/2-camY);ctx.fillStyle='#182a26';ctx.fillRect(-600,-600,3000,2600);
    // Quiet, finely textured infield
    for(let i=0;i<300;i++){const x=((i*197+91)%1900)-120,y=((i*131+47)%1760)-100;ctx.fillStyle=i%3===0?'rgba(181,202,136,.045)':'rgba(0,0,0,.045)';ctx.fillRect(x,y,1.5+(i%4),1.5+(i%4));}
    // Track shoulder, racing surface and edge lines
    drawPathLine(shoulderWidth+8,'#111a1a');drawPathLine(shoulderWidth,'#c7c3a9');drawPathLine(roadWidth+24,'#252b2a');drawPathLine(roadWidth,'#323735');drawPathLine(roadWidth-4,'#353a37');
    // Subtle lane dashes
    ctx.save();ctx.setLineDash([14,25]);drawPathLine(2,'rgba(215,218,202,.22)');ctx.restore();
    // Red and bone-white rumble strips
    for(let i=0;i<pathLen;i+=3){const p=path[i],q=path[(i+2)%pathLen],a=pathPosition(i).angle;for(const side of [-1,1]){const off=roadWidth/2+10,n=a+Math.PI/2,x=p.x+Math.cos(n)*side*off,y=p.y+Math.sin(n)*side*off,x2=q.x+Math.cos(n)*side*off,y2=q.y+Math.sin(n)*side*off;ctx.strokeStyle=(Math.floor(i/3)%2===0)?'#dc694d':'#e5dfc6';ctx.lineWidth=9;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x2,y2);ctx.stroke();}}
    // Trees and circuit lamps
    for(let i=0;i<trees.length;i++){const t=trees[i];ctx.fillStyle='rgba(0,0,0,.22)';ctx.beginPath();ctx.ellipse(t.x+9,t.y+12,t.r*1.12,t.r*.7,0,0,Math.PI*2);ctx.fill();ctx.fillStyle=t.tone>.5?'#30473d':'#263d35';ctx.beginPath();ctx.arc(t.x,t.y,t.r,0,Math.PI*2);ctx.fill();ctx.fillStyle='rgba(116,152,112,.13)';ctx.beginPath();ctx.arc(t.x-t.r*.28,t.y-t.r*.3,t.r*.45,0,Math.PI*2);ctx.fill();}
    drawStartLine();
    for(const rival of ai){const p=pathPosition(rival.p);drawCar(p.x,p.y,p.angle,rival.color,false);}
    drawCar(car.x,car.y,car.angle,'#d7ff3f',true);
    drawHeadlights();
    ctx.restore();
  }
  function drawStartLine(){const p=path[0],a=pathPosition(0).angle,n=a+Math.PI/2,half=roadWidth/2;ctx.save();ctx.translate(p.x,p.y);ctx.rotate(a);const sq=12;for(let row=0;row<2;row++)for(let col=0;col<Math.ceil(roadWidth/(sq*2));col++){ctx.fillStyle=(row+col)%2?'#101515':'#f1f0df';ctx.fillRect(-sq+col*sq*2,-half+row*sq,sq,sq);}ctx.restore();}
  function drawCar(x,y,angle,color,player){ctx.save();ctx.translate(x,y);ctx.rotate(angle);if(player){ctx.shadowColor='rgba(216,255,62,.32)';ctx.shadowBlur=22;}ctx.fillStyle='rgba(0,0,0,.48)';ctx.beginPath();ctx.ellipse(2,9,25,14,0,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;
    ctx.fillStyle='#101414';ctx.fillRect(-16,-18,8,11);ctx.fillRect(8,-18,8,11);ctx.fillRect(-16,9,8,11);ctx.fillRect(8,9,8,11);
    ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(-12,-22);ctx.quadraticCurveTo(-15,-19,-15,-9);ctx.lineTo(-14,14);ctx.quadraticCurveTo(-13,21,-8,22);ctx.lineTo(8,22);ctx.quadraticCurveTo(13,20,14,14);ctx.lineTo(15,-9);ctx.quadraticCurveTo(14,-19,10,-22);ctx.closePath();ctx.fill();
    ctx.fillStyle=player?'#29342d':'rgba(17,29,35,.88)';ctx.beginPath();ctx.moveTo(-10,-12);ctx.lineTo(-8,-18);ctx.quadraticCurveTo(0,-21,8,-18);ctx.lineTo(11,-11);ctx.lineTo(10,-2);ctx.lineTo(-10,-2);ctx.closePath();ctx.fill();ctx.fillStyle='rgba(204,231,225,.2)';ctx.fillRect(-8,-16,16,2);
    ctx.fillStyle=player?'#f5f2d1':'#fff1c8';ctx.fillRect(-11,-22,5,2);ctx.fillRect(6,-22,5,2);ctx.fillStyle='#ed5948';ctx.fillRect(-11,18,5,2);ctx.fillRect(6,18,5,2);ctx.fillStyle='rgba(255,255,255,.55)';ctx.fillRect(-1,-18,2,35);ctx.restore();}
  function drawHeadlights(){if(Math.abs(car.vx)+Math.abs(car.vy)<3)return;ctx.save();ctx.translate(car.x,car.y);ctx.rotate(car.angle);const g=ctx.createRadialGradient(0,-30,4,0,-160,190);g.addColorStop(0,'rgba(233,255,185,.11)');g.addColorStop(1,'rgba(233,255,185,0)');ctx.fillStyle=g;ctx.beginPath();ctx.moveTo(-10,-20);ctx.lineTo(-125,-240);ctx.lineTo(125,-240);ctx.lineTo(10,-20);ctx.fill();ctx.restore();}
  function drawMap(){if(!mapW||!mapH)return;mapCtx.clearRect(0,0,mapW,mapH);const pad=8,scale=Math.min((mapW-pad*2)/(trackBounds.maxX-trackBounds.minX),(mapH-pad*2)/(trackBounds.maxY-trackBounds.minY));mapCtx.save();mapCtx.translate((mapW-(trackBounds.maxX-trackBounds.minX)*scale)/2-trackBounds.minX*scale,(mapH-(trackBounds.maxY-trackBounds.minY)*scale)/2-trackBounds.minY*scale);mapCtx.beginPath();mapCtx.moveTo(path[0].x,path[0].y);for(const p of path)mapCtx.lineTo(p.x,p.y);mapCtx.closePath();mapCtx.strokeStyle='rgba(220,225,209,.16)';mapCtx.lineWidth=roadWidth*scale;mapCtx.lineJoin='round';mapCtx.stroke();mapCtx.strokeStyle='rgba(213,255,65,.66)';mapCtx.lineWidth=1.2;mapCtx.stroke();for(const rival of ai){const p=pathPosition(rival.p);mapCtx.fillStyle=rival.color;mapCtx.beginPath();mapCtx.arc(p.x,p.y,5/scale,0,Math.PI*2);mapCtx.fill();}mapCtx.fillStyle='#d8ff3e';mapCtx.shadowColor='#d8ff3e';mapCtx.shadowBlur=9;mapCtx.beginPath();mapCtx.arc(car.x,car.y,6/scale,0,Math.PI*2);mapCtx.fill();mapCtx.restore();}

  function formatTime(s){if(!isFinite(s)||s<=0)return'--:--.--';const m=Math.floor(s/60),sec=(s%60).toFixed(2).padStart(5,'0');return String(m).padStart(2,'0')+':'+sec;}
  function showToast(text){ui.toast.textContent=text;ui.toast.classList.add('show');toastTimer=1.8;}
  function startRace(){if(finished)resetRace();running=true;ui.overlay.classList.add('hidden');lastFrame=performance.now();}
  function resetRace(){car.x=path[0].x;car.y=path[0].y;car.vx=car.vy=0;car.angle=pathPosition(0).angle;car.steer=0;ai=[.22,.47,.72].map((p,i)=>({p:p*pathLen,speed:175+i*10,color:['#e46f48','#718cf0','#d3c856'][i],id:i}));elapsed=0;lap=1;lapStart=0;lastIndex=0;running=false;finished=false;particles.length=0;ui.lap.innerHTML='01 <span style="font-size:12px;color:#91a0a9">/ 03</span>';ui.progress.style.width='0%';ui.title.innerHTML='Own the<br><span>night shift.</span>';ui.copy.textContent='A quiet circuit, a tuned rear-wheel drive coupe, and three clean laps between you and the finish. Find your line. Stay on the tarmac.';ui.start.innerHTML='START ENGINE&nbsp;&nbsp; ↗';ui.overlay.classList.remove('hidden');syncHud(0,0);drawMap();}
  function finishRace(){running=false;finished=true;ui.title.innerHTML='Night shift<br><span>complete.</span>';ui.copy.textContent='Three laps in the books. Your best lap was '+formatTime(bestLap)+'. Reset and take another shot at a cleaner line.';ui.start.innerHTML='DRIVE AGAIN&nbsp;&nbsp; ↗';ui.overlay.classList.remove('hidden');}
  function syncHud(kmh,throttle){ui.speed.textContent=String(Math.round(kmh)).padStart(3,'0');ui.gear.textContent=kmh<2?'N':kmh<42?'1':kmh<78?'2':kmh<118?'3':kmh<158?'4':'5';ui.timer.textContent=formatTime(elapsed);ui.best.textContent=formatTime(bestLap);ui.throttle.style.height=Math.round(Math.min(1,throttle)*100)+'%';ui.lap.innerHTML=String(Math.min(lap,3)).padStart(2,'0')+' <span style="font-size:12px;color:#91a0a9">/ 03</span>';}
  function update(dt){if(!running)return;elapsed+=dt;const steer=(input.right?1:0)-(input.left?1:0),forwardX=Math.cos(car.angle),forwardY=Math.sin(car.angle),sideX=-forwardY,sideY=forwardX;
    let forwardSpeed=car.vx*forwardX+car.vy*forwardY,lateral=car.vx*sideX+car.vy*sideY;
    let throttle=(input.up?1:0)-(input.down?1:0);let accel=throttle*590;
    if(input.brake){const amount=Math.min(Math.abs(forwardSpeed),1250*dt);forwardSpeed-=Math.sign(forwardSpeed)*amount;}
    else if(input.down&&forwardSpeed>1){forwardSpeed-=Math.min(forwardSpeed,860*dt);accel=0;}
    else if(input.down&&forwardSpeed<=1)accel=-275;
    forwardSpeed+=accel*dt;
    const maxSpeed=690;if(forwardSpeed>maxSpeed)forwardSpeed=maxSpeed;if(forwardSpeed< -190)forwardSpeed=-190;
    forwardSpeed*=Math.max(0,1-(input.brake?1.6:.31)*dt);lateral*=Math.max(0,1-(input.brake?1.3:5.2)*dt);
    car.steer=steer;const grip=Math.min(1,Math.abs(forwardSpeed)/65);car.angle+=steer*2.15*grip*Math.sign(forwardSpeed||1)*dt;
    const fx=Math.cos(car.angle),fy=Math.sin(car.angle),sx=-fy,sy=fx;car.vx=fx*forwardSpeed+sx*lateral;car.vy=fy*forwardSpeed+sy*lateral;
    const near=nearestPoint(car.x,car.y);if(near.distance>roadWidth*.43){const slow=Math.min(5,1+(near.distance-roadWidth*.43)/35);car.vx*=Math.max(.35,1-slow*dt);car.vy*=Math.max(.35,1-slow*dt);if(near.distance>roadWidth*.72){const correction=Math.min(320,(near.distance-roadWidth*.72)*2.1)*dt;car.x+=(Math.cos(near.angle)-Math.cos(car.angle))*correction;car.y+=(Math.sin(near.angle)-Math.sin(car.angle))*correction;}}
    car.x+=car.vx*dt;car.y+=car.vy*dt;
    // AI traffic follows the racing line, leaving a moving target to chase.
    for(const rival of ai){rival.p=(rival.p+rival.speed*dt/((totalLength/pathLen)||1))%pathLen;const rp=pathPosition(rival.p),dx=car.x-rp.x,dy=car.y-rp.y,dist=Math.hypot(dx,dy);if(dist<36&&dist>0){const force=(36-dist)*.42;car.vx+=dx/dist*force;car.vy+=dy/dist*force;shake=Math.max(shake,.12);}}
    const current=nearestPoint(car.x,car.y).index;
    if(lastIndex>pathLen*.88&&current<pathLen*.12&&lap>=1){const lapTime=elapsed-lapStart;lapStart=elapsed;if(lapTime>8){if(!bestLap||lapTime<bestLap){bestLap=lapTime;localStorage.setItem('apex-best-lap',String(bestLap));showToast('PERSONAL BEST  /  '+formatTime(lapTime));}else showToast('LAP '+String(lap).padStart(2,'0')+' COMPLETE  /  '+formatTime(lapTime));lap++;if(lap>3){finishRace();}else ui.lap.innerHTML=String(lap).padStart(2,'0')+' <span style="font-size:12px;color:#91a0a9">/ 03</span>';}}
    lastIndex=current;const kmh=Math.abs(forwardSpeed)*.31;syncHud(kmh,Math.max(input.up?1:0,input.down?1:0));if(toastTimer>0){toastTimer-=dt;if(toastTimer<=0)ui.toast.classList.remove('show');}if(shake>0)shake=Math.max(0,shake-dt);
    updateAudio(kmh);
  }
  function frame(now){const dt=Math.min(.04,(now-lastFrame)/1000||0);lastFrame=now;update(dt);ctx.setTransform(dpr,0,0,dpr,0,0);if(shake>0){ctx.translate((Math.random()-.5)*shake*14,(Math.random()-.5)*shake*14);}drawWorld(now);drawMap();requestAnimationFrame(frame);}
  requestAnimationFrame(frame);
  function updateAudio(kmh){if(!soundOn||!engineOsc)return;const f=70+Math.min(1,kmh/190)*145+(input.up?24:0);engineOsc.frequency.setTargetAtTime(f,audio.currentTime,.08);engineGain.gain.setTargetAtTime(running?.035:0,audio.currentTime,.12);}
  function toggleSound(){soundOn=!soundOn;ui.sound.textContent='SOUND: '+(soundOn?'ON':'OFF');if(soundOn){const AudioCtx=window.AudioContext||window.webkitAudioContext;if(!AudioCtx){soundOn=false;ui.sound.textContent='SOUND: OFF';return;}if(!audio){audio=new AudioCtx();engineOsc=audio.createOscillator();engineGain=audio.createGain();const filter=audio.createBiquadFilter();filter.type='lowpass';filter.frequency.value=400;engineOsc.type='sawtooth';engineOsc.connect(filter);filter.connect(engineGain);engineGain.connect(audio.destination);engineGain.gain.value=0;engineOsc.start();}audio.resume();}else if(engineGain&&audio)engineGain.gain.setTargetAtTime(0,audio.currentTime,.08);}
  function setKey(code,value){if(code==='KeyW'||code==='ArrowUp')input.up=value;if(code==='KeyS'||code==='ArrowDown')input.down=value;if(code==='KeyA'||code==='ArrowLeft')input.left=value;if(code==='KeyD'||code==='ArrowRight')input.right=value;if(code==='Space')input.brake=value;}
  addEventListener('keydown',e=>{if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault();setKey(e.code,true);if(e.code==='KeyR'&&!e.repeat)resetRace();if((e.code==='Enter'||e.code==='NumpadEnter')&&!running)startRace();},{passive:false});
  addEventListener('keyup',e=>setKey(e.code,false));addEventListener('blur',()=>{input={up:false,down:false,left:false,right:false,brake:false};});
  document.querySelectorAll('.touch-btn').forEach(button=>{const key=button.dataset.key;const set=(value,e)=>{if(e)e.preventDefault();button.classList.toggle('active',value);input[key]=value;};button.addEventListener('pointerdown',e=>{button.setPointerCapture(e.pointerId);set(true,e);});button.addEventListener('pointerup',e=>set(false,e));button.addEventListener('pointercancel',e=>set(false,e));button.addEventListener('lostpointercapture',e=>set(false,e));});
  ui.start.addEventListener('click',startRace);$('resetBtn').addEventListener('click',resetRace);ui.sound.addEventListener('click',toggleSound);
  // Initial values are intentionally calm until the engine is started.
  ui.best.textContent=formatTime(bestLap);syncHud(0,0);
})();
