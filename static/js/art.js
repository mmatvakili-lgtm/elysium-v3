/* Elysium art engine v4: painterly, procedural (no stock images). */
(function(){
const H=(x,y,s)=>{let h=(x*374761393+y*668265263+s*1442695041)|0;h=(h^(h>>>13))*1274126177|0;return((h^(h>>>16))>>>0)/4294967296};
const sm=t=>t*t*(3-2*t);
function vn(x,y,s){const x0=Math.floor(x),y0=Math.floor(y),fx=sm(x-x0),fy=sm(y-y0);const a=H(x0,y0,s),b=H(x0+1,y0,s),c=H(x0,y0+1,s),d=H(x0+1,y0+1,s);return a+(b-a)*fx+(c-a)*fy+(a-b-c+d)*fx*fy}
function fbm(x,y,s,o=5){let a=.5,t=0,f=1;for(let i=0;i<o;i++){t+=a*vn(x*f,y*f,s+i*17);f*=2;a*=.5}return t/.97}
function rng(s){return()=>((s=(s*1664525+1013904223)>>>0)/4294967296)}
const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1]*0-a[1])*t,a[2]+(b[2]-a[2])*t];
const ramp=(st,t)=>{t=Math.max(0,Math.min(.9999,t));for(let i=0;i<st.length-1;i++){const[p0,c0]=st[i],[p1,c1]=st[i+1];if(t>=p0&&t<=p1){const k=(t-p0)/(p1-p0);return[c0[0]+(c1[0]-c0[0])*k,c0[1]+(c1[1]-c0[1])*k,c0[2]+(c1[2]-c0[2])*k]}}return st[st.length-1][1]};
function cv(el,w,h){const c=document.createElement('canvas');c.width=w;c.height=h;c.style.cssText='position:absolute;inset:0;width:100%;height:100%;display:block';el.appendChild(c);return c}
const PAL={
 green:[[0,[2,10,10]],[.35,[6,52,48]],[.55,[20,140,110]],[.75,[210,150,70]],[1,[255,220,150]]],
 ember:[[0,[8,4,3]],[.35,[70,24,10]],[.6,[190,86,26]],[.82,[255,170,80]],[1,[255,232,180]]],
 violet:[[0,[6,4,14]],[.4,[40,24,90]],[.65,[120,70,190]],[.85,[255,140,120]],[1,[255,230,200]]],
 moon:[[0,[4,6,12]],[.4,[22,40,80]],[.65,[80,130,190]],[.85,[200,220,240]],[1,[255,255,255]]]};
/* سحابی: رنگ‌آمیزی با نویز */
function nebula(el,{seed=3,pal='green',w=360,h=220,dens=1,stars=140,bright=1}={}){
 const c=cv(el,w,h),x=c.getContext('2d'),im=x.createImageData(w,h),P=PAL[pal]||pal,d=im.data;
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){const u=i/w*3.2,v=j/h*2.2;const wx=fbm(u+3,v,seed,3)*1.4,wy=fbm(u,v+5,seed+9,3)*1.4;
  let f=fbm(u+wx,v+wy,seed+2,6);f=Math.pow(Math.max(0,f-.22)*1.9,1.35)*dens;
  const ridge=1-Math.abs(fbm(u*1.6+wy,v*1.6,seed+31,4)*2-1);f=f*.75+ridge*ridge*.35*f;
  const col=ramp(P,f*bright),k=(j*w+i)*4;d[k]=col[0];d[k+1]=col[1];d[k+2]=col[2];d[k+3]=255}
 x.putImageData(im,0,0);const r=rng(seed*7+1);
 for(let n=0;n<stars;n++){const sx=r()*w,sy=r()*h,z=r(),rad=.4+z*z*1.5;x.fillStyle=`rgba(255,${230+z*20|0},${190+z*50|0},${.35+z*.6})`;x.beginPath();x.arc(sx,sy,rad,0,6.3);x.fill();if(z>.93){const g=x.createRadialGradient(sx,sy,0,sx,sy,9);g.addColorStop(0,'rgba(255,230,190,.5)');g.addColorStop(1,'rgba(255,230,190,0)');x.fillStyle=g;x.fillRect(sx-9,sy-9,18,18)}}
 return c}
