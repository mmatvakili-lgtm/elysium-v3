/* Hero: one planet, a spiral "slide" orbit. Amir rides it; Sara joins when online (hand in hand). Decorative; the state comes from html[data-presence] (Preview). */
window.Slide=function(root,opts){opts=opts||{};const LB=opts.labels||['ا','س'],CL=opts.colors||['249,123,34','168,201,154'];
 const q=(c)=>{const e=document.createElement('canvas');e.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none';e.className=c;root.appendChild(e);return e};
 const cb=q('sb'),cf=q('sf');cb.style.zIndex=1;cf.style.zIndex=3;
 const xb=cb.getContext('2d'),xf=cf.getContext('2d');
 const rb=document.createElement('canvas'),rf=document.createElement('canvas');
 let W,Hh,m,cx,cy,R,r,drop,P,T=6.2832*2.6,tilt=-.2,D=Math.min(2,devicePixelRatio||1),st=document.documentElement.dataset.presence||'offline',raf=0,visible=true;
 const col=u=>u<.5?[249+6*u*2,123+92*u*2,34+72*u*2]:[255-87*(u-.5)*2,215-14*(u-.5)*2,106+48*(u-.5)*2];
 function layout(){
  W=root.clientWidth;Hh=root.clientHeight;if(!W||!Hh)return;m=W<560;
  [cb,cf,rb,rf].forEach(c=>{c.width=W*D;c.height=Hh*D});
  cx=W/2;cy=Hh*.5;R=Math.min(W*(m?.4:.31),Hh*1.25);r=R*(m?.22:.2);drop=Hh*(m?.36:.4);
  P=t=>{const x0=R*Math.cos(t),y0=r*Math.sin(t)+(t/T-.5)*drop;return{x:cx+x0*Math.cos(tilt)-y0*Math.sin(tilt),y:cy+x0*Math.sin(tilt)+y0*Math.cos(tilt),f:Math.sin(t)>0,s:.8+.25*Math.sin(t)}};
  const a=rb.getContext('2d'),b=rf.getContext('2d');[a,b].forEach(x=>x.setTransform(D,0,0,D,0,0));
  for(let i=0,N=Math.floor(T/.035);i<N;i++){const t0=i*.035,p=P(t0),q2=P(t0+.04),c=col(t0/T),x=p.f?b:a,f=p.f;
   x.lineCap='round';x.strokeStyle=`rgba(${c[0]|0},${c[1]|0},${c[2]|0},${f?.34:.14})`;x.lineWidth=(f?15:11)*p.s*(m?.8:1);x.beginPath();x.moveTo(p.x,p.y);x.lineTo(q2.x,q2.y);x.stroke();
   x.strokeStyle=`rgba(255,240,210,${f?.5:.18})`;x.lineWidth=f?1.6:1;x.beginPath();x.moveTo(p.x,p.y-(f?4:2));x.lineTo(q2.x,q2.y-(f?4:2));x.stroke()}
  draw(performance.now())}
 const orb=(x,xx,yy,rad,c,l,al)=>{let g=x.createRadialGradient(xx,yy,0,xx,yy,rad*3.2);g.addColorStop(0,`rgba(${c},${.5*al})`);g.addColorStop(1,`rgba(${c},0)`);x.fillStyle=g;x.beginPath();x.arc(xx,yy,rad*3.2,0,6.3);x.fill();
  g=x.createRadialGradient(xx-rad*.3,yy-rad*.35,1,xx,yy,rad);g.addColorStop(0,`rgba(255,255,255,${al})`);g.addColorStop(.35,`rgba(${c},${al})`);g.addColorStop(1,`rgba(${c.split(',').map(v=>v*.55|0)},${al})`);x.fillStyle=g;x.beginPath();x.arc(xx,yy,rad,0,6.3);x.fill();
  x.fillStyle=`rgba(20,10,4,${al})`;x.font=`700 ${rad*1.05}px Vazirmatn,sans-serif`;x.textAlign='center';x.textBaseline='middle';x.fillText(l,xx,yy+rad*.06)};
 function draw(now){
  if(!W)return;const sec=ELY.still?0:now/1000;
  [xb,xf].forEach((x,i)=>{x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,x.canvas.width,x.canvas.height);x.drawImage(i?rf:rb,0,0);x.setTransform(D,0,0,D,0,0)});
  const together=st==='together',base=(sec*.5)%(T+1.2)-.6,tA=ELY.still?T*.46:base,rd=[{t:tA,c:CL[0],l:LB[0]}];
  if(together)rd.push({t:tA-.5,c:CL[1],l:LB[1]});
  rd.forEach(o=>{const t=o.t;if(t<0||t>T)return;const al=Math.min(1,t/.35,(T-t)/.35),p=P(t),x=p.f?xf:xb;
   for(let k=0;k<22;k++){const tt=t-k*.04;if(tt<0)break;const q2=P(tt),xx=q2.f?xf:xb;xx.fillStyle=`rgba(${o.c},${(1-k/22)*.5*al})`;xx.beginPath();xx.arc(q2.x,q2.y,(5-k*.18)*q2.s,0,6.3);xx.fill()}
   orb(x,p.x,p.y,(m?8:10)*p.s,o.c,o.l,al)});
  if(together&&rd.length===2&&rd[0].t>0&&rd[1].t>0&&rd[0].t<T&&rd[1].t<T){const a=P(rd[0].t),b=P(rd[1].t),mx=(a.x+b.x)/2,my=(a.y+b.y)/2+(m?10:16),x=(a.f||b.f)?xf:xb;
   const g=x.createLinearGradient(a.x,a.y,b.x,b.y);g.addColorStop(0,'rgba(249,123,34,.95)');g.addColorStop(1,'rgba(168,201,154,.95)');x.strokeStyle=g;x.lineWidth=2.4;x.shadowColor='#ffd76a';x.shadowBlur=10;x.beginPath();x.moveTo(a.x,a.y);x.quadraticCurveTo(mx,my,b.x,b.y);x.stroke();x.shadowBlur=0;
   const pl=1+.15*Math.sin(sec*5);x.fillStyle='#ff8a9b';x.font=`${(m?13:17)*pl}px sans-serif`;x.textAlign='center';x.textBaseline='middle';x.fillText('♥',mx,my-(m?6:9))}
  else if(!together){const p=P(.22),x=p.f?xf:xb,ph=(sec*.6)%1;orb(x,p.x,p.y,(m?7:9)*p.s,CL[1],LB[1],.35+.1*Math.sin(sec*2));x.strokeStyle=`rgba(${CL[1]},${.25*(1-ph)})`;x.lineWidth=1.4;x.beginPath();x.arc(p.x,p.y,10+ph*26,0,6.3);x.stroke()}}
 function loop(now){raf=0;draw(now);if(!ELY.still&&visible&&!document.hidden)raf=requestAnimationFrame(loop)}
 const kick=()=>{if(!raf)raf=requestAnimationFrame(loop)};
 const ro=new ResizeObserver(()=>{layout();kick()});ro.observe(root);
 const io=new IntersectionObserver(e=>{visible=e[0].isIntersecting;if(visible)kick()});io.observe(root);
 document.addEventListener('visibilitychange',kick);document.addEventListener('ely:motion',kick);
 root.setState=s=>{st=s;draw(performance.now());kick()};
 const onP=e=>root.setState(e.detail);document.addEventListener('ely:presence',onP);
 root.stop=()=>{ro.disconnect();io.disconnect();cancelAnimationFrame(raf);raf=0;visible=false;document.removeEventListener('visibilitychange',kick);document.removeEventListener('ely:motion',kick);document.removeEventListener('ely:presence',onP)};
 layout();kick();return root};
