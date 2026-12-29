// ABCD form the base in cyclic order. Work on a unit cube to keep the
// projection stable even when the exercise uses very large or tiny lengths.
const vertices = {
  A: [-.5, -.5, 0], B: [.5, -.5, 0], C: [.5, .5, 0], D: [-.5, .5, 0],
  A1: [-.5, -.5, 1], B1: [.5, -.5, 1], C1: [.5, .5, 1], D1: [-.5, .5, 1],
};
const faces = [
  ['A', 'B', 'C', 'D'], ['A1', 'B1', 'C1', 'D1'],
  ['A', 'B', 'B1', 'A1'], ['B', 'C', 'C1', 'B1'],
  ['C', 'D', 'D1', 'C1'], ['D', 'A', 'A1', 'D1'],
];
const lines = faces.slice(2).flatMap(([a,b,c,d])=>[[a,b],[a,d],[d,c]]);
const names=Object.keys(vertices);
const indigo='#5145cd', violet='#7165df', orange='#ea6b22',green='#008b80';
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
const round=n=>Math.round(n*10)/10;
const distance=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
const svgPoints=points=>points.map(p=>p.map(round).join(',')).join(' ');
const between=(p,q,t)=>[p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t];
function distanceToEdge(p,[a,b]) {
  const t=((p[0]-a[0])*(b[0]-a[0])+(p[1]-a[1])*(b[1]-a[1]))/(distance(a,b)**2||1);
  return distance(p,between(a,b,clamp(t,0,1)));
}
const icons={
  reset:'<path d="M3 9a9 9 0 1 1 1 9M3 3v6h6"/>',
  look:'<path d="M3 19V5l18 14zM3 14h5v5"/>',
  plus:'<path d="M5 12h14M12 5v14"/>',
  minus:'<path d="M5 12h14"/>',
};
function button(action,name,iconOnly=false) {
  return `<button type="button" title="${name}" aria-label="${name}" data-do="${action}">
    <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${icons[action]}</svg>
    ${iconOnly?'':name}</button>`;
}