/* منظره‌های شبه‌عکس */
const SC={
 sunset:{sky:[[0,[34,24,86]],[.45,[170,70,110]],[.78,[255,150,90]],[1,[255,214,140]]],sun:[.62,.58],ground:'sea',mount:3,tone:[40,20,40]},
 dusk:{sky:[[0,[18,24,70]],[.5,[110,70,150]],[.8,[240,130,110]],[1,[255,190,130]]],sun:[.3,.6],ground:'land',mount:4,tone:[24,18,40]},
 night:{sky:[[0,[2,4,14]],[.6,[10,20,50]],[1,[40,50,90]]],sun:null,ground:'trees',mount:1,tone:[3,6,12],stars:1},
 dawn:{sky:[[0,[40,60,120]],[.5,[200,130,150]],[.85,[255,200,150]],[1,[255,235,190]]],sun:[.5,.64],ground:'sea',mount:2,tone:[30,30,60]},
 city:{sky:[[0,[14,10,40]],[.6,[110,50,90]],[1,[255,140,90]]],sun:null,ground:'city',mount:0,tone:[10,8,16]},
 flower:{}
};
function scene(el,{kind='sunset',seed=1,w=420,h=300,people=false}={}){
 const c=cv(el,w,h),x=c.getContext('2d');
 if(kind==='flower')return flower(c,x,w,h,seed);
 const S=SC[kind],hz=Math.round(h*.64),r=rng(seed*13+5);
 const im=x.createImageData(w,h),d=im.data;
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){const k=(j*w+i)*4;let col;
  if(j<hz){const t=j/hz;col=ramp(S.sky,t);
   const cl=fbm(i/w*4+seed,j/h*14,seed+4,5);const lit=Math.max(0,cl-.5)*2.2*(1-Math.abs(t-.7)*1.2);
   col=[col[0]+lit*80,col[1]+lit*50,col[2]+lit*30]}
  else col=[0,0,0];
  d[k]=col[0];d[k+1]=col[1];d[k+2]=col[2];d[k+3]=255}
 x.putImageData(im,0,0);
 if(S.stars){for(let n=0;n<420;n++){const sx=r()*w,sy=r()*hz,z=r();x.fillStyle=`rgba(255,240,220,${.2+z*.8})`;x.beginPath();x.arc(sx,sy,.3+z*z*1.2,0,6.3);x.fill()}
  const g=x.createLinearGradient(0,h*.1,w,h*.6);g.addColorStop(0,'rgba(120,150,255,0)');g.addColorStop(.5,'rgba(160,170,255,.28)');g.addColorStop(1,'rgba(255,170,200,0)');x.fillStyle=g;x.save();x.rotate(-.35);x.fillRect(-w*.2,h*.25,w*1.6,h*.28);x.restore()}
 if(S.sun){const sx=S.sun[0]*w,sy=S.sun[1]*h;let g=x.createRadialGradient(sx,sy,0,sx,sy,h*.5);g.addColorStop(0,'rgba(255,245,210,1)');g.addColorStop(.08,'rgba(255,225,160,.95)');g.addColorStop(.3,'rgba(255,160,90,.35)');g.addColorStop(1,'rgba(255,120,60,0)');x.fillStyle=g;x.fillRect(0,0,w,hz)}
 // کوه‌ها
 for(let m=0;m<S.mount;m++){const base=hz-(S.mount-m)*4,amp=h*(.1+.05*m),t=m/Math.max(1,S.mount-1);
  const col=mix([120,80,110],S.tone,.35+t*.65);x.fillStyle=`rgb(${col.map(Math.round)})`;x.beginPath();x.moveTo(0,hz+2);
  for(let i=0;i<=w;i+=2){const y=base-fbm(i/w*3+m*4.1,m,seed+m,5)*amp*(m===S.mount-1?1.25:1);x.lineTo(i,y)}x.lineTo(w,hz+2);x.fill()}
 // زمین/آب
 if(S.ground==='sea'){const g=x.createLinearGradient(0,hz,0,h);g.addColorStop(0,'rgb(255,190,120)');g.addColorStop(.3,'rgb(150,70,100)');g.addColorStop(1,'rgb(20,14,34)');x.fillStyle=g;x.fillRect(0,hz,w,h-hz);
  if(S.sun){const sx=S.sun[0]*w;for(let j=hz;j<h;j+=2){const t=(j-hz)/(h-hz),wd=(30+t*70)*(.6+r()*.8);x.fillStyle=`rgba(255,${210-t*90|0},140,${.5*(1-t)})`;x.fillRect(sx-wd/2+Math.sin(j*.7)*6,j,wd,1.4)}}}
 else if(S.ground==='land'){x.fillStyle='rgb(14,10,22)';x.beginPath();x.moveTo(0,h);for(let i=0;i<=w;i+=3)x.lineTo(i,hz+h*.06-fbm(i/w*4,9,seed+8,4)*h*.16);x.lineTo(w,h);x.fill()}
 else if(S.ground==='trees'){x.fillStyle='rgb(2,3,6)';x.fillRect(0,hz+8,w,h);for(let i=0;i<w;i+=5){const th=h*(.1+r()*.22);x.beginPath();x.moveTo(i-9,hz+14);x.lineTo(i+r()*3,hz+14-th);x.lineTo(i+9,hz+14);x.fill()}}
 else if(S.ground==='city'){x.fillStyle='rgb(6,5,12)';x.fillRect(0,hz,w,h);for(let i=0;i<w;i+=14){const bh=h*(.08+r()*.36),bw=10+r()*10;x.fillStyle='rgb(8,6,16)';x.fillRect(i,hz-bh+10,bw,bh+h);for(let wy=hz-bh+16;wy<hz+6;wy+=7)for(let wx=i+2;wx<i+bw-2;wx+=4)if(r()>.55){x.fillStyle=`rgba(255,${190+r()*50|0},110,${.5+r()*.5})`;x.fillRect(wx,wy,2,3)}}}
 if(people){const px=w*.58,py=hz+h*.08;x.fillStyle='#050308';x.beginPath();x.arc(px-6,py-26,5.5,0,6.3);x.arc(px+8,py-25,5.5,0,6.3);x.fill();x.beginPath();x.moveTo(px-18,py+6);x.quadraticCurveTo(px-18,py-14,px-7,py-20);x.quadraticCurveTo(px+4,py-18,px+4,py+6);x.fill();x.beginPath();x.moveTo(px-2,py+6);x.quadraticCurveTo(px-1,py-14,px+7,py-19);x.quadraticCurveTo(px+19,py-16,px+20,py+6);x.fill()}
 // دانه فیلم + وینیت
 const gr=x.getImageData(0,0,w,h),q=gr.data;for(let k=0;k<q.length;k+=4){const n=(Math.random()-.5)*10;q[k]+=n;q[k+1]+=n;q[k+2]+=n}x.putImageData(gr,0,0);
 const v=x.createRadialGradient(w/2,h/2,h*.35,w/2,h/2,h*.95);v.addColorStop(0,'rgba(0,0,0,0)');v.addColorStop(1,'rgba(0,0,0,.5)');x.fillStyle=v;x.fillRect(0,0,w,h);
 return c}
