(() => {
  'use strict';
  const canvases = [document.querySelector('#screen-one'), document.querySelector('#screen-two')];
  const ctxs = canvases.map(c => c.getContext('2d'));
  const overlay = document.querySelector('#overlay');
  const startButton = document.querySelector('#start-button');
  const matchState = document.querySelector('#match-state');
  const scoreEls = [document.querySelector('#score-one'), document.querySelector('#score-two')];
  const ammoPips = [document.querySelector('#ammo-one'), document.querySelector('#ammo-two')];
  const ammoTexts = [document.querySelector('#ammo-text-one'), document.querySelector('#ammo-text-two')];
  const flashEls = [document.querySelector('#flash-one'), document.querySelector('#flash-two')];
  const hitEls = [document.querySelector('#hit-one'), document.querySelector('#hit-two')];
  const clockEl = document.querySelector('#clock');
  const banner = document.querySelector('#kill-banner');
  const keys = new Set();
  const grid = Array.from({length: 18}, (_, y) => Array.from({length: 18}, (_, x) => (x===0||y===0||x===17||y===17) ? 1 : 0));
  const blocks = [[5,2,1,3],[10,2,3,1],[13,4,1,3],[3,6,2,1],[7,5,1,3],[10,6,2,1],[2,10,3,1],[5,11,1,3],[9,9,1,2],[11,10,3,1],[14,11,1,3],[3,14,3,1],[8,14,2,1],[10,13,1,2],[6,8,2,1]];
  for(const [x,y,w,h] of blocks) for(let yy=y;yy<y+h;yy++) for(let xx=x;xx<x+w;xx++) grid[yy][xx]=1;
  const players = [
    {x:2.5,y:2.5,a:0,color:'#77a9ee',score:0,loaded:true,fireCooldown:0,damage:0,name:'JUNIOR'},
    {x:15.5,y:15.5,a:Math.PI,color:'#ec725a',score:0,loaded:true,fireCooldown:0,damage:0,name:'OUTLAW'}
  ];
  let pickups = [{x:8.5,y:8.5}];
  let running=false, over=false, last=0, elapsed=0, bannerTimer=0, soundOn=true, audio=null;
  const fov=1.02, TAU=Math.PI*2;
  function wall(x,y){const gx=Math.floor(x),gy=Math.floor(y);return !grid[gy] || grid[gy][gx] !== 0;}
  function normalize(a){while(a>Math.PI)a-=TAU;while(a< -Math.PI)a+=TAU;return a;}
  function resize(){for(let i=0;i<2;i++){const r=canvases[i].getBoundingClientRect();const d=Math.min(devicePixelRatio||1,1.5);canvases[i].width=Math.max(1,Math.floor(r.width*d));canvases[i].height=Math.max(1,Math.floor(r.height*d));}}
  window.addEventListener('resize',resize); resize();
  function sound(freq=180,duration=.08,type='square',vol=.025){if(!soundOn)return;try{audio ||= new (window.AudioContext||window.webkitAudioContext)();const o=audio.createOscillator(),g=audio.createGain();o.type=type;o.frequency.value=freq;g.gain.setValueAtTime(vol,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+duration);o.connect(g);g.connect(audio.destination);o.start();o.stop(audio.currentTime+duration);}catch(_){}}
  function updateAmmo(i){ammoPips[i].classList.toggle('loaded',players[i].loaded);ammoPips[i].classList.toggle('spent',!players[i].loaded);ammoTexts[i].textContent=players[i].loaded?'LOADED':'EMPTY';ammoTexts[i].classList.toggle('spent',!players[i].loaded);}
  function showBanner(text){banner.textContent=text;banner.classList.add('show');bannerTimer=1.35;}
  function movePlayer(p,forward,steer,dt){p.a=normalize(p.a+steer*2.35*dt);const speed=forward>=0?3.25:2.35;const move=forward*speed*dt;const nx=p.x+Math.cos(p.a)*move,ny=p.y+Math.sin(p.a)*move;
    if(!wall(nx+Math.sign(Math.cos(p.a))*.2,p.y))p.x=nx;
    if(!wall(p.x,ny+Math.sign(Math.sin(p.a))*.2))p.y=ny;
    for(const other of players){if(other===p)continue;const dx=p.x-other.x,dy=p.y-other.y,d=Math.hypot(dx,dy);if(d<.72&&d>0){p.x+=dx/d*(.72-d)*.5;p.y+=dy/d*(.72-d)*.5;}}
  }
  function rayDistance(p,angle){const rx=Math.cos(angle),ry=Math.sin(angle);let mx=Math.floor(p.x),my=Math.floor(p.y),ddx=Math.abs(1/(rx||1e-8)),ddy=Math.abs(1/(ry||1e-8));let sx,sy,sdx,sdy;
    if(rx<0){sx=-1;sdx=(p.x-mx)*ddx}else{sx=1;sdx=(mx+1-p.x)*ddx}if(ry<0){sy=-1;sdy=(p.y-my)*ddy}else{sy=1;sdy=(my+1-p.y)*ddy}
    let side=0;for(let n=0;n<40;n++){if(sdx<sdy){sdx+=ddx;mx+=sx;side=0}else{sdy+=ddy;my+=sy;side=1}if(mx<0||my<0||mx>=18||my>=18||grid[my][mx]){const d=side===0?(mx-p.x+(1-sx)/2)/(rx||1e-8):(my-p.y+(1-sy)/2)/(ry||1e-8);return {d:Math.max(.05,d),side,wallX:side===0?p.y+d*ry:p.x+d*rx,mx,my};}}return {d:20,side:0,wallX:0,mx:0,my:0};}
  function drawAmmo(ctx,x,y,size){ctx.save();ctx.translate(x,y);ctx.shadowColor='#f4ce69';ctx.shadowBlur=size*.42;ctx.fillStyle='#f1d17a';ctx.beginPath();ctx.ellipse(0,0,size*.19,size*.48,-.4,0,TAU);ctx.fill();ctx.shadowBlur=0;ctx.fillStyle='#fff0bb';ctx.beginPath();ctx.ellipse(-size*.03,-size*.13,size*.08,size*.2,-.4,0,TAU);ctx.fill();ctx.fillStyle='#6d5934';ctx.fillRect(-size*.14,size*.25,size*.28,size*.13);ctx.restore();}
  function drawCar(ctx,x,y,w,h,color,damaged){ctx.save();ctx.translate(x,y);ctx.fillStyle='#0009';ctx.beginPath();ctx.ellipse(0,h*.36,w*.64,h*.13,0,0,TAU);ctx.fill();
    // chunky combat-car silhouette, with distinct hood, glass, wheels and headlights
    ctx.fillStyle='#111315';ctx.fillRect(-w*.54,-h*.02,w*.16,h*.44);ctx.fillRect(w*.38,-h*.02,w*.16,h*.44);
    ctx.fillStyle=damaged?'#6a4139':color;ctx.beginPath();ctx.moveTo(-w*.48,h*.21);ctx.lineTo(-w*.43,-h*.27);ctx.lineTo(-w*.28,-h*.5);ctx.lineTo(w*.28,-h*.5);ctx.lineTo(w*.43,-h*.27);ctx.lineTo(w*.48,h*.21);ctx.lineTo(w*.32,h*.35);ctx.lineTo(-w*.32,h*.35);ctx.closePath();ctx.fill();
    ctx.fillStyle='#171d20';ctx.beginPath();ctx.moveTo(-w*.27,-h*.25);ctx.lineTo(-w*.2,-h*.43);ctx.lineTo(w*.2,-h*.43);ctx.lineTo(w*.27,-h*.25);ctx.closePath();ctx.fill();ctx.fillStyle='#8faeb0';ctx.globalAlpha=.5;ctx.fillRect(-w*.16,-h*.4,w*.08,h*.12);ctx.globalAlpha=1;
    ctx.fillStyle='#e2d6ad';ctx.fillRect(-w*.38,h*.08,w*.13,h*.075);ctx.fillRect(w*.25,h*.08,w*.13,h*.075);ctx.fillStyle='#352a24';ctx.fillRect(-w*.25,h*.23,w*.5,h*.07);ctx.strokeStyle='#ffffff45';ctx.lineWidth=Math.max(1,w*.018);ctx.strokeRect(-w*.43,-h*.27,w*.86,h*.52);ctx.restore();}
  function render(index){const ctx=ctxs[index],canvas=canvases[index],p=players[index],w=canvas.width,h=canvas.height;if(!w||!h)return;
    const horizon=Math.floor(h*.43+Math.sin(elapsed*8+index)*1.5);const sky=ctx.createLinearGradient(0,0,0,horizon);sky.addColorStop(0,'#1a2024');sky.addColorStop(.7,'#42413c');sky.addColorStop(1,'#a17a4f');ctx.fillStyle=sky;ctx.fillRect(0,0,w,horizon);
    // distant industrial silhouette
    ctx.fillStyle='#171b1c';for(let i=0;i<13;i++){let bx=((i*91-w*.08+(elapsed*5)%91)%w);let bw=w*(.035+(i%3)*.016),bh=h*(.035+(i%4)*.018);ctx.fillRect(bx,horizon-bh,bw,bh);if(i%3===0){ctx.fillRect(bx+bw*.7,horizon-bh-h*.05,bw*.12,h*.05);}}
    const ground=ctx.createLinearGradient(0,horizon,0,h);ground.addColorStop(0,'#51483c');ground.addColorStop(.18,'#343331');ground.addColorStop(1,'#171a1a');ctx.fillStyle=ground;ctx.fillRect(0,horizon,w,h-horizon);
    // perspective road seams and faded lane paint
    ctx.strokeStyle='#c6a56722';ctx.lineWidth=1;for(let y=horizon+10;y<h;y+=Math.max(3,(y-horizon)*.15)){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();}for(let x=0;x<w;x+=w/8){ctx.beginPath();ctx.moveTo(w/2+(x-w/2)*.08,horizon);ctx.lineTo(x,h);ctx.stroke();}
    const depth=new Float32Array(w);const rays=Math.min(w,440);for(let n=0;n<rays;n++){const x0=Math.floor(n*w/rays),x1=Math.max(x0+1,Math.floor((n+1)*w/rays));const camera=(n/(rays-1)-.5)*fov;const hit=rayDistance(p,p.a+camera);const d=hit.d*Math.cos(camera);for(let x=x0;x<x1;x++)depth[x]=d;
      const wallH=Math.min(h*2,h/(d*.82));const top=Math.floor(horizon-wallH*.5),bottom=Math.floor(horizon+wallH*.5);const tex=hit.wallX-Math.floor(hit.wallX);const band=(Math.floor(tex*7)%2)?1:.78;let shade=Math.max(.24,1-d/14)*(hit.side?.72:1)*band;const rr=Math.floor(110*shade),gg=Math.floor(103*shade),bb=Math.floor(88*shade);ctx.fillStyle=`rgb(${rr},${gg},${bb})`;ctx.fillRect(x0,top,x1-x0,bottom-top);ctx.fillStyle=`rgba(12,13,13,${Math.min(.5,d/24)})`;ctx.fillRect(x0,top,x1-x0,Math.max(1,wallH*.025));ctx.fillStyle='#b9a67c';ctx.globalAlpha=.15*shade;ctx.fillRect(x0,top,x1-x0,Math.max(1,wallH*.012));ctx.globalAlpha=1;
    }
    const sprites=[];const opponent=players[1-index];sprites.push({x:opponent.x,y:opponent.y,type:'car',p:opponent});for(const item of pickups)sprites.push({x:item.x,y:item.y,type:'ammo'});
    sprites.sort((a,b)=>Math.hypot(b.x-p.x,b.y-p.y)-Math.hypot(a.x-p.x,a.y-p.y));
    for(const s of sprites){const dx=s.x-p.x,dy=s.y-p.y,dist=Math.hypot(dx,dy),rel=normalize(Math.atan2(dy,dx)-p.a);if(Math.abs(rel)>fov*.72||dist<.3)continue;const sx=w*(.5+Math.tan(rel)/Math.tan(fov/2)*.5);const size=Math.min(h*1.6,h/(dist*.92));if(sx< -size||sx>w+size)continue;if(depth[Math.max(0,Math.min(w-1,Math.floor(sx)))]<dist-.3)continue;
      if(s.type==='car'){drawCar(ctx,sx,horizon+size*.1,size*.58,size*.62,s.p.color,s.p.damage>0);}
      else{drawAmmo(ctx,sx,horizon+size*.34,size*.32);}
    }
    // hood + dashboard gives the view a driver's seat, not a floating camera
    const hood=ctx.createLinearGradient(0,h*.81,0,h);hood.addColorStop(0,'#252828');hood.addColorStop(.13,'#141819');hood.addColorStop(1,'#080a0b');ctx.fillStyle=hood;ctx.beginPath();ctx.moveTo(0,h*.86);ctx.lineTo(w*.19,h*.79);ctx.lineTo(w*.81,h*.79);ctx.lineTo(w,h*.86);ctx.lineTo(w,h);ctx.lineTo(0,h);ctx.fill();ctx.strokeStyle=index===0?'#6b93c355':'#be695555';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(w*.19,h*.8);ctx.lineTo(w*.81,h*.8);ctx.stroke();ctx.fillStyle='#777b75';ctx.font=`${Math.max(8,h*.035)}px monospace`;ctx.textAlign='center';ctx.fillText('RPM  ▰▰▰  /  REDLINE',w*.5,h*.93);ctx.fillStyle='#d2c68e';ctx.beginPath();ctx.arc(w*.5,h*.865,h*.035,0,TAU);ctx.strokeStyle='#858477';ctx.lineWidth=2;ctx.stroke();ctx.fillRect(w*.495,h*.83,w*.01,h*.04);
    // damage tint
    if(p.damage>0){ctx.fillStyle=`rgba(147,24,17,${p.damage*.22})`;ctx.fillRect(0,0,w,h);}
  }
  function fire(i){if(!running||over)return;const p=players[i];if(p.fireCooldown>0)return;p.fireCooldown=.36;sound(95,.12,'sawtooth',.045);flashEls[i].classList.remove('flash');void flashEls[i].offsetWidth;flashEls[i].classList.add('flash');
    if(!p.loaded){showBanner('EMPTY CHAMBER — FIND THE ROUND');sound(90,.18,'triangle',.03);return;}
    p.loaded=false;updateAmmo(i);const target=players[1-i],dx=target.x-p.x,dy=target.y-p.y,dist=Math.hypot(dx,dy),aim=normalize(Math.atan2(dy,dx)-p.a);let clear=true;const steps=Math.ceil(dist*12);for(let j=1;j<steps;j++){const t=j/steps;if(wall(p.x+dx*t,p.y+dy*t)){clear=false;break;}}
    if(Math.abs(aim)<.105&&dist<11&&clear){target.score++;target.damage=Math.min(1,target.damage+.7);scoreEls[1-i].textContent=String(target.score).padStart(2,'0');hitEls[i].classList.remove('show');void hitEls[i].offsetWidth;hitEls[i].classList.add('show');
      // Knockout drops the victim's chamber round; car respawns with no ammo.
      const dropDist=Math.max(1,dist*.48);pickups.push({x:p.x+Math.cos(p.a)*dropDist,y:p.y+Math.sin(p.a)*dropDist});target.x=i===0?15.5:2.5;target.y=i===0?15.5:2.5;target.a=i===0?Math.PI:0;target.damage=0;showBanner(`${p.name} SCORES A KNOCKOUT`);sound(430,.2,'triangle',.04);
      if(target.score>=5){over=true;running=false;matchState.textContent='MATCH OVER';setTimeout(()=>{overlay.classList.remove('hidden');document.querySelector('.eyebrow').innerHTML='<span></span> THE YARD HAS A NEW LEGEND';document.querySelector('.overlay-card h1').innerHTML=`${p.name==='JUNIOR'?'JUNIOR':'OUTLAW'}<br><em>WINS</em><sup>®</sup>`;document.querySelector('.overlay-copy').innerHTML=`${players[0].score} — ${players[1].score}<br>One more round?`;startButton.querySelector('span').textContent='RUN IT BACK';},900);}
    }else{const end=clear?Math.min(12,dist):Math.min(8,dist*.55);pickups.push({x:p.x+Math.cos(p.a)*end,y:p.y+Math.sin(p.a)*end});showBanner(clear?'SHOT WIDE — ROUND DOWN':'ROUND RICOCHETED');sound(125,.16,'triangle',.025);}
  }
  function pickupAmmo(){for(let i=pickups.length-1;i>=0;i--){for(let j=0;j<2;j++){const p=players[j];if(!p.loaded&&Math.hypot(p.x-pickups[i].x,p.y-pickups[i].y)<.7){p.loaded=true;updateAmmo(j);pickups.splice(i,1);showBanner(`${p.name} — ROUND RECOVERED`);sound(660,.1,'sine',.03);break;}}}}
  function reset(){players[0].x=2.5;players[0].y=2.5;players[0].a=0;players[1].x=15.5;players[1].y=15.5;players[1].a=Math.PI;for(const p of players){p.score=0;p.loaded=true;p.damage=0;p.fireCooldown=0;}scoreEls.forEach(el=>el.textContent='00');players.forEach((_,i)=>updateAmmo(i));pickups=[{x:8.5,y:8.5}];elapsed=0;over=false;running=true;matchState.textContent='FIGHT FOR THE ROUND';overlay.classList.add('hidden');document.querySelector('.eyebrow').innerHTML='<span></span> TWO DRIVERS ENTER. ONE WALKS.';document.querySelector('.overlay-card h1').innerHTML='LAST<br><em>ROUND</em><sup>®</sup>';startButton.querySelector('span').textContent='START THE ENGINE';sound(330,.12,'sawtooth');}
  startButton.addEventListener('click',reset);
  document.querySelector('#sound-toggle').addEventListener('click',e=>{soundOn=!soundOn;e.currentTarget.querySelector('span').textContent=soundOn?'SOUND ON':'SOUND OFF';if(soundOn)sound(440,.08,'sine');});
  window.addEventListener('keydown',e=>{const key=e.key.length===1?e.key.toLowerCase():e.key;if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(key))e.preventDefault();keys.add(key);if(key==='f'||key==='F')fire(0);if(key==='Enter')fire(1);});
  window.addEventListener('keyup',e=>keys.delete(e.key.length===1?e.key.toLowerCase():e.key));
  document.querySelectorAll('.mobile-controls button').forEach(button=>{const key=button.dataset.key;const down=e=>{e.preventDefault();if(key==='f'||key==='Enter')fire(key==='f'?0:1);else keys.add(key);};const up=e=>{e.preventDefault();keys.delete(key);};button.addEventListener('pointerdown',down);button.addEventListener('pointerup',up);button.addEventListener('pointercancel',up);button.addEventListener('pointerleave',up);});
  function loop(now){const dt=Math.min(.04,(now-last)/1000||0);last=now;if(running&&!over){elapsed+=dt;for(let i=0;i<2;i++){const p=players[i];p.fireCooldown=Math.max(0,p.fireCooldown-dt);if(i===0){const forward=(keys.has('w')?1:0)-(keys.has('s')?1:0),steer=(keys.has('d')?1:0)-(keys.has('a')?1:0);movePlayer(p,forward,steer,dt);}else{const forward=(keys.has('ArrowUp')?1:0)-(keys.has('ArrowDown')?1:0),steer=(keys.has('ArrowRight')?1:0)-(keys.has('ArrowLeft')?1:0);movePlayer(p,forward,steer,dt);}}
      pickupAmmo();clockEl.textContent=`${String(Math.floor(elapsed/60)).padStart(2,'0')}:${String(Math.floor(elapsed%60)).padStart(2,'0')}`;
    }
    if(bannerTimer>0){bannerTimer-=dt;if(bannerTimer<=0)banner.classList.remove('show');}render(0);render(1);requestAnimationFrame(loop);}
  requestAnimationFrame(loop);
})();