export function mountCube(el,visual,step=0,onChange){
  let from,to,foot,edge,dx,dy,length,direction,initial;
  function configure(next){
    if(!/^[ABCD]1$/.test(next.from)||!/^[ABCD]$/.test(next.to)||next.from[0]===next.to||!(+next.edge>0&&Number.isFinite(+next.edge))){
      throw new Error('请检查正方体顶点和棱长。');
    }
    from=next.from;to=next.to;foot=from[0];
    edge=next.symbolic?'a':Number(next.edge);
    dx=vertices[to][0]-vertices[foot][0];dy=vertices[to][1]-vertices[foot][1];
    length=Math.hypot(dx,dy);
    direction=Math.atan2(dy,dx);
    initial=direction-(length>1 ? .335 : .56);
  }
  configure(visual);
  const panel=document.createElement('div');
  panel.className='lecture-cube';
  panel.innerHTML=`
  <style>
    .lecture-cube {display:flex;flex-direction:column;align-items:center;width:100%;height:100%;min-width:0;overflow:hidden}
    .lecture-cube .cube-scene{width:100%;height:0;flex:1;min-height:0;display:block;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none;outline-offset:-3px}
    .lecture-cube .cube-scene:active{cursor:grabbing}
    .lecture-cube [data-vertex]{cursor:pointer}
    .lecture-cube [data-vertex]:hover text{fill:#b54807}
    .lecture-cube .cube-keys{display:flex;flex:none;max-width:100%;flex-wrap:wrap;justify-content:center;gap:7px;align-items:center;padding:3px 0 12px}
    .lecture-cube .cube-keys button{margin:0;display:inline-flex;align-items:center;justify-content:center;gap:5px;color:#48516b;background:#fffffff5;border:1px solid #dce1ed;box-shadow:0 1px 3px #1d204708;border-radius:9px;height:34px;min-width:34px;padding:0 9px;cursor:pointer;font:500 13px/1.1 system-ui,sans-serif;transition:background .16s,border-color .16s}
    .lecture-cube .cube-keys button:hover,.lecture-cube .cube-keys button[aria-pressed=true]{color:#5145cd;background:#f1f0ff;border-color:#b5adec}
    .lecture-cube .cube-keys button:disabled{color:#b7bdd0;cursor:default}
    .lecture-cube .cube-keys button svg{flex-shrink:0}
    @media(max-width:490px){.lecture-cube .cube-keys{gap:5px;padding-bottom:7px}.lecture-cube .cube-keys button{font-size:12px;padding:0 7px}}
  </style>
  <svg class="cube-scene" role="img" aria-label="正方体，可拖动旋转或使用方向键转动" tabindex="0" xmlns="http://www.w3.org/2000/svg"></svg>
  <div class="cube-keys">
    ${button('minus','缩小',true)}${button('plus','放大',true)}
    ${button('look','正视三角形')}${button('reset','复位')}
  </div>`;
  el.replaceChildren(panel);
  const svg=panel.querySelector('.cube-scene');
  const knob=name=>panel.querySelector('[data-do="'+name+'"]');
  let yaw=initial, pitch=.412,scale=1,flat=false,drag=null,frame=0,ended=false,cue='';
  const listener=new AbortController();
  const on=(target,type,fn)=>target.addEventListener(type,fn,{signal:listener.signal});

  function render(){
    const w=svg.clientWidth,h=svg.clientHeight;
    if(ended||!w||!h)return;
    const sin=Math.sin(yaw),cos=Math.cos(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch);
    const view=[sin*cp,-cos*cp,sp];
    const size=clamp(Math.min(w,h)*.067,16,32);
    const margin=size*1.42;
    const project=([x,y,z])=>[x*cos+y*sin,(x*sin-y*cos)*sp-z*cp];
    const tri=[from,foot,to];
    const visible=flat?tri:names;
    const cart=visible.map(n=>project(vertices[n]));
    const ext=[0,1].map(i=>[Math.min(...cart.map(q=>q[i])),Math.max(...cart.map(q=>q[i]))]);
    const pixels=scale*Math.min((w-margin*2)/(ext[0][1]-ext[0][0]||1),(h-margin*2)/(ext[1][1]-ext[1][0]||1));
    const center=[w/2,h/2];
    const pixel=p=>project(p).map((k,i)=>center[i]+pixels*(k-(ext[i][1]+ext[i][0])/2));
    const points=Object.fromEntries(names.map(n=>[n,pixel(vertices[n])]));
    const top=points[from],base=points[foot],end=points[to];
    const parts=[];
    const seg=(p,q,color,sw,dash='')=>`<line x1="${round(p[0])}" y1="${round(p[1])}" x2="${round(q[0])}" y2="${round(q[1])}" stroke="${color}" stroke-width="${sw}" ${dash?'stroke-dasharray="'+dash+'"':''}/>`;
    const area=(pts,fill,alpha)=>`<polygon points="${svgPoints(pts)}" fill="${fill}" opacity="${alpha}"/>`;
    const path=(pts,c,width)=>`<polyline fill="none" points="${svgPoints(pts)}" stroke="${c}" stroke-width="${width}"/>`;
    const weight=clamp(size/12,1.4,2.5);
    // The camera can stay front-on across variants. Only the lesson timeline
    // (not that camera setting) is allowed to reveal the construction.
    const selected=step>=1;
    const projection=selected&&cue!=='show_perpendicular';
    const sides=visible.map(n=>points[n]);
    const segments=flat?[]:lines.map(([a,b])=>[points[a],points[b]]);
    // An edge is hidden when both its incident faces point away from the eye.
    const facesViewer=(x,i)=>(x-(i===2?.5:0))*view[i]>1e-6;
    const front=(a,b)=>vertices[a].some((x,i)=>x===vertices[b][i]&&facesViewer(x,i));
    if(!flat){
      faces.forEach((face,i)=>{
        const frontFacing=vertices[face[0]].some((x,j)=>face.every(n=>vertices[n][j]===x)&&facesViewer(x,j));
        if(i===0)parts.push(area(face.map(n=>points[n]),'#8980ee',step<2?.27:.13));
        else if(frontFacing)parts.push(area(face.map(n=>points[n]),['','#a8abff','#9891fc','#847be7','#9891fc','#847be7'][i],step<2?(i===1?.18:i%2?.145:.09):.06));
      });
      for(const isFront of [false,true]){
        for(const [a,b] of lines.filter(([a,b])=>front(a,b)===isFront)){
          parts.push(seg(points[a],points[b],isFront?(step<2?violet:'#a9a5de'):'#a0abc1',isFront?weight:weight*.82,isFront?'':'6 5'));
        }
      }
    }
    if(step>=2||flat&&projection)parts.push(area([base,top,end],'#9f94f9',flat?.2:.24));
    if(projection){
      segments.push([end,base]);
      parts.push(seg(base,end,'#ffffff',weight*2.6),seg(base,end,green,weight*1.7,'8 5'));
    }
    if(selected){
      segments.push([base,top]);
      parts.push(seg(base,top,indigo,weight*1.55));
    }
    segments.push([top,end]);
    parts.push(seg(top,end,'#fffaf2',weight*3.2),seg(top,end,orange,weight*1.95));
    // Project a true 3D square corner and a circular angle arc onto the canvas.
    const unit=[dx/length,dy/length,0];
    const inPlane=(u,v)=>pixel(vertices[foot].map((x,i)=>x+unit[i]*u+(i===2?v:0)));
    if(projection){
      const s=.096;
      parts.push(path([inPlane(s,0),inPlane(s,s),inPlane(0,s)],indigo,weight*.9));
    }
    if(step>=2){
      const arc=[];
      const radius=.245*length;
      for(let i=0;i<=20;i++){
        const a=Math.atan2(1,length)*i/20;
        arc.push(inPlane(length-radius*Math.cos(a),radius*Math.sin(a)));
      }
      parts.push(area([end,...arc],'#ffb158',.50),path(arc,'#df7318',weight*1.05));
      const theta=inPlane(length-1.4*radius,0.39*radius);
      if(distance(theta,end)>size*1.55)parts.push(`<text x="${theta[0]}" y="${theta[1]}" font-size="${size*.88}" fill="#ba4b0b" font-style="italic" stroke="white" stroke-width="3" paint-order="stroke" dy=".32em" text-anchor="middle">θ</text>`);
    }
    const avoid=[];
    function labelSpot(p,prefer,offset,halfWidth){
      // Choose a free side of the marker at each viewing angle.
      let best=-Infinity,pos;
      for(let i=0;i<16;i++){
        const angle=prefer+Math.PI*i/8;
        const q=[p[0]+Math.cos(angle)*offset,p[1]+Math.sin(angle)*offset];
        const away=Math.min(...segments.map(e=>distanceToEdge(q,e)));
        let score=6*Math.cos(angle-prefer)+Math.min(away,size)*.86;
        if(q[0]<halfWidth||q[0]>w-halfWidth||q[1]<size*.58||q[1]>h-size*.58)score-=100;
        for(const pt of sides)if(distance(pt,q)<size*.94)score-=42;
        for(const [loc,pad] of avoid)if(Math.abs(loc[0]-q[0])<pad+halfWidth&&Math.abs(loc[1]-q[1])<size)score-=65;
        if(score>best){best=score;pos=q}
      }
      avoid.push([pos,halfWidth]);
      return pos;
    }
    for(const n of [...tri,...visible.filter(n=>!tri.includes(n))]){
      const p=points[n],hot=tri.includes(n);
      const hidden=!flat&&!lines.some(([a,b])=>(a===n||b===n)&&front(a,b));
      const color=n===to||n===from?'#c25110':n===foot&&selected?green:hidden?'#79829a':'#393475';
      const selectable=onChange&&!flat&&n[0]!==foot&&n[0]!==to;
      if(selectable)parts.push('<g data-vertex="'+n+'"><title>将'+(n.length===2?'上端点':'底面端点')+'换成 '+n.replace('1','₁')+'</title><circle cx="'+p[0]+'" cy="'+p[1]+'" r="11" fill="transparent"/>');
      parts.push(`<circle cx="${p[0]}" cy="${p[1]}" r="${hot?4.1:3}" fill="${n===to||n===from?orange:n===foot&&selected?green:hidden?'#a7b3ca':indigo}" stroke="white" stroke-width="1.25"/>`);
      const dir=Math.atan2(p[1]-h/2,p[0]-w/2);
      const [x,y]=labelSpot(p,dir,size*.92,n.length>1?size*.57:size*.4);
      parts.push(`<text x="${x}" y="${y}" text-anchor="middle" dy=".32em" font-size="${size}" fill="${color}" stroke="#fff" stroke-width="3.5" paint-order="stroke" font-style="italic">${n[0]}${n.length>1?'<tspan font-size="66%" dy=".26em" font-style="normal">1</tspan>':''}</text>`);
      if(selectable)parts.push('</g>');
    }
    if(step>=3){
      const lengthLabels=[[base,top,edge,indigo],[base,end,length===1?edge:edge==='a'?'√2a':(edge===1?'':edge)+'√2',green]];
      for(const [a,b,l,clr] of lengthLabels){
        const p=between(a,b,.5),away=b===top?end:top;
        const angle=Math.atan2(p[1]-away[1],p[0]-away[0]);
        const [x,y]=labelSpot(p,angle,size*.98,.36*size*String(l).length+6);
        parts.push(`<text x="${x}" y="${y}" dy=".34em" text-anchor="middle" font-size="${size*.81}" fill="${clr}" stroke="white" stroke-width="4" paint-order="stroke">${l}</text>`);
      }
    }
    svg.setAttribute('viewBox',`0 0 ${w} ${h}`);
    svg.innerHTML=`<g font-family="Cambria, Times New Roman, serif" stroke-linecap="round" stroke-linejoin="round">${parts.join('')}</g>`;
    svg.setAttribute('aria-label','正方体，斜线 '+from+to+(selected?'，垂线 '+from+foot:'')+
      (projection?'，射影 '+foot+to:'')+(step>=2?'，所求角 '+from+to+foot:'')+'。可拖动或用方向键旋转。');
    knob('look').setAttribute('aria-pressed',String(flat));
    knob('plus').disabled=scale>=1.9;
    knob('minus').disabled=scale<=.58;
  }
  function draw(){
    if(!ended&&!frame)frame=requestAnimationFrame(()=>{frame=0;render()});
  }
  function orbit(dx,dy){
    yaw+=dx; pitch=clamp(pitch+dy,-Math.PI*.48,Math.PI*.48);flat=false;draw();
  }
  function zoom(z){scale=clamp(scale+z,.58,1.9);draw()}
  function reset(){yaw=initial;pitch=.412;scale=1;flat=false;draw()}
  on(svg,'pointerdown',e=>{
    if(e.button!==0||drag)return;
    drag={x:e.clientX,y:e.clientY,id:e.pointerId,vertex:e.target.closest('[data-vertex]')?.dataset.vertex};
    svg.setPointerCapture(e.pointerId);
  });
  on(svg,'pointermove',e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const x=e.clientX,y=e.clientY;
    if(drag.vertex&&Math.hypot(x-drag.x,y-drag.y)<5)return;
    drag.vertex=null;
    orbit((x-drag.x)*.011,(y-drag.y)*.009);drag.x=x;drag.y=y;
  });
  on(svg,'pointerup',e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const {vertex}=drag;
    drag=null;
    if(vertex)onChange(vertex.length===2?0:1,vertex);
  });
  on(svg,'lostpointercapture',()=>{drag=null});
  on(svg,'keydown',e=>{
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
    e.preventDefault();e.stopPropagation();
    orbit(e.key==='ArrowLeft'?-.13:e.key==='ArrowRight' ? .13 : 0,e.key==='ArrowUp'?-.12:e.key==='ArrowDown' ? .12 : 0);
  });
  on(knob('reset'),'click',reset);
  on(knob('look'),'click',()=>{
    if(flat){reset();return}
    yaw=direction;pitch=0;scale=1;flat=true;draw();
  });
  on(knob('plus'),'click',()=>zoom(.15));
  on(knob('minus'),'click',()=>zoom(-.15));
  const observer=new ResizeObserver(draw);observer.observe(svg);
  render();
  return {
    setConditions(next){
      configure(next);
      // Stay in the teacher's chosen view, including a front-on triangle.
      if(flat)yaw=direction;
      draw();
    },
    view(){return {yaw,pitch,scale,flat}},
    restoreView(view){({yaw,pitch,scale,flat}=view);draw()},
    setStep(next,action=''){step=next;cue=action;draw()},
    destroy(){ended=true;cancelAnimationFrame(frame);observer.disconnect();listener.abort();panel.remove()}
  };
}