function flower(c,x,w,h,seed){const r=rng(seed*3+1);
 const im=x.createImageData(w,h),d=im.data;for(let j=0;j<h;j++)for(let i=0;i<w;i++){const f=fbm(i/w*3,j/h*3,seed,4),k=(j*w+i)*4;d[k]=10+f*30;d[k+1]=40+f*90;d[k+2]=26+f*40;d[k+3]=255}x.putImageData(im,0,0);
 for(let n=0;n<26;n++){const bx=r()*w,by=r()*h,br=6+r()*18,g=x.createRadialGradient(bx,by,0,bx,by,br);g.addColorStop(0,`rgba(255,${200+r()*50|0},${150+r()*90|0},${.25+r()*.3})`);g.addColorStop(1,'rgba(255,200,150,0)');x.fillStyle=g;x.beginPath();x.arc(bx,by,br,0,6.3);x.fill()}
 const fl=(cx,cy,R,rot,hue)=>{for(let ring=0;ring<3;ring++)for(let p=0;p<6;p++){const a=rot+p*(6.283/6)+ring*.5;x.save();x.translate(cx,cy);x.rotate(a);const L=R*(1-ring*.22),g=x.createRadialGradient(0,-L*.45,1,0,-L*.45,L*.8);g.addColorStop(0,`hsl(${hue},90%,${88-ring*8}%)`);g.addColorStop(.6,`hsl(${hue},75%,${68-ring*8}%)`);g.addColorStop(1,`hsl(${hue+8},70%,${40-ring*5}%)`);x.fillStyle=g;x.beginPath();x.ellipse(0,-L*.5,L*.26,L*.5,0,0,6.3);x.fill();x.restore()}
  const cg=x.createRadialGradient(cx,cy,0,cx,cy,R*.18);cg.addColorStop(0,'#fff2a0');cg.addColorStop(1,'#e0a030');x.fillStyle=cg;x.beginPath();x.arc(cx,cy,R*.16,0,6.3);x.fill()};
 fl(w*.42,h*.5,Math.min(w,h)*.42,.3,335);fl(w*.8,h*.28,Math.min(w,h)*.22,1,345);fl(w*.18,h*.82,Math.min(w,h)*.2,2,330);
 const v=x.createRadialGradient(w/2,h/2,h*.3,w/2,h/2,h),vg=v;vg.addColorStop(0,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(0,0,0,.55)');x.fillStyle=vg;x.fillRect(0,0,w,h);return c}
/* قلب آتشین زنده */
function heart(el,{w=800,h=520,seed=5,hue=0}={}){
 const c=cv(el,w,h),x=c.getContext('2d'),r=rng(seed),N=1500,P=[];
 for(let i=0;i<N;i++)P.push({t:r()*6.283,o:r(),s:.4+r()*1.6,sp:.0006+r()*.0014,dr:(r()-.5)*2});
 const pt=t=>{const X=16*Math.pow(Math.sin(t),3),Y=-(13*Math.cos(t)-5*Math.cos(2*t)-2*Math.cos(3*t)-Math.cos(4*t));return[w/2+X*h*.0245,h*.47+Y*h*.0245]};
 const col=(u,o)=>u<.5?`rgba(255,${150+u*160|0},${60+u*80|0},`:`rgba(${255-(u-.5)*260|0},${220+(u-.5)*30|0},${150+(u-.5)*150|0},`;
 let T=0;const static_=ELY.still;
 function step(){x.globalCompositeOperation='source-over';x.fillStyle='rgba(4,3,8,.22)';x.fillRect(0,0,w,h);x.globalCompositeOperation='lighter';
  for(const p of P){p.t+=p.sp*(static_?0:1);const[px,py]=pt(p.t),u=(Math.sin(p.t-1)+1)/2,fl=Math.sin(T*.04+p.o*40),sp=(12+p.o*26)*(.5+.5*Math.abs(fl)),ox=Math.cos(p.o*60)*sp*p.dr,oy=Math.sin(p.o*50)*sp-p.o*10;
   const rad=(p.s*2.2)*(.6+.4*fl),a=.16+.18*p.o;x.fillStyle=col(u)+a+')';x.beginPath();x.arc(px+ox,py+oy-((T*p.s*.3+p.o*80)%36)*(p.o>.8?1:0),rad,0,6.3);x.fill()}
  // هستهٔ نورانی
  x.lineWidth=2.2;x.strokeStyle='rgba(255,236,190,.55)';x.beginPath();for(let a=0;a<=6.3;a+=.04){const[px,py]=pt(a);a?x.lineTo(px,py):x.moveTo(px,py)}x.stroke();
  T++}
 let vis=true;new IntersectionObserver(e=>{vis=e[0].isIntersecting;if(vis&&!static_)requestAnimationFrame(frame)}).observe(c);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&vis&&!static_)requestAnimationFrame(frame)});
 function frame(){if(!vis||document.hidden)return;step();if(!static_)requestAnimationFrame(frame)}
 x.fillStyle='#040308';x.fillRect(0,0,w,h);for(let i=0;i<140;i++)step();if(!static_)requestAnimationFrame(frame);return c}
window.Art={nebula,scene,heart,cv,rng,fbm};
})();
